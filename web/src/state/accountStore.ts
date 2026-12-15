import { create } from "zustand";
import { ApiError } from "../services/api";
import {
  createAccount,
  deleteAccount as apiDeleteAccount,
  publishIdentityKey,
  signInWithPasskey,
  signOutAccount,
  unlockWithRecoveryCode,
} from "../services/accounts";
import { getLastSyncedAt, syncCloudVault } from "../services/cloudSync";
import { pullFollowedShares, pushOwnedShares, ShareStore } from "../services/shareSync";
import { deleteMeta, getMeta, readCollection, setMeta } from "../storage/db";
import { clearAccountSessionLocally, loadAccountSessionLocally } from "../storage/keystore";
import { useTempoStore } from "./store";

const PENDING_RECOVERY_KEY = "pending-recovery-vault";
const IDENTITY_PUBLISHED_KEY = "identity-published";
const IDENTITY_PUBLISH_OK_INTERVAL_MS = 24 * 86_400_000;
const IDENTITY_PUBLISH_RETRY_INTERVAL_MS = 15 * 60_000;

/**
 * Fire-and-forget identity-key publication, throttled by a device-local meta
 * marker. Only ever called with an unlocked vault key — never from the
 * locked/blocked state, where there is nothing correct to publish.
 * Publication failure never blocks sign-in or sync.
 */
async function publishIdentityThrottled(accountId: string, vaultKey: string): Promise<void> {
  try {
    const marker = await getMeta<{ accountId: string; at: number; ok: boolean }>(
      IDENTITY_PUBLISHED_KEY,
    );
    if (marker && marker.accountId === accountId) {
      const interval = marker.ok
        ? IDENTITY_PUBLISH_OK_INTERVAL_MS
        : IDENTITY_PUBLISH_RETRY_INTERVAL_MS;
      if (Date.now() - marker.at < interval) return;
    }
    const result = await publishIdentityKey(vaultKey);
    await setMeta(IDENTITY_PUBLISHED_KEY, {
      accountId,
      at: Date.now(),
      // A conflict is stable (first-write-wins): don't hammer it. 404/failed
      // retry sooner so a server deploy/rollback heals quickly.
      ok: result === "published" || result === "conflict",
    });
  } catch {
    // never block sign-in/sync on identity publication
  }
}

interface AccountStoreState {
  accountReady: boolean;
  accountId: string | null;
  vaultKey: string | null;
  syncing: boolean;
  lastSyncedAt: number;
  pendingRecoveryVault: string | null;
  /** Signed in, but the existing vault can't be unlocked from this sign-in
   *  and no recovery code exists yet. See decideVaultUnlock. */
  needsRecoverySetup: boolean;
  newRecoveryCodeToShow: string | null;
  accountError: string | null;

  restore: () => Promise<void>;
  registerPasskey: (displayName: string) => Promise<boolean>;
  signIn: () => Promise<boolean>;
  unlockWithCode: (code: string) => Promise<boolean>;
  dismissNewRecoveryCode: () => void;
  setNewRecoveryCodeToShow: (code: string | null) => void;
  clearAccountError: () => void;
  syncNow: (silent?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export const useAccountStore = create<AccountStoreState>((set, get) => ({
  accountReady: false,
  accountId: null,
  vaultKey: null,
  syncing: false,
  lastSyncedAt: 0,
  pendingRecoveryVault: null,
  needsRecoverySetup: false,
  newRecoveryCodeToShow: null,
  accountError: null,

  async restore() {
    if (get().accountReady) return;
    const saved = await loadAccountSessionLocally();
    const pending = (await getMeta<string>(PENDING_RECOVERY_KEY)) ?? null;
    const lastSyncedAt = saved ? await getLastSyncedAt(saved.accountId) : 0;
    set({
      accountReady: true,
      accountId: saved?.accountId ?? null,
      vaultKey: saved?.vaultKey ?? null,
      pendingRecoveryVault: saved && !saved.vaultKey ? pending : null,
      // A saved session with no vault key and no pending recovery code is
      // the blocked state from a previous sign-in; keep showing guidance.
      needsRecoverySetup: !!(saved && !saved.vaultKey && !pending),
      lastSyncedAt,
    });
    if (saved?.accountId && saved.vaultKey) {
      void publishIdentityThrottled(saved.accountId, saved.vaultKey);
    }
  },

  async registerPasskey(displayName) {
    set({ accountError: null, syncing: true });
    try {
      const res = await createAccount(displayName);
      await deleteMeta(PENDING_RECOVERY_KEY);
      set({
        accountId: res.accountId,
        vaultKey: res.vaultKey,
        pendingRecoveryVault: null,
        needsRecoverySetup: false,
        newRecoveryCodeToShow: res.recoveryCode ?? null,
        syncing: false,
      });
      if (res.vaultKey) {
        // Surface initial-sync failures instead of swallowing them.
        await get().syncNow(false);
      }
      return true;
    } catch (e) {
      set({
        syncing: false,
        accountError: e instanceof Error ? e.message : "Could not create account.",
      });
      return false;
    }
  },

  async signIn() {
    set({ accountError: null, syncing: true });
    try {
      const res = await signInWithPasskey();
      if (res.needsRecoveryCode) {
        await setMeta(PENDING_RECOVERY_KEY, res.needsRecoveryCode);
        set({
          accountId: res.accountId,
          vaultKey: null,
          pendingRecoveryVault: res.needsRecoveryCode,
          needsRecoverySetup: false,
          syncing: false,
        });
        return true;
      }
      if (res.needsRecoverySetup) {
        await deleteMeta(PENDING_RECOVERY_KEY);
        set({
          accountId: res.accountId,
          vaultKey: null,
          pendingRecoveryVault: null,
          needsRecoverySetup: true,
          syncing: false,
          accountError:
            "Your timetable is locked with your passkey, but this sign-in couldn't unlock it. " +
            "Open Tempo on your phone, go to Profile → account & security, create a recovery code, " +
            "then sign in here again and enter it.",
        });
        return true;
      }
      await deleteMeta(PENDING_RECOVERY_KEY);
      set({
        accountId: res.accountId,
        vaultKey: res.vaultKey,
        pendingRecoveryVault: null,
        needsRecoverySetup: false,
        newRecoveryCodeToShow: res.recoveryCode ?? null,
        syncing: false,
      });
      if (res.vaultKey) {
        // Surface initial-sync failures (e.g. decrypt errors) instead of
        // silently leaving the user on a stuck login screen.
        await get().syncNow(false);
      }
      return true;
    } catch (e) {
      set({
        syncing: false,
        accountError: e instanceof Error ? e.message : "Could not sign in.",
      });
      return false;
    }
  },

  async unlockWithCode(code) {
    const { accountId, pendingRecoveryVault } = get();
    if (!accountId || !pendingRecoveryVault) return false;
    set({ accountError: null, syncing: true });
    try {
      const vaultKey = await unlockWithRecoveryCode(accountId, pendingRecoveryVault, code);
      await deleteMeta(PENDING_RECOVERY_KEY);
      set({ vaultKey, pendingRecoveryVault: null, needsRecoverySetup: false, syncing: false });
      await get().syncNow(false);
      // If the first sync failed, accountError is set; report failure so
      // the caller keeps the account UI open showing the error.
      return !get().accountError;
    } catch (e) {
      set({
        syncing: false,
        accountError: e instanceof Error ? e.message : "Invalid recovery code.",
      });
      return false;
    }
  },

  dismissNewRecoveryCode() {
    set({ newRecoveryCodeToShow: null });
  },

  setNewRecoveryCodeToShow(code) {
    set({ newRecoveryCodeToShow: code });
  },

  clearAccountError() {
    set({ accountError: null });
  },

  async syncNow(silent = false) {
    const { accountId, vaultKey, syncing } = get();
    // Covers register / sign-in / recovery-unlock (all funnel into syncNow)
    // plus periodic retry. Skipped entirely when the vault is locked.
    if (accountId && vaultKey) void publishIdentityThrottled(accountId, vaultKey);
    if (syncing) return;
    if (typeof navigator !== "undefined" && !navigator.onLine) return;

    const followed = await ShareStore.followed();
    const owned = await ShareStore.allOwned();
    const hasShares = Object.keys(followed).length > 0 || Object.keys(owned).length > 0;
    if ((!accountId || !vaultKey) && !hasShares) return;

    set({ syncing: true, ...(silent ? {} : { accountError: null }) });
    try {
      let currentCol = await readCollection();
      if (accountId && vaultKey) {
        const res = await syncCloudVault(accountId, vaultKey);
        currentCol = res.collection;
        set({ lastSyncedAt: res.lastSyncedAt });
        await pushOwnedShares(currentCol);
      } else if (Object.keys(owned).length > 0) {
        await pushOwnedShares(currentCol);
      }

      const pulled = await pullFollowedShares(currentCol);
      if (pulled.removedNames.length > 0) {
        useTempoStore
          .getState()
          .info(`${pulled.removedNames.join(", ")} stopped sharing, so their timetable was removed`);
      }
      await useTempoStore.getState().refreshFromDb();
    } catch (e) {
      if (e instanceof ApiError && e.unauthorized) {
        await clearAccountSessionLocally();
        await deleteMeta(PENDING_RECOVERY_KEY);
        set({ accountId: null, vaultKey: null, pendingRecoveryVault: null, needsRecoverySetup: false });
        if (!silent) set({ accountError: "Your session expired. Sign in with your passkey again." });
      } else if (!silent) {
        set({ accountError: e instanceof Error ? e.message : "Sync failed. Try again." });
      }
    } finally {
      set({ syncing: false });
    }
  },

  async signOut() {
    set({ syncing: true, accountError: null });
    await signOutAccount();
    await deleteMeta(PENDING_RECOVERY_KEY);
    set({
      accountId: null,
      vaultKey: null,
      pendingRecoveryVault: null,
      needsRecoverySetup: false,
      newRecoveryCodeToShow: null,
      lastSyncedAt: 0,
      syncing: false,
    });
  },

  async deleteAccount() {
    set({ syncing: true, accountError: null });
    try {
      await apiDeleteAccount();
      await deleteMeta(PENDING_RECOVERY_KEY);
      set({
        accountId: null,
        vaultKey: null,
        pendingRecoveryVault: null,
        needsRecoverySetup: false,
        newRecoveryCodeToShow: null,
        lastSyncedAt: 0,
        syncing: false,
      });
      useTempoStore.getState().info("Account and cloud data deleted");
    } catch (e) {
      set({
        syncing: false,
        accountError: e instanceof Error ? e.message : "Could not delete account.",
      });
    }
  },
}));

export function resetAccountStoreForTests(): void {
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
}
