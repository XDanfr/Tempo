import { describe, expect, it, vi } from "vitest";
import { createCollection } from "../../core/model";
import { ApiError } from "../../services/api";
import * as accountsSvc from "../../services/accounts";
import * as cloudSyncSvc from "../../services/cloudSync";
import * as shareSyncSvc from "../../services/shareSync";
import { deleteMeta, getTempoDb, setMeta } from "../../storage/db";
import { storeAccountSessionLocally } from "../../storage/keystore";
import { useAccountStore } from "../accountStore";
import { useTempoStore } from "../store";

describe("state/accountStore (useAccountStore)", () => {
  it("restores empty, unlocked, pending-recovery, and blocked-recovery sessions from local storage", async () => {
    // 1. Empty state
    await useAccountStore.getState().restore();
    expect(useAccountStore.getState()).toMatchObject({
      accountReady: true,
      accountId: null,
      vaultKey: null,
      pendingRecoveryVault: null,
      needsRecoverySetup: false,
    });

    // 2. Unlocked session
    useAccountStore.setState({ accountReady: false });
    await storeAccountSessionLocally("acc-1", "vk-1");
    await setMeta("syncedAt_acc-1", 12345);
    await useAccountStore.getState().restore();
    expect(useAccountStore.getState()).toMatchObject({
      accountReady: true,
      accountId: "acc-1",
      vaultKey: "vk-1",
      lastSyncedAt: 12345,
      needsRecoverySetup: false,
    });

    // 3. Pending recovery code
    useAccountStore.setState({ accountReady: false });
    await storeAccountSessionLocally("acc-1", null);
    await setMeta("pending-recovery-vault", "wrapped-rec-blob");
    await useAccountStore.getState().restore();
    expect(useAccountStore.getState()).toMatchObject({
      accountId: "acc-1",
      vaultKey: null,
      pendingRecoveryVault: "wrapped-rec-blob",
      needsRecoverySetup: false,
    });

    // 4. Blocked recovery setup (no vault key and no pending recovery vault)
    useAccountStore.setState({ accountReady: false });
    await deleteMeta("pending-recovery-vault");
    await useAccountStore.getState().restore();
    expect(useAccountStore.getState()).toMatchObject({
      accountReady: true,
      accountId: "acc-1",
      vaultKey: null,
      pendingRecoveryVault: null,
      needsRecoverySetup: true,
    });
  });

  it("registers a passkey, runs initial sync, and handles registration failure", async () => {
    const col = createCollection();
    vi.spyOn(accountsSvc, "createAccount").mockResolvedValueOnce({
      accountId: "acc-new",
      vaultKey: "vk-new",
      recoveryCode: "ABCD-EFGH-IJKL",
    });
    vi.spyOn(cloudSyncSvc, "syncCloudVault").mockResolvedValueOnce({
      changed: false,
      collection: col,
      lastSyncedAt: 5000,
    });
    vi.spyOn(shareSyncSvc, "pushOwnedShares").mockResolvedValueOnce({ failures: [] });
    vi.spyOn(shareSyncSvc, "pullFollowedShares").mockResolvedValueOnce({
      removedNames: [],
      updatedCollection: null,
      failures: [],
    });

    const ok = await useAccountStore.getState().registerPasskey("Dan");
    expect(ok).toBe(true);
    expect(useAccountStore.getState()).toMatchObject({
      accountId: "acc-new",
      vaultKey: "vk-new",
      newRecoveryCodeToShow: "ABCD-EFGH-IJKL",
      lastSyncedAt: 5000,
      accountError: null,
    });

    useAccountStore.getState().dismissNewRecoveryCode();
    expect(useAccountStore.getState().newRecoveryCodeToShow).toBeNull();

    vi.spyOn(accountsSvc, "createAccount").mockRejectedValueOnce(new Error("Passkey prompt was cancelled."));
    const failed = await useAccountStore.getState().registerPasskey("Dan");
    expect(failed).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("Passkey prompt was cancelled.");
  });

  it("handles sign-in recovery code flow, blocked recovery setup, and unlockWithCode", async () => {
    // Sign in -> needs recovery code
    vi.spyOn(accountsSvc, "signInWithPasskey").mockResolvedValueOnce({
      accountId: "acc-2",
      vaultKey: null,
      needsRecoveryCode: "rec-vault-blob",
    });

    expect(await useAccountStore.getState().signIn()).toBe(true);
    expect(useAccountStore.getState()).toMatchObject({
      accountId: "acc-2",
      vaultKey: null,
      pendingRecoveryVault: "rec-vault-blob",
      needsRecoverySetup: false,
    });

    // Wrong recovery code
    vi.spyOn(accountsSvc, "unlockWithRecoveryCode").mockRejectedValueOnce(new Error("Invalid code"));
    expect(await useAccountStore.getState().unlockWithCode("BAD")).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("Invalid code");

    // Valid recovery code unlocks and triggers sync
    vi.spyOn(accountsSvc, "unlockWithRecoveryCode").mockResolvedValueOnce("vk-unlocked");
    vi.spyOn(cloudSyncSvc, "syncCloudVault").mockResolvedValueOnce({
      changed: true,
      collection: createCollection(),
      lastSyncedAt: 9000,
    });
    vi.spyOn(shareSyncSvc, "pushOwnedShares").mockResolvedValueOnce({ failures: [] });
    vi.spyOn(shareSyncSvc, "pullFollowedShares").mockResolvedValueOnce({
      removedNames: ["Sam"],
      updatedCollection: null,
      failures: [],
    });

    expect(await useAccountStore.getState().unlockWithCode("GOOD-CODE")).toBe(true);
    expect(useAccountStore.getState()).toMatchObject({
      vaultKey: "vk-unlocked",
      pendingRecoveryVault: null,
      lastSyncedAt: 9000,
    });
    expect(useTempoStore.getState().feedback).toMatchObject({
      kind: "info",
      text: "Sam stopped sharing, so their timetable was removed",
    });

    // Blocked recovery setup
    vi.spyOn(accountsSvc, "signInWithPasskey").mockResolvedValueOnce({
      accountId: "acc-3",
      vaultKey: null,
      needsRecoverySetup: true,
    });
    expect(await useAccountStore.getState().signIn()).toBe(true);
    expect(useAccountStore.getState().needsRecoverySetup).toBe(true);
    expect(useAccountStore.getState().accountError).toContain("locked with your passkey");
  });

  it("clears session on 401 unauthorized during syncNow and supports signOut/deleteAccount", async () => {
    await storeAccountSessionLocally("acc-1", "vk-1");
    useAccountStore.setState({ accountId: "acc-1", vaultKey: "vk-1", accountReady: true });

    // Stale 401 when /api/me confirms session is still valid (200) must NOT wipe keystore
    vi.spyOn(cloudSyncSvc, "syncCloudVault").mockRejectedValueOnce(new ApiError("Stale 401", 401));
    vi.spyOn(accountsSvc, "confirmSessionUnauthorized").mockResolvedValueOnce(false);
    await useAccountStore.getState().syncNow(false);
    expect(useAccountStore.getState()).toMatchObject({
      accountId: "acc-1",
      vaultKey: "vk-1",
    });

    // Confirmed 401 clears local session and keystore
    vi.spyOn(cloudSyncSvc, "syncCloudVault").mockRejectedValueOnce(new ApiError("Expired", 401));
    vi.spyOn(accountsSvc, "confirmSessionUnauthorized").mockResolvedValueOnce(true);

    await useAccountStore.getState().syncNow(false);
    expect(useAccountStore.getState()).toMatchObject({
      accountId: null,
      vaultKey: null,
      accountError: "Your session expired. Sign in with your passkey again.",
    });

    // Generic non-401 error surfaced when not silent
    useAccountStore.setState({ accountId: "acc-1", vaultKey: "vk-1", accountError: null });
    vi.spyOn(cloudSyncSvc, "syncCloudVault").mockRejectedValueOnce(new Error("Network down"));
    await useAccountStore.getState().syncNow(false);
    expect(useAccountStore.getState().accountError).toBe("Network down");

    // Sign out
    vi.spyOn(accountsSvc, "signOutAccount").mockResolvedValueOnce(undefined);
    await useAccountStore.getState().signOut();
    expect(useAccountStore.getState().accountId).toBeNull();

    // Delete account
    useAccountStore.setState({ accountId: "acc-1", vaultKey: "vk-1" });
    vi.spyOn(accountsSvc, "deleteAccount").mockResolvedValueOnce(undefined);
    await useAccountStore.getState().deleteAccount();
    expect(useAccountStore.getState().accountId).toBeNull();
    expect(useTempoStore.getState().feedback).toMatchObject({
      kind: "info",
      text: "Account and cloud data deleted",
    });
  });

  it("clears user-scoped IndexedDB stores, localStorage, and tempo store undo history on signOut so accounts never leak", async () => {
    await useTempoStore.getState().init();
    await useTempoStore.getState().setProfileName("Account A");
    await useTempoStore.getState().update("Name timetable", (t) => ({
      ...t,
      name: "Account A Schedule",
      onboarded: true,
    }));
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().collection?.profileName).toBe("Account A");

    await storeAccountSessionLocally("acc-a", "vk-a");
    const db = await getTempoDb();
    await db.put("shares", "own-tok", "own:1");
    await db.put("friends", "fk", "acc-friend");
    await db.put("groups", "gk", "grp-1");
    await db.put("socialCache", { x: 1 }, "friends");
    await db.put("chat", { m: 1 }, "dm:1");
    await setMeta("rev_acc-a", 4);
    localStorage.setItem("tempo-favourite-people", JSON.stringify(["Alex"]));
    localStorage.setItem("tempo-achievements-v1", JSON.stringify({ FIRST_SESSION: 1 }));

    useAccountStore.setState({ accountId: "acc-a", vaultKey: "vk-a", accountReady: true });
    vi.spyOn(accountsSvc, "signOutAccount").mockResolvedValueOnce(undefined);

    await useAccountStore.getState().signOut();

    expect(useAccountStore.getState().accountId).toBeNull();
    expect(await db.getAllKeys("collection")).toEqual([]);
    expect(await db.getAllKeys("shares")).toEqual([]);
    expect(await db.getAllKeys("friends")).toEqual([]);
    expect(await db.getAllKeys("groups")).toEqual([]);
    expect(await db.getAllKeys("socialCache")).toEqual([]);
    expect(await db.getAllKeys("chat")).toEqual([]);
    expect(await db.get("meta", "rev_acc-a")).toBeUndefined();
    expect(localStorage.getItem("tempo-favourite-people")).toBeNull();
    expect(localStorage.getItem("tempo-achievements-v1")).toBeNull();

    // In-memory store and undo history are wiped clean
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().localEditRevision).toBe(0);
    expect(useTempoStore.getState().collection?.profileName).toBe("");
    expect(useTempoStore.getState().collection?.timetables[0].timetable.onboarded).toBe(false);
  });
});
