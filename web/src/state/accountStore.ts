import { create } from "zustand";
import {
  AccountStatus,
  fetchAccountStatus,
  setShowPlusBadge as apiSetShowPlusBadge,
} from "../services/accountStatus";
import { ApiError } from "../services/api";
import {
  confirmSessionUnauthorized,
  createAccount,
  deleteAccount as apiDeleteAccount,
  publishIdentityKey,
  signInWithPasskey,
  signOutAccount,
  unlockWithRecoveryCode,
} from "../services/accounts";
import { getLastSyncedAt, syncCloudVault } from "../services/cloudSync";
import { pullFollowedShares, pushOwnedShares, ShareStore } from "../services/shareSync";
import { broadcastCrossTabEvent, ensureCrossTabChannel, onCrossTabEvent } from "../storage/crossTab";
import { deleteMeta, getMeta, readCollection, setMeta } from "../storage/db";
import { clearUserLocalData, loadAccountSessionLocally } from "../storage/keystore";
import { useTempoStore } from "./store";

const PENDING_RECOVERY_KEY = "pending-recovery-vault";
const IDENTITY_PUBLISHED_KEY = "identity-published";
const IDENTITY_PUBLISH_OK_INTERVAL_MS = 24 * 86_400_000;
const IDENTITY_PUBLISH_RETRY_INTERVAL_MS = 15 * 60_000;
const PLUS_ONBOARDING_SEEN_PREFIX = "tempo_plus_onboarding_seen_";

function hasSeenPlusOnboarding(accountId: string): boolean {
  if (typeof window === "undefined") return true;
  try {
    return window.localStorage.getItem(PLUS_ONBOARDING_SEEN_PREFIX + accountId) === "1";
  } catch {
    return true;
  }
}

function markPlusOnboardingSeen(accountId: string): void {
  if (typeof window === "undefined") return;
  try {
    window.localStorage.setItem(PLUS_ONBOARDING_SEEN_PREFIX + accountId, "1");
  } catch {
    // ignore storage errors
  }
}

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

let restorePromise: Promise<void> | null = null;
let activeSyncPromise: Promise<void> | null = null;

interface AccountStoreState {
  accountReady: boolean;
  accountId: string | null;
  vaultKey: string | null;
  accountStatus: AccountStatus | null;
  showPlusOnboarding: boolean;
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
  refreshAccountStatus: () => Promise<AccountStatus | null>;
  setShowPlusBadge: (show: boolean) => Promise<void>;
  openPlusOnboarding: () => void;
  dismissPlusOnboarding: () => void;
  dismissNewRecoveryCode: () => void;
  setNewRecoveryCodeToShow: (code: string | null) => void;
  clearAccountError: () => void;
  syncNow: (silent?: boolean) => Promise<void>;
  signOut: () => Promise<void>;
  deleteAccount: () => Promise<void>;
}

export function isPlusEntitled(status: AccountStatus | null | undefined): boolean {
  return status?.plus.active === true;
}

export const useAccountStore = create<AccountStoreState>((set, get) => ({
  accountReady: false,
  accountId: null,
  vaultKey: null,
  accountStatus: null,
  showPlusOnboarding: false,
  syncing: false,
  lastSyncedAt: 0,
  pendingRecoveryVault: null,
  needsRecoverySetup: false,
  newRecoveryCodeToShow: null,
  accountError: null,

  async refreshAccountStatus() {
    const { accountId } = get();
    if (!accountId) {
      set({ accountStatus: null });
      return null;
    }
    if (typeof navigator !== "undefined" && navigator.onLine === false) {
      return get().accountStatus;
    }
    try {
      const status = await fetchAccountStatus();
      // Ignore stale responses if the user signed out or switched accounts mid-flight.
      if (get().accountId !== accountId) return null;
      const shouldPromptOnboarding =
        status.plus.active && !hasSeenPlusOnboarding(accountId);
      set((state) => ({
        accountStatus: status,
        showPlusOnboarding: state.showPlusOnboarding || shouldPromptOnboarding,
      }));
      return status;
    } catch (e) {
      if (e instanceof ApiError && (e.status === 404 || e.status === 401)) {
        if (e.status === 404 && get().accountId === accountId) {
          // Endpoint not deployed yet — stay fail-closed without breaking UX.
          set({ accountStatus: null });
        }
      }
      return null;
    }
  },

  async setShowPlusBadge(show: boolean) {
    const res = await apiSetShowPlusBadge(show);
    const current = get().accountStatus;
    if (current) {
      set({
        accountStatus: {
          ...current,
          plus: { ...current.plus, showBadge: res.showBadge },
          badges: res.badges,
        },
      });
    } else {
      await get().refreshAccountStatus();
    }
  },

  async restore() {
    ensureCrossTabChannel();
    if (get().accountReady) return;
    if (restorePromise) return restorePromise;
    const run = (async () => {
      try {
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
        if (saved?.accountId) {
          void get().refreshAccountStatus();
        }
      } catch (e) {
        set({
          accountReady: true,
          accountError: e instanceof Error ? e.message : "Could not restore account session.",
        });
      } finally {
        restorePromise = null;
      }
    })();
    restorePromise = run;
    return run;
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
      void get().refreshAccountStatus();
      return !get().accountError;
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
      void get().refreshAccountStatus();
      return !get().accountError;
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

  openPlusOnboarding() {
    set({ showPlusOnboarding: true });
  },

  dismissPlusOnboarding() {
    const { accountId } = get();
    if (accountId) markPlusOnboardingSeen(accountId);
    set({ showPlusOnboarding: false });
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
    if (useTempoStore.getState().demoMode) return;
    if (activeSyncPromise) return activeSyncPromise;
    const { accountId, vaultKey, syncing } = get();
    // Covers register / sign-in / recovery-unlock (all funnel into syncNow)
    // plus periodic retry. Skipped entirely when the vault is locked.
    if (accountId && vaultKey) void publishIdentityThrottled(accountId, vaultKey);
    if (syncing) return;
    if (typeof navigator !== "undefined" && navigator.onLine === false) return;

    const run = (async () => {
      let didStartSync = false;
      try {
        const followed = await ShareStore.followed();
        const owned = await ShareStore.allOwned();
        const hasShares = Object.keys(followed).length > 0 || Object.keys(owned).length > 0;
        if ((!accountId || !vaultKey) && !hasShares) return;

        didStartSync = true;
        set({ syncing: true, ...(silent ? {} : { accountError: null }) });
        let currentCol = await readCollection();
        let pushFailures: { message: string }[] = [];
        if (accountId && vaultKey) {
          const res = await syncCloudVault(accountId, vaultKey);
          currentCol = res.collection;
          set({ lastSyncedAt: res.lastSyncedAt });
          const pushed = await pushOwnedShares(currentCol);
          pushFailures = pushed.failures;
        } else if (Object.keys(owned).length > 0) {
          const pushed = await pushOwnedShares(currentCol);
          pushFailures = pushed.failures;
        }

        const pulled = await pullFollowedShares(currentCol);
        if (pulled.removedNames.length > 0) {
          useTempoStore
            .getState()
            .info(`${pulled.removedNames.join(", ")} stopped sharing, so their timetable was removed`);
        }
        await useTempoStore.getState().refreshFromDb();
        if (accountId) {
          void get().refreshAccountStatus();
        }

        const shareFailures = [...pushFailures, ...pulled.failures];
        if (shareFailures.length > 0 && !silent) {
          const msg =
            shareFailures.length === 1
              ? shareFailures[0].message
              : `Some shared timetables couldn't sync (${shareFailures.length} failed): ${shareFailures[0].message}`;
          set({ accountError: msg });
        }
      } catch (e) {
        if (e instanceof ApiError && e.unauthorized) {
          const stillUnauthorized = await confirmSessionUnauthorized();
          if (stillUnauthorized) {
            await clearUserLocalData();
            await deleteMeta(PENDING_RECOVERY_KEY);
            useTempoStore.getState().resetLocalState();
            broadcastCrossTabEvent({ type: "signed-out" });
            set({
              accountId: null,
              vaultKey: null,
              accountStatus: null,
              showPlusOnboarding: false,
              pendingRecoveryVault: null,
              needsRecoverySetup: false,
              newRecoveryCodeToShow: null,
              lastSyncedAt: 0,
            });
            if (!silent) set({ accountError: "Your session expired. Sign in with your passkey again." });
          } else if (!silent) {
            set({ accountError: "Sync was interrupted by a session refresh. Try again." });
          }
        } else if (!silent) {
          set({ accountError: e instanceof Error ? e.message : "Sync failed. Try again." });
        }
      } finally {
        if (didStartSync) {
          set({ syncing: false });
        }
        activeSyncPromise = null;
      }
    })();

    activeSyncPromise = run;
    return run;
  },

  async signOut() {
    set({ syncing: true, accountError: null });
    try {
      await signOutAccount();
      await deleteMeta(PENDING_RECOVERY_KEY);
      await clearUserLocalData();
      useTempoStore.getState().resetLocalState();
      set({
        accountId: null,
        vaultKey: null,
        accountStatus: null,
        showPlusOnboarding: false,
        pendingRecoveryVault: null,
        needsRecoverySetup: false,
        newRecoveryCodeToShow: null,
        lastSyncedAt: 0,
      });
    } catch (e) {
      set({
        accountError: e instanceof Error ? e.message : "Could not sign out.",
      });
    } finally {
      set({ syncing: false });
    }
  },

  async deleteAccount() {
    set({ syncing: true, accountError: null });
    try {
      await apiDeleteAccount();
      await deleteMeta(PENDING_RECOVERY_KEY);
      await clearUserLocalData();
      useTempoStore.getState().resetLocalState();
      set({
        accountId: null,
        vaultKey: null,
        accountStatus: null,
        showPlusOnboarding: false,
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
  restorePromise = null;
  activeSyncPromise = null;
  useAccountStore.setState(useAccountStore.getInitialState(), true);
}

onCrossTabEvent((event) => {
  if (event.type === "signed-out") {
    useAccountStore.setState({
      accountId: null,
      vaultKey: null,
      accountStatus: null,
      showPlusOnboarding: false,
      pendingRecoveryVault: null,
      needsRecoverySetup: false,
      newRecoveryCodeToShow: null,
      lastSyncedAt: 0,
    });
    useTempoStore.getState().resetLocalState();
  } else if (event.type === "sync-completed") {
    const state = useAccountStore.getState();
    if (
      state.accountReady &&
      event.accountId &&
      event.accountId === state.accountId &&
      typeof event.lastSyncedAt === "number" &&
      event.lastSyncedAt > state.lastSyncedAt
    ) {
      useAccountStore.setState({ lastSyncedAt: event.lastSyncedAt });
    }
  }
});
