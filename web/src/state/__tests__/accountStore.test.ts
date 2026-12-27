import { beforeEach, describe, expect, it, vi } from "vitest";
import { createCollection } from "../../core/model";
import { ApiError } from "../../services/api";

const mocks = vi.hoisted(() => ({
  confirmSessionUnauthorized: vi.fn(),
  createAccount: vi.fn(),
  signInWithPasskey: vi.fn(),
  signOutAccount: vi.fn(),
  syncCloudVault: vi.fn(),
  getLastSyncedAt: vi.fn(),
  pushOwnedShares: vi.fn(),
  pullFollowedShares: vi.fn(),
  shareFollowed: vi.fn(),
  shareAllOwned: vi.fn(),
  readCollection: vi.fn(),
  getMeta: vi.fn(),
  setMeta: vi.fn(),
  deleteMeta: vi.fn(),
  loadAccountSessionLocally: vi.fn(),
  clearAccountSessionLocally: vi.fn(),
  clearUserLocalData: vi.fn(),
  refreshFromDb: vi.fn(),
  resetLocalState: vi.fn(),
  info: vi.fn(),
  demoMode: false,
}));

vi.mock("../../services/accounts", () => ({
  confirmSessionUnauthorized: mocks.confirmSessionUnauthorized,
  createAccount: mocks.createAccount,
  deleteAccount: vi.fn(),
  publishIdentityKey: vi.fn(async () => "published"),
  signInWithPasskey: mocks.signInWithPasskey,
  signOutAccount: mocks.signOutAccount,
  unlockWithRecoveryCode: vi.fn(),
}));

vi.mock("../../services/cloudSync", () => ({
  getLastSyncedAt: mocks.getLastSyncedAt,
  syncCloudVault: mocks.syncCloudVault,
}));

vi.mock("../../services/shareSync", () => ({
  pushOwnedShares: mocks.pushOwnedShares,
  pullFollowedShares: mocks.pullFollowedShares,
  ShareStore: {
    followed: mocks.shareFollowed,
    allOwned: mocks.shareAllOwned,
  },
}));

vi.mock("../../storage/db", () => ({
  readCollection: mocks.readCollection,
  getMeta: mocks.getMeta,
  setMeta: mocks.setMeta,
  deleteMeta: mocks.deleteMeta,
}));

vi.mock("../../storage/keystore", () => ({
  loadAccountSessionLocally: mocks.loadAccountSessionLocally,
  clearAccountSessionLocally: mocks.clearAccountSessionLocally,
  clearUserLocalData: mocks.clearUserLocalData,
}));

vi.mock("../store", () => ({
  useTempoStore: {
    getState: () => ({
      demoMode: mocks.demoMode,
      refreshFromDb: mocks.refreshFromDb,
      resetLocalState: mocks.resetLocalState,
      info: mocks.info,
    }),
  },
}));

import { useAccountStore } from "../accountStore";

function deferred<T>() {
  let resolve!: (val: T) => void;
  let reject!: (err: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

describe("useAccountStore hardening", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    useAccountStore.setState({
      accountReady: false,
      accountId: null,
      vaultKey: null,
      syncing: false,
      lastSyncedAt: 0,
      pendingRecoveryVault: null,
      needsRecoverySetup: false,
      newRecoveryCodeToShow: null,
      accountError: null,
    });
    const col = createCollection();
    mocks.readCollection.mockResolvedValue(col);
    mocks.shareFollowed.mockResolvedValue({});
    mocks.shareAllOwned.mockResolvedValue({});
    mocks.syncCloudVault.mockResolvedValue({ changed: false, collection: col, lastSyncedAt: 12345 });
    mocks.pushOwnedShares.mockResolvedValue({ failures: [] });
    mocks.pullFollowedShares.mockResolvedValue({ removedNames: [], updatedCollection: null, failures: [] });
    mocks.refreshFromDb.mockResolvedValue(undefined);
    mocks.deleteMeta.mockResolvedValue(undefined);
    mocks.confirmSessionUnauthorized.mockResolvedValue(true);
    mocks.signOutAccount.mockResolvedValue(undefined);
    mocks.clearAccountSessionLocally.mockResolvedValue(undefined);
    mocks.clearUserLocalData.mockResolvedValue(undefined);
    mocks.getMeta.mockResolvedValue(undefined);
    mocks.getLastSyncedAt.mockResolvedValue(0);
    mocks.loadAccountSessionLocally.mockResolvedValue(null);
    mocks.demoMode = false;
  });

  it("deduplicates back-to-back syncNow() calls into a single vault and share sync cycle", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    const followedGate = deferred<Record<string, never>>();
    mocks.shareFollowed.mockReturnValue(followedGate.promise);

    const p1 = useAccountStore.getState().syncNow(false);
    const p2 = useAccountStore.getState().syncNow(false);

    followedGate.resolve({});
    await Promise.all([p1, p2]);

    expect(mocks.shareFollowed).toHaveBeenCalledTimes(1);
    expect(mocks.syncCloudVault).toHaveBeenCalledTimes(1);
    expect(mocks.pushOwnedShares).toHaveBeenCalledTimes(1);
    expect(mocks.pullFollowedShares).toHaveBeenCalledTimes(1);
    expect(useAccountStore.getState().syncing).toBe(false);
  });

  it("resets syncing to false and records accountError when signOutAccount throws", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    mocks.signOutAccount.mockRejectedValue(new Error("Sign out network failure"));

    await useAccountStore.getState().signOut();

    expect(useAccountStore.getState().syncing).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("Sign out network failure");
  });

  it("resets syncing to false and records accountError when deleteMeta throws during signOut", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    mocks.deleteMeta.mockRejectedValue(new Error("IndexedDB delete failed"));

    await useAccountStore.getState().signOut();

    expect(useAccountStore.getState().syncing).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("IndexedDB delete failed");
  });

  it("deduplicates concurrent restore() calls and settles accountReady safely on error", async () => {
    const loadGate = deferred<{ accountId: string; vaultKey: string } | null>();
    mocks.loadAccountSessionLocally.mockReturnValue(loadGate.promise);

    const r1 = useAccountStore.getState().restore();
    const r2 = useAccountStore.getState().restore();
    loadGate.reject(new Error("Keystore unavailable"));
    await Promise.all([r1, r2]);

    expect(mocks.loadAccountSessionLocally).toHaveBeenCalledTimes(1);
    expect(useAccountStore.getState().accountReady).toBe(true);
    expect(useAccountStore.getState().accountError).toBe("Keystore unavailable");
  });

  it("surfaces non-410 share sync failures in accountError when silent is false, but not when silent is true", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    mocks.pushOwnedShares.mockResolvedValue({
      failures: [{ timetableId: "tt-1", shareId: "sh-1", message: "Server error 500", status: 500 }],
    });

    await useAccountStore.getState().syncNow(true);
    expect(useAccountStore.getState().accountError).toBeNull();

    await useAccountStore.getState().syncNow(false);
    expect(useAccountStore.getState().accountError).toBe("Server error 500");
  });

  it("clears expired sessions on HTTP 401 even during silent background sync", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    mocks.syncCloudVault.mockRejectedValue(new ApiError("Unauthorized", 401));

    await useAccountStore.getState().syncNow(true);

    expect(mocks.clearUserLocalData).toHaveBeenCalledTimes(1);
    expect(mocks.resetLocalState).toHaveBeenCalledTimes(1);
    expect(useAccountStore.getState().accountId).toBeNull();
    expect(useAccountStore.getState().vaultKey).toBeNull();
    expect(useAccountStore.getState().accountError).toBeNull();
    expect(useAccountStore.getState().syncing).toBe(false);
  });

  it("preserves local vault key and session on HTTP 401 when confirmSessionUnauthorized returns false", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });
    mocks.syncCloudVault.mockRejectedValue(new ApiError("Unauthorized", 401));
    mocks.confirmSessionUnauthorized.mockResolvedValue(false);

    await useAccountStore.getState().syncNow(true);

    expect(mocks.confirmSessionUnauthorized).toHaveBeenCalledTimes(1);
    expect(mocks.clearUserLocalData).not.toHaveBeenCalled();
    expect(mocks.resetLocalState).not.toHaveBeenCalled();
    expect(useAccountStore.getState().accountId).toBe("acc-1");
    expect(useAccountStore.getState().vaultKey).toBe("key-1");
    expect(useAccountStore.getState().syncing).toBe(false);
  });

  it("clears in-memory account state when a peer tab broadcasts signed-out", async () => {
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1", lastSyncedAt: 500 });
    const { ensureCrossTabChannel, CROSS_TAB_CHANNEL_NAME } = await import("../../storage/crossTab");
    ensureCrossTabChannel();
    const peer = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
    try {
      peer.postMessage({ type: "signed-out", senderId: "peer-tab" });
      await vi.waitFor(() => {
        expect(useAccountStore.getState().accountId).toBeNull();
        expect(useAccountStore.getState().vaultKey).toBeNull();
        expect(useAccountStore.getState().lastSyncedAt).toBe(0);
        expect(mocks.resetLocalState).toHaveBeenCalledTimes(1);
      });
    } finally {
      peer.close();
    }
  });

  it("skips syncNow() when demoMode is active", async () => {
    mocks.demoMode = true;
    useAccountStore.setState({ accountReady: true, accountId: "acc-1", vaultKey: "key-1" });

    await useAccountStore.getState().syncNow(false);

    expect(mocks.shareFollowed).not.toHaveBeenCalled();
    expect(mocks.syncCloudVault).not.toHaveBeenCalled();
  });

  it("returns false from registerPasskey() and signIn() when initial sync sets accountError", async () => {
    mocks.createAccount.mockResolvedValueOnce({ accountId: "acc-1", vaultKey: "vk-1" });
    mocks.syncCloudVault.mockRejectedValueOnce(new Error("Vault decrypt failed"));

    const regOk = await useAccountStore.getState().registerPasskey("Dan");
    expect(regOk).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("Vault decrypt failed");

    mocks.signInWithPasskey.mockResolvedValueOnce({ accountId: "acc-1", vaultKey: "vk-1" });
    mocks.syncCloudVault.mockRejectedValueOnce(new Error("Initial sync failed"));

    const signOk = await useAccountStore.getState().signIn();
    expect(signOk).toBe(false);
    expect(useAccountStore.getState().accountError).toBe("Initial sync failed");
  });
});
