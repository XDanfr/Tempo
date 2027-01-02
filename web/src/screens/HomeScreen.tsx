import { lazy, Suspense, useEffect, useMemo, useState } from "react";
import { evaluateAchievements } from "../core/achievements";
import {
  addDaysIso,
  collectionOwnAppearance,
  collectionProgressMode,
  currentMinuteLocal,
  displayDate,
  getNow,
  isReadOnlyTimetable,
  isoDayOfWeek,
  minuteLabel,
  selectedPreset,
  sessionWord,
  Timetable,
  TimeSpan,
  todayIsoLocal,
} from "../core/model";
import { overview, Progress, ScheduleBlock, ScheduleResolver, sharedFrees, weekOverview } from "../core/schedule";
import { argbToHex, breakAccentArgb, hexToArgb, subjectForeground } from "../design/theme";
import { renderWeeklyRecapStoryCard } from "../export/socialCards";
import { ShareCardModal } from "../components/ShareCardModal";
import { localizedAchievementDetail, localizedAchievementTitle, localizedSessionWord, t as translate, useI18n } from "../i18n";
import { plusPlugin } from "../plus";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import {
  AddLocationIcon,
  avatarPastelColour,
  CalendarIcon,
  CheckIcon,
  CircularProgressRing,
  ClockIcon,
  ExpandMoreIcon,
  EyeIcon,
  FriendAvatarStack,
  HourglassIcon,
  LockIcon,
  ScallopedBadge,
  SendNavIcon,
  ShareIcon,
  SpinningShapeBadge,
  StarIcon,
  TrophyIcon,
} from "../components/Icons";
import { ConfettiCanvas } from "../components/ConfettiCanvas";
import { ErrorBoundary } from "../components/ErrorBoundary";
import { SubjectIconSvg } from "../components/SubjectIconSvg";
import { fetchFriends, fetchGroups } from "../services/social";
import { fetchThreadMessages, resolveActivePins, resolveThreadKey, sendThreadMessage } from "../services/chat";
import { ShareStore } from "../services/shareSync";

const MapPickerModal = lazy(() =>
  import("../components/MapPickerModal").then((m) => ({ default: m.MapPickerModal })),
);

interface HomeScreenProps {
  timetable: Timetable;
  readOnly?: boolean;
  navigate: (to: string) => void;
  onEditBlock: (block: ScheduleBlock) => void;
  onAddSession: (span?: TimeSpan) => void;
}

const FAVOURITES_STORAGE_KEY = "tempo-favourite-people";

function readStoredFavourites(): string[] {
  try {
    const raw = localStorage.getItem(FAVOURITES_STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed.filter((x): x is string => typeof x === "string") : [];
  } catch {
    return [];
  }
}

function useMinuteNow(): Date {
  const [now, setNow] = useState(() => getNow());
  useEffect(() => {
    let timer = 0;
    const scheduleNext = () => {
      const msToNextMin = 60_000 - (Date.now() % 60_000) + 50;
      timer = window.setTimeout(() => {
        setNow(getNow());
        scheduleNext();
      }, msToNextMin);
    };
    scheduleNext();
    return () => window.clearTimeout(timer);
  }, []);
  return now;
}

const SHORT_WEEKDAY_KEYS = [
  "weekday_short_sun",
  "weekday_short_mon",
  "weekday_short_tue",
  "weekday_short_wed",
  "weekday_short_thu",
  "weekday_short_fri",
  "weekday_short_sat",
] as const;

const SHORT_MONTH_KEYS = [
  "wh_month_short_jan",
  "wh_month_short_feb",
  "wh_month_short_mar",
  "wh_month_short_apr",
  "wh_month_short_may",
  "wh_month_short_jun",
  "wh_month_short_jul",
  "wh_month_short_aug",
  "wh_month_short_sep",
  "wh_month_short_oct",
  "wh_month_short_nov",
  "wh_month_short_dec",
] as const;

function formatShortHomeDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  const wd = translate(SHORT_WEEKDAY_KEYS[dt.getUTCDay()]);
  const mon = translate(SHORT_MONTH_KEYS[dt.getUTCMonth()]);
  return translate("wh_home_short_date", { weekday: wd, day: d, month: mon });
}

function formatRemaining(minutes: number): string {
  if (minutes < 60) return translate("wh_remaining_min", { minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0
    ? translate("wh_remaining_h", { hours: h })
    : translate("wh_remaining_hm", { hours: h, minutes: m });
}

function formatDur(minutes: number): string {
  if (minutes < 60) return translate("wh_dur_m", { minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0
    ? translate("wh_dur_h", { hours: h })
    : translate("wh_dur_hm", { hours: h, minutes: m });
}

export function HomeScreen({ timetable, readOnly, navigate, onEditBlock, onAddSession }: HomeScreenProps) {
  const { t } = useI18n();
  const { collection, update, select, setSelectedDate, setTimetableIsWeek, setShowTimetables, info, showError } = useTempoStore();
  const { accountId, vaultKey, accountStatus } = useAccountStore();
  const entitled = isPlusEntitled(accountStatus);
  const openAssignmentsCount = (timetable.assignments ?? []).filter((a) => !a.completed).length;

  const isReadOnly = readOnly ?? isReadOnlyTimetable(timetable);
  const ownEntry = useMemo(
    () => collection?.timetables.find((entry) => !isReadOnlyTimetable(entry.timetable)) ?? null,
    [collection],
  );

  const now = useMinuteNow();
  const todayIso = todayIsoLocal(now);
  const minute = currentMinuteLocal(now);
  const signedIn = Boolean(accountId && vaultKey);

  const [favourites] = useState<string[]>(readStoredFavourites);
  const [mapPickerOpen, setMapPickerOpen] = useState(false);
  const [shareCard, setShareCard] = useState<{ title: string; filenameBase: string; renderCanvas: () => HTMLCanvasElement } | null>(null);
  const [defaultThreadId, setDefaultThreadId] = useState<string | null>(null);
  const [groupsSummary, setGroupsSummary] = useState<Array<{ id: string; name: string }>>([]);
  const [livePins, setLivePins] = useState<Array<{ threadTitle: string; place: string; goingCount: number; creator: string; note?: string; expiresAt: number }>>([]);
  const [hasOwnedShare, setHasOwnedShare] = useState(false);

  const progressMode = collection ? collectionProgressMode(collection) : timetable.progress;
  const achievementsEnabled = collection?.achievements ?? true;
  const ownAppearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;

  const people = useMemo(
    () =>
      (collection?.timetables ?? [])
        .filter((t) => t.id !== collection?.activeId && t.timetable.onboarded && t.timetable.person)
        .map((t) => ({ id: t.id, name: t.timetable.person!, timetable: t.timetable })),
    [collection],
  );

  useEffect(() => {
    let cancelled = false;
    void ShareStore.allOwned()
      .then((owned) => {
        if (!cancelled) setHasOwnedShare(Object.keys(owned).length > 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [collection]);

  // Resolve live meet-up pins and groups when signed in
  useEffect(() => {
    if (!accountId || !vaultKey) {
      setLivePins([]);
      setGroupsSummary([]);
      setDefaultThreadId(null);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const [fSnap, gList] = await Promise.all([fetchFriends(vaultKey), fetchGroups()]);
        if (cancelled) return;
        setGroupsSummary(gList.map((g) => ({ id: g.id, name: g.name })));
        setDefaultThreadId(gList[0]?.id ?? null);
        const names: Record<string, string> = { [accountId]: collection?.profileName || translate("profile_title") };
        for (const f of fSnap.friends) names[f.accountId] = f.profile?.name || f.displayName || translate("wh_friend_fallback");
        for (const g of gList) {
          for (const m of g.members) {
            if (m.entry?.name) names[m.accountId] = m.entry.name;
          }
        }
        const collected: Array<{ threadTitle: string; place: string; goingCount: number; creator: string; note?: string; expiresAt: number }> = [];
        for (const g of gList.slice(0, 4)) {
          const key = await resolveThreadKey(accountId, vaultKey, g.id);
          if (!key) continue;
          const msgs = await fetchThreadMessages(g.id, key, []);
          const pins = resolveActivePins(msgs);
          for (const ap of pins) {
            collected.push({
              threadTitle: g.name,
              place: ap.pin.name,
              goingCount: ap.goingIds.length,
              creator: names[ap.creatorId] ?? translate("wh_member_fallback"),
              note: ap.pin.note,
              expiresAt: ap.pin.untilEpochMs ?? ap.createdAt + 3_600_000,
            });
          }
        }
        if (!cancelled) setLivePins(collected);
      } catch {
        // non-blocking
      }
    })();
    return () => { cancelled = true; };
  }, [accountId, vaultKey, collection?.profileName]);

  const dayOverview = useMemo(() => overview(timetable, todayIso, minute), [timetable, todayIso, minute]);
  const wkOverview = useMemo(() => weekOverview(timetable, todayIso, minute), [timetable, todayIso, minute]);
  const todayBlocks = useMemo(() => ScheduleResolver.resolveDate(timetable, todayIso), [timetable, todayIso]);
  const todaySharedFrees = useMemo(() => sharedFrees(timetable, people, todayIso), [timetable, people, todayIso]);

  const achResult = useMemo(
    () => evaluateAchievements(collection, timetable, todayIso, people, hasOwnedShare),
    [collection, timetable, todayIso, people, hasOwnedShare],
  );
  const summary = useMemo(
    () => (progressMode !== "OFF" ? Progress.summary(timetable, todayIso, achResult.bonusXp) : null),
    [timetable, todayIso, progressMode, achResult.bonusXp],
  );
  const mondayIso = addDaysIso(todayIso, -(isoDayOfWeek(todayIso) - 1));
  const recap = useMemo(() => Progress.weekRecap(timetable, mondayIso), [timetable, mondayIso]);

  const freeRightNowNames = useMemo(
    () =>
      people
        .filter((p) => overview(p.timetable, todayIso, minute).current?.kind === "free")
        .map((p) => p.name),
    [people, todayIso, minute],
  );

  const upcomingBlocks = useMemo(
    () =>
      todayBlocks.filter(
        (b) => (b.kind === "lesson" || b.kind === "free") && b.time.end > minute,
      ),
    [todayBlocks, minute],
  );

  const favouriteFriends = people.filter((p) => favourites.includes(p.id) || favourites.includes(p.name));
  const current = dayOverview.current;
  const hasTodayBlocks = todayBlocks.some((b) => b.kind === "lesson" || b.kind === "break");
  const isDoneForToday = current === null && hasTodayBlocks && upcomingBlocks.length === 0;

  const isDark =
    ownAppearance.mode === "DARK" ||
    (ownAppearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const toggleCheckIn = (sessionId: string) => {
    if (isReadOnly) return;
    const already = timetable.checkIns.some((c) => c.date === todayIso && c.sessionId === sessionId);
    void update(already ? t("wh_undo_removed_checkin") : t("home_checked_in"), (tt) => ({
      ...tt,
      checkIns: already
        ? tt.checkIns.filter((c) => !(c.date === todayIso && c.sessionId === sessionId))
        : [...tt.checkIns, { date: todayIso, sessionId }],
    }));
  };

  // Hero card colors match Android BentoNowHeroCard
  let heroBg = "var(--md-sys-color-secondary-container)";
  let heroFg = "var(--md-sys-color-on-secondary-container)";
  if (current?.kind === "lesson") {
    heroBg = argbToHex(current.subject.colour);
    heroFg = subjectForeground(current.subject.colour);
  } else if (current?.kind === "break") {
    const acc = breakAccentArgb(current.scheduled.kind);
    heroBg = argbToHex(acc);
    heroFg = subjectForeground(acc);
  } else if (!current && dayOverview.next && dayOverview.next.date === todayIso) {
    heroBg = argbToHex(dayOverview.next.lesson.subject.colour);
    heroFg = subjectForeground(dayOverview.next.lesson.subject.colour);
  } else if (isDoneForToday) {
    heroBg = "var(--md-sys-color-primary-container)";
    heroFg = "var(--md-sys-color-on-primary-container)";
  }

  const showPulse = signedIn && (freeRightNowNames.length > 0 || livePins.length > 0);
  const unlockedList = achResult.items.filter((a) => a.unlocked);
  const latestUnlocked = unlockedList[unlockedList.length - 1] ?? null;
  const nextLocked = achResult.items.find((a) => !a.unlocked) ?? null;
  const showAchievementsCard = achievementsEnabled && progressMode !== "OFF" && unlockedList.length > 0;
  const hasSecondaryColumn =
    (!signedIn && people.length > 0) ||
    signedIn ||
    livePins.length > 0 ||
    Boolean(!isReadOnly && summary && progressMode === "STREAKS") ||
    showAchievementsCard;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
      {/* Date + Active Timetable Selector Subtitle */}
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", flexWrap: "wrap", gap: 8, marginTop: -2 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <span className="tempo-muted" style={{ fontSize: 13, fontWeight: 600 }}>
            {formatShortHomeDate(todayIso)}
          </span>
          <span className="tempo-muted" style={{ fontSize: 13 }}>·</span>
          <button
            type="button"
            className="tempo-text-action"
            style={{ padding: "2px 4px", fontSize: 13 }}
            onClick={() => setShowTimetables(true)}
          >
            <span>{timetable.name}</span>
            <ExpandMoreIcon size={15} />
          </button>
        </div>
        {!isReadOnly && plusPlugin.isPluginInstalled && (
          <button
            type="button"
            className={`tempo-choice-chip tempo-pressable ${!entitled ? "tempo-plus-gated-chip" : ""}`}
            style={{ height: 32, padding: "0 12px", fontSize: 12.5, fontWeight: 700 }}
            onClick={() => window.dispatchEvent(new CustomEvent("tempo:open-assignments"))}
          >
            <CheckIcon size={14} />
            <span>
              Assignments
              {entitled && openAssignmentsCount > 0 ? ` · ${openAssignmentsCount}` : ""}
            </span>
            {!entitled && <span className="tempo-plus-inline-pip" aria-hidden="true">+</span>}
          </button>
        )}
      </div>

      {isReadOnly && (
        <section
          aria-label={t("wh_view_only")}
          className="tempo-readonly-banner tempo-stagger"
          style={
            hasSecondaryColumn
              ? { ["--i" as string]: 0 }
              : { ["--i" as string]: 0, maxWidth: 680, width: "100%", margin: "0 auto" }
          }
        >
          <div className="tempo-readonly-banner-main">
            <span className="tempo-readonly-banner-icon" aria-hidden="true">
              <EyeIcon size={18} />
            </span>
            <div className="tempo-readonly-banner-text">
              <span className="tempo-readonly-banner-title">
                {timetable.person
                  ? t("wh_viewing_friend_timetable", { name: timetable.person })
                  : t("wh_viewing_timetable", { name: timetable.name })}
              </span>
              <span className="tempo-readonly-banner-subtitle">
                {t("wh_view_only_edits_disabled")}
              </span>
            </div>
          </div>
          {ownEntry && (
            <button
              type="button"
              className="tempo-pill-btn tempo-pressable"
              style={{ height: 34, fontSize: 12, padding: "0 16px", flexShrink: 0 }}
              onClick={() => void select(ownEntry.id)}
            >
              {t("wh_switch_to_mine")}
            </button>
          )}
        </section>
      )}

      <div className={hasSecondaryColumn ? "tempo-bento-grid is-asymmetric" : "tempo-narrow-centered"}>
        {/* Primary Left Column: Hero, Build CTA, Today's rhythm */}
        <div className="tempo-bento-col">
          {/* Hero + Optional 3:2 Bento Pulse */}
          <div className={`tempo-bento-hero-row ${showPulse ? "has-pulse" : ""} tempo-stagger`} style={{ ["--i" as string]: 0 }}>
        <section
          className="tempo-bento-card tempo-hero-card"
          style={{
            position: "relative",
            overflow: "hidden",
            background: heroBg,
            color: heroFg,
            border: "none",
            padding: "20px",
            cursor: "pointer",
          }}
          onClick={() => {
            setSelectedDate(todayIso);
            setTimetableIsWeek(false);
            navigate("/timetable");
          }}
        >
          <ConfettiCanvas
            active={!isReadOnly && isDoneForToday && timetable.sessions.length > 0}
            dateIso={todayIso}
            feel={ownAppearance.feel}
            progressMode={progressMode}
          />

          {current?.kind === "lesson" ? (
            <div style={{ display: "flex", alignItems: "center", gap: 16 }}>
              <CircularProgressRing
                size={64}
                progress={(minute - current.time.start) / Math.max(1, current.time.end - current.time.start)}
              >
                <span className="tempo-subject-icon-medallion is-hero">
                  <SubjectIconSvg icon={current.subject.icon} size={24} />
                </span>
              </CircularProgressRing>
              <div style={{ minWidth: 0, flex: 1 }}>
                <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>{current.subject.name}</div>
                <div style={{ display: "flex", flexWrap: "wrap", gap: 6, marginTop: 6 }}>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, background: "rgba(0,0,0,0.12)", padding: "3px 9px", borderRadius: 999 }}>
                    <HourglassIcon size={13} />
                    {formatRemaining(current.time.end - minute)}
                  </span>
                  <span style={{ display: "inline-flex", alignItems: "center", gap: 4, fontSize: 12, fontWeight: 600, background: "rgba(0,0,0,0.12)", padding: "3px 9px", borderRadius: 999 }}>
                    <ClockIcon size={13} />
                    {minuteLabel(current.time.start)}–{minuteLabel(current.time.end)}
                  </span>
                  {ownAppearance.showLocations && current.location && (
                    <span style={{ fontSize: 12, fontWeight: 600, background: "rgba(0,0,0,0.12)", padding: "3px 9px", borderRadius: 999 }}>
                      {current.location}
                    </span>
                  )}
                </div>
                {!isReadOnly && progressMode === "STREAKS" && (
                  <button
                    type="button"
                    className="tempo-pill-btn tonal"
                    style={{ marginTop: 10, height: 32, fontSize: 12 }}
                    onClick={(e) => {
                      e.stopPropagation();
                      toggleCheckIn(current.session.id);
                    }}
                  >
                    {timetable.checkIns.some((c) => c.date === todayIso && c.sessionId === current.session.id)
                      ? `✓ ${t("home_checked_in")}`
                      : t("home_check_in")}
                  </button>
                )}
              </div>
            </div>
          ) : current?.kind === "break" ? (
            <>
              <SubjectIconSvg icon={current.scheduled.kind === "LUNCH" ? "LUNCH" : current.scheduled.kind === "CHANGEOVER" ? "CHANGEOVER" : "BREAK"} size={24} />
              <h2 style={{ margin: "10px 0 4px", fontSize: 23, fontWeight: 700 }}>{current.scheduled.name}</h2>
              <p style={{ margin: 0, opacity: 0.85, fontSize: 14 }}>
                {minuteLabel(current.time.start)}–{minuteLabel(current.time.end)} · {formatRemaining(current.time.end - minute)}
                {dayOverview.next ? ` · ${t("wh_next_inline", { subject: dayOverview.next.lesson.subject.name })}` : ""}
              </p>
            </>
          ) : current?.kind === "free" ? (
            <>
              <CalendarIcon size={24} />
              <h2 style={{ margin: "10px 0 4px", fontSize: 23, fontWeight: 700 }}>{t("wh_free_period")}</h2>
              <p style={{ margin: isReadOnly ? 0 : "0 0 10px", opacity: 0.85, fontSize: 14 }}>
                {t("wh_free_until", { time: minuteLabel(current.time.end) })}
                {dayOverview.next
                  ? ` · ${t("wh_next_at_inline", {
                      subject: dayOverview.next.lesson.subject.name,
                      time: minuteLabel(dayOverview.next.startMinute),
                    })}`
                  : ""}
              </p>
              {!isReadOnly && (
                <button
                  type="button"
                  className="tempo-pill-btn"
                  style={{ height: 34, fontSize: 13 }}
                  onClick={(e) => { e.stopPropagation(); onEditBlock(current); }}
                >
                  {t("wh_fill_this_gap")}
                </button>
              )}
            </>
          ) : isDoneForToday ? (
            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <CheckIcon size={24} />
                <h2 style={{ margin: 0, fontSize: 23, fontWeight: 700 }}>{t("wh_done_for_today")}</h2>
              </div>
              <p style={{ margin: 0, fontSize: 14, opacity: 0.85 }}>
                {t("wh_done_for_today_desc")}
              </p>
              {signedIn && (
                <button
                  type="button"
                  className="tempo-pill-btn tonal"
                  style={{ alignSelf: "flex-start", height: 34, fontSize: 13 }}
                  onClick={(e) => { e.stopPropagation(); navigate("/meetups"); }}
                >
                  {t("wh_meetups_and_chat")}
                </button>
              )}
            </div>
          ) : dayOverview.next ? (
            <>
              <CalendarIcon size={24} />
              <h2 style={{ margin: "10px 0 4px", fontSize: 23, fontWeight: 700 }}>
                {t("wh_up_next_subject", { subject: dayOverview.next.lesson.subject.name })}
              </h2>
              <p style={{ margin: 0, opacity: 0.85, fontSize: 14 }}>
                {dayOverview.next.date === todayIso
                  ? t("wh_today_at_in_min", {
                      time: minuteLabel(dayOverview.next.startMinute),
                      minutes: dayOverview.next.startMinute - minute,
                    })
                  : t("wh_date_at_time", {
                      date: displayDate(dayOverview.next.date),
                      time: minuteLabel(dayOverview.next.startMinute),
                    })}
                {ownAppearance.showLocations && dayOverview.next.lesson.location ? ` · ${dayOverview.next.lesson.location}` : ""}
              </p>
            </>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 12 }}>
              <CalendarIcon size={26} />
              <h2 style={{ margin: 0, fontSize: 23, fontWeight: 700, letterSpacing: "-0.02em" }}>
                {t("wh_nothing_scheduled")}
              </h2>
              {!isReadOnly && wkOverview.status === "EMPTY" && (
                <button
                  type="button"
                  className="tempo-pill-btn"
                  style={{ alignSelf: "flex-start", height: 34, fontSize: 13 }}
                  onClick={(e) => { e.stopPropagation(); onAddSession(); }}
                >
                  {t("wh_add_session_word", { word: localizedSessionWord(sessionWord(timetable)) })}
                </button>
              )}
            </div>
          )}
        </section>

        {showPulse && (
          <button
            type="button"
            className="tempo-bento-card tempo-pressable"
            style={{
              background: "var(--md-sys-color-primary-container)",
              color: "var(--md-sys-color-on-primary-container)",
              border: "none",
              textAlign: "left",
              display: "flex",
              flexDirection: "column",
              justifyContent: "space-between",
              gap: 10,
              cursor: "pointer",
            }}
            onClick={() => navigate("/meetups")}
          >
            <FriendAvatarStack names={freeRightNowNames} maxVisible={3} />
            <div>
              <div style={{ fontWeight: 700, fontSize: 18 }}>
                {freeRightNowNames.length > 0
                  ? t("wh_count_free", { count: freeRightNowNames.length })
                  : t("nav_meetups")}
              </div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>
                {livePins.length > 0
                  ? t("wh_count_pins_live", { count: livePins.length })
                  : t("wh_tap_to_ping_friends")}
              </div>
            </div>
          </button>
        )}
      </div>

          {/* Empty Timetable Build CTA */}
          {timetable.sessions.length === 0 && !isReadOnly && (
            <button
              type="button"
              className="tempo-account-gate tempo-pressable tempo-stagger"
              style={{ ["--i" as string]: 1, border: "none", textAlign: "left", cursor: "pointer", width: "100%", flexDirection: "row", alignItems: "center" }}
              onClick={() => onAddSession()}
            >
              <SpinningShapeBadge size={52}>
                <CalendarIcon size={22} />
              </SpinningShapeBadge>
              <div style={{ flex: 1 }}>
                <div style={{ fontWeight: 700, fontSize: 18 }}>{t("wh_build_timetable")}</div>
                <div style={{ fontSize: 13, opacity: 0.85 }}>
                  {t("wh_build_timetable_desc", { word: localizedSessionWord(sessionWord(timetable)) })}
                </div>
              </div>
              <span style={{ fontSize: 18, fontWeight: 700 }}>→</span>
            </button>
          )}

          {/* Today's rhythm (hidden when day is done; upcoming lessons & free periods only) */}
          {!isDoneForToday && (
            <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2 }}>
              <div className="tempo-section-head" style={{ marginTop: 0 }}>
                <h2>{t("wh_todays_rhythm")}</h2>
                <button
                  type="button"
                  className="tempo-text-action"
                  onClick={() => { setSelectedDate(todayIso); setTimetableIsWeek(false); navigate("/timetable"); }}
                >
                  {t("wh_full_timetable")}
                </button>
              </div>

              {upcomingBlocks.length === 0 ? (
                <div className="tempo-dashed-card" style={{ justifyContent: "space-between" }}>
                  <span className="tempo-muted" style={{ fontSize: 14 }}>{t("home_nothing_scheduled")}</span>
                  {!isReadOnly && (
                    <button
                      type="button"
                      className="tempo-text-action"
                      onClick={() => { setSelectedDate(todayIso); setTimetableIsWeek(false); navigate("/timetable"); }}
                    >
                      {t("wh_plan_day")}
                    </button>
                  )}
                </div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {upcomingBlocks.slice(0, 5).map((b, i) => {
                    if (b.kind === "lesson") {
                      const bg = argbToHex(b.subject.colour);
                      const fg = subjectForeground(b.subject.colour);
                      const rowStyle = {
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "space-between",
                        gap: 10,
                        padding: "10px 14px",
                        borderRadius: 14,
                        border: "none",
                        background: bg,
                        color: fg,
                        fontFamily: "var(--tempo-font)",
                        textAlign: "left" as const,
                        cursor: isReadOnly ? "default" : "pointer",
                      };
                      const rowContent = (
                        <>
                          <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14 }}>
                            {ownAppearance.showIcons && (
                              <span className="tempo-subject-icon-medallion is-sm">
                                <SubjectIconSvg icon={b.subject.icon} size={16} />
                              </span>
                            )}
                            <span>{b.subject.name}</span>
                            {ownAppearance.showLocations && b.location && (
                              <span style={{ opacity: 0.78, fontSize: 12 }}>· {b.location}</span>
                            )}
                          </span>
                          <span style={{ fontSize: 12, fontWeight: 600, opacity: 0.85 }}>
                            {minuteLabel(b.time.start)}–{minuteLabel(b.time.end)}
                          </span>
                        </>
                      );
                      if (isReadOnly) {
                        return (
                          <div key={`rhythm-${b.session.id}-${i}`} style={rowStyle}>
                            {rowContent}
                          </div>
                        );
                      }
                      return (
                        <button
                          key={`rhythm-${b.session.id}-${i}`}
                          type="button"
                          onClick={() => onEditBlock(b)}
                          style={rowStyle}
                        >
                          {rowContent}
                        </button>
                      );
                    }
                    const overlapNames = Array.from(
                      new Set(
                        todaySharedFrees
                          .filter((sf) => sf.time.start < b.time.end && b.time.start < sf.time.end)
                          .flatMap((sf) => sf.people),
                      ),
                    );
                    const freeContent = (
                      <>
                        <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontSize: 13 }}>
                          <SendNavIcon size={15} />
                          <span>
                            {t("wh_dur_free", { duration: formatDur(b.time.end - b.time.start) })}
                            {overlapNames.length > 0 ? ` · ${t("wh_count_too", { count: overlapNames.length })}` : ""}
                          </span>
                        </span>
                        {overlapNames.length > 0 ? (
                          <FriendAvatarStack names={overlapNames} />
                        ) : !isReadOnly && signedIn ? (
                          <span className="tempo-muted" style={{ fontSize: 12 }}>{t("wh_tap_to_pin_spot")}</span>
                        ) : null}
                      </>
                    );
                    if (isReadOnly) {
                      return (
                        <div
                          key={`rhythm-free-${b.time.start}-${i}`}
                          className="tempo-dashed-card"
                          style={{ width: "100%", borderRadius: 14, padding: "10px 14px", justifyContent: "space-between", cursor: "default", color: "var(--md-sys-color-on-surface)" }}
                        >
                          {freeContent}
                        </div>
                      );
                    }
                    return (
                      <button
                        key={`rhythm-free-${b.time.start}-${i}`}
                        type="button"
                        className="tempo-dashed-card"
                        style={{ width: "100%", borderRadius: 14, padding: "10px 14px", justifyContent: "space-between", cursor: "pointer", color: "var(--md-sys-color-on-surface)" }}
                        onClick={() => (signedIn && defaultThreadId ? setMapPickerOpen(true) : onEditBlock(b))}
                      >
                        {freeContent}
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}
        </div>

        {/* Secondary Right Column: Social, Progress, Achievements */}
        {hasSecondaryColumn && (
          <div className="tempo-bento-col tempo-bento-aside">
            {/* Signed-out Shared Frees Card when imported/saved friends exist */}
            {!signedIn && people.length > 0 && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 1 }}>
          <div className="tempo-section-head" style={{ marginTop: 0 }}>
            <h2>{t("wh_shared_frees")}</h2>
            <button type="button" className="tempo-text-action" onClick={() => navigate("/compare")}>
              {t("wh_compare_arrow")}
            </button>
          </div>
          {todaySharedFrees.length === 0 ? (
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>
              {t("wh_no_overlapping_today", { names: people.map((p) => p.name).join(", ") })}
            </p>
          ) : (
            <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
              {todaySharedFrees.slice(0, 3).map((sf) => (
                <div key={`${sf.time.start}-${sf.time.end}`} style={{ display: "flex", justifyContent: "space-between", alignItems: "center", fontSize: 14 }}>
                  <FriendAvatarStack names={sf.people} suffixText={sf.people.join(", ")} />
                  <span className="tempo-muted" style={{ fontSize: 12 }}>{minuteLabel(sf.time.start)}–{minuteLabel(sf.time.end)}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Signed-In Favourites (horizontal pills) */}
      {signedIn && (
        <section className="tempo-stagger" style={{ ["--i" as string]: 1 }}>
          <div className="tempo-section-head">
            <h2>{t("wh_favourites")}</h2>
            <button type="button" className="tempo-text-action" onClick={() => navigate("/friends")}>
              <StarIcon size={16} filled={favouriteFriends.length > 0} />
              <span>{t("wh_edit_favourites")}</span>
            </button>
          </div>

          {favouriteFriends.length === 0 && groupsSummary.length === 0 ? (
            <div className="tempo-dashed-card">
              <span style={{ color: "var(--md-sys-color-primary)", flexShrink: 0 }}>
                <StarIcon size={20} />
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{t("wh_no_favourites_yet")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>
                  {t("wh_star_friends_hint")}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 8, overflowX: "auto", paddingBottom: 4 }}>
              {favouriteFriends.map((person) => {
                const ov = overview(person.timetable, todayIso, minute);
                const isFreeNow = ov.current?.kind === "free";
                const statusText = isFreeNow
                  ? t("wh_free_now")
                  : ov.current?.kind === "lesson"
                    ? ov.current.subject.name
                    : ov.next
                      ? ov.next.lesson.subject.name
                      : t("wh_off_today");
                return (
                  <button
                    key={person.id}
                    type="button"
                    className="tempo-choice-chip tempo-pressable"
                    style={{
                      flexShrink: 0,
                      borderColor: isFreeNow ? "var(--tempo-meetup-teal, #7DD3DB)" : undefined,
                      padding: "6px 12px 6px 6px",
                    }}
                    onClick={() => navigate("/compare")}
                  >
                    <span className="tempo-avatar-circle" style={{ background: avatarPastelColour(person.name), border: "none", marginLeft: 0 }}>
                      {(person.name[0] ?? "?").toUpperCase()}
                    </span>
                    <span style={{ fontWeight: 700 }}>{person.name}</span>
                    <span className="tempo-muted" style={{ fontSize: 12 }}>· {statusText}</span>
                  </button>
                );
              })}
              {groupsSummary.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  className="tempo-choice-chip tempo-pressable"
                  style={{ flexShrink: 0, padding: "6px 12px 6px 6px" }}
                  onClick={() => navigate("/meetups")}
                >
                  <span className="tempo-avatar-circle" style={{ background: avatarPastelColour(g.name), border: "none", marginLeft: 0 }}>
                    {(g.name[0] ?? "G").toUpperCase()}
                  </span>
                  <span style={{ fontWeight: 700 }}>{g.name}</span>
                </button>
              ))}
            </div>
          )}
        </section>
      )}

      {/* Who's where right now (hidden when signed out & empty) */}
      {(signedIn || livePins.length > 0) && (
        <section className="tempo-stagger" style={{ ["--i" as string]: 2 }}>
          <div className="tempo-section-head">
            <h2>{t("wh_whos_where_now")}</h2>
            <button
              type="button"
              className="tempo-text-action"
              onClick={() => {
                if (defaultThreadId) setMapPickerOpen(true);
                else navigate("/meetups");
              }}
            >
              <AddLocationIcon size={16} />
              <span>{t("wh_drop_pin")}</span>
            </button>
          </div>

          {livePins.length === 0 ? (
            <div className="tempo-dashed-card">
              <span style={{ color: "var(--tempo-meetup-teal, #7DD3DB)", flexShrink: 0 }}>
                <SendNavIcon size={18} />
              </span>
              <div>
                <div style={{ fontWeight: 700, fontSize: 15 }}>{t("wh_no_pins_live")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>
                  {t("wh_drop_pin_hint")}
                </div>
              </div>
            </div>
          ) : (
            <div style={{ display: "flex", gap: 10, overflowX: "auto", paddingBottom: 4 }}>
              {livePins.map((pin, idx) => {
                const remMin = Math.max(0, Math.round((pin.expiresAt - Date.now()) / 60_000));
                return (
                  <button
                    key={`${pin.place}-${idx}`}
                    type="button"
                    className="tempo-bento-card tempo-pressable"
                    style={{
                      minWidth: 210,
                      maxWidth: 250,
                      flexShrink: 0,
                      borderRadius: 24,
                      border: "1.5px solid color-mix(in srgb, var(--tempo-meetup-teal, #7DD3DB) 60%, transparent)",
                      padding: "14px 16px",
                      textAlign: "left",
                      cursor: "pointer",
                      display: "flex",
                      flexDirection: "column",
                      gap: 6,
                    }}
                    onClick={() => navigate("/meetups")}
                  >
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 6, fontWeight: 700, fontSize: 13 }}>
                        <span className="tempo-avatar-circle" style={{ background: avatarPastelColour(pin.creator), border: "none", marginLeft: 0 }}>
                          {(pin.creator[0] ?? "?").toUpperCase()}
                        </span>
                        {pin.creator}
                      </span>
                      <span className="tempo-shared-frees-pill" style={{ fontSize: 11, padding: "2px 8px" }}>
                        {t("wh_dur_m", { minutes: remMin })}
                      </span>
                    </div>
                    <div style={{ fontWeight: 700, fontSize: 15, color: "var(--tempo-meetup-teal, #7DD3DB)" }}>
                      {pin.place}
                    </div>
                    {pin.note && (
                      <div className="tempo-muted" style={{ fontSize: 12, fontStyle: "italic" }}>
                        &ldquo;{pin.note}&rdquo;
                      </div>
                    )}
                  </button>
                );
              })}
            </div>
          )}
            </section>
          )}

          {/* Streaks & Progress Card */}
      {!isReadOnly && summary && progressMode === "STREAKS" && (
        <section
          className="tempo-bento-card tempo-stagger"
          style={{
            ["--i" as string]: 4,
            background: "var(--md-sys-color-tertiary-container)",
            color: "var(--md-sys-color-on-tertiary-container)",
            border: "none",
          }}
        >
          <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10, marginBottom: 10 }}>
            <div style={{ minWidth: 160, flex: "1 1 180px" }}>
              <div style={{ fontWeight: 700, fontSize: 17 }}>{t("wh_your_progress")}</div>
              <div style={{ fontSize: 12, opacity: 0.85 }}>
                {t("wh_progress_summary", {
                  level: summary.level,
                  xp: summary.xp,
                  streak: summary.streak,
                  attended: recap.attended,
                  scheduled: recap.scheduled,
                })}
              </div>
            </div>
            <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
              <button
                type="button"
                className="tempo-pill-btn tonal"
                onClick={() => {
                  const preset = selectedPreset(ownAppearance);
                  setShareCard({
                    title: t("social_recap_eyebrow"),
                    filenameBase: "Tempo-Weekly-Recap",
                    renderCanvas: () =>
                      renderWeeklyRecapStoryCard({
                        recap,
                        level: summary.level,
                        totalXp: summary.xp,
                        streak: summary.streak,
                        bestDayLabel: recap.bestDay ? formatShortHomeDate(recap.bestDay) : null,
                        preset,
                        dark: isDark,
                        eyebrow: t("social_recap_eyebrow"),
                        title: t("wh_your_progress"),
                        attendanceLabel: t("social_recap_attendance"),
                        xpLabel: t("social_recap_weekly_xp"),
                        streakLabel: t("wy_you_current_streak"),
                        levelLabel: t("social_recap_level"),
                        bestDayTitle: t("social_recap_best_day"),
                        streakValue: t("wy_you_days_value", { count: summary.streak }),
                        levelValue: t("profile_level", { level: summary.level }),
                        totalXpLabel: t("social_recap_total_xp", { xp: summary.xp }),
                      }).canvas,
                  });
                }}
              >
                <ShareIcon size={16} />
                <span>{t("action_share")}</span>
              </button>
              <button type="button" className="tempo-pill-btn tonal" onClick={() => navigate("/you")}>
                {t("wh_profile")}
              </button>
            </div>
          </div>
          <div className="tempo-progress-track">
            <div className="tempo-progress-fill" style={{ width: `${Math.min(100, (summary.levelXp / summary.levelGoal) * 100)}%`, background: "currentColor" }} />
          </div>
        </section>
      )}

      {/* Achievements Preview Card (Android shows when achievementsOn && progressMode != OFF && unlocked.isNotEmpty) */}
      {showAchievementsCard && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 5 }}>
          <div className="tempo-section-head" style={{ marginTop: 0 }}>
            <h2>{t("wh_achievements_progress", { unlocked: unlockedList.length, total: achResult.items.length })}</h2>
            <button type="button" className="tempo-text-action" onClick={() => navigate("/you")}>
              {t("wh_all_arrow")}
            </button>
          </div>

          <div className="tempo-achievement-preview-grid">
            <button
              type="button"
              onClick={() => navigate("/you")}
              style={{
                textAlign: "left",
                border: "none",
                borderRadius: 20,
                padding: 14,
                background: "var(--md-sys-color-surface-container-high)",
                color: "var(--md-sys-color-on-surface)",
                fontFamily: "var(--tempo-font)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              {(() => {
                const fill = avatarPastelColour(latestUnlocked?.title ?? "Tempo");
                return (
                  <ScallopedBadge
                    size={44}
                    fill={fill}
                    color={subjectForeground(hexToArgb(fill))}
                  >
                    <TrophyIcon size={20} />
                  </ScallopedBadge>
                );
              })()}
              <div>
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>{t("wh_latest")}</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {latestUnlocked ? localizedAchievementTitle(latestUnlocked.id) : t("wh_get_started")}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => navigate("/you")}
              style={{
                textAlign: "left",
                border: "none",
                borderRadius: 20,
                padding: 14,
                background: "var(--md-sys-color-surface-container-high)",
                color: "var(--md-sys-color-on-surface)",
                fontFamily: "var(--tempo-font)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <ScallopedBadge
                size={44}
                lobes={6}
                fill="var(--md-sys-color-surface-container-highest)"
                color="var(--md-sys-color-on-surface-variant)"
              >
                <LockIcon size={18} />
              </ScallopedBadge>
              <div>
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>{t("home_up_next")}</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {nextLocked ? localizedAchievementTitle(nextLocked.id) : t("wh_all_unlocked")}
                </div>
                {nextLocked && (
                  <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>
                    {localizedAchievementDetail(nextLocked.id)}
                  </div>
                )}
              </div>
            </button>
          </div>
        </section>
      )}
          </div>
        )}
      </div>

      {mapPickerOpen && defaultThreadId && accountId && vaultKey && (
        <ErrorBoundary
          title={t("wh_map_picker_load_error")}
          onClose={() => setMapPickerOpen(false)}
        >
          <Suspense fallback={null}>
            <MapPickerModal
              open={mapPickerOpen}
              isDark={isDark}
              onClose={() => setMapPickerOpen(false)}
              onSubmitPin={(pin) => {
                void (async () => {
                  try {
                    const key = await resolveThreadKey(accountId, vaultKey, defaultThreadId);
                    if (!key) {
                      showError(t("wh_missing_thread_key"));
                      return;
                    }
                    await sendThreadMessage(defaultThreadId, key, { v: 1, type: "pin", text: pin.name, pin });
                    info(t("wh_dropped_pin_at", { place: pin.name }));
                    setMapPickerOpen(false);
                  } catch (e) {
                    showError(e instanceof Error ? e.message : t("wh_could_not_drop_pin"));
                  }
                })();
              }}
            />
          </Suspense>
        </ErrorBoundary>
      )}
      <ShareCardModal
        open={shareCard !== null}
        title={shareCard?.title ?? ""}
        filenameBase={shareCard?.filenameBase ?? "Tempo"}
        renderCanvas={shareCard?.renderCanvas ?? null}
        onClose={() => setShareCard(null)}
      />
    </div>
  );
}
