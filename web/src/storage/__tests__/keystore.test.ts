import { describe, expect, it } from "vitest";
import { createCollection } from "../../core/model";
import { getTempoDb } from "../db";
import {
  clearAccountSessionLocally,
  clearUserLocalData,
  loadAccountSessionLocally,
  storeAccountSessionLocally,
} from "../keystore";

describe("storage/keystore", () => {
  it("returns null when no account session is stored", async () => {
    expect(await loadAccountSessionLocally()).toBeNull();
  });

  it("encrypts and decrypts a stored vault key bound to the accountId", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");

    const db = await getTempoDb();
    const rawWrapped = await db.get("keystore", "wrapped-vault-key-v1");
    expect(typeof rawWrapped).toBe("string");
    expect(rawWrapped).not.toContain("secret-vault-key-abc");

    const loaded = await loadAccountSessionLocally();
    expect(loaded).toEqual({
      accountId: "acc-123",
      vaultKey: "secret-vault-key-abc",
    });
  });

  it("stores an account session without a vault key when vaultKey is null", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");
    await storeAccountSessionLocally("acc-123", null);

    expect(await loadAccountSessionLocally()).toEqual({
      accountId: "acc-123",
      vaultKey: null,
    });
  });

  it("falls back to null vaultKey when ciphertext or accountId AAD is tampered", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");

    // Change accountId in meta without re-wrapping so AES-GCM AAD fails
    const db = await getTempoDb();
    await db.put("meta", "acc-different", "account-id-v1");

    expect(await loadAccountSessionLocally()).toEqual({
      accountId: "acc-different",
      vaultKey: null,
    });
  });

  it("clears both accountId and wrapped vault key on clearAccountSessionLocally", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");
    await clearAccountSessionLocally();
    expect(await loadAccountSessionLocally()).toBeNull();
  });

  it("clears all user-scoped IndexedDB stores, account meta keys, and user localStorage while keeping device preferences", async () => {
    await storeAccountSessionLocally("acc-123", "secret-vault-key-abc");
    const db = await getTempoDb();
    await db.put("collection", createCollection({ profileName: "Alice" }), "primary");
    await db.put("shares", "token-1", "own:tt-1");
    await db.put("friends", "friend-key-1", "acc-friend");
    await db.put("groups", "group-key-1", "grp-1");
    await db.put("socialCache", { cached: true }, "friends");
    await db.put("chat", { messages: ["hi"] }, "dm:1");
    await db.put("meta", 1000, "session-rotated-at");
    await db.put("meta", "blob", "pending-recovery-vault");
    await db.put("meta", { accountId: "acc-123", at: 1, ok: true }, "identity-published");
    await db.put("meta", [{ name: "Cafe" }], "saved-spots-v1");
    await db.put("meta", 5, "rev_acc-123");
    await db.put("meta", "abc", "hash_acc-123");
    await db.put("meta", "def", "extras_acc-123");
    await db.put("meta", 9999, "syncedAt_acc-123");
    await db.put("meta", { updatedAt: {}, tombstones: {} }, "rawMeta_friends");
    await db.put("meta", { peer: "pub" }, "key-exchange:pins:acc-123");

    localStorage.setItem("tempo-favourite-people", JSON.stringify(["Alex"]));
    localStorage.setItem("tempo-achievements-v1", JSON.stringify({ FIRST_SESSION: 1 }));
    localStorage.setItem("tempo-achievement-events-v1", JSON.stringify({ SECOND_THOUGHTS: 1 }));
    localStorage.setItem("tempo-achievements-seeded-v1", "1");
    localStorage.setItem("tempo-locale", "en");

    await clearUserLocalData();

    expect(await loadAccountSessionLocally()).toBeNull();
    expect(await db.getAllKeys("collection")).toEqual([]);
    expect(await db.getAllKeys("shares")).toEqual([]);
    expect(await db.getAllKeys("friends")).toEqual([]);
    expect(await db.getAllKeys("groups")).toEqual([]);
    expect(await db.getAllKeys("socialCache")).toEqual([]);
    expect(await db.getAllKeys("chat")).toEqual([]);
    expect(await db.getAllKeys("meta")).toEqual([]);
    // Device wrap key remains intact
    expect(await db.get("keystore", "device-wrap-key-v1")).toBeDefined();
    expect(await db.get("keystore", "wrapped-vault-key-v1")).toBeUndefined();

    // User-scoped localStorage cleared; device locale preserved
    expect(localStorage.getItem("tempo-favourite-people")).toBeNull();
    expect(localStorage.getItem("tempo-achievements-v1")).toBeNull();
    expect(localStorage.getItem("tempo-achievement-events-v1")).toBeNull();
    expect(localStorage.getItem("tempo-achievements-seeded-v1")).toBeNull();
    expect(localStorage.getItem("tempo-locale")).toBe("en");
  });
});
