import { useEffect, useState } from "react";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { TempoSwitchRow } from "../components/AccessibleControls";
import { CheckIcon } from "../components/Icons";
import { useI18n } from "../i18n";
import { ShareStore } from "../services/shareSync";
import {
  HandleProfile,
  joinGroup,
  lookupHandle,
  sendFriendRequestByHandle,
  sendFriendRequestByInvite,
} from "../services/social";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";

function readAndPreserveFragmentParam(storageKey: string, param: string, allowQueryFallback = false): string | null {
  const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const fromHash = hashParams.get(param);
  const fromQuery = allowQueryFallback ? new URLSearchParams(window.location.search).get(param) : null;
  const value = fromHash || fromQuery;
  if (value) {
    try {
      sessionStorage.setItem(storageKey, value);
    } catch {
      // ignore
    }
    return value;
  }
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

function readAndPreserveFragmentKey(storageKey: string): string | null {
  return readAndPreserveFragmentParam(storageKey, "k");
}

export function FriendInviteScreen({ inviteId, navigate }: { inviteId: string; navigate: (to: string) => void }) {
  const { t } = useI18n();
  const { info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const [key, setKey] = useState(() => readAndPreserveFragmentKey(`tempo-f-${inviteId}`));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    setKey(readAndPreserveFragmentKey(`tempo-f-${inviteId}`));
    setDone(false);
    setError(null);
  }, [inviteId]);

  const acceptInvite = async () => {
    if (!key || !vaultKey) return;
    setBusy(true);
    setError(null);
    try {
      await sendFriendRequestByInvite(inviteId, key, vaultKey);
      // The inviter's key was saved locally; sync it to other devices.
      void syncNow(true);
      sessionStorage.removeItem(`tempo-f-${inviteId}`);
      info(t("ws_dl_request_sent_toast"));
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_send_request_error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="tempo-hero-title">{t("ws_dl_friend_invite_title")}</h1>
        {!key ? (
          <p className="tempo-muted" style={{ margin: 0 }}>
            {t("ws_missing_key_prefix")}
          </p>
        ) : !accountId || !vaultKey ? (
          <>
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_sign_in_friend_invite")}
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              {t("ws_sign_in_or_create")}
            </button>
          </>
        ) : done ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>{t("ws_dl_request_sent")}</span>
            </div>
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_once_accepted")}
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              {t("action_done")}
            </button>
          </>
        ) : (
          <>
            {error && <div style={{ color: "var(--md-sys-color-error)", fontSize: 13 }}>{error}</div>}
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_send_invite_desc")}
            </p>
            <button type="button" className="tempo-pill-btn" disabled={busy} onClick={() => void acceptInvite()}>
              {busy ? t("ws_dl_sending") : t("ws_dl_send_friend_request")}
            </button>
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}

export function GroupJoinScreen({ groupId, navigate }: { groupId: string; navigate: (to: string) => void }) {
  const { t } = useI18n();
  const { collection, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const [key, setKey] = useState(() => readAndPreserveFragmentKey(`tempo-g-${groupId}`));
  const [inviteToken, setInviteToken] = useState(() => readAndPreserveFragmentParam(`tempo-gt-${groupId}`, "t", true));
  const [shareTimetable, setShareTimetable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    setKey(readAndPreserveFragmentKey(`tempo-g-${groupId}`));
    setInviteToken(readAndPreserveFragmentParam(`tempo-gt-${groupId}`, "t", true));
    setJoinedName(null);
    setError(null);
  }, [groupId]);

  const handleJoin = async () => {
    if (!key || !vaultKey) return;
    setBusy(true);
    setError(null);
    try {
      const owned = shareTimetable ? await ShareStore.allOwned() : {};
      const firstShare = shareTimetable ? Object.values(owned)[0] : null;
      await joinGroup(
        groupId,
        key,
        {
          name: collection?.profileName || t("ws_member_fallback"),
          link: firstShare ? { id: firstShare.id, key: firstShare.key } : null,
        },
        inviteToken,
      );
      sessionStorage.removeItem(`tempo-g-${groupId}`);
      sessionStorage.removeItem(`tempo-gt-${groupId}`);
      void syncNow(true);
      info(t("ws_dl_joined_group_toast"));
      setJoinedName(t("ws_dl_this_group"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_dl_join_group_error"));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="tempo-hero-title">{t("ws_dl_group_invite_title")}</h1>
        {!key ? (
          <p className="tempo-muted" style={{ margin: 0 }}>
            {t("ws_dl_group_missing_key")}
          </p>
        ) : !accountId || !vaultKey ? (
          <>
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_sign_in_group_invite")}
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              {t("ws_sign_in_or_create")}
            </button>
          </>
        ) : joinedName ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>{t("ws_dl_youve_joined", { name: joinedName })}</span>
            </div>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              {t("action_done")}
            </button>
          </>
        ) : (
          <>
            {error && <div style={{ color: "var(--md-sys-color-error)", fontSize: 13 }}>{error}</div>}
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_join_group_desc")}
            </p>
            <TempoSwitchRow checked={shareTimetable} onChange={setShareTimetable}>
              <div>
                <div style={{ fontWeight: 600 }}>{t("ws_share_my_timetable")}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{t("ws_dl_without_rooms_notes")}</div>
              </div>
            </TempoSwitchRow>
            <button type="button" className="tempo-pill-btn" disabled={busy} onClick={() => void handleJoin()}>
              {busy ? t("ws_dl_joining") : t("ws_dl_join_group")}
            </button>
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}

export function HandleScreen({ handle, navigate }: { handle: string; navigate: (to: string) => void }) {
  const { t } = useI18n();
  const { info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const [profile, setProfile] = useState<HandleProfile | null>(null);
  const [loading, setLoading] = useState(false);
  const [sent, setSent] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  useEffect(() => {
    if (!accountId || !vaultKey) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    void lookupHandle(handle)
      .then((res) => {
        if (!cancelled) setProfile(res);
      })
      .catch((e) => {
        if (!cancelled) setError(e instanceof Error ? e.message : t("ws_dl_lookup_handle_error"));
      })
      .finally(() => {
        if (!cancelled) setLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [handle, accountId, vaultKey]);

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="tempo-hero-title">@{handle}</h1>
        {!accountId || !vaultKey ? (
          <>
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_dl_sign_in_handle", { handle })}
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              {t("ws_sign_in_or_create")}
            </button>
          </>
        ) : loading ? (
          <p className="tempo-muted" style={{ margin: 0 }}>{t("ws_dl_looking_up", { handle })}</p>
        ) : error ? (
          <p style={{ color: "var(--md-sys-color-error)", margin: 0 }}>{error}</p>
        ) : !profile ? (
          <p className="tempo-muted" style={{ margin: 0 }}>{t("ws_dl_no_account_handle", { handle })}</p>
        ) : sent ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>{t("ws_dl_request_sent_to", { handle: profile.handle })}</span>
            </div>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              {t("action_done")}
            </button>
          </>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              <strong>{profile.displayName}</strong> {t("ws_dl_is_on_tempo")}
            </p>
            {profile.isSelf ? (
              <span className="tempo-muted">{t("ws_dl_own_profile_link")}</span>
            ) : profile.isFriend ? (
              <button type="button" className="tempo-pill-btn tonal" onClick={() => navigate("/friends")}>
                {t("ws_dl_already_friends_view")}
              </button>
            ) : profile.outgoingRequest ? (
              <span className="tempo-muted">{t("ws_dl_request_pending")}</span>
            ) : (
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={async () => {
                  try {
                    setError(null);
                    await sendFriendRequestByHandle(profile.handle, accountId, vaultKey);
                    void syncNow(true);
                    info(t("ws_sent_request_to", { handle: profile.handle }));
                    setSent(true);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : t("ws_send_request_error"));
                  }
                }}
              >
                {t("friends_add")}
              </button>
            )}
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}
