import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { activeTimetable, collectionOwnAppearance, currentMinuteLocal, defaultAppearance, todayIsoLocal } from "../core/model";
import { overview } from "../core/schedule";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { ErrorBoundary } from "../components/ErrorBoundary";
import {
  AddIcon,
  AddLocationIcon,
  ArrowBackIcon,
  avatarPastelColour,
  ChatBubbleIcon,
  CheckIcon,
  CloseIcon,
  DirectionsIcon,
  GroupIcon,
  InfoIcon,
  LocationPinIcon,
  PersonIcon,
  SendNavIcon,
  SpinningShapeBadge,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import {
  ChatMessage,
  dmThreadId,
  externalMapUrl,
  fetchThreadMessages,
  MapPlace,
  mergeChatMessages,
  MeetupPin,
  resolveActivePins,
  resolveThreadKey,
  SavedSpotsStore,
  sendThreadMessage,
} from "../services/chat";
import {
  createGroup,
  fetchFriends,
  fetchGroups,
  FriendPerson,
  GroupSnapshot,
  memberDisplayName,
  refreshOwnGroupEntries,
} from "../services/social";
import { runKeyExchange } from "../services/keyExchange";
import { ShareStore } from "../services/shareSync";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";

const MapPickerModal = lazy(() =>
  import("../components/MapPickerModal").then((m) => ({ default: m.MapPickerModal })),
);

interface ThreadDescriptor {
  id: string;
  title: string;
  subtitle: string;
  kind: "group" | "dm";
  memberCount: number;
  lastMessages: ChatMessage[];
  activePinsCount: number;
}

function formatClock(ms: number): string {
  const d = new Date(ms);
  return `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}`;
}

function formatPinWindow(createdMs: number, expiresMs: number): string {
  const now = Date.now();
  const remMin = Math.max(0, Math.round((expiresMs - now) / 60_000));
  const remText =
    remMin >= 60
      ? `${Math.floor(remMin / 60)}h ${remMin % 60}m left`
      : `${remMin}m left`;
  return `${formatClock(createdMs)}–${formatClock(expiresMs)} · ${remText}`;
}

export function MeetupsScreen({ initialThreadId, navigate }: { initialThreadId?: string | null; navigate?: (to: string) => void }) {
  const { collection, setImmersiveThread, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();

  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [threadsList, setThreadsList] = useState<ThreadDescriptor[]>([]);
  const [groups, setGroups] = useState<GroupSnapshot[]>([]);
  const [savedSpots, setSavedSpots] = useState<MapPlace[]>([]);
  const [memberNames, setMemberNames] = useState<Record<string, string>>({});
  const [activeThreadId, setActiveThreadId] = useState<string | null>(initialThreadId ?? null);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [pinDeckIdx, setPinDeckIdx] = useState(0);
  const [composer, setComposer] = useState("");
  const [sending, setSending] = useState(false);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [dropPinThreadId, setDropPinThreadId] = useState<string | null>(null);
  const [threadPickOpen, setThreadPickOpen] = useState(false);
  const [threadInfoOpen, setThreadInfoOpen] = useState(false);
  const [createGroupOpen, setCreateGroupOpen] = useState(false);
  const [newGroupName, setNewGroupName] = useState("");
  const [error, setError] = useState<string | null>(null);

  const appearance = collection ? collectionOwnAppearance(collection) : defaultAppearance();
  const activeOwn = collection ? activeTimetable(collection) : null;
  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();
  const isDark =
    appearance.mode === "DARK" ||
    (appearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const ownFreeBlock = useMemo(() => {
    if (!activeOwn) return null;
    const ov = overview(activeOwn, todayIso, minute);
    return ov.current?.kind === "free" ? ov.current : null;
  }, [activeOwn, todayIso, minute]);

  useEffect(() => {
    let cancelled = false;
    void SavedSpotsStore.list()
      .then((spots) => {
        if (!cancelled) setSavedSpots(spots);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, []);

  // Sync immersive header/nav hiding when a thread is open
  useEffect(() => {
    setImmersiveThread(Boolean(accountId && vaultKey && activeThreadId));
    return () => setImmersiveThread(false);
  }, [accountId, vaultKey, activeThreadId, setImmersiveThread]);

  // Listen for top-bar Drop Pin button trigger
  useEffect(() => {
    if (!accountId || !vaultKey) return;
    const onDropPin = () => {
      if (activeThreadId) {
        setDropPinThreadId(activeThreadId);
        setMapPickerOpen(true);
      } else if (threadsList.length === 1) {
        setDropPinThreadId(threadsList[0].id);
        setMapPickerOpen(true);
      } else if (threadsList.length > 1) {
        setThreadPickOpen(true);
      } else {
        setError("Add a friend or create a group first to drop a pin.");
      }
    };
    window.addEventListener("tempo:open-drop-pin", onDropPin);
    return () => window.removeEventListener("tempo:open-drop-pin", onDropPin);
  }, [accountId, vaultKey, activeThreadId, threadsList]);

  const loadThreads = async (isCancelled?: () => boolean) => {
    if (!accountId || !vaultKey) return;
    try {
      let [fSnap, gList]: [{ friends: FriendPerson[] }, GroupSnapshot[]] = await Promise.all([
        fetchFriends(vaultKey, accountId),
        fetchGroups(),
      ]);
      if (isCancelled?.()) return;
      // Exchange/repair encryption keys, then re-fetch if anything was
      // applied so profiles, group entries and thread keys below resolve
      // with the fresh keys instead of only on next mount.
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
      setGroups(gList);
      const names: Record<string, string> = { [accountId]: collection?.profileName || "You" };
      for (const f of fSnap.friends) {
        names[f.accountId] = f.profile?.name || f.displayName || "Friend";
      }
      for (const g of gList) {
        for (const m of g.members) {
          if (m.accountId === accountId) continue;
          const label = memberDisplayName(m);
          if (label !== "Member" || !names[m.accountId]) names[m.accountId] = label;
        }
      }
      setMemberNames(names);

      const list: ThreadDescriptor[] = [
        ...gList.map((g) => ({
          id: g.id,
          title: g.name,
          subtitle: "Group thread · E2EE",
          kind: "group" as const,
          memberCount: g.members.length,
          lastMessages: [],
          activePinsCount: 0,
        })),
        ...fSnap.friends.map((f) => ({
          id: dmThreadId(accountId, f.accountId),
          title: f.profile?.name || f.displayName || "Friend",
          subtitle: f.handle ? `@${f.handle} · Direct messages · E2EE` : "Direct messages · E2EE",
          kind: "dm" as const,
          memberCount: 2,
          lastMessages: [],
          activePinsCount: 0,
        })),
      ];

      const enriched = await Promise.all(
        list.map(async (item) => {
          try {
            const key = await resolveThreadKey(accountId, vaultKey, item.id);
            if (!key) return item;
            const msgs = await fetchThreadMessages(item.id, key, []);
            const visible = msgs.filter((m) => m.payload.type === "text" || m.payload.type === "pin");
            const activeP = resolveActivePins(msgs);
            return {
              ...item,
              lastMessages: visible.slice(-2),
              activePinsCount: activeP.length,
            };
          } catch {
            return item;
          }
        }),
      );
      if (!isCancelled?.()) setThreadsList(enriched);
    } catch (e) {
      if (!isCancelled?.()) setError(e instanceof Error ? e.message : "Couldn't load threads.");
    }
  };

  useEffect(() => {
    let cancelled = false;
    void loadThreads(() => cancelled);
    return () => {
      cancelled = true;
    };
  }, [accountId, vaultKey]);

  useEffect(() => {
    if (initialThreadId) setActiveThreadId(initialThreadId);
  }, [initialThreadId]);

  // Visible-tab ETag polling every 4s while a thread is open, plus an
  // immediate poll on window focus / tab foreground: switching back to
  // this window does not fire visibilitychange when the tab stayed
  // "visible" (side-by-side or overlapping windows), so without the focus
  // trigger a just-sent message from the other side could sit unseen for
  // most of the poll interval and read as "needs a refresh".
  useEffect(() => {
    if (!accountId || !vaultKey || !activeThreadId) return;
    let cancelled = false;
    let currentMsgs: ChatMessage[] = [];
    setMessages([]);
    setPinDeckIdx(0);

    const poll = async () => {
      if (cancelled || document.visibilityState !== "visible") return;
      try {
        const key = await resolveThreadKey(accountId, vaultKey, activeThreadId);
        if (!key || cancelled) return;
        const next = await fetchThreadMessages(activeThreadId, key, currentMsgs);
        if (!cancelled) {
          currentMsgs = next;
          // Merge into current state rather than replacing it: an
          // optimistic send that landed while this poll was in flight is
          // not in `next` yet and must not vanish from view.
          setMessages((prev) =>
            mergeChatMessages(prev.filter((m) => m.threadId === activeThreadId), next),
          );
        }
      } catch {
        // transient poll error
      }
    };

    void poll();
    const interval = window.setInterval(() => void poll(), 4000);
    const onVis = () => { if (document.visibilityState === "visible") void poll(); };
    document.addEventListener("visibilitychange", onVis);
    window.addEventListener("focus", onVis);

    return () => {
      cancelled = true;
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVis);
      window.removeEventListener("focus", onVis);
    };
  }, [accountId, vaultKey, activeThreadId]);

  // Thread list previews otherwise only load on mount: refresh them when
  // the window regains focus while no thread is open, so returning to
  // Tempo shows new-message previews without a manual refresh.
  useEffect(() => {
    if (!accountId || !vaultKey || activeThreadId) return;
    let cancelled = false;
    const onFocus = () => {
      if (document.visibilityState === "visible") void loadThreads(() => cancelled);
    };
    document.addEventListener("visibilitychange", onFocus);
    window.addEventListener("focus", onFocus);
    return () => {
      cancelled = true;
      document.removeEventListener("visibilitychange", onFocus);
      window.removeEventListener("focus", onFocus);
    };
    // loadThreads reads accountId/vaultKey/collection from closure; the
    // account deps below rebind it when those change.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [accountId, vaultKey, activeThreadId]);

  const activePins = useMemo(() => resolveActivePins(messages), [messages]);
  const activeThreadsOnly = useMemo(
    () => threadsList.filter((t) => t.lastMessages.length > 0 || t.activePinsCount > 0),
    [threadsList],
  );

  // Signed-out OR Vault-Locked gate card matching FriendsScreen & Android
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
              {isLocked ? "Unlock your account" : "Meet-ups & friends need an account"}
            </h2>
            <p style={{ margin: 0, fontSize: 14, lineHeight: 1.5, opacity: 0.88 }}>
              {isLocked
                ? "Sign in again on You to unlock friends, groups and meet-up threads."
                : "Sign in with a passkey to message friends privately, drop encrypted map pins, and RSVP to meet-ups."}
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
            onClick={() => (isLocked ? navigate?.("/you") : setAccountModalOpen(true))}
          >
            <PersonIcon size={17} />
            <span>{isLocked ? "Open profile" : "Set up account"}</span>
          </button>
        </section>
        <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
      </div>
    );
  }

  const sendText = async () => {
    const clean = composer.trim();
    if (!clean || !activeThreadId || sending) return;
    setSending(true);
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, activeThreadId);
      if (!key)
          throw new Error(
            "Waiting for encryption keys — this fixes itself once you've both opened the latest Tempo.",
          );
      const sent = await sendThreadMessage(activeThreadId, key, { v: 1, type: "text", text: clean });
      setMessages((prev) => [...prev, sent]);
      setComposer("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send message.");
    } finally {
      setSending(false);
    }
  };

  const sendPinToThread = async (threadId: string, pin: MeetupPin) => {
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, threadId);
      if (!key) throw new Error("Missing encryption key for this thread.");
      const sent = await sendThreadMessage(threadId, key, {
        v: 1,
        type: "pin",
        text: pin.kind === "spot" ? `I'm at ${pin.name}` : `Meet at ${pin.name}?`,
        pin,
      });
      if (activeThreadId === threadId) {
        setMessages((prev) => [...prev, sent]);
      } else {
        info(`Dropped pin at ${pin.name}`);
        void loadThreads();
      }
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send pin.");
    }
  };

  const sendRsvp = async (pinId: string, rsvp: "going" | "maybe" | "cant_go") => {
    if (!activeThreadId) return;
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, activeThreadId);
      if (!key) throw new Error("Missing encryption key for this thread.");
      const sent = await sendThreadMessage(activeThreadId, key, {
        v: 1,
        type: "rsvp",
        text: "",
        replyToPinId: pinId,
        rsvp,
      });
      setMessages((prev) => [...prev, sent]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not send RSVP.");
    }
  };

  const clearPin = async (pinId: string) => {
    if (!activeThreadId) return;
    setError(null);
    try {
      const key = await resolveThreadKey(accountId, vaultKey, activeThreadId);
      if (!key) throw new Error("Missing encryption key for this thread.");
      const sent = await sendThreadMessage(activeThreadId, key, {
        v: 1,
        type: "pin_clear",
        text: "",
        replyToPinId: pinId,
      });
      setMessages((prev) => [...prev, sent]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not clear pin.");
    }
  };

  const handleCreateGroup = async () => {
    if (!newGroupName.trim()) return;
    try {
      const ownedShares = await ShareStore.allOwned();
      const firstShare = Object.values(ownedShares)[0] ?? null;
      const res = await createGroup(newGroupName.slice(0, 40), {
        name: collection?.profileName || "Member",
        link: firstShare ? { id: firstShare.id, key: firstShare.key } : null,
      });
      setCreateGroupOpen(false);
      setNewGroupName("");
      await navigator.clipboard.writeText(res.inviteUrl).catch(() => undefined);
      info("Created group & copied invite link");
      await loadThreads();
      void syncNow(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't create group.");
    }
  };

  const activeThread = threadsList.find((t) => t.id === activeThreadId) ?? null;
  const hasOpenThread = Boolean(activeThreadId && activeThread);

  const renderThreadPane = () => {
    if (!activeThreadId || !activeThread) {
      return (
        <div
          className="tempo-bento-card"
          style={{
            minHeight: 360,
            display: "flex",
            flexDirection: "column",
            alignItems: "center",
            justifyContent: "center",
            textAlign: "center",
            gap: 12,
            padding: "32px 24px",
          }}
        >
          <SpinningShapeBadge size={56} fill="var(--md-sys-color-primary-container)" color="var(--md-sys-color-on-primary-container)">
            <ChatBubbleIcon size={24} />
          </SpinningShapeBadge>
          <div>
            <strong style={{ fontSize: 18 }}>Select a conversation</strong>
            <p className="tempo-muted" style={{ margin: "6px 0 0", fontSize: 14, maxWidth: 360 }}>
              Choose a group or direct thread from the inbox to read messages, drop encrypted pins, and RSVP to meet-ups.
            </p>
          </div>
          {threadsList.length > 0 && (
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => setActiveThreadId(threadsList[0].id)}
            >
              Open {threadsList[0].title}
            </button>
          )}
        </div>
      );
    }

    const isDm = activeThread.kind === "dm";
    const visibleMessages = messages.filter((m) => m.payload.type === "text" || m.payload.type === "pin");
    const safeDeckIdx = activePins.length > 0 ? pinDeckIdx % activePins.length : 0;
    const currentPin = activePins[safeDeckIdx] ?? null;

    return (
      <div className="tempo-chat-shell">
        <header className="tempo-chat-header">
          <button
            type="button"
            className="tempo-icon-pill tempo-pressable tempo-mobile-only-back"
            style={{ width: 40, height: 40 }}
            aria-label="Back to Meet-ups"
            onClick={() => {
              setActiveThreadId(null);
              void loadThreads();
            }}
          >
            <ArrowBackIcon size={20} />
          </button>
          <div style={{ minWidth: 0, flex: 1 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
              <strong style={{ fontSize: 20, fontWeight: 700 }}>{activeThread.title}</strong>
              {!isDm && (
                <button
                  type="button"
                  className="tempo-icon-pill"
                  style={{ width: 24, height: 24, background: "transparent", color: "var(--md-sys-color-on-surface-variant)" }}
                  aria-label="Thread info"
                  onClick={() => setThreadInfoOpen(true)}
                >
                  <InfoIcon size={16} />
                </button>
              )}
            </div>
            <div className="tempo-muted" style={{ fontSize: 12 }}>
              {isDm ? "Direct messages · E2EE" : `${activeThread.memberCount} members · E2EE`}
            </div>
          </div>
        </header>

        {error && (
          <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>{error}</div>
        )}

        {/* Sticky Stacked Pin Banner with Deck Switcher + Spot vs Meetup handling */}
        {currentPin && (() => {
          const ap = currentPin;
          const isSpot = ap.pin.kind === "spot";
          const isGoing = ap.goingIds.includes(accountId);
          const isMaybe = ap.maybeIds.includes(accountId);
          const isCantGo = ap.cantGoIds.includes(accountId);
          const attendeeNames = ap.goingIds.map((id) => memberNames[id] ?? "Member");
          const creatorName = memberNames[ap.creatorId] ?? "Member";
          const mapHref =
            ap.pin.latitude != null && ap.pin.longitude != null
              ? externalMapUrl(ap.pin.latitude, ap.pin.longitude, ap.pin.name)
              : null;

          return (
            <div className="tempo-pin-banner tempo-stagger" style={{ ["--i" as string]: 0 }}>
              {activePins.length > 1 && (
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", fontSize: 12 }}>
                  <span className="tempo-muted">{safeDeckIdx + 1} of {activePins.length} pins</span>
                  <button
                    type="button"
                    className="tempo-text-action"
                    style={{ fontSize: 12 }}
                    onClick={() => setPinDeckIdx((i) => (i + 1) % activePins.length)}
                  >
                    Next →
                  </button>
                </div>
              )}

              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)", flexShrink: 0 }}>
                  <LocationPinIcon size={20} />
                </span>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                    <strong style={{ fontSize: 15, overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                      {ap.pin.name}
                    </strong>
                    <span className="tempo-shared-frees-pill" style={{ fontSize: 11, padding: "2px 8px" }}>
                      {isSpot ? "Spot" : `${ap.goingIds.length} going`}
                    </span>
                  </div>
                  <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {formatPinWindow(ap.createdAt, ap.pin.untilEpochMs ?? ap.createdAt + 3_600_000)} · by {creatorName}
                  </div>
                </div>

                {attendeeNames.slice(0, 2).map((n, i) => (
                  <span
                    key={`${n}-${i}`}
                    className="tempo-avatar-circle"
                    style={{ width: 28, height: 28, background: avatarPastelColour(n), border: "none", marginLeft: 0 }}
                  >
                    {(n[0] ?? "?").toUpperCase()}
                  </span>
                ))}

                {mapHref && (
                  <a
                    href={mapHref}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="tempo-icon-pill tempo-pressable"
                    style={{ border: "1px solid var(--md-sys-color-outline)", color: "var(--tempo-meetup-teal, #7DD3DB)", textDecoration: "none" }}
                    aria-label="Directions"
                  >
                    <DirectionsIcon size={17} />
                  </a>
                )}
                {ap.creatorId === accountId && (
                  <button
                    type="button"
                    className="tempo-icon-pill tempo-pressable"
                    aria-label="Clear pin"
                    onClick={() => void clearPin(ap.pin.id)}
                  >
                    <CloseIcon size={16} />
                  </button>
                )}
              </div>

              {!isSpot && (
                <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isGoing ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "going")}
                  >
                    {isGoing && <CheckIcon size={14} />}
                    <span>Going</span>
                  </button>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isMaybe ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "maybe")}
                  >
                    {isMaybe && <CheckIcon size={14} />}
                    <span>Maybe</span>
                  </button>
                  <button
                    type="button"
                    className={`tempo-pill-btn tempo-pressable ${isCantGo ? "" : "tonal"}`}
                    style={{ height: 34, justifyContent: "center", fontSize: 13, padding: "0 10px" }}
                    onClick={() => void sendRsvp(ap.pin.id, "cant_go")}
                  >
                    {isCantGo && <CheckIcon size={14} />}
                    <span>Can&apos;t go</span>
                  </button>
                </div>
              )}
            </div>
          );
        })()}

        {/* Chat Messages or Empty Encrypted Notice */}
        <div className="tempo-chat-messages">
          {visibleMessages.length === 0 ? (
            <div className="tempo-bento-card" style={{ borderRadius: 24, display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "24px 18px", margin: "auto 0" }}>
              <SpinningShapeBadge size={54} fill="var(--md-sys-color-primary-container)" color="var(--md-sys-color-on-primary-container)">
                <ChatBubbleIcon size={22} />
              </SpinningShapeBadge>
              <strong style={{ fontSize: 16 }}>End-to-end encrypted thread</strong>
              <p className="tempo-muted" style={{ margin: 0, fontSize: 13, lineHeight: 1.45 }}>
                Messages, locations, and meet-up pins are encrypted on your device before leaving it.
              </p>
            </div>
          ) : (
            visibleMessages.map((m) => {
              const mine = m.senderId === accountId;
              const sender = memberNames[m.senderId] ?? "Member";
              const ts = formatClock(m.createdAt);

              if (m.payload.type === "pin" && m.payload.pin) {
                const p = m.payload.pin;
                const mapHref =
                  p.latitude != null && p.longitude != null
                    ? externalMapUrl(p.latitude, p.longitude, p.name)
                    : null;
                const pinTitle = m.payload.text?.trim() || (p.kind === "spot" ? `I'm at ${p.name}` : `Meet at ${p.name}?`);

                return (
                  <div
                    key={m.id}
                    style={{
                      alignSelf: mine ? "flex-end" : "flex-start",
                      width: "min(360px, 90%)",
                      display: "flex",
                      flexDirection: "column",
                      gap: 4,
                    }}
                  >
                    {!mine && (
                      <span style={{ fontSize: 11, fontWeight: 700, color: avatarPastelColour(sender), paddingLeft: 4 }}>
                        {sender}
                      </span>
                    )}
                    <div
                      style={{
                        borderRadius: mine ? "22px 22px 6px 22px" : "22px 22px 22px 6px",
                        padding: 14,
                        background: mine ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                        color: mine ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                        display: "flex",
                        flexDirection: "column",
                        gap: 10,
                      }}
                    >
                      <div style={{ fontWeight: 700, fontSize: 15 }}>{pinTitle}</div>
                      <div
                        style={{
                          borderRadius: 18,
                          border: "1px solid color-mix(in srgb, var(--tempo-meetup-teal, #7DD3DB) 55%, transparent)",
                          padding: 12,
                          display: "flex",
                          flexDirection: "column",
                          gap: 8,
                          background: "var(--md-sys-color-surface-container)",
                        }}
                      >
                        <div style={{ display: "flex", alignItems: "center", gap: 8 }}>
                          <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)" }}><LocationPinIcon size={18} /></span>
                          <div style={{ minWidth: 0 }}>
                            <strong style={{ fontSize: 14, color: "var(--md-sys-color-on-surface)" }}>{p.name}</strong>
                            {p.detail && <div className="tempo-muted" style={{ fontSize: 11 }}>{p.detail}</div>}
                          </div>
                        </div>
                        {p.note && <div style={{ fontSize: 12, fontStyle: "italic", opacity: 0.85 }}>{p.note}</div>}
                        {mapHref && (
                          <a
                            href={mapHref}
                            target="_blank"
                            rel="noopener noreferrer"
                            className="tempo-pill-btn tonal"
                            style={{ textDecoration: "none", justifyContent: "center", width: "100%", height: 36, color: "var(--tempo-meetup-teal, #7DD3DB)" }}
                          >
                            <DirectionsIcon size={16} />
                            <span>Directions</span>
                          </a>
                        )}
                      </div>
                    </div>
                    <span className="tempo-muted" style={{ fontSize: 11, alignSelf: mine ? "flex-end" : "flex-start" }}>{ts}</span>
                  </div>
                );
              }

              return (
                <div
                  key={m.id}
                  style={{
                    alignSelf: mine ? "flex-end" : "flex-start",
                    maxWidth: "85%",
                    display: "flex",
                    flexDirection: "column",
                    gap: 4,
                  }}
                >
                  {!mine && (
                    <span style={{ fontSize: 11, fontWeight: 700, color: avatarPastelColour(sender), paddingLeft: 4 }}>
                      {sender}
                    </span>
                  )}
                  <div
                    style={{
                      padding: "10px 15px",
                      borderRadius: mine ? "22px 22px 6px 22px" : "22px 22px 22px 6px",
                      background: mine ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                      color: mine ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                    }}
                  >
                    <div>{m.payload.text}</div>
                  </div>
                  <span className="tempo-muted" style={{ fontSize: 11, alignSelf: mine ? "flex-end" : "flex-start" }}>{ts}</span>
                </div>
              );
            })
          )}
        </div>

        {/* Sticky Composer */}
        <div className="tempo-chat-composer">
          <div className="tempo-composer-input-wrap">
            <input
              placeholder={`Message ${activeThread.title}...`}
              value={composer}
              onChange={(e) => setComposer(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") void sendText(); }}
            />
            <button
              type="button"
              className="tempo-icon-pill"
              style={{ width: 32, height: 32, background: "transparent", color: "var(--tempo-meetup-teal, #7DD3DB)" }}
              aria-label="Drop pin"
              onClick={() => {
                setDropPinThreadId(activeThreadId);
                setMapPickerOpen(true);
              }}
            >
              <AddLocationIcon size={19} />
            </button>
          </div>
          <button
            type="button"
            className="tempo-icon-pill tempo-pressable"
            style={{ width: 44, height: 44 }}
            disabled={sending || !composer.trim()}
            aria-label="Send message"
            onClick={() => void sendText()}
          >
            <SendNavIcon size={18} />
          </button>
        </div>

        <ModalSheet
          open={threadInfoOpen}
          onClose={() => setThreadInfoOpen(false)}
          title={activeThread.title}
          subtitle={`${activeThread.memberCount} members · End-to-end encrypted`}
        >
          <p className="tempo-muted" style={{ margin: 0, fontSize: 14 }}>
            Messages, meet-up pins, and RSVPs are encrypted on your device before reaching Tempo servers.
          </p>
          <button
            type="button"
            className="tempo-pill-btn tonal"
            onClick={() => {
              setThreadInfoOpen(false);
              setDropPinThreadId(activeThreadId);
              setMapPickerOpen(true);
            }}
          >
            <AddLocationIcon size={17} />
            <span>Drop meet-up pin</span>
          </button>
        </ModalSheet>
      </div>
    );
  };

  // Meet-ups Two-Pane Layout (inbox + active thread on desktop, drill-down on mobile)
  return (
    <div className={`tempo-two-pane tempo-meetups-layout ${hasOpenThread ? "has-detail" : "is-root"}`}>
      <div className="tempo-two-pane-list">
        {error && (
          <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>{error}</div>
        )}

      {/* Broadcast your spot (hidden when no friends/groups exist) */}
      {threadsList.length > 0 && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 0, display: "flex", flexDirection: "column", gap: 10 }}>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
            <strong style={{ fontSize: 16 }}>Broadcast your spot</strong>
            {ownFreeBlock && (
              <span style={{ fontSize: 12, fontWeight: 700, color: "var(--tempo-meetup-teal, #7DD3DB)" }}>
                Free {ownFreeBlock.time.end - minute}m
              </span>
            )}
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            {savedSpots.slice(0, 4).map((sp, i) => (
              <button
                key={sp.id}
                type="button"
                className={i === 0 ? "tempo-pill-btn tempo-pressable" : "tempo-pill-btn tonal tempo-pressable"}
                style={{ height: 36, fontSize: 13 }}
                onClick={() => {
                  const targetId = threadsList[0].id;
                  void sendPinToThread(targetId, {
                    id: crypto.randomUUID(),
                    name: sp.name,
                    detail: sp.detail,
                    latitude: sp.latitude,
                    longitude: sp.longitude,
                    iconKey: "place",
                    untilEpochMs: Date.now() + 2 * 3_600_000,
                    kind: "spot",
                  });
                }}
              >
                <LocationPinIcon size={15} />
                <span>{sp.name}</span>
              </button>
            ))}
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ height: 36, fontSize: 13 }}
              onClick={() => {
                if (threadsList.length === 1) {
                  setDropPinThreadId(threadsList[0].id);
                  setMapPickerOpen(true);
                } else {
                  setThreadPickOpen(true);
                }
              }}
            >
              <AddLocationIcon size={16} />
              <span>{savedSpots.length > 0 ? "Custom" : "Drop pin"}</span>
            </button>
          </div>
        </section>
      )}

      {/* Active threads */}
      <section className="tempo-stagger" style={{ ["--i" as string]: 1 }}>
        <div className="tempo-section-head">
          <h2>Active threads</h2>
        </div>

        {activeThreadsOnly.length === 0 ? (
          <div className="tempo-dashed-card" style={{ borderRadius: 24, flexDirection: "column", alignItems: "flex-start", gap: 10 }}>
            <div>
              <strong style={{ fontSize: 15 }}>No active threads yet</strong>
              <p className="tempo-muted" style={{ margin: "3px 0 0", fontSize: 13 }}>
                {threadsList.length === 0
                  ? "Add friends or create a group to start an encrypted thread."
                  : "Drop a pin or start chatting in a group to bring a thread here."}
              </p>
            </div>
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                if (threadsList.length === 0) navigate?.("/friends");
                else if (threadsList.length === 1) {
                  setDropPinThreadId(threadsList[0].id);
                  setMapPickerOpen(true);
                } else {
                  setThreadPickOpen(true);
                }
              }}
            >
              {threadsList.length === 0 ? "Open Friends" : "Drop a pin"}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
            {activeThreadsOnly.map((t) => (
              <div
                key={t.id}
                className="tempo-bento-card"
                style={{
                  display: "flex",
                  flexDirection: "column",
                  gap: 10,
                  border: t.activePinsCount > 0 ? "1.5px solid var(--tempo-meetup-teal, #7DD3DB)" : undefined,
                }}
              >
                <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                  <div>
                    <strong style={{ fontSize: 17 }}>{t.title}</strong>
                    <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{t.subtitle}</div>
                  </div>
                  {t.activePinsCount > 0 && (
                    <span className="tempo-shared-frees-pill">
                      {t.activePinsCount} live pin{t.activePinsCount > 1 ? "s" : ""}
                    </span>
                  )}
                </div>

                {t.lastMessages.length > 0 && (
                  <div style={{ borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 8, display: "flex", flexDirection: "column", gap: 6 }}>
                    {t.lastMessages.map((msg) => {
                      const mine = msg.senderId === accountId;
                      const sender = memberNames[msg.senderId] ?? "Member";
                      const body = msg.payload.type === "pin" ? `📍 ${msg.payload.pin?.name ?? "Pin"}` : msg.payload.text;
                      return (
                        <div
                          key={msg.id}
                          style={{
                            alignSelf: mine ? "flex-end" : "flex-start",
                            padding: "7px 12px",
                            borderRadius: 14,
                            background: mine ? "var(--md-sys-color-primary-container)" : "var(--md-sys-color-surface-container-high)",
                            color: mine ? "var(--md-sys-color-on-primary-container)" : "var(--md-sys-color-on-surface)",
                            maxWidth: "85%",
                          }}
                        >
                          {!mine && <span style={{ fontSize: 11, fontWeight: 700, color: avatarPastelColour(sender), marginRight: 6 }}>{sender}:</span>}
                          <span style={{ fontSize: 13, fontWeight: 600 }}>{body}</span>
                          <span className="tempo-muted" style={{ fontSize: 10, marginLeft: 8 }}>{formatClock(msg.createdAt)}</span>
                        </div>
                      );
                    })}
                  </div>
                )}

                <button
                  type="button"
                  className="tempo-pill-btn tempo-pressable"
                  style={{ width: "100%", justifyContent: "center", height: 42 }}
                  onClick={() => setActiveThreadId(t.id)}
                >
                  <ChatBubbleIcon size={17} />
                  <span>Open thread</span>
                </button>
              </div>
            ))}
          </div>
        )}
      </section>

      {/* Your groups */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 10 }}>
        <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
          <strong style={{ fontSize: 16 }}>Your groups</strong>
          <button
            type="button"
            className="tempo-icon-pill tempo-pressable"
            aria-label="New group"
            onClick={() => setCreateGroupOpen(true)}
          >
            <AddIcon size={18} />
          </button>
        </div>

        {groups.length === 0 ? (
          <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>No groups yet.</p>
        ) : (
          <div className="tempo-settings-list">
            {groups.map((g) => (
              <button
                key={g.id}
                type="button"
                className={`tempo-settings-row ${activeThreadId === g.id ? "is-active-desktop" : ""}`}
                onClick={() => setActiveThreadId(g.id)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    className="tempo-avatar-circle"
                    style={{ width: 38, height: 38, fontSize: 15, marginLeft: 0, border: "none", background: avatarPastelColour(g.name) }}
                  >
                    {(g.name.trim()[0] ?? "G").toUpperCase()}
                  </span>
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{g.name}</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>{g.members.length} members</div>
                  </div>
                </div>
                <span>→</span>
              </button>
            ))}
          </div>
        )}
      </section>
      </div>

      <div className="tempo-two-pane-detail">
        {renderThreadPane()}
      </div>

      {/* Pick Thread to Drop Pin */}
      <ModalSheet
        open={threadPickOpen}
        onClose={() => setThreadPickOpen(false)}
        title="Drop a pin"
        subtitle="Choose which thread receives your location spot"
      >
        <div className="tempo-settings-list">
          {threadsList.map((t) => (
            <button
              key={t.id}
              type="button"
              className="tempo-settings-row"
              onClick={() => {
                setThreadPickOpen(false);
                setDropPinThreadId(t.id);
                setMapPickerOpen(true);
              }}
            >
              <div>
                <div style={{ fontWeight: 700 }}>{t.title}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{t.subtitle}</div>
              </div>
              <span>→</span>
            </button>
          ))}
        </div>
      </ModalSheet>

      {/* Create Group Bottom Drawer */}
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
          <label className="tempo-field-label" htmlFor="meetup-grp-name">Group name</label>
          <input
            id="meetup-grp-name"
            className="tempo-input"
            maxLength={40}
            placeholder="e.g. Lunch crew"
            value={newGroupName}
            onChange={(e) => setNewGroupName(e.target.value)}
          />
        </div>
      </ModalSheet>

      {mapPickerOpen && dropPinThreadId && (
        <ErrorBoundary
          title="Map picker couldn't load"
          onClose={() => setMapPickerOpen(false)}
        >
          <Suspense fallback={null}>
            <MapPickerModal
              open={mapPickerOpen}
              isDark={isDark}
              onClose={() => setMapPickerOpen(false)}
              onSubmitPin={(pin) => void sendPinToThread(dropPinThreadId, pin)}
            />
          </Suspense>
        </ErrorBoundary>
      )}
    </div>
  );
}
