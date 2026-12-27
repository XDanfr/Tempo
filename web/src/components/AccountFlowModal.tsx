import { useEffect, useState } from "react";
import { displayDate } from "../core/model";
import { useI18n } from "../i18n";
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
  const { t } = useI18n();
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
        setLocalError(e instanceof Error ? e.message : t("wy_acc_load_error"));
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
      info(t("wy_acc_copied", { label }));
    } catch {
      info(t("wy_acc_copy_failed"));
    }
  };

  // 1. One-time Recovery Code display
  if (newRecoveryCodeToShow) {
    return (
      <ModalSheet
        open={open}
        onClose={() => {
          dismissNewRecoveryCode();
          onClose();
        }}
        title={t("wy_acc_save_recovery_title")}
        subtitle={t("wy_acc_save_recovery_subtitle")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn tonal" onClick={() => void copyText(newRecoveryCodeToShow, t("wy_acc_recovery_label"))}>
              {t("wy_acc_copy_code")}
            </button>
            <button type="button" className="tempo-pill-btn" onClick={() => { dismissNewRecoveryCode(); onClose(); }}>
              {t("wy_acc_saved_it")}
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
          {t("wy_acc_recovery_server_note")}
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
        title={t("wy_acc_unlock_title")}
        subtitle={t("wy_acc_unlock_subtitle")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
              {t("wy_acc_sign_out")}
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
              {t("wy_acc_unlock")}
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
          <label className="tempo-field-label" htmlFor="rec-code">{t("wy_acc_recovery_code")}</label>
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
        title={t("wy_acc_modal_title")}
        subtitle={t("wy_acc_modal_subtitle")}
      >
        {combinedError && (
          <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {combinedError}
          </div>
        )}
        {!webAuthnReady && (
          <div style={{ padding: "10px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {t("wy_acc_webauthn_unavailable")}
          </div>
        )}
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {t("wy_acc_privacy_desc")}
        </p>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="acc-name">{t("wy_acc_display_name_label")}</label>
          <input
            id="acc-name"
            className="tempo-input"
            maxLength={40}
            placeholder={t("wy_acc_your_name_placeholder")}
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
            {syncing ? t("wy_acc_working") : t("wy_acc_create_passkey_account")}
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
            {t("wy_acc_sign_in_passkey")}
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
        title={t("wy_acc_unlock_title")}
        subtitle={t("wy_acc_unlock_phone_subtitle")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
              {t("wy_acc_sign_out")}
            </button>
            <button
              type="button"
              className="tempo-pill-btn"
              disabled={!webAuthnReady || syncing}
              onClick={async () => {
                await signIn();
              }}
            >
              {syncing ? t("wy_acc_working") : t("wy_acc_sign_in_again")}
            </button>
          </>
        }
      >
        {combinedError && (
          <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {combinedError}
          </div>
        )}
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {t("wy_acc_qr_locked_p1")}
        </p>
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {t("wy_acc_qr_locked_p2_prefix")}<strong>{t("wy_acc_qr_locked_p2_bold")}</strong>{t("wy_acc_qr_locked_p2_suffix")}
        </p>
      </ModalSheet>
    );
  }

  // 4. Signed in & unlocked → Manage Passkeys, Recovery Code, Sessions, Delete Account
  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={t("wy_acc_security_title")}
      subtitle={t("wy_acc_account_id", { id: accountId.slice(0, 8) })}
      maxWidth={580}
    >
      {combinedError && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
          {combinedError}
        </div>
      )}

      {/* Passkeys */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
        <strong style={{ fontSize: 15 }}>{t("wy_acc_passkeys_count", { count: passkeys.length })}</strong>
        <button
          type="button"
          className="tempo-choice-chip"
          disabled={!webAuthnReady || loadingManage || !vaultKey}
          onClick={async () => {
            if (!vaultKey) return;
            setLocalError(null);
            try {
              await addPasskey(accountId, vaultKey);
              info(t("wy_acc_added_passkey"));
              await refreshManageLists();
            } catch (e) {
              setLocalError(e instanceof Error ? e.message : t("wy_acc_add_passkey_error"));
            }
          }}
        >
          {t("wy_acc_add_passkey")}
        </button>
      </div>

      <div className="tempo-settings-list">
        {passkeys.map((pk) => (
          <div key={pk.id} className="tempo-settings-row" style={{ cursor: "default" }}>
            <div>
              <div style={{ fontWeight: 600 }}>{pk.label || t("wy_acc_passkey_fallback")}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                {t("wy_acc_added_date", { date: displayDate(new Date(pk.createdAt).toISOString().slice(0, 10)) })}
                {pk.hasWrappedVault ? t("wy_acc_prf_unlock") : ""}
              </div>
            </div>
            {passkeys.length > 1 && (
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={async () => {
                  try {
                    await removePasskey(pk.id);
                    info(t("wy_acc_removed_passkey"));
                    await refreshManageLists();
                  } catch (e) {
                    setLocalError(e instanceof Error ? e.message : t("wy_acc_remove_passkey_error"));
                  }
                }}
              >
                {t("wy_acc_remove")}
              </button>
            )}
          </div>
        ))}
      </div>

      {/* Recovery code */}
      {vaultKey && (
        <div className="tempo-settings-row" style={{ cursor: "default" }}>
          <div>
            <div style={{ fontWeight: 600 }}>{t("wy_acc_recovery_code")}</div>
            <div className="tempo-muted" style={{ fontSize: 12 }}>
              {t("wy_acc_recovery_desc")}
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
                setLocalError(e instanceof Error ? e.message : t("wy_acc_recovery_error"));
              }
            }}
          >
            {t("wy_acc_new_code")}
          </button>
        </div>
      )}

      {/* Sessions */}
      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginTop: 6 }}>
        <strong style={{ fontSize: 15 }}>{t("wy_acc_devices_count", { count: sessions.length })}</strong>
        {sessions.length > 1 && (
          <button
            type="button"
            className="tempo-choice-chip"
            onClick={async () => {
              try {
                await revokeOtherSessions();
                info(t("wy_acc_signed_out_others"));
                await refreshManageLists();
              } catch (e) {
                setLocalError(e instanceof Error ? e.message : t("wy_acc_revoke_sessions_error"));
              }
            }}
          >
            {t("wy_acc_sign_out_others")}
          </button>
        )}
      </div>

      <div className="tempo-settings-list">
        {sessions.map((s) => (
          <div key={s.id} className="tempo-settings-row" style={{ cursor: "default" }}>
            <div>
              <div style={{ fontWeight: 600 }}>
                {s.deviceName} {s.current ? t("wy_acc_this_device") : ""}
              </div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                {t("wy_acc_last_active", {
                  when: s.lastUsedAt ? displayDate(new Date(s.lastUsedAt).toISOString().slice(0, 10)) : t("wy_acc_recently"),
                })}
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
                    setLocalError(e instanceof Error ? e.message : t("wy_acc_revoke_session_error"));
                  }
                }}
              >
                {t("wy_acc_revoke")}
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
          {t("wy_acc_sign_out")}
        </button>

        {!confirmDelete ? (
          <button type="button" className="tempo-pill-btn danger" onClick={() => setConfirmDelete(true)}>
            {t("wy_acc_delete_account")}
          </button>
        ) : (
          <div style={{ display: "flex", gap: 8 }}>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setConfirmDelete(false)}>
              {t("action_cancel")}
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
              {t("wy_acc_confirm_delete_forever")}
            </button>
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
