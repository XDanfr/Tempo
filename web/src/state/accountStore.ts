import { create } from "zustand";
import { ApiError } from "../services/api";
import {
  createAccount,
  deleteAccount as apiDeleteAccount,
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

interface AccountStoreState {
  accountReady: boolean;
  accountId: string | null;
  vaultKey: string | null;
  syncing: boolean;
  lastSyncedAt: number;
  pendingRecoveryVault: string | null;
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
      lastSyncedAt,
    });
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
        newRecoveryCodeToShow: res.recoveryCode ?? null,
        syncing: false,
      });
      if (res.vaultKey) {
        void get().syncNow(true);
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
          syncing: false,
        });
        return true;
      }
      await deleteMeta(PENDING_RECOVERY_KEY);
      set({
        accountId: res.accountId,
        vaultKey: res.vaultKey,
        pendingRecoveryVault: null,
        newRecoveryCodeToShow: res.recoveryCode ?? null,
        syncing: false,
      });
      if (res.vaultKey) {
        void get().syncNow(true);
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
      set({ vaultKey, pendingRecoveryVault: null, syncing: false });
      await get().syncNow(true);
      return true;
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
        set({ accountId: null, vaultKey: null, pendingRecoveryVault: null });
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
