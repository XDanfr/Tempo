import { useEffect, useMemo, useState } from "react";
import { activeTimetable, currentMinuteLocal, minuteLabel, todayIsoLocal } from "../core/model";
import { groupFrees, isGroupEveryoneFree, overview, Progress, sharedFrees } from "../core/schedule";
import { AccountFlowModal } from "../components/AccountFlowModal";
import {
  avatarPastelColour,
  CheckIcon,
  CloseIcon,
  FriendAvatarStack,
  GroupAddIcon,
  GroupIcon,
  InfoIcon,
  PersonAddIcon,
  PersonIcon,
  ScallopedBadge,
  SendNavIcon,
  SpinningShapeBadge,
  StarIcon,
  TrashIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { saveEncryptedProfile } from "../services/accounts";
import { dmThreadId } from "../services/chat";
import { createShareForTimetable, FollowedShare, ShareStore, updateShareOptions } from "../services/shareSync";
import {
  acceptFriendRequest,
  createFriendInvite,
  createGroup,
  deleteGroup,
  fetchFriends,
  fetchGroups,
  FriendPerson,
  FriendsSnapshot,
  FriendStore,
  getMyHandle,
  groupInviteLink,
  GroupSnapshot,
  GroupStore,
  HandleProfile,
  leaveGroup,
  lookupHandle,
  memberDisplayName,
  refreshOwnGroupEntries,
  removeFriend,
  removeGroupMember,
  sendFriendRequestByHandle,
  setMyHandle,
  syncFriendAndGroupTimetables,
} from "../services/social";
import { runKeyExchange } from "../services/keyExchange";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";

interface FriendsScreenProps {
  navigate: (to: string) => void;
  onOpenThread: (threadId: string) => void;
}

const FAVOURITES_STORAGE_KEY = "tempo-favourite-people";

function readFavourites(): string[] {
  try {
    const raw = localStorage.getItem(FAVOURITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

export function FriendsScreen({ navigate, onOpenThread }: FriendsScreenProps) {
  const { collection, refreshFromDb, remove, select, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [friendsSnap, setFriendsSnap] = useState<FriendsSnapshot>({ friends: [], incoming: [], outgoing: [] });
  const [groups, setGroups] = useState<GroupSnapshot[]>([]);
  const [followedMap, setFollowedMap] = useState<Record<string, FollowedShare>>({});
  const [myHandle, setMyHandleState] = useState<string | null>(null);
  const [sharedTableId, setSharedTableId] = useState<string | null>(null);
  const [shareRooms, setShareRooms] = useState(true);
  const [shareNotes, setShareNotes] = useState(false);
  const [favourites, setFavourites] = useState<string[]>(readFavourites);

  const [handleInput, setHandleInput] = useState("");
  const [searchHandle, setSearchHandle] = useState("");
  const [liveMatch, setLiveMatch] = useState<HandleProfile | null>(null);
  const [lookingUp, setLookingUp] = useState(false);
  const [inviteUrl, setInviteUrl] = useState<string | null>(null);
  const [selectedDetail, setSelectedDetail] = useState<
    { kind: "friend"; item: FriendPerson } | { kind: "group"; item: GroupSnapshot } | null
  >(null);
  const [confirmRemove, setConfirmRemove] = useState(false);

  const [addFriendOpen, setAddFriendOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [shareWithNewGroup, setShareWithNewGroup] = useState(true);
  const [infoSheet, setInfoSheet] = useState<"friends" | "groups" | null>(null);
  const [newGroupName, setNewGroupName] = useState("");

  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();
  const ownTables = useMemo(
    () => (collection?.timetables ?? []).filter((t) => t.timetable.person === null),
    [collection],
  );
  const importedTables = useMemo(
    () => (collection?.timetables ?? []).filter((t) => t.timetable.person !== null),
    [collection],
  );
  const activeOwn = collection ? activeTimetable(collection) : null;
  const currentSharedEntry = useMemo(
    () => (sharedTableId ? ownTables.find((t) => t.id === sharedTableId) : ownTables[0]) ?? null,
    [ownTables, sharedTableId],
  );

  // Top-bar circular Add Friend event when signed in & unlocked
  useEffect(() => {
    if (!accountId || !vaultKey) return;
    const onOpen = () => setAddFriendOpen(true);
    window.addEventListener("tempo:open-add-friend", onOpen);
    return () => window.removeEventListener("tempo:open-add-friend", onOpen);
  }, [accountId, vaultKey]);

  const refreshSocial = async (isCancelled?: () => boolean) => {
    if (!accountId || !vaultKey) return;
    setLoading(true);
    setError(null);
    try {
      let [fSnap, gList, hMe, sharedTt, followed] = await Promise.all([
        fetchFriends(vaultKey, accountId),
        fetchGroups(),
        getMyHandle(),
        FriendStore.sharedTimetable(),
        ShareStore.followed(),
      ]);
      if (isCancelled?.()) return;
      // Exchange/repair encryption keys; re-fetch if anything applied so
      // profiles and group entries decrypt with the fresh keys.
      const exchange = await runKeyExchange(accountId, vaultKey, fSnap.friends, gList);
      if (isCancelled?.()) return;
      if (exchange.appliedProfileKeys > 0 || exchange.appliedGroupKeys > 0) {
        [fSnap, gList] = await Promise.all([fetchFriends(vaultKey, accountId), fetchGroups()]);
        if (isCancelled?.()) return;
      }
      if (exchange.pinningWarnings.length > 0) {
        setError(
          "A contact's encryption key changed unexpectedly, so Tempo paused sharing keys with them. " +
            "If they reset their account, remove and re-add them to start fresh.",
        );
      }
      await refreshOwnGroupEntries(gList, accountId, collection?.profileName);
      if (isCancelled?.()) return;
      setFriendsSnap(fSnap);
      setGroups(gList);
      setFollowedMap(followed);
      setMyHandleState(hMe.handle);
      setHandleInput(hMe.handle ?? "");
      setSharedTableId(sharedTt);
      if (sharedTt) {
        const owned = await ShareStore.getOwned(sharedTt);
        if (isCancelled?.()) return;
        if (owned) {
          setShareRooms(owned.rooms);
          setShareNotes(owned.notes);
        }
      }
      const syncRes = await syncFriendAndGroupTimetables(fSnap.friends, gList, accountId);
      if (isCancelled?.()) return;
      await refreshFromDb();
      if (isCancelled?.()) return;
      if (syncRes.failures.length > 0) {
        const names = syncRes.failures.map((f) => f.personName).join(", ");
        setError(`Couldn't load shared timetable for ${names}.`);
      }
    } catch (e) {
      if (!isCancelled?.()) {
        setError(e instanceof Error ? e.message : "Couldn't load friends and groups.");
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  };

  useEffect(() => {
    let cancelled = false;
    void ShareStore.followed()
      .then((followed) => {
        if (!cancelled) setFollowedMap(followed);
      })
      .catch(() => undefined);
    if (accountId && vaultKey) {
      void refreshSocial(() => cancelled);
    }
    return () => {
      cancelled = true;
    };
  }, [accountId, vaultKey]);

  // 350ms debounced handle lookup
  useEffect(() => {
    const clean = searchHandle.trim().replace(/^@/, "");
    if (!addFriendOpen || clean.length < 3 || !accountId || !vaultKey) {
      setLiveMatch(null);
      return;
    }
    let cancelled = false;
    const timer = window.setTimeout(() => {
      setLookingUp(true);
      void lookupHandle(clean)
        .then((res) => { if (!cancelled) setLiveMatch(res); })
        .catch(() => { if (!cancelled) setLiveMatch(null); })
        .finally(() => { if (!cancelled) setLookingUp(false); });
    }, 350);
    return () => {
      cancelled = true;
      window.clearTimeout(timer);
    };
  }, [searchHandle, addFriendOpen, accountId, vaultKey]);

  const copyText = async (text: string, label: string) => {
    try {
      await navigator.clipboard.writeText(text);
      info(`Copied ${label}`);
    } catch {
      info("Copy failed.");
    }
  };

  const toggleFavourite = (idOrName: string) => {
    const next = favourites.includes(idOrName) ? favourites.filter((x) => x !== idOrName) : [...favourites, idOrName];
    setFavourites(next);
    try {
      localStorage.setItem(FAVOURITES_STORAGE_KEY, JSON.stringify(next));
    } catch {
      // ignore
    }
  };

  const friendLiveStatus = (personName: string, handle?: string | null): { text: string; isFree: boolean } => {
    const tt = collection?.timetables.find((t) => t.timetable.person === personName)?.timetable;
    if (tt) {
      const ov = overview(tt, todayIso, minute);
      if (ov.current?.kind === "free") return { text: "Free now", isFree: true };
      if (ov.current?.kind === "lesson") return { text: `In ${ov.current.subject.name}`, isFree: false };
      if (ov.current?.kind === "break") return { text: `On ${ov.current.scheduled.name}`, isFree: false };
    }
    return { text: handle ? `@${handle}` : "Connected", isFree: false };
  };

  const groupSuggestions = useMemo(() => {
    if (!accountId) return [];
    const friendIds = new Set(friendsSnap.friends.map((f) => f.accountId));
    const seen = new Set<string>();
    const out: Array<{ accountId: string; name: string }> = [];
    for (const g of groups) {
      for (const m of g.members) {
        if (m.accountId === accountId || friendIds.has(m.accountId) || seen.has(m.accountId)) continue;
        seen.add(m.accountId);
        out.push({ accountId: m.accountId, name: memberDisplayName(m) });
      }
    }
    return out;
  }, [groups, friendsSnap.friends, accountId]);

  function renderImportedSection() {
    if (importedTables.length === 0) return null;
    const totalCount = collection?.timetables.length ?? 0;
    return (
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 3, display: "flex", flexDirection: "column", gap: 10 }}>
        <div>
          <strong style={{ fontSize: 16 }}>From share links &amp; files</strong>
          <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>Added from links or files</div>
        </div>
        <div className="tempo-settings-list">
          {importedTables.map((entry) => {
            const name = entry.timetable.person || entry.timetable.name;
            const viaLink = Boolean(followedMap[entry.id]);
            const strippedTitle = entry.timetable.name.startsWith(`${name} · `)
              ? entry.timetable.name.slice(name.length + 3)
              : entry.timetable.name;
            return (
              <div
                key={entry.id}
                className="tempo-settings-row"
                style={{ padding: "12px 14px" }}
                role="button"
                tabIndex={0}
                onClick={async () => {
                  await select(entry.id);
                  navigate("/timetable");
                }}
                onKeyDown={async (e) => {
                  if (e.key === "Enter" || e.key === " ") {
                    e.preventDefault();
                    await select(entry.id);
                    navigate("/timetable");
                  }
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                  <span
                    className="tempo-avatar-circle"
                    style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                  >
                    {(name[0] ?? "?").toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{name}</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>
                      {strippedTitle} · {viaLink ? "via share link" : "from file"}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {accountId && vaultKey && (
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      aria-label={`Add ${name} as friend`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setAddFriendOpen(true);
                      }}
                    >
                      <PersonAddIcon size={17} />
                    </button>
                  )}
                  {totalCount > 1 && (
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      style={{ background: "transparent", color: "var(--md-sys-color-error)" }}
                      aria-label={`Remove ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        void remove(entry.id);
                      }}
                    >
                      <TrashIcon size={18} />
                    </button>
                  )}
                </div>
              </div>
            );
          })}
        </div>
      </section>
    );
  }

  // Signed-out OR Vault-Locked gate card (exact Android FriendsScreen parity)
  if (!accountId || !vaultKey) {
    const isLocked = Boolean(accountId && !vaultKey);
    return (
      <div style={{ maxWidth: 680, display: "flex", flexDirection: "column", gap: 14 }}>
        <section className="tempo-account-gate tempo-stagger" style={{ ["--i" as string]: 0 }}>
          <SpinningShapeBadge size={56}>
            <GroupIcon size={24} filled />
          </SpinningShapeBadge>
          <div>
            <h2 style={{ margin: "0 0 6px", fontSize: 21, fontWeight: 700 }}>
              {isLocked ? "Unlock your account" : "Meet-ups & friends need an account"}
            </h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              {isLocked
                ? "Sign in again on You to unlock friends, groups and meet-up threads."
                : "Sign in with a passkey to add friends, create groups, share frees and drop location pins."}
            </p>
          </div>
          <button
            type="button"
            className="tempo-pill-btn tempo-pressable"
            style={{
              background: "var(--md-sys-color-on-primary-container)",
              color: "var(--md-sys-color-primary-container)",
              justifyContent: "center",
              height: 44,
              padding: "0 20px",
            }}
            onClick={() => (isLocked ? navigate("/you") : setAccountModalOpen(true))}
          >
            <PersonIcon size={17} />
            <span>{isLocked ? "Open profile" : "Set up account"}</span>
          </button>
        </section>

        {renderImportedSection()}
        <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
      </div>
    );
  }

  const updateSharedFriendTimetable = async (
    ttId: string | null,
    opts: { rooms: boolean; notes: boolean } = { rooms: shareRooms, notes: shareNotes },
  ) => {
    if (!collection || !vaultKey) return;
    setError(null);
    try {
      await FriendStore.setSharedTimetable(ttId);
      setSharedTableId(ttId);

      let link = null;
      if (ttId) {
        const target = collection.timetables.find((t) => t.id === ttId);
        if (target) {
          let owned = await ShareStore.getOwned(ttId);
          if (!owned) {
            owned = await createShareForTimetable(ttId, collection.profileName, target.timetable, opts);
          } else if (owned.rooms !== opts.rooms || owned.notes !== opts.notes) {
            owned = await updateShareOptions(ttId, collection.profileName, target.timetable, owned, opts);
          }
          link = { id: owned.id, key: owned.key };
        }
      }
      const summary = activeOwn ? Progress.summary(activeOwn, todayIso, 0) : null;
      await saveEncryptedProfile(vaultKey, {
        name: collection.profileName || "Tempo user",
        level: summary?.level ?? 1,
        achievements: collection.achievements ? 1 : 0,
        link,
      });
      void syncNow(true);
      info(ttId ? "Updated shared timetable for friends" : "Stopped sharing timetable with friends");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't update shared timetable.");
    }
  };

  const handleToggleVisibilityChip = async (field: "rooms" | "notes") => {
    const nextRooms = field === "rooms" ? !shareRooms : shareRooms;
    const nextNotes = field === "notes" ? !shareNotes : shareNotes;
    setShareRooms(nextRooms);
    setShareNotes(nextNotes);
    if (sharedTableId) {
      await updateSharedFriendTimetable(sharedTableId, { rooms: nextRooms, notes: nextNotes });
    }
  };

  const handleSaveHandle = async () => {
    try {
      const res = await setMyHandle(handleInput, collection?.profileName || "Tempo user");
      setMyHandleState(res.handle);
      setHandleInput(res.handle);
      info(`Handle set to @${res.handle}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not save handle.");
    }
  };

  const handleSendToHandle = async (targetHandle: string) => {
    try {
      setError(null);
      await sendFriendRequestByHandle(targetHandle, accountId, vaultKey);
      setSearchHandle("");
      setLiveMatch(null);
      setAddFriendOpen(false);
      info(`Sent friend request to @${targetHandle}`);
      await refreshSocial();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send friend request.");
    }
  };

  const handleAddByHandle = async () => {
    if (liveMatch) {
      if (liveMatch.isSelf) {
        setError("That's your own handle.");
        return;
      }
      if (liveMatch.isFriend) {
        info(`Already friends with @${liveMatch.handle}`);
        return;
      }
      await handleSendToHandle(liveMatch.handle);
      return;
    }
    try {
      setError(null);
      const found = await lookupHandle(searchHandle);
      if (!found) {
        setError("No Tempo account found with that handle.");
        return;
      }
      if (found.isSelf) {
        setError("That's your own handle.");
        return;
      }
      if (found.isFriend) {
        info(`Already friends with @${found.handle}`);
        return;
      }
      await handleSendToHandle(found.handle);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't send friend request.");
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      let link = null;
      if (shareWithNewGroup && sharedTableId) {
        const owned = await ShareStore.getOwned(sharedTableId);
        if (owned) link = { id: owned.id, key: owned.key };
      }
      const res = await createGroup(newGroupName.slice(0, 40), {
        name: collection?.profileName || "Member",
        link,
      });
      setCreateGroupOpen(false);
      setNewGroupName("");
      await copyText(res.inviteUrl, "group invite link");
      await refreshSocial();
      void syncNow(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create group.");
    }
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14, maxWidth: 820 }}>
      {error && (
        <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>
          {error}
        </div>
      )}

      {/* Card 1: Friends see my timetable */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: 16 }}>Friends see my timetable</div>
            <div className="tempo-muted" style={{ fontSize: 13 }}>
              {currentSharedEntry ? currentSharedEntry.timetable.name : "Not shared"}
            </div>
          </div>
          <button
            type="button"
            role="switch"
            aria-checked={sharedTableId !== null}
            className={`tempo-switch ${sharedTableId !== null ? "is-on" : ""}`}
            onClick={() => {
              const targetId = sharedTableId ? null : currentSharedEntry?.id ?? null;
              void updateSharedFriendTimetable(targetId);
            }}
          >
            <span className="tempo-switch-thumb" />
          </button>
        </div>

        {/* Android hides Rooms/Notes FilterChips when sharing is turned off */}
        {sharedTableId !== null && (
          <div className="tempo-chip-row">
            <button
              type="button"
              className={`tempo-choice-chip ${shareRooms ? "is-selected" : ""}`}
              onClick={() => void handleToggleVisibilityChip("rooms")}
            >
              {shareRooms && <CheckIcon size={14} />}
              <span>Rooms</span>
            </button>
            <button
              type="button"
              className={`tempo-choice-chip ${shareNotes ? "is-selected" : ""}`}
              onClick={() => void handleToggleVisibilityChip("notes")}
            >
              {shareNotes && <CheckIcon size={14} />}
              <span>Notes</span>
            </button>
          </div>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button
            type="button"
            className="tempo-pill-btn tempo-pressable"
            style={{ justifyContent: "center", height: 42 }}
            onClick={() => setAddFriendOpen(true)}
          >
            <PersonAddIcon size={17} />
            <span>Add friend</span>
          </button>
          <button
            type="button"
            className="tempo-pill-btn tonal tempo-pressable"
            style={{ justifyContent: "center", height: 42 }}
            onClick={() => setCreateGroupOpen(true)}
          >
            <GroupAddIcon size={17} />
            <span>New group</span>
          </button>
        </div>
      </section>

      {/* Incoming Requests (secondaryContainer card with "{N} new" pill and circular Close/Check) */}
      {friendsSnap.incoming.length > 0 && (
        <section
          className="tempo-bento-card tempo-stagger"
          style={{
            ["--i" as string]: 1,
            background: "var(--md-sys-color-secondary-container)",
            color: "var(--md-sys-color-on-secondary-container)",
            border: "none",
            borderRadius: 24,
            display: "flex",
            flexDirection: "column",
            gap: 10,
          }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 16 }}>Requests</strong>
            <span
              style={{
                fontSize: 12,
                fontWeight: 700,
                padding: "3px 10px",
                borderRadius: 999,
                background: "var(--md-sys-color-primary-container)",
                color: "var(--md-sys-color-on-primary-container)",
              }}
            >
              {friendsSnap.incoming.length} new
            </span>
          </div>

          {friendsSnap.incoming.map((req) => {
            const name = req.profile?.name || req.displayName || "Someone";
            return (
              <div
                key={req.id}
                style={{
                  display: "flex",
                  alignItems: "center",
                  justifyContent: "space-between",
                  gap: 10,
                  padding: "10px 12px",
                  borderRadius: 16,
                  background: "color-mix(in srgb, var(--md-sys-color-surface-container-lowest) 65%, transparent)",
                }}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                  <span
                    className="tempo-avatar-circle"
                    style={{ width: 36, height: 36, fontSize: 14, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                  >
                    {(name[0] ?? "?").toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700 }}>{name}</div>
                    <div style={{ fontSize: 12, opacity: 0.78 }}>
                      {req.handle ? `@${req.handle} · ` : ""}Wants to be friends
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ background: "var(--md-sys-color-surface-container-high)", color: "var(--md-sys-color-on-surface)" }}
                    aria-label="Decline request"
                    onClick={async () => {
                      try {
                        setError(null);
                        await removeFriend(req.accountId, accountId);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Couldn't decline friend request.");
                      }
                    }}
                  >
                    <CloseIcon size={16} />
                  </button>
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ background: "var(--md-sys-color-primary)", color: "var(--md-sys-color-on-primary)" }}
                    aria-label="Accept request"
                    onClick={async () => {
                      try {
                        setError(null);
                        await acceptFriendRequest(req, accountId, vaultKey);
                        info("Friend added");
                        void syncNow(true);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Couldn't accept friend request.");
                      }
                    }}
                  >
                    <CheckIcon size={16} />
                  </button>
                </div>
              </div>
            );
          })}
        </section>
      )}

      {/* Card 2: Friends */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 1, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 16 }}>Friends</strong>
          <button
            type="button"
            className="tempo-icon-pill"
            style={{ width: 32, height: 32, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
            aria-label="About friends"
            onClick={() => setInfoSheet("friends")}
          >
            <InfoIcon size={18} />
          </button>
        </div>

        {friendsSnap.friends.length === 0 ? (
          <>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>No friends yet</p>
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ justifyContent: "center", width: "100%", height: 42 }}
              onClick={() => setAddFriendOpen(true)}
            >
              <PersonAddIcon size={17} />
              <span>Add friend</span>
            </button>
          </>
        ) : (
          <div className="tempo-settings-list">
            {friendsSnap.friends.map((f) => {
              const name = f.profile?.name || f.displayName || "Friend";
              const status = friendLiveStatus(name, f.handle);
              const matchedTtId = collection?.timetables.find((t) => t.timetable.person === name)?.id;
              const starred = favourites.includes(name) || (matchedTtId ? favourites.includes(matchedTtId) : false);
              return (
                <div
                  key={f.accountId}
                  className="tempo-settings-row"
                  role="button"
                  tabIndex={0}
                  onClick={() => {
                    setConfirmRemove(false);
                    setSelectedDetail({ kind: "friend", item: f });
                  }}
                  onKeyDown={(e) => {
                    if (e.key === "Enter" || e.key === " ") {
                      e.preventDefault();
                      setConfirmRemove(false);
                      setSelectedDetail({ kind: "friend", item: f });
                    }
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12, minWidth: 0 }}>
                    <span
                      className="tempo-avatar-circle"
                      style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                    >
                      {(name[0] ?? "?").toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{name}</div>
                      <div
                        style={{
                          fontSize: 12,
                          color: status.isFree ? "var(--tempo-meetup-teal, #7DD3DB)" : "var(--md-sys-color-on-surface-variant)",
                          fontWeight: status.isFree ? 700 : 500,
                        }}
                      >
                        {status.text}
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      style={{
                        background: starred ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                        color: starred ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface-variant)",
                      }}
                      aria-label={starred ? `Unstar ${name}` : `Star ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        toggleFavourite(matchedTtId ?? name);
                      }}
                    >
                      <StarIcon size={16} filled={starred} />
                    </button>
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      aria-label={`Ping ${name}`}
                      onClick={(e) => {
                        e.stopPropagation();
                        onOpenThread(dmThreadId(accountId, f.accountId));
                      }}
                    >
                      <SendNavIcon size={15} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Card 3: Groups */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 16 }}>Groups</strong>
          <button
            type="button"
            className="tempo-icon-pill"
            style={{ width: 32, height: 32, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
            aria-label="About groups"
            onClick={() => setInfoSheet("groups")}
          >
            <InfoIcon size={18} />
          </button>
        </div>

        {groups.length === 0 ? (
          <>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>No groups yet</p>
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ justifyContent: "center", width: "100%", height: 42 }}
              onClick={() => setCreateGroupOpen(true)}
            >
              <GroupAddIcon size={17} />
              <span>New group</span>
            </button>
          </>
        ) : (
          <div className="tempo-settings-list">
            {groups.map((g) => {
              const memberNamesList = g.members.map((m) => memberDisplayName(m));
              return (
                <button
                  key={g.id}
                  type="button"
                  className="tempo-settings-row"
                  onClick={() => {
                    setConfirmRemove(false);
                    setSelectedDetail({ kind: "group", item: g });
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <FriendAvatarStack names={memberNamesList.length > 0 ? memberNamesList : [g.name]} maxVisible={3} />
                    <div>
                      <div style={{ fontWeight: 700 }}>{g.name}</div>
                      <div className="tempo-muted" style={{ fontSize: 12 }}>
                        {g.members.length} members{g.isOwner ? " · Owner" : ""}
                      </div>
                    </div>
                  </div>
                  <span>→</span>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Card 4: From share links & files */}
      {renderImportedSection()}

      {/* Add Friend Bottom Drawer */}
      <ModalSheet
        open={addFriendOpen}
        onClose={() => setAddFriendOpen(false)}
        title="Add by handle"
        subtitle={myHandle ? `Your handle: @${myHandle}` : "Connect via @handle or invite link"}
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="add-handle">Find by @handle</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="add-handle"
              className="tempo-input"
              placeholder="@friend_handle"
              value={searchHandle}
              onChange={(e) => setSearchHandle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleAddByHandle(); }}
            />
            <button type="button" className="tempo-pill-btn" onClick={() => void handleAddByHandle()}>
              Add
            </button>
          </div>
        </div>

        {/* Live Match Card */}
        {lookingUp && <div className="tempo-muted" style={{ fontSize: 12 }}>Searching @{searchHandle.replace(/^@/, "")}…</div>}
        {liveMatch && (
          <div className="tempo-settings-row" style={{ cursor: "default", borderColor: "var(--md-sys-color-primary)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ScallopedBadge size={40} fill="var(--md-sys-color-tertiary-container)" color="var(--md-sys-color-on-tertiary-container)">
                {(liveMatch.displayName[0] ?? "?").toUpperCase()}
              </ScallopedBadge>
              <div>
                <div style={{ fontWeight: 700 }}>{liveMatch.displayName}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>@{liveMatch.handle}</div>
              </div>
            </div>
            {liveMatch.isSelf ? (
              <span className="tempo-muted" style={{ fontSize: 12 }}>You</span>
            ) : liveMatch.isFriend ? (
              <span className="tempo-choice-chip is-selected">Friends</span>
            ) : liveMatch.outgoingRequest ? (
              <span className="tempo-choice-chip">Requested</span>
            ) : (
              <button type="button" className="tempo-pill-btn" onClick={() => void handleSendToHandle(liveMatch.handle)}>
                Add friend
              </button>
            )}
          </div>
        )}

        {/* Group member suggestions */}
        {groupSuggestions.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <strong style={{ fontSize: 13 }}>In your groups</strong>
            {groupSuggestions.slice(0, 4).map((s) => (
              <div key={s.accountId} className="tempo-settings-row" style={{ cursor: "default", padding: "8px 12px" }}>
                <span>{s.name}</span>
                <button
                  type="button"
                  className="tempo-choice-chip"
                  onClick={async () => {
                    try {
                      setError(null);
                      const url = await createFriendInvite(vaultKey);
                      await copyText(url, `invite link for ${s.name}`);
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Couldn't create invite link.");
                    }
                  }}
                >
                  Invite
                </button>
              </div>
            ))}
          </div>
        )}

        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <button
            type="button"
            className="tempo-pill-btn outlined"
            onClick={async () => {
              try {
                setError(null);
                const url = await createFriendInvite(vaultKey);
                setInviteUrl(url);
                await copyText(url, "friend invite link");
              } catch (e) {
                setError(e instanceof Error ? e.message : "Couldn't create invite link.");
              }
            }}
          >
            Share invite link instead
          </button>
          <button type="button" className="tempo-pill-btn tonal" disabled={loading} onClick={() => void refreshSocial()}>
            {loading ? "Refreshing…" : "Refresh"}
          </button>
        </div>
        {inviteUrl && (
          <div className="tempo-muted" style={{ fontSize: 12, wordBreak: "break-all" }}>{inviteUrl}</div>
        )}

        <div className="tempo-field" style={{ borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 12 }}>
          <label className="tempo-field-label" htmlFor="my-handle">
            Claim your @handle {myHandle ? `(@${myHandle})` : "(optional)"}
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="my-handle"
              className="tempo-input"
              placeholder="your_handle"
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
            />
            <button type="button" className="tempo-pill-btn tonal" onClick={() => void handleSaveHandle()}>
              Save
            </button>
          </div>
          {myHandle && (
            <button
              type="button"
              className="tempo-choice-chip"
              style={{ alignSelf: "flex-start" }}
              onClick={() => void copyText(`https://tempo.xdan.cc/@${myHandle}`, "profile link")}
            >
              Copy tempo.xdan.cc/@{myHandle}
            </button>
          )}
        </div>
      </ModalSheet>

      {/* New Group Bottom Drawer */}
      <ModalSheet
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title="New group"
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setCreateGroupOpen(false)}>Cancel</button>
            <button type="button" className="tempo-pill-btn" disabled={!newGroupName.trim()} onClick={() => void handleCreateGroup()}>
              Create &amp; copy invite
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="grp-name">Group name</label>
          <input id="grp-name" maxLength={40} className="tempo-input" placeholder="e.g. Study group" value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} />
        </div>
        {currentSharedEntry && (
          <button type="button" className="tempo-settings-row" onClick={() => setShareWithNewGroup((v) => !v)}>
            <div>
              <div style={{ fontWeight: 600 }}>Share my timetable</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                {currentSharedEntry.timetable.name} · without rooms or notes
              </div>
            </div>
            <span className={`tempo-switch ${shareWithNewGroup ? "is-on" : ""}`}>
              <span className="tempo-switch-thumb" />
            </span>
          </button>
        )}
      </ModalSheet>

      {/* Friend / Group Detail Bottom Drawer */}
      <ModalSheet
        open={selectedDetail !== null}
        onClose={() => { setSelectedDetail(null); setConfirmRemove(false); }}
        title={
          selectedDetail?.kind === "friend"
            ? selectedDetail.item.profile?.name || selectedDetail.item.displayName || "Friend"
            : selectedDetail?.item.name || "Group"
        }
        subtitle={
          selectedDetail?.kind === "friend"
            ? (selectedDetail.item.handle ? `@${selectedDetail.item.handle}` : "Friends")
            : selectedDetail
              ? `${selectedDetail.item.members.length} members`
              : undefined
        }
      >
        {selectedDetail?.kind === "friend" ? (() => {
          const f = selectedDetail.item;
          const name = f.profile?.name || f.displayName || "Friend";
          const friendEntry = collection?.timetables.find((t) => t.timetable.person === name);
          const friendTt = friendEntry?.timetable;
          const frees = activeOwn && friendTt ? sharedFrees(activeOwn, [{ name, timetable: friendTt }], todayIso) : [];
          const mutualGroups = groups.filter((g) => g.members.some((m) => m.accountId === f.accountId));

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {f.profile && (
                <div style={{ padding: "12px 14px", borderRadius: 18, background: "var(--md-sys-color-tertiary-container)", color: "var(--md-sys-color-on-tertiary-container)" }}>
                  <strong>Level {f.profile.level}</strong> · {f.profile.achievements} of 16 achievements
                </div>
              )}

              <div>
                <strong style={{ fontSize: 14 }}>Shared free windows today</strong>
                {frees.length === 0 ? (
                  <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
                    {friendTt ? "No overlapping free periods today." : "This friend hasn't shared a timetable yet."}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {frees.map((sf) => (
                      <div key={`${sf.time.start}-${sf.time.end}`} style={{ fontSize: 14 }}>
                        {minuteLabel(sf.time.start)}–{minuteLabel(sf.time.end)}
                      </div>
                    ))}
                  </div>
                )}
              </div>

              {mutualGroups.length > 0 && (
                <div>
                  <strong style={{ fontSize: 14 }}>Mutual groups</strong>
                  <div className="tempo-chip-row" style={{ marginTop: 6 }}>
                    {mutualGroups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className="tempo-choice-chip"
                        onClick={() => {
                          setSelectedDetail(null);
                          onOpenThread(g.id);
                        }}
                      >
                        {g.name}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button
                  type="button"
                  className="tempo-pill-btn"
                  onClick={() => {
                    setSelectedDetail(null);
                    onOpenThread(dmThreadId(accountId, f.accountId));
                  }}
                >
                  Message
                </button>
                {friendEntry && (
                  <button
                    type="button"
                    className="tempo-pill-btn tonal"
                    onClick={async () => {
                      await select(friendEntry.id);
                      setSelectedDetail(null);
                      navigate("/timetable");
                    }}
                  >
                    View timetable
                  </button>
                )}
                {!confirmRemove ? (
                  <button type="button" className="tempo-pill-btn outlined" style={{ color: "var(--md-sys-color-error)" }} onClick={() => setConfirmRemove(true)}>
                    Remove friend
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tempo-pill-btn danger"
                    onClick={async () => {
                      try {
                        setError(null);
                        await removeFriend(f.accountId, accountId);
                        setSelectedDetail(null);
                        setConfirmRemove(false);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : "Couldn't remove friend.");
                      }
                    }}
                  >
                    Confirm remove
                  </button>
                )}
              </div>
            </div>
          );
        })() : selectedDetail?.kind === "group" ? (() => {
          const g = selectedDetail.item;
          const memberTimetables = g.members
            .filter((m) => m.accountId !== accountId && m.entry?.link)
            .map((m) => {
              const label = memberDisplayName(m);
              const found = collection?.timetables.find((t) => t.timetable.person === label)?.timetable;
              return found ? { name: label, timetable: found } : null;
            })
            .filter((x): x is { name: string; timetable: NonNullable<typeof activeOwn> } => x !== null);
          const gFrees = activeOwn ? groupFrees(activeOwn, memberTimetables, todayIso) : [];

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <strong style={{ fontSize: 14 }}>Shared free windows today</strong>
                {gFrees.length === 0 ? (
                  <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
                    No group free overlaps today.
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {gFrees.map((gf) => (
                      <div key={`${gf.time.start}-${gf.time.end}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                        <span>
                          {isGroupEveryoneFree(gf)
                            ? "Everyone free"
                            : `${gf.freePeople.length} of ${gf.totalMembers} free (${gf.freePeople.join(", ")})`}
                        </span>
                        <span className="tempo-muted">{minuteLabel(gf.time.start)}–{minuteLabel(gf.time.end)}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>

              <div className="tempo-settings-list">
                {g.members.map((m) => {
                  const mName = memberDisplayName(m);
                  const status = friendLiveStatus(mName);
                  return (
                    <div key={m.accountId} className="tempo-settings-row" style={{ cursor: "default", padding: "10px 12px" }}>
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {mName} {m.accountId === accountId ? (g.isOwner ? "(You · Owner)" : "(You)") : ""}
                        </div>
                        <div className="tempo-muted" style={{ fontSize: 12 }}>{status.text}</div>
                      </div>
                      {g.isOwner && m.accountId !== accountId && (
                        <button
                          type="button"
                          className="tempo-choice-chip"
                          onClick={async () => {
                            try {
                              setError(null);
                              await removeGroupMember(g.id, m.accountId);
                              await refreshSocial();
                            } catch (e) {
                              setError(e instanceof Error ? e.message : "Couldn't remove member.");
                            }
                          }}
                        >
                          Remove
                        </button>
                      )}
                    </div>
                  );
                })}
              </div>

              <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                <button
                  type="button"
                  className="tempo-pill-btn"
                  onClick={() => {
                    setSelectedDetail(null);
                    onOpenThread(g.id);
                  }}
                >
                  Open thread
                </button>
                <button
                  type="button"
                  className="tempo-pill-btn tonal"
                  onClick={async () => {
                    try {
                      setError(null);
                      const key = await GroupStore.keyFor(g.id);
                      if (key) await copyText(groupInviteLink(g.id, key), "group invite link");
                    } catch (e) {
                      setError(e instanceof Error ? e.message : "Couldn't copy group invite.");
                    }
                  }}
                >
                  Copy invite
                </button>
                {!confirmRemove ? (
                  <button type="button" className="tempo-pill-btn outlined" style={{ color: "var(--md-sys-color-error)" }} onClick={() => setConfirmRemove(true)}>
                    {g.isOwner ? "Delete group" : "Leave group"}
                  </button>
                ) : (
                  <button
                    type="button"
                    className="tempo-pill-btn danger"
                    onClick={async () => {
                      try {
                        setError(null);
                        if (g.isOwner) await deleteGroup(g.id);
                        else await leaveGroup(g.id);
                        setSelectedDetail(null);
                        setConfirmRemove(false);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : g.isOwner ? "Couldn't delete group." : "Couldn't leave group.");
                      }
                    }}
                  >
                    Confirm {g.isOwner ? "delete" : "leave"}
                  </button>
                )}
              </div>
            </div>
          );
        })() : null}
      </ModalSheet>

      {/* Info Drawer matching Android FriendsScreen copy */}
      <ModalSheet
        open={infoSheet !== null}
        onClose={() => setInfoSheet(null)}
        title={infoSheet === "friends" ? "Friends" : "Groups"}
      >
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {infoSheet === "friends"
            ? "Invite friends with a link to see each other's level, shared frees, messages and meet-up spots."
            : "Create a group and share its invite link to track when everyone or most of you are free together."}
        </p>
      </ModalSheet>
    </div>
  );
}
