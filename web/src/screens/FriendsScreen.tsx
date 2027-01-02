import { useEffect, useId, useMemo, useState } from "react";
import { evaluateAchievements } from "../core/achievements";
import { collectionOwnAppearance, currentMinuteLocal, minuteLabel, ownTimetable, selectedPreset, todayIsoLocal } from "../core/model";
import { groupFrees, isGroupEveryoneFree, overview, Progress, sharedFrees } from "../core/schedule";
import { resolveDarkMode } from "../design/theme";
import { renderHandleStoryCard } from "../export/socialCards";
import { ShareCardModal } from "../components/ShareCardModal";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { TempoSwitch, TempoSwitchRow, ToggleChip, ToggleChipGroup } from "../components/AccessibleControls";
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
  ShareIcon,
  SpinningShapeBadge,
  StarIcon,
  TrashIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { QrCodeSvg } from "../components/QrCodeSvg";
import { PlusNameBadge, TempoBadges } from "../components/TempoBadges";
import { plusPlugin } from "../plus";
import { useI18n } from "../i18n";
import { saveEncryptedProfile } from "../services/accounts";
import { dmThreadId } from "../services/chat";
import { createShareForTimetable, FollowedShare, ShareStore, updateShareOptions } from "../services/shareSync";
import {
  acceptFriendRequest,
  BlockedStore,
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
import { buildDemoSocialBundle } from "../demo/demoMode";

interface FriendsScreenProps {
  navigate: (to: string) => void;
  onOpenThread?: (threadId: string) => void;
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
  const { t } = useI18n();
  const openThread = (threadId: string) => {
    if (onOpenThread) {
      onOpenThread(threadId);
    } else {
      navigate(`/meetups/${encodeURIComponent(threadId)}`);
    }
  };
  const shareTimetableLabelId = useId();
  const { collection, demoMode, demoVariant, refreshFromDb, remove, select, info } = useTempoStore();
  const { accountId: storeAccountId, vaultKey: storeVaultKey, accountStatus, syncNow } = useAccountStore();
  const isBanned = accountStatus?.ban?.active === true;
  const demoSocial = useMemo(
    () => (demoMode ? buildDemoSocialBundle(demoVariant ?? "university") : null),
    [demoMode, demoVariant],
  );
  const accountId = demoSocial ? demoSocial.accountId : storeAccountId;
  const vaultKey = demoSocial ? "demo-vault-key" : storeVaultKey;

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [plusModalOpen, setPlusModalOpen] = useState(false);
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
  const [confirmBlock, setConfirmBlock] = useState(false);
  const [blockedIds, setBlockedIds] = useState<string[]>([]);
  const [mutedIds, setMutedIds] = useState<string[]>([]);

  useEffect(() => {
    let cancelled = false;
    void BlockedStore.list().then((lists) => {
      if (!cancelled) {
        setBlockedIds(lists.blocked);
        setMutedIds(lists.muted);
      }
    });
    return () => { cancelled = true; };
  }, []);

  const [addFriendOpen, setAddFriendOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [shareCard, setShareCard] = useState<{ title: string; filenameBase: string; renderCanvas: () => HTMLCanvasElement } | null>(null);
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
  const activeOwn = collection ? ownTimetable(collection) : null;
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
        setError(t("ws_key_change_warning"));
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
        setError(t("ws_friends_load_tt_error", { names }));
      }
    } catch (e) {
      if (!isCancelled?.()) {
        setError(e instanceof Error ? e.message : t("ws_friends_load_error"));
      }
    } finally {
      if (!isCancelled?.()) setLoading(false);
    }
  };

  useEffect(() => {
    if (demoSocial) {
      setFriendsSnap(demoSocial.friends);
      setGroups(demoSocial.groups);
      setMyHandleState(demoSocial.handle);
      setHandleInput(demoSocial.handle);
      setSharedTableId(collection?.activeId ?? null);
      return;
    }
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
  }, [demoSocial, collection?.activeId, accountId, vaultKey]);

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
      info(t("ws_copied_label", { label }));
    } catch {
      info(t("ws_copy_failed"));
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
      if (ov.current?.kind === "free") return { text: t("ws_friends_free_now"), isFree: true };
      if (ov.current?.kind === "lesson") return { text: t("ws_friends_in_subject", { subject: ov.current.subject.name }), isFree: false };
      if (ov.current?.kind === "break") return { text: t("ws_friends_on_break", { name: ov.current.scheduled.name }), isFree: false };
    }
    return { text: handle ? `@${handle}` : t("ws_friends_connected"), isFree: false };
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
          <strong style={{ fontSize: 16 }}>{t("ws_friends_imported_title")}</strong>
          <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{t("ws_friends_imported_subtitle")}</div>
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
                style={{ cursor: "default", padding: "12px 14px" }}
              >
                <button
                  type="button"
                  style={{
                    border: "none",
                    background: "transparent",
                    color: "inherit",
                    font: "inherit",
                    textAlign: "left",
                    cursor: "pointer",
                    padding: 0,
                    flex: 1,
                    display: "flex",
                    alignItems: "center",
                    gap: 12,
                    minWidth: 0,
                  }}
                  onClick={async () => {
                    await select(entry.id);
                    navigate("/timetable");
                  }}
                >
                  <span
                    className="tempo-avatar-circle"
                    style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                  >
                    {(name[0] ?? "?").toUpperCase()}
                  </span>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{name}</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>
                      {strippedTitle} · {viaLink ? t("ws_friends_via_link") : t("ws_friends_from_file")}
                    </div>
                  </div>
                </button>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {accountId && vaultKey && (
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      aria-label={t("ws_friends_add_as_friend_aria", { name })}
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
                      aria-label={t("ws_remove_item_aria", { name })}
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
      <div className="tempo-narrow-centered">
        <section className="tempo-account-gate tempo-stagger" style={{ ["--i" as string]: 0 }}>
          <SpinningShapeBadge size={56}>
            <GroupIcon size={24} filled />
          </SpinningShapeBadge>
          <div>
            <h2 style={{ margin: "0 0 6px", fontSize: 21, fontWeight: 700 }}>
              {isLocked ? t("ws_gate_unlock_title") : t("ws_gate_need_account_title")}
            </h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              {isLocked
                ? t("ws_gate_unlock_desc")
                : t("ws_friends_gate_desc")}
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
            <span>{isLocked ? t("ws_gate_open_profile") : t("ws_gate_setup_account")}</span>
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
      const people = collection.timetables
        .filter((item) => item.timetable.onboarded && item.timetable.person !== null)
        .map((item) => ({ name: item.timetable.person!, timetable: item.timetable }));
      const ach = activeOwn ? evaluateAchievements(collection, activeOwn, todayIso, people, Boolean(link)) : null;
      const summary = activeOwn ? Progress.summary(activeOwn, todayIso, ach?.bonusXp ?? 0) : null;
      await saveEncryptedProfile(vaultKey, {
        name: collection.profileName || t("ws_friends_default_user"),
        level: summary?.level ?? 1,
        achievements: ach ? ach.items.filter((a) => a.unlocked).length : 0,
        link,
      });
      void syncNow(true);
      info(ttId ? t("ws_friends_updated_shared") : t("ws_friends_stopped_sharing"));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_friends_update_shared_error"));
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
      const res = await setMyHandle(handleInput, collection?.profileName || t("ws_friends_default_user"));
      setMyHandleState(res.handle);
      setHandleInput(res.handle);
      info(t("ws_friends_handle_set", { handle: res.handle }));
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_friends_handle_save_error"));
    }
  };

  const handleSendToHandle = async (targetHandle: string) => {
    try {
      setError(null);
      await sendFriendRequestByHandle(targetHandle, accountId, vaultKey);
      setSearchHandle("");
      setLiveMatch(null);
      setAddFriendOpen(false);
      info(t("ws_sent_request_to", { handle: targetHandle }));
      await refreshSocial();
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_send_request_error_short"));
    }
  };

  const handleAddByHandle = async () => {
    if (liveMatch) {
      if (liveMatch.isSelf) {
        setError(t("ws_friends_own_handle_error"));
        return;
      }
      if (liveMatch.isFriend) {
        info(t("ws_friends_already_friends_toast", { handle: liveMatch.handle }));
        return;
      }
      await handleSendToHandle(liveMatch.handle);
      return;
    }
    try {
      setError(null);
      const found = await lookupHandle(searchHandle);
      if (!found) {
        setError(t("ws_friends_no_account_handle"));
        return;
      }
      if (found.isSelf) {
        setError(t("ws_friends_own_handle_error"));
        return;
      }
      if (found.isFriend) {
        info(t("ws_friends_already_friends_toast", { handle: found.handle }));
        return;
      }
      await handleSendToHandle(found.handle);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_send_request_error_short"));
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
        name: collection?.profileName || t("ws_member_fallback"),
        link,
      });
      setCreateGroupOpen(false);
      setNewGroupName("");
      await copyText(res.inviteUrl, t("ws_invite_link_group"));
      await refreshSocial();
      void syncNow(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_group_create_error"));
    }
  };

  return (
    <div className="tempo-page-stack">
      {error && (
        <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>
          {error}
        </div>
      )}

      {/* Card 1: Friends see my timetable */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 0, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
          <div>
            <div id={shareTimetableLabelId} style={{ fontWeight: 700, fontSize: 16 }}>{t("ws_friends_see_timetable")}</div>
            <div className="tempo-muted" style={{ fontSize: 13 }}>
              {currentSharedEntry ? currentSharedEntry.timetable.name : t("ws_friends_not_shared")}
            </div>
          </div>
          <TempoSwitch
            checked={sharedTableId !== null}
            aria-labelledby={shareTimetableLabelId}
            onChange={() => {
              const targetId = sharedTableId ? null : currentSharedEntry?.id ?? null;
              void updateSharedFriendTimetable(targetId);
            }}
          />
        </div>

        {/* Android hides Rooms/Notes FilterChips when sharing is turned off */}
        {sharedTableId !== null && (
          <ToggleChipGroup aria-labelledby={shareTimetableLabelId}>
            <ToggleChip
              pressed={shareRooms}
              onToggle={() => void handleToggleVisibilityChip("rooms")}
            >
              {shareRooms && <CheckIcon size={14} />}
              <span>{t("ws_friends_rooms")}</span>
            </ToggleChip>
            <ToggleChip
              pressed={shareNotes}
              onToggle={() => void handleToggleVisibilityChip("notes")}
            >
              {shareNotes && <CheckIcon size={14} />}
              <span>{t("ws_friends_notes")}</span>
            </ToggleChip>
          </ToggleChipGroup>
        )}

        <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
          <button
            type="button"
            className="tempo-pill-btn tempo-pressable"
            style={{ justifyContent: "center", height: 42 }}
            onClick={() => setAddFriendOpen(true)}
          >
            <PersonAddIcon size={17} />
            <span>{t("friends_add")}</span>
          </button>
          <button
            type="button"
            className="tempo-pill-btn tonal tempo-pressable"
            style={{ justifyContent: "center", height: 42 }}
            onClick={() => setCreateGroupOpen(true)}
          >
            <GroupAddIcon size={17} />
            <span>{t("ws_new_group")}</span>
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
            <strong style={{ fontSize: 16 }}>{t("ws_friends_requests")}</strong>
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
              {t("ws_friends_requests_new", { count: friendsSnap.incoming.length })}
            </span>
          </div>

          {friendsSnap.incoming.map((req) => {
            const name = req.profile?.name || req.displayName || t("ws_friends_someone");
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
                    <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                      <span style={{ fontWeight: 700 }}>{name}</span>
                      {req.badges?.includes("plus") && (
                        <PlusNameBadge active size={20} onClick={() => setPlusModalOpen(true)} />
                      )}
                      <TempoBadges badges={req.badges} compact />
                    </div>
                    <div style={{ fontSize: 12, opacity: 0.78 }}>
                      {req.handle ? `@${req.handle} · ` : ""}{t("ws_friends_wants_friends")}
                    </div>
                  </div>
                </div>
                <div style={{ display: "flex", gap: 6, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ background: "var(--md-sys-color-surface-container-high)", color: "var(--md-sys-color-on-surface)" }}
                    aria-label={t("ws_friends_decline_aria")}
                    onClick={async () => {
                      try {
                        setError(null);
                        await removeFriend(req.accountId, accountId);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : t("ws_friends_decline_error"));
                      }
                    }}
                  >
                    <CloseIcon size={16} />
                  </button>
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ background: "var(--md-sys-color-primary)", color: "var(--md-sys-color-on-primary)" }}
                    aria-label={t("ws_friends_accept_aria")}
                    onClick={async () => {
                      try {
                        setError(null);
                        await acceptFriendRequest(req, accountId, vaultKey);
                        info(t("ws_friends_added_toast"));
                        void syncNow(true);
                        await refreshSocial();
                      } catch (e) {
                        setError(e instanceof Error ? e.message : t("ws_friends_accept_error"));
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
          <strong style={{ fontSize: 16 }}>{t("friends_title")}</strong>
          <button
            type="button"
            className="tempo-icon-pill"
            style={{ width: 32, height: 32, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
            aria-label={t("ws_friends_about_aria")}
            onClick={() => setInfoSheet("friends")}
          >
            <InfoIcon size={18} />
          </button>
        </div>

        {friendsSnap.friends.filter((f) => !blockedIds.includes(f.accountId)).length === 0 ? (
          <>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>{t("ws_friends_empty")}</p>
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ justifyContent: "center", width: "100%", height: 42 }}
              onClick={() => setAddFriendOpen(true)}
            >
              <PersonAddIcon size={17} />
              <span>{t("friends_add")}</span>
            </button>
          </>
        ) : (
          <div className="tempo-settings-list">
            {friendsSnap.friends.filter((f) => !blockedIds.includes(f.accountId)).map((f) => {
              const name = f.profile?.name || f.displayName || t("ws_friend_fallback");
              const status = friendLiveStatus(name, f.handle);
              const matchedTtId = collection?.timetables.find((tItem) => tItem.timetable.person === name)?.id;
              const starred = favourites.includes(name) || (matchedTtId ? favourites.includes(matchedTtId) : false);
              return (
                <div
                  key={f.accountId}
                  className="tempo-settings-row"
                  style={{ cursor: "default" }}
                >
                  <button
                    type="button"
                    style={{
                      border: "none",
                      background: "transparent",
                      color: "inherit",
                      font: "inherit",
                      textAlign: "left",
                      cursor: "pointer",
                      padding: 0,
                      flex: 1,
                      display: "flex",
                      alignItems: "center",
                      gap: 12,
                      minWidth: 0,
                    }}
                    onClick={() => {
                      setConfirmRemove(false);
                      setSelectedDetail({ kind: "friend", item: f });
                    }}
                  >
                    <span
                      className="tempo-avatar-circle"
                      style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                    >
                      {(name[0] ?? "?").toUpperCase()}
                    </span>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                        <span style={{ fontWeight: 700 }}>{name}</span>
                        {f.badges?.includes("plus") && (
                          <PlusNameBadge active size={20} onClick={() => setPlusModalOpen(true)} />
                        )}
                        <TempoBadges badges={f.badges} compact />
                      </div>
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
                  </button>
                  <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                    <button
                      type="button"
                      className="tempo-icon-pill tempo-pressable"
                      style={{
                        background: starred ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                        color: starred ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface-variant)",
                      }}
                      aria-label={starred ? t("ws_friends_unstar_aria", { name }) : t("ws_friends_star_aria", { name })}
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
                      aria-label={t("ws_friends_ping_aria", { name })}
                      onClick={(e) => {
                        e.stopPropagation();
                        openThread(dmThreadId(accountId, f.accountId));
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
          <strong style={{ fontSize: 16 }}>{t("ws_friends_groups_title")}</strong>
          <button
            type="button"
            className="tempo-icon-pill"
            style={{ width: 32, height: 32, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
            aria-label={t("ws_friends_groups_about_aria")}
            onClick={() => setInfoSheet("groups")}
          >
            <InfoIcon size={18} />
          </button>
        </div>

        {groups.length === 0 ? (
          <>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>{t("ws_friends_groups_empty")}</p>
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ justifyContent: "center", width: "100%", height: 42 }}
              onClick={() => setCreateGroupOpen(true)}
            >
              <GroupAddIcon size={17} />
              <span>{t("ws_new_group")}</span>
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
                        {t("ws_members_count", { count: g.members.length })}{g.isOwner ? t("ws_friends_owner_suffix") : ""}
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
        title={t("ws_friends_add_by_handle_title")}
        subtitle={myHandle ? t("ws_friends_your_handle_sub", { handle: myHandle }) : t("ws_friends_connect_sub")}
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="add-handle">{t("ws_friends_find_by_handle")}</label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="add-handle"
              className="tempo-input"
              placeholder={t("ws_friends_handle_placeholder")}
              value={searchHandle}
              onChange={(e) => setSearchHandle(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void handleAddByHandle(); }}
            />
            <button type="button" className="tempo-pill-btn" disabled={isBanned} onClick={() => void handleAddByHandle()}>
              {t("action_add")}
            </button>
          </div>
          {isBanned && (
            <p className="tempo-muted" style={{ margin: "6px 0 0", fontSize: 12.5 }}>
              Friend requests are currently paused on your account. See the You tab for details.
            </p>
          )}
        </div>

        {/* Live Match Card */}
        {lookingUp && <div className="tempo-muted" style={{ fontSize: 12 }}>{t("ws_friends_searching_handle", { handle: searchHandle.replace(/^@/, "") })}</div>}
        {liveMatch && (
          <div className="tempo-settings-row" style={{ cursor: "default", borderColor: "var(--md-sys-color-primary)" }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <ScallopedBadge size={40} fill="var(--md-sys-color-tertiary-container)" color="var(--md-sys-color-on-tertiary-container)">
                {(liveMatch.displayName[0] ?? "?").toUpperCase()}
              </ScallopedBadge>
              <div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
                  <span style={{ fontWeight: 700 }}>{liveMatch.displayName}</span>
                  {liveMatch.badges?.includes("plus") && (
                    <PlusNameBadge active size={20} onClick={() => setPlusModalOpen(true)} />
                  )}
                  <TempoBadges badges={liveMatch.badges} compact />
                </div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>@{liveMatch.handle}</div>
              </div>
            </div>
            {liveMatch.isSelf ? (
              <span className="tempo-muted" style={{ fontSize: 12 }}>{t("nav_you")}</span>
            ) : liveMatch.isFriend ? (
              <span className="tempo-choice-chip is-selected">{t("ws_friends_chip_friends")}</span>
            ) : liveMatch.outgoingRequest ? (
              <span className="tempo-choice-chip">{t("ws_friends_chip_requested")}</span>
            ) : (
              <button type="button" className="tempo-pill-btn" disabled={isBanned} onClick={() => void handleSendToHandle(liveMatch.handle)}>
                {t("friends_add")}
              </button>
            )}
          </div>
        )}

        {/* Group member suggestions */}
        {groupSuggestions.length > 0 && (
          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <strong style={{ fontSize: 13 }}>{t("ws_friends_in_your_groups")}</strong>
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
                      await copyText(url, t("ws_invite_link_for", { name: s.name }));
                    } catch (e) {
                      setError(e instanceof Error ? e.message : t("ws_friends_invite_error"));
                    }
                  }}
                >
                  {t("ws_friends_invite_btn")}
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
                await copyText(url, t("ws_invite_link_friend"));
              } catch (e) {
                setError(e instanceof Error ? e.message : t("ws_friends_invite_error"));
              }
            }}
          >
            {t("ws_friends_share_invite_instead")}
          </button>
          <button type="button" className="tempo-pill-btn tonal" disabled={loading} onClick={() => void refreshSocial()}>
            {loading ? t("ws_friends_refreshing") : t("action_refresh")}
          </button>
        </div>
        {inviteUrl && (
          <div className="tempo-muted" style={{ fontSize: 12, wordBreak: "break-all" }}>{inviteUrl}</div>
        )}

        <div className="tempo-field" style={{ borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 12 }}>
          <label className="tempo-field-label" htmlFor="my-handle">
            {t("ws_friends_claim_handle")} {myHandle ? `(@${myHandle})` : t("ws_friends_optional_paren")}
          </label>
          <div style={{ display: "flex", gap: 8 }}>
            <input
              id="my-handle"
              className="tempo-input"
              placeholder={t("ws_friends_your_handle_placeholder")}
              value={handleInput}
              onChange={(e) => setHandleInput(e.target.value)}
            />
            <button type="button" className="tempo-pill-btn tonal" onClick={() => void handleSaveHandle()}>
              {t("action_save")}
            </button>
          </div>
          {myHandle && (
            <div className="tempo-handle-qr-card">
              <div className="tempo-handle-qr-frame">
                <QrCodeSvg
                  value={`https://tempo.xdan.cc/@${myHandle}`}
                  size={112}
                  label={t("social_qr_card_label", { handle: myHandle })}
                />
              </div>
              <div className="tempo-handle-qr-meta">
                <div>
                  <div style={{ fontWeight: 700, fontSize: 16 }}>@{myHandle}</div>
                  <div className="tempo-muted" style={{ fontSize: 12 }}>
                    {t("social_qr_scan_hint")}
                  </div>
                </div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="tempo-choice-chip"
                    onClick={() => void copyText(`https://tempo.xdan.cc/@${myHandle}`, t("ws_profile_link"))}
                  >
                    {t("ws_friends_copy_profile_url", { handle: myHandle })}
                  </button>
                  <button
                    type="button"
                    className="tempo-pill-btn tonal"
                    style={{ height: 34, padding: "0 14px", fontSize: 13 }}
                    onClick={() => {
                      const ownAppearance = collection ? collectionOwnAppearance(collection) : null;
                      const systemDark =
                        typeof window !== "undefined" &&
                        typeof window.matchMedia === "function" &&
                        window.matchMedia("(prefers-color-scheme: dark)").matches;
                      const preset = ownAppearance ? selectedPreset(ownAppearance) : "FOREST";
                      const dark = ownAppearance ? resolveDarkMode(ownAppearance, systemDark) : systemDark;
                      setShareCard({
                        title: `@${myHandle}`,
                        filenameBase: `Tempo-@${myHandle}`,
                        renderCanvas: () =>
                          renderHandleStoryCard({
                            handle: myHandle,
                            preset,
                            dark,
                            eyebrow: t("social_handle_eyebrow"),
                            ctaLabel: t("social_qr_scan_hint"),
                          }).canvas,
                      });
                    }}
                  >
                    <ShareIcon size={15} />
                    <span>{t("social_share_story_png")}</span>
                  </button>
                </div>
              </div>
            </div>
          )}
        </div>
      </ModalSheet>
      <ShareCardModal
        open={shareCard !== null}
        title={shareCard?.title ?? ""}
        filenameBase={shareCard?.filenameBase ?? "Tempo"}
        renderCanvas={shareCard?.renderCanvas ?? null}
        onClose={() => setShareCard(null)}
      />

      {/* New Group Bottom Drawer */}
      <ModalSheet
        open={createGroupOpen}
        onClose={() => setCreateGroupOpen(false)}
        title={t("ws_new_group")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setCreateGroupOpen(false)}>{t("action_cancel")}</button>
            <button type="button" className="tempo-pill-btn" disabled={!newGroupName.trim()} onClick={() => void handleCreateGroup()}>
              {t("ws_create_copy_invite")}
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="grp-name">{t("ws_group_name_label")}</label>
          <input id="grp-name" maxLength={40} className="tempo-input" placeholder={t("ws_friends_group_name_placeholder")} value={newGroupName} onChange={(e) => setNewGroupName(e.target.value)} />
        </div>
        {currentSharedEntry && (
          <TempoSwitchRow checked={shareWithNewGroup} onChange={setShareWithNewGroup}>
            <div>
              <div style={{ fontWeight: 600 }}>{t("ws_share_my_timetable")}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                {t("ws_friends_without_rooms_notes", { name: currentSharedEntry.timetable.name })}
              </div>
            </div>
          </TempoSwitchRow>
        )}
      </ModalSheet>

      {/* Friend / Group Detail Bottom Drawer */}
      <ModalSheet
        open={selectedDetail !== null}
        onClose={() => { setSelectedDetail(null); setConfirmRemove(false); setConfirmBlock(false); }}
        title={
          selectedDetail?.kind === "friend"
            ? selectedDetail.item.profile?.name || selectedDetail.item.displayName || t("ws_friend_fallback")
            : selectedDetail?.item.name || t("ws_group_fallback")
        }
        subtitle={
          selectedDetail?.kind === "friend"
            ? (selectedDetail.item.handle ? `@${selectedDetail.item.handle}` : t("friends_title"))
            : selectedDetail
              ? t("ws_members_count", { count: selectedDetail.item.members.length })
              : undefined
        }
      >
        {selectedDetail?.kind === "friend" ? (() => {
          const f = selectedDetail.item;
          const name = f.profile?.name || f.displayName || t("ws_friend_fallback");
          const friendEntry = collection?.timetables.find((tItem) => tItem.timetable.person === name);
          const friendTt = friendEntry?.timetable;
          const frees = activeOwn && friendTt ? sharedFrees(activeOwn, [{ name, timetable: friendTt }], todayIso) : [];
          const mutualGroups = groups.filter((g) => g.members.some((m) => m.accountId === f.accountId));

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              {f.badges && f.badges.length > 0 && (
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexWrap: "wrap" }}>
                  {f.badges.includes("plus") && (
                    <PlusNameBadge active size={28} onClick={() => setPlusModalOpen(true)} />
                  )}
                  <TempoBadges badges={f.badges} />
                </div>
              )}
              {f.profile && (
                <div style={{ padding: "12px 14px", borderRadius: 18, background: "var(--md-sys-color-tertiary-container)", color: "var(--md-sys-color-on-tertiary-container)" }}>
                  <strong>{t("profile_level", { level: f.profile.level })}</strong> · {t("ws_friends_level_achievements", { count: f.profile.achievements })}
                </div>
              )}

              <div>
                <strong style={{ fontSize: 14 }}>{t("ws_shared_free_today")}</strong>
                {frees.length === 0 ? (
                  <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
                    {friendTt ? t("ws_friends_no_overlap_today") : t("ws_friends_no_shared_tt")}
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
                  <strong style={{ fontSize: 14 }}>{t("ws_friends_mutual_groups")}</strong>
                  <div className="tempo-chip-row" style={{ marginTop: 6 }}>
                    {mutualGroups.map((g) => (
                      <button
                        key={g.id}
                        type="button"
                        className="tempo-choice-chip"
                        onClick={() => {
                          setSelectedDetail(null);
                          openThread(g.id);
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
                    openThread(dmThreadId(accountId, f.accountId));
                  }}
                >
                  {t("ws_friends_message_btn")}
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
                    {t("ws_friends_view_tt_btn")}
                  </button>
                )}
                {!confirmRemove ? (
                  <button type="button" className="tempo-pill-btn outlined" style={{ color: "var(--md-sys-color-error)" }} onClick={() => setConfirmRemove(true)}>
                    {t("ws_friends_remove_friend_btn")}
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
                        setError(e instanceof Error ? e.message : t("ws_friends_remove_error"));
                      }
                    }}
                  >
                    {t("ws_friends_confirm_remove_btn")}
                  </button>
                )}
              </div>

              <div
                style={{
                  borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 40%, transparent)",
                  paddingTop: 12,
                  display: "flex",
                  flexDirection: "column",
                  gap: 8,
                }}
              >
                <strong style={{ fontSize: 13 }}>{t("chat_safety_title")}</strong>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  <button
                    type="button"
                    className="tempo-pill-btn tonal"
                    onClick={async () => {
                      const tid = dmThreadId(accountId, f.accountId);
                      const next = await BlockedStore.toggleMute(tid);
                      setMutedIds(next.muted);
                    }}
                  >
                    {mutedIds.includes(dmThreadId(accountId, f.accountId))
                      ? t("chat_unmute_thread")
                      : t("chat_mute_thread")}
                  </button>
                  {!confirmBlock ? (
                    <button
                      type="button"
                      className="tempo-pill-btn outlined"
                      style={{ color: "var(--md-sys-color-error)" }}
                      onClick={() => setConfirmBlock(true)}
                    >
                      {t("chat_block_user")}
                    </button>
                  ) : (
                    <button
                      type="button"
                      className="tempo-pill-btn danger"
                      onClick={async () => {
                        try {
                          setError(null);
                          const next = await BlockedStore.block(f.accountId);
                          setBlockedIds(next.blocked);
                          await removeFriend(f.accountId, accountId).catch(() => undefined);
                          setSelectedDetail(null);
                          setConfirmBlock(false);
                          info(t("chat_blocked_toast", { name }));
                          await refreshSocial();
                        } catch (e) {
                          setError(e instanceof Error ? e.message : t("ws_friends_remove_error"));
                        }
                      }}
                    >
                      {t("chat_block_confirm")}
                    </button>
                  )}
                </div>
                <div className="tempo-muted" style={{ fontSize: 11 }}>{t("chat_report_guidance")}</div>
              </div>
            </div>
          );
        })() : selectedDetail?.kind === "group" ? (() => {
          const g = groups.find((item) => item.id === selectedDetail.item.id) ?? selectedDetail.item;
          const memberTimetables = g.members
            .filter((m) => m.accountId !== accountId && m.entry?.link)
            .map((m) => {
              const label = memberDisplayName(m);
              const found = collection?.timetables.find((tItem) => tItem.timetable.person === label)?.timetable;
              return found ? { name: label, timetable: found } : null;
            })
            .filter((x): x is { name: string; timetable: NonNullable<typeof activeOwn> } => x !== null);
          const gFrees = activeOwn ? groupFrees(activeOwn, memberTimetables, todayIso) : [];

          return (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <div>
                <strong style={{ fontSize: 14 }}>{t("ws_shared_free_today")}</strong>
                {gFrees.length === 0 ? (
                  <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
                    {t("ws_friends_group_no_overlap")}
                  </p>
                ) : (
                  <div style={{ display: "flex", flexDirection: "column", gap: 6, marginTop: 6 }}>
                    {gFrees.map((gf) => (
                      <div key={`${gf.time.start}-${gf.time.end}`} style={{ display: "flex", justifyContent: "space-between", fontSize: 14 }}>
                        <span>
                          {isGroupEveryoneFree(gf)
                            ? t("ws_friends_everyone_free")
                            : t("ws_friends_some_free", { free: gf.freePeople.length, total: gf.totalMembers, names: gf.freePeople.join(", ") })}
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
                          {mName} {m.accountId === accountId ? (g.isOwner ? t("ws_friends_you_owner_tag") : t("ws_friends_you_tag")) : ""}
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
                              setError(e instanceof Error ? e.message : t("ws_friends_remove_member_error"));
                            }
                          }}
                        >
                          {t("ws_friends_remove_member_btn")}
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
                    openThread(g.id);
                  }}
                >
                  {t("ws_open_thread")}
                </button>
                <button
                  type="button"
                  className="tempo-pill-btn tonal"
                  onClick={async () => {
                    try {
                      setError(null);
                      const key = await GroupStore.keyFor(g.id);
                      if (key) await copyText(groupInviteLink(g.id, key, g.inviteToken), t("ws_invite_link_group"));
                    } catch (e) {
                      setError(e instanceof Error ? e.message : t("ws_friends_copy_invite_error"));
                    }
                  }}
                >
                  {t("ws_friends_copy_invite_btn")}
                </button>
                {!confirmRemove ? (
                  <button type="button" className="tempo-pill-btn outlined" style={{ color: "var(--md-sys-color-error)" }} onClick={() => setConfirmRemove(true)}>
                    {g.isOwner ? t("ws_friends_delete_group_btn") : t("ws_friends_leave_group_btn")}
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
                        setError(e instanceof Error ? e.message : g.isOwner ? t("ws_friends_delete_group_error") : t("ws_friends_leave_group_error"));
                      }
                    }}
                  >
                    {g.isOwner ? t("ws_friends_confirm_delete_btn") : t("ws_friends_confirm_leave_btn")}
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
        title={infoSheet === "friends" ? t("friends_title") : t("ws_friends_groups_title")}
      >
        <p className="tempo-muted" style={{ margin: 0, fontSize: 14, lineHeight: 1.5 }}>
          {infoSheet === "friends"
            ? t("ws_friends_info_friends")
            : t("ws_friends_info_groups")}
        </p>
      </ModalSheet>
      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} />
    </div>
  );
}
