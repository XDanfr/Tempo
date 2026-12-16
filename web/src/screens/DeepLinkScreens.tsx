import { useEffect, useState } from "react";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { CheckIcon } from "../components/Icons";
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

function readAndPreserveFragmentKey(storageKey: string): string | null {
  const params = new URLSearchParams(window.location.hash.replace(/^#/, ""));
  const fromHash = params.get("k");
  if (fromHash) {
    try {
      sessionStorage.setItem(storageKey, fromHash);
    } catch {
      // ignore
    }
    return fromHash;
  }
  try {
    return sessionStorage.getItem(storageKey);
  } catch {
    return null;
  }
}

export function FriendInviteScreen({ inviteId, navigate }: { inviteId: string; navigate: (to: string) => void }) {
  const { info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const [key] = useState(() => readAndPreserveFragmentKey(`tempo-f-${inviteId}`));
  const [busy, setBusy] = useState(false);
  const [done, setDone] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const acceptInvite = async () => {
    if (!key || !vaultKey) return;
    setBusy(true);
    setError(null);
    try {
      await sendFriendRequestByInvite(inviteId, key, vaultKey);
      // The inviter's key was saved locally; sync it to other devices.
      void syncNow(true);
      sessionStorage.removeItem(`tempo-f-${inviteId}`);
      info("Friend request sent");
      setDone(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send friend request.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="tempo-hero-title">Friend invite</h1>
        {!key ? (
          <p className="tempo-muted" style={{ margin: 0 }}>
            This invite link is missing its key (#k=…). Ask your friend to send the complete link.
          </p>
        ) : !accountId || !vaultKey ? (
          <>
            <p className="tempo-muted" style={{ margin: 0 }}>
              Sign in with a passkey to accept this friend invite. Your invite key is preserved safely in this tab.
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              Sign in or create account
            </button>
          </>
        ) : done ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>Request sent</span>
            </div>
            <p className="tempo-muted" style={{ margin: 0 }}>
              Once accepted, you&apos;ll both appear on the Friends tab.
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              Done
            </button>
          </>
        ) : (
          <>
            {error && <div style={{ color: "var(--md-sys-color-error)", fontSize: 13 }}>{error}</div>}
            <p className="tempo-muted" style={{ margin: 0 }}>
              Send a friend request using this encrypted invite link.
            </p>
            <button type="button" className="tempo-pill-btn" disabled={busy} onClick={() => void acceptInvite()}>
              {busy ? "Sending…" : "Send friend request"}
            </button>
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}

export function GroupJoinScreen({ groupId, navigate }: { groupId: string; navigate: (to: string) => void }) {
  const { collection, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const [key] = useState(() => readAndPreserveFragmentKey(`tempo-g-${groupId}`));
  const [shareTimetable, setShareTimetable] = useState(true);
  const [busy, setBusy] = useState(false);
  const [joinedName, setJoinedName] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [accountModalOpen, setAccountModalOpen] = useState(false);

  const handleJoin = async () => {
    if (!key || !vaultKey) return;
    setBusy(true);
    setError(null);
    try {
      const owned = shareTimetable ? await ShareStore.allOwned() : {};
      const firstShare = shareTimetable ? Object.values(owned)[0] : null;
      await joinGroup(groupId, key, {
        name: collection?.profileName || "Member",
        link: firstShare ? { id: firstShare.id, key: firstShare.key } : null,
      });
      sessionStorage.removeItem(`tempo-g-${groupId}`);
      void syncNow(true);
      info("Joined group");
      setJoinedName("this group");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not join group.");
    } finally {
      setBusy(false);
    }
  };

  return (
    <div style={{ maxWidth: 560, margin: "0 auto" }}>
      <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <h1 className="tempo-hero-title">Group invite</h1>
        {!key ? (
          <p className="tempo-muted" style={{ margin: 0 }}>
            This group link is missing its encryption key (#k=…).
          </p>
        ) : !accountId || !vaultKey ? (
          <>
            <p className="tempo-muted" style={{ margin: 0 }}>
              Sign in with a passkey to join this encrypted group and see when everyone is free.
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              Sign in or create account
            </button>
          </>
        ) : joinedName ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>You&apos;ve joined {joinedName}</span>
            </div>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              Done
            </button>
          </>
        ) : (
          <>
            {error && <div style={{ color: "var(--md-sys-color-error)", fontSize: 13 }}>{error}</div>}
            <p className="tempo-muted" style={{ margin: 0 }}>
              Join this group to share free periods and encrypted meet-up pins.
            </p>
            <button type="button" className="tempo-settings-row" onClick={() => setShareTimetable((v) => !v)}>
              <div>
                <div style={{ fontWeight: 600 }}>Share my timetable</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>Without rooms or private notes</div>
              </div>
              <span className={`tempo-switch ${shareTimetable ? "is-on" : ""}`}>
                <span className="tempo-switch-thumb" />
              </span>
            </button>
            <button type="button" className="tempo-pill-btn" disabled={busy} onClick={() => void handleJoin()}>
              {busy ? "Joining…" : "Join group"}
            </button>
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}

export function HandleScreen({ handle, navigate }: { handle: string; navigate: (to: string) => void }) {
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
        if (!cancelled) setError(e instanceof Error ? e.message : "Could not look up handle.");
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
              Sign in with a passkey to add @{handle} as a friend on Tempo.
            </p>
            <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
              Sign in or create account
            </button>
          </>
        ) : loading ? (
          <p className="tempo-muted" style={{ margin: 0 }}>Looking up @{handle}…</p>
        ) : error ? (
          <p style={{ color: "var(--md-sys-color-error)", margin: 0 }}>{error}</p>
        ) : !profile ? (
          <p className="tempo-muted" style={{ margin: 0 }}>No Tempo account found for @{handle}.</p>
        ) : sent ? (
          <>
            <div style={{ display: "flex", alignItems: "center", gap: 8, color: "var(--md-sys-color-primary)", fontWeight: 700 }}>
              <CheckIcon size={18} />
              <span>Request sent to @{profile.handle}</span>
            </div>
            <button type="button" className="tempo-pill-btn" onClick={() => navigate("/friends")}>
              Done
            </button>
          </>
        ) : (
          <>
            <p style={{ margin: 0 }}>
              <strong>{profile.displayName}</strong> is on Tempo.
            </p>
            {profile.isSelf ? (
              <span className="tempo-muted">This is your own profile link.</span>
            ) : profile.isFriend ? (
              <button type="button" className="tempo-pill-btn tonal" onClick={() => navigate("/friends")}>
                Already friends · View Friends
              </button>
            ) : profile.outgoingRequest ? (
              <span className="tempo-muted">Friend request pending.</span>
            ) : (
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={async () => {
                  try {
                    setError(null);
                    await sendFriendRequestByHandle(profile.handle, accountId, vaultKey);
                    void syncNow(true);
                    info(`Sent friend request to @${profile.handle}`);
                    setSent(true);
                  } catch (e) {
                    setError(e instanceof Error ? e.message : "Could not send friend request.");
                  }
                }}
              >
                Add friend
              </button>
            )}
          </>
        )}
      </section>
      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
}
