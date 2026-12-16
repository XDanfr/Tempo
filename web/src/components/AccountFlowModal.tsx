import { useEffect, useState } from "react";
import { displayDate } from "../core/model";
import {
  addPasskey,
  isWebAuthnSupported,
  listPasskeys,
  listSessions,
  PasskeyInfo,
  regenerateRecoveryCode,
  removePasskey,
  revokeOtherSessions,
  revokeSession,
  SessionInfo,
} from "../services/accounts";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { ModalSheet } from "./ModalSheet";

interface AccountFlowModalProps {
  open: boolean;
  onClose: () => void;
}

export function AccountFlowModal({ open, onClose }: AccountFlowModalProps) {
  const { collection, info } = useTempoStore();
  const {
    accountId,
    vaultKey,
    syncing,
    pendingRecoveryVault,
    needsRecoverySetup,
    newRecoveryCodeToShow,
    accountError,
    registerPasskey,
    signIn,
    unlockWithCode,
    dismissNewRecoveryCode,
    setNewRecoveryCodeToShow,
    clearAccountError,
    signOut,
    deleteAccount,
  } = useAccountStore();

  const [displayName, setDisplayName] = useState(collection?.profileName ?? "");
  const [codeInput, setCodeInput] = useState("");
  const [passkeys, setPasskeys] = useState<PasskeyInfo[]>([]);
  const [sessions, setSessions] = useState<SessionInfo[]>([]);
  const [loadingManage, setLoadingManage] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);

  const webAuthnReady = isWebAuthnSupported();

  const refreshManageLists = async (isCancelled?: () => boolean) => {
    if (!accountId || !vaultKey) return;
    setLoadingManage(true);
    setLocalError(null);
    try {
      const [pkState, sessList] = await Promise.all([listPasskeys(), listSessions()]);
      if (isCancelled?.()) return;
      setPasskeys(pkState.passkeys);
      setSessions(sessList);
    } catch (e) {
      if (!isCancelled?.()) {
        setLocalError(e instanceof Error ? e.message : "Couldn't load passkeys and sessions.");
      }
    } finally {
      if (!isCancelled?.()) setLoadingManage(false);
    }
  };

  useEffect(() => {
    if (!open) {
      setConfirmDelete(false);
      setLocalError(null);
      clearAccountError();
      return;
    }
    let cancelled = false;
    setDisplayName(collection?.profileName ?? "");
    if (accountId && vaultKey) {
      void refreshManageLists(() => cancelled);
    }
    return () => {
      cancelled = true;
    };
  }, [open, accountId, vaultKey]);

  const combinedError = localError || accountError;

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      info(`Copied ${label}`);
    } catch {
      info("Copy failed — select and copy manually.");
    }
  };

  // 1. One-time Recovery Code display
  if (newRecoveryCodeToShow) {
    return (
      <ModalSheet
        open={open}
        onClose={dismissNewRecoveryCode}
        title="Save your recovery code"
        subtitle="This code protects your cloud vault. You'll need it to sign in on devices where your passkey can't unlock it by itself."
        footer={
          <>
            <button type="button" className="tempo-pill-btn tonal" onClick={() => void copyText(newRecoveryCodeToShow, "recovery code")}>
              Copy code
            </button>
            <button type="button" className="tempo-pill-btn" onClick={() => { dismissNewRecoveryCode(); onClose(); }}>
              I&apos;ve saved it
            </button>
          </>
        }
      >
        <div
          style={{
            padding: "16px",
            borderRadius: 16,
            background: "var(--md-sys-color-surface-container-highest)",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: 18,
            fontWeight: 700,
            letterSpacing: "0.06em",
            textAlign: "center",
            userSelect: "all",
          }}
        >
          {newRecoveryCodeToShow}
        </div>
        <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>
          Tempo&apos;s servers never store this code. You&apos;ll need it if you sign in on another device without PRF.
        </p>
      </ModalSheet>
    );
  }

  // 2. Signed in, vault locked → prompt for recovery code
  if (accountId && !vaultKey && pendingRecoveryVault) {
    return (
      <ModalSheet
        open={open}
        onClose={onClose}
        title="Unlock your cloud vault"
        subtitle="Enter the 20-character recovery code for this account"
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
              Sign out
            </button>
            <button
              type="button"
              className="tempo-pill-btn"
              disabled={syncing || codeInput.trim().length < 16}
              onClick={async () => {
                const ok = await unlockWithCode(codeInput);
                if (ok) {
                  setCodeInput("");
                  onClose();
                }
              }}
            >
              Unlock
            </button>
          </>
        }
      >
        {combinedError && (
          <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {combinedError}
          </div>
        )}
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="rec-code">Recovery code</label>
          <input
            id="rec-code"
            className="tempo-input"
            placeholder="XXXXX-XXXXX-XXXXX-XXXXX"
            value={codeInput}
            onChange={(e) => setCodeInput(e.target.value.toUpperCase())}
            style={{ fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace" }}
          />
        </div>
      </ModalSheet>
    );
  }

  // 3. Signed out → Sign Up / Sign In
  if (!accountId) {
    return (
      <ModalSheet
        open={open}
        onClose={onClose}
        title="Tempo Account"
        subtitle="Optional passkey sync & end-to-end encrypted backup"
      >
        {combinedError && (
          <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {combinedError}
          </div>
        )}
        {!webAuthnReady && (
          <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            WebAuthn passkeys are not available in this browser context.
          </div>
        )}
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          Your timetables, share tokens, and friend keys are encrypted on your device before reaching Tempo&apos;s EU servers. No passwords or email required.
        </p>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="acc-name">Display name (for your passkey)</label>
          <input
            id="acc-name"
            className="tempo-input"
            maxLength={40}
            placeholder="Your name…"
            value={displayName}
            onChange={(e) => setDisplayName(e.target.value)}
          />
        </div>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 10 }}>
          <button
            type="button"
            className="tempo-pill-btn"
            disabled={!webAuthnReady || syncing}
            onClick={async () => {
              const ok = await registerPasskey(displayName);
              const st = useAccountStore.getState();
              if (ok && !st.newRecoveryCodeToShow && !st.accountError) onClose();
            }}
          >
            {syncing ? "Working…" : "Create passkey account"}
          </button>
          <button
            type="button"
            className="tempo-pill-btn tonal"
            disabled={!webAuthnReady || syncing}
            onClick={async () => {
              const ok = await signIn();
              const st = useAccountStore.getState();
              if (ok && st.vaultKey && !st.newRecoveryCodeToShow && !st.accountError) onClose();
            }}
          >
            Sign in with passkey
          </button>
        </div>
      </ModalSheet>
    );
  }

  // 3b. Signed in, vault exists but can't be unlocked from this sign-in and
  // no recovery code exists yet (e.g. QR passkey sign-in returns no PRF).
  if (accountId && !vaultKey && needsRecoverySetup) {
    return (
      <ModalSheet
        open={open}
        onClose={onClose}
        title="Unlock your cloud vault"
        subtitle="One more step on your phone"
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
              Sign out
            </button>
            <button
              type="button"
              className="tempo-pill-btn"
              disabled={!webAuthnReady || syncing}
              onClick={async () => {
                await signIn();
              }}
            >
              {syncing ? "Working…" : "Sign in again"}
            </button>
          </>
        }
      >
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          Your timetable is locked with your passkey, but this sign-in couldn&apos;t unlock it —
          signing in by scanning a QR code doesn&apos;t pass the encryption secret across, and this
          account doesn&apos;t have a recovery code yet.
        </p>
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          Open Tempo on your phone, go to <strong>Profile → account &amp; security</strong>, create a
          recovery code, then sign in here again and enter it. Your timetable itself is safe — nothing
          has been changed or overwritten.
        </p>
      </ModalSheet>
    );
  }

  // 4. Signed in & unlocked → Manage Passkeys, Recovery Code, Sessions, Delete Account
  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title="Account & security"
      subtitle={`Account ID: ${accountId.slice(0, 8)}…`}
      maxWidth={580}
    >
      {combinedError && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
          {combinedError}
        </div>
      )}

      {/* Passkeys */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ fontSize: 15 }}>Passkeys ({passkeys.length})</strong>
        <button
          type="button"
          className="tempo-choice-chip"
          disabled={!webAuthnReady || loadingManage || !vaultKey}
          onClick={async () => {
            if (!vaultKey) return;
            setLocalError(null);
            try {
              await addPasskey(accountId, vaultKey);
              info("Added passkey");
              await refreshManageLists();
            } catch (e) {
              setLocalError(e instanceof Error ? e.message : "Could not add passkey.");
            }
          }}
        >
          + Add passkey
        </button>
      </div>

      <div className="tempo-settings-list">
        {passkeys.map((pk) => (
          <div key={pk.id} className="tempo-settings-row" style={{ cursor: "default" }}>
            <div>
              <div style={{ fontWeight: 600 }}>{pk.label || "Passkey"}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                Added {displayDate(new Date(pk.createdAt).toISOString().slice(0, 10))}
                {pk.hasWrappedVault ? " · PRF vault unlock" : ""}
              </div>
            </div>
            {passkeys.length > 1 && (
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={async () => {
                  try {
                    await removePasskey(pk.id);
                    info("Removed passkey");
                    await refreshManageLists();
                  } catch (e) {
                    setLocalError(e instanceof Error ? e.message : "Could not remove passkey.");
                  }
                }}
              >
                Remove
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Recovery code */}
      {vaultKey && (
        <div className="tempo-settings-row" style={{ cursor: "default" }}>
          <div>
            <div style={{ fontWeight: 600 }}>Recovery code</div>
            <div className="tempo-muted" style={{ fontSize: 12 }}>
              Generates a new 20-character backup code for unlocking without PRF
            </div>
          </div>
          <button
            type="button"
            className="tempo-choice-chip"
            onClick={async () => {
              try {
                const code = await regenerateRecoveryCode(accountId, vaultKey);
                setNewRecoveryCodeToShow(code);
              } catch (e) {
                setLocalError(e instanceof Error ? e.message : "Could not generate recovery code.");
              }
            }}
          >
            New code
          </button>
        </div>
      )}

      {/* Sessions */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
        <strong style={{ fontSize: 15 }}>Signed-in devices ({sessions.length})</strong>
        {sessions.length > 1 && (
          <button
            type="button"
            className="tempo-choice-chip"
            onClick={async () => {
              try {
                await revokeOtherSessions();
                info("Signed out other devices");
                await refreshManageLists();
              } catch (e) {
                setLocalError(e instanceof Error ? e.message : "Could not revoke sessions.");
              }
            }}
          >
            Sign out others
          </button>
        )}
      </div>

      <div className="tempo-settings-list">
        {sessions.map((s) => (
          <div key={s.id} className="tempo-settings-row" style={{ cursor: "default" }}>
            <div>
              <div style={{ fontWeight: 600 }}>
                {s.deviceName} {s.current ? "· This device" : ""}
              </div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                Last active {s.lastUsedAt ? displayDate(new Date(s.lastUsedAt).toISOString().slice(0, 10)) : "recently"}
              </div>
            </div>
            {!s.current && (
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={async () => {
                  try {
                    await revokeSession(s.id);
                    await refreshManageLists();
                  } catch (e) {
                    setLocalError(e instanceof Error ? e.message : "Could not revoke session.");
                  }
                }}
              >
                Revoke
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Sign Out / Delete Account */}
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, paddingTop: 8 }}>
        <button
          type="button"
          className="tempo-pill-btn outlined"
          onClick={async () => {
            await signOut();
            onClose();
          }}
        >
          Sign out
        </button>

        {!confirmDelete ? (
          <button type="button" className="tempo-pill-btn danger" onClick={() => setConfirmDelete(true)}>
            Delete account
          </button>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setConfirmDelete(false)}>
              Cancel
            </button>
            <button
              type="button"
              className="tempo-pill-btn danger"
              disabled={syncing}
              onClick={async () => {
                await deleteAccount();
                onClose();
              }}
            >
              Confirm delete forever
            </button>
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
