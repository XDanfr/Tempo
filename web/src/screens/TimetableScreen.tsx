import { useEffect, useMemo, useState } from "react";
import { achievementBonusXp, recordAchievementEvent } from "../core/achievements";
import {
  addDaysIso,
  collectionOwnAppearance,
  collectionProgressMode,
  currentMinuteLocal,
  daysBetweenIso,
  displayDate,
  effectiveBreakStyle,
  isoDayOfWeek,
  minuteLabel,
  parseIsoDateUtcMs,
  ScheduledBreak,
  Session,
  sessionWord,
  Subject,
  TimeSpan,
  Timetable,
  todayIsoLocal,
} from "../core/model";
import {
  groupFrees,
  isGroupEveryoneFree,
  Progress,
  ScheduleBlock,
  scheduleLanes,
  ScheduleResolver,
  sharedFrees,
} from "../core/schedule";
import { argbToHex, breakAccentArgb, subjectForeground, subjectOutline } from "../design/theme";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import {
  avatarPastelColour,
  BookmarksIcon,
  CalendarIcon,
  CheckFilledIcon,
  TaskAltIcon,
  ExpandMoreIcon,
  FriendAvatarStack,
  SpinningShapeBadge,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { SubjectIconSvg } from "../components/SubjectIconSvg";
import { fetchGroups, GroupSnapshot } from "../services/social";

function formatDuration(minutes: number): string {
  if (minutes < 60) return `${minutes}m`;
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0 ? `${h}h` : `${h}h ${m}m`;
}

function ordinal(n: number): string {
  const mod100 = n % 100;
  if (mod100 >= 11 && mod100 <= 13) return `${n}th`;
  if (n % 10 === 1) return `${n}st`;
  if (n % 10 === 2) return `${n}nd`;
  if (n % 10 === 3) return `${n}rd`;
  return `${n}th`;
}

function formatFullOrdinalDate(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  return `${ordinal(d)} ${months[m - 1]} ${y}`;
}

function formatWeekRangeLabel(startIso: string, endIso: string): string {
  const [, m1, d1] = startIso.split("-").map(Number);
  const [, m2, d2] = endIso.split("-").map(Number);
  const months = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
  if (m1 === m2) return `${d1}–${d2} ${months[m1 - 1]}`;
  return `${d1} ${months[m1 - 1].slice(0, 3)} – ${d2} ${months[m2 - 1].slice(0, 3)}`;
}

interface TimetableScreenProps {
  timetable: Timetable;
  readOnly: boolean;
  navigate: (to: string) => void;
  onEditSession: (session: Session, dateIso: string) => void;
  onEditBreak: (brk: ScheduledBreak, dateIso: string) => void;
  onTapFree: (dateIso: string, span: TimeSpan) => void;
}

const WEEKDAYS_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const WEEKDAYS_INITIAL = ["M", "T", "W", "T", "F", "S", "S"];

export function TimetableScreen({
  timetable,
  readOnly,
  navigate,
  onEditSession,
  onEditBreak,
  onTapFree,
}: TimetableScreenProps) {
  const {
    collection,
    selectedDate,
    setSelectedDate,
    timetableIsWeek,
    setTimetableIsWeek,
    update,
  } = useTempoStore();
  const { accountId, vaultKey } = useAccountStore();

  const [datePickerOpen, setDatePickerOpen] = useState(false);
  const [stillAheadOnly, setStillAheadOnly] = useState(false);
  const [hiddenFriends, setHiddenFriends] = useState<string[]>([]);
  const [groups, setGroups] = useState<GroupSnapshot[]>([]);

  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();
  const ownAppearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;
  const progressMode = collection ? collectionProgressMode(collection) : timetable.progress;
  const isDark =
    ownAppearance.mode === "DARK" ||
    (ownAppearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const surfaceArgb = isDark ? 0xff11160f : 0xfff8faf6;

  const people = useMemo(
    () =>
      (collection?.timetables ?? [])
        .filter((t) => t.id !== collection?.activeId && t.timetable.onboarded && t.timetable.person)
        .map((t) => ({ name: t.timetable.person!, timetable: t.timetable })),
    [collection],
  );

  useEffect(() => {
    if (timetableIsWeek) recordAchievementEvent("WEEK_AT_A_GLANCE");
  }, [timetableIsWeek]);

  useEffect(() => {
    if (!accountId || !vaultKey) {
      setGroups([]);
      return;
    }
    let cancelled = false;
    void fetchGroups()
      .then((list) => {
        if (!cancelled) setGroups(list);
      })
      .catch(() => {
        if (!cancelled) setGroups([]);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId, vaultKey]);

  // Desktop left/right day stepping
  useEffect(() => {
    if (timetableIsWeek) return;
    const onKey = (e: KeyboardEvent) => {
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA" || tag === "SELECT") return;
      if (e.key === "ArrowLeft") {
        e.preventDefault();
        setSelectedDate(addDaysIso(selectedDate, -1));
      } else if (e.key === "ArrowRight") {
        e.preventDefault();
        setSelectedDate(addDaysIso(selectedDate, 1));
      }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [timetableIsWeek, selectedDate, setSelectedDate]);

  const mondayIso = addDaysIso(selectedDate, -(isoDayOfWeek(selectedDate) - 1));
  const sundayIso = addDaysIso(mondayIso, 6);
  const todayMondayIso = addDaysIso(todayIso, -(isoDayOfWeek(todayIso) - 1));
  const isThisWeek = mondayIso === todayMondayIso;
  const weekDelta = Math.round(daysBetweenIso(todayMondayIso, mondayIso) / 7);
  const weekHeading =
    weekDelta === 0 ? "This week" : weekDelta === 1 ? "Next week" : weekDelta === -1 ? "Last week" : "Week";

  const dayDiffFromToday = daysBetweenIso(todayIso, selectedDate);
  const dayHeadline =
    dayDiffFromToday === 0
      ? "Today"
      : dayDiffFromToday === 1
        ? "Tomorrow"
        : dayDiffFromToday === -1
          ? "Yesterday"
          : WEEKDAYS_FULL[isoDayOfWeek(selectedDate) - 1];

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(mondayIso, i)),
    [mondayIso],
  );

  const cycleWeek = ScheduleResolver.cycleWeek(timetable, selectedDate);
  const blocks = useMemo(() => ScheduleResolver.resolveDate(timetable, selectedDate), [timetable, selectedDate]);
  const conflicts = useMemo(
    () => ScheduleResolver.blockConflicts(ScheduleResolver.resolvedTemplate(timetable, selectedDate), isoDayOfWeek(selectedDate)),
    [timetable, selectedDate],
  );
  const daySharedFrees = useMemo(() => sharedFrees(timetable, people, selectedDate), [timetable, people, selectedDate]);

  // Android ScheduleScreen parity: on a lesson block, show friends in the same subject at overlapping times
  const sharedLessonPeople = (lessonSubject: Subject, span: TimeSpan): string[] => {
    if (people.length === 0) return [];
    const targetName = lessonSubject.name.trim().toLowerCase();
    const matched: string[] = [];
    for (const p of people) {
      const pBlocks = ScheduleResolver.resolveDate(p.timetable, selectedDate);
      const sameLesson = pBlocks.some(
        (b) =>
          b.kind === "lesson" &&
          b.subject.name.trim().toLowerCase() === targetName &&
          b.time.start < span.end &&
          span.start < b.time.end,
      );
      if (sameLesson) matched.push(p.name);
    }
    return matched;
  };

  const dayLessonStats = useMemo(() => {
    let count = 0;
    let mins = 0;
    for (const b of blocks) {
      if (b.kind === "lesson") {
        count++;
        mins += b.time.end - b.time.start;
      }
    }
    return { count, mins };
  }, [blocks]);

  const holidayMatch = useMemo(() => {
    const ms = parseIsoDateUtcMs(selectedDate);
    return timetable.holidays.find((h) => ms >= parseIsoDateUtcMs(h.startDate) && ms <= parseIsoDateUtcMs(h.endDate));
  }, [timetable.holidays, selectedDate]);
  const exceptionMatch = timetable.exceptions.find((e) => e.date === selectedDate);

  const isToday = selectedDate === todayIso;
  const isPastDate = parseIsoDateUtcMs(selectedDate) < parseIsoDateUtcMs(todayIso);
  const hasActiveBlockNow = isToday && blocks.some((b) => b.time.start <= minute && minute < b.time.end);

  let nowLineIndex = -1;
  if (isToday && !hasActiveBlockNow && blocks.length > 0) {
    nowLineIndex = blocks.findIndex((b) => minute < b.time.end);
    if (nowLineIndex === -1) nowLineIndex = blocks.length;
  }

  const toggleCheckIn = (sessionId: string) => {
    const exists = timetable.checkIns.some((c) => c.date === selectedDate && c.sessionId === sessionId);
    void update(exists ? "Removed check-in" : "Checked in", (t) => ({
      ...t,
      checkIns: exists
        ? t.checkIns.filter((c) => !(c.date === selectedDate && c.sessionId === sessionId))
        : [...t.checkIns, { date: selectedDate, sessionId }],
    }));
  };

  // Week grid & summary calculations
  const weekDaysToShow = useMemo(() => {
    const configured = timetable.days.map((d) => d.day);
    return configured.length > 0 ? weekDates.filter((d) => configured.includes(isoDayOfWeek(d))) : weekDates.slice(0, 5);
  }, [timetable.days, weekDates]);

  const progressSummary = useMemo(
    () => (progressMode === "STREAKS" ? Progress.summary(timetable, todayIso, achievementBonusXp()) : null),
    [timetable, todayIso, progressMode],
  );
  const weekXp = useMemo(() => {
    const endIdx = isThisWeek ? isoDayOfWeek(todayIso) : 7;
    let attended = 0;
    for (let i = 0; i < endIdx; i++) {
      const d = weekDates[i];
      attended += timetable.checkIns.filter((c) => c.date === d).length;
    }
    return attended * 10;
  }, [timetable.checkIns, weekDates, isThisWeek, todayIso]);

  const effectiveAhead = isThisWeek && stillAheadOnly;

  const weekData = useMemo(() => {
    let sessions = 0;
    let scheduledMin = 0;
    let freeMin = 0;
    let breakMin = 0;
    const bySubjectMap = new Map<string, { subject: Subject; sessions: number; mins: number }>();

    for (const d of weekDates) {
      const datePast = parseIsoDateUtcMs(d) < parseIsoDateUtcMs(todayIso);
      const dateToday = d === todayIso;
      for (const b of ScheduleResolver.resolveDate(timetable, d)) {
        if (effectiveAhead && (datePast || (dateToday && b.time.end <= minute))) continue;
        const dur = b.time.end - b.time.start;
        if (b.kind === "lesson") {
          sessions++;
          scheduledMin += dur;
          const cur = bySubjectMap.get(b.subject.id) ?? { subject: b.subject, sessions: 0, mins: 0 };
          cur.sessions += 1;
          cur.mins += dur;
          bySubjectMap.set(b.subject.id, cur);
        } else if (b.kind === "free") {
          freeMin += dur;
        } else {
          breakMin += dur;
        }
      }
    }

    const bySubject = Array.from(bySubjectMap.values()).sort((a, b) => b.mins - a.mins);
    const maxSubjectMins = Math.max(1, ...bySubject.map((s) => s.mins));

    // Inverted filter polarity: everyone selected unless inside hiddenFriends
    const visiblePeople = people.filter((p) => !hiddenFriends.includes(p.name));
    const weekSharedSlots: Array<{ dateIso: string; dayName: string; start: number; end: number; people: string[] }> = [];
    for (const d of weekDates) {
      const datePast = parseIsoDateUtcMs(d) < parseIsoDateUtcMs(todayIso);
      const dateToday = d === todayIso;
      for (const sf of sharedFrees(timetable, visiblePeople, d)) {
        if (effectiveAhead && (datePast || (dateToday && sf.time.end <= minute))) continue;
        weekSharedSlots.push({
          dateIso: d,
          dayName: WEEKDAYS_FULL[isoDayOfWeek(d) - 1],
          start: sf.time.start,
          end: sf.time.end,
          people: sf.people,
        });
      }
    }

    // Group free overlaps
    const groupRows: Array<{
      groupName: string;
      dateIso: string;
      dayName: string;
      start: number;
      end: number;
      freePeople: string[];
      totalMembers: number;
      everyone: boolean;
    }> = [];
    for (const g of groups) {
      const memberTables = g.members
        .filter((m) => m.accountId !== accountId && m.entry?.link)
        .map((m) => {
          const label = m.entry!.name || "Member";
          const found = people.find((p) => p.name === label);
          return found ? { name: label, timetable: found.timetable } : null;
        })
        .filter((x): x is { name: string; timetable: Timetable } => x !== null);
      if (memberTables.length === 0) continue;
      for (const d of weekDates) {
        const datePast = parseIsoDateUtcMs(d) < parseIsoDateUtcMs(todayIso);
        const dateToday = d === todayIso;
        for (const gf of groupFrees(timetable, memberTables, d)) {
          if (effectiveAhead && (datePast || (dateToday && gf.time.end <= minute))) continue;
          groupRows.push({
            groupName: g.name,
            dateIso: d,
            dayName: WEEKDAYS_FULL[isoDayOfWeek(d) - 1],
            start: gf.time.start,
            end: gf.time.end,
            freePeople: gf.freePeople,
            totalMembers: gf.totalMembers,
            everyone: isGroupEveryoneFree(gf),
          });
        }
      }
    }

    return { sessions, scheduledMin, freeMin, breakMin, bySubject, maxSubjectMins, weekSharedSlots, groupRows };
  }, [timetable, weekDates, todayIso, minute, effectiveAhead, people, hiddenFriends, groups, accountId]);

  const toggleFriendVisible = (name: string) => {
    setHiddenFriends((prev) => (prev.includes(name) ? prev.filter((x) => x !== name) : [...prev, name]));
  };

  const weekGridBounds = useMemo(() => {
    let minStart = 9 * 60;
    let maxEnd = 16 * 60;
    for (const d of weekDaysToShow) {
      for (const b of ScheduleResolver.resolveDate(timetable, d)) {
        if (b.time.start < minStart) minStart = b.time.start;
        if (b.time.end > maxEnd) maxEnd = b.time.end;
      }
    }
    const startHour = Math.floor(minStart / 60);
    const endHour = Math.ceil(maxEnd / 60);
    return { minStart: startHour * 60, maxEnd: Math.max((startHour + 4) * 60, endHour * 60), startHour, endHour };
  }, [timetable, weekDaysToShow]);

  const sWord = sessionWord(timetable);
  const sWordPlural = sWord === "activity" ? "Activities" : `${sWord[0].toUpperCase()}${sWord.slice(1)}s`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Top Day / Week Switcher + Subjects Library Button */}
      <div className="tempo-day-week-row">
        <div className="tempo-day-week-pill" role="tablist" aria-label="Schedule view">
          <button
            type="button"
            role="tab"
            aria-selected={!timetableIsWeek}
            className={`tempo-segmented-btn ${!timetableIsWeek ? "is-active" : ""}`}
            onClick={() => setTimetableIsWeek(false)}
          >
            Day
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={timetableIsWeek}
            className={`tempo-segmented-btn ${timetableIsWeek ? "is-active" : ""}`}
            onClick={() => setTimetableIsWeek(true)}
          >
            Week
          </button>
        </div>

        <button
          type="button"
          className="tempo-icon-pill tempo-pressable"
          style={{ width: 42, height: 42 }}
          aria-label="Subjects and library"
          title="Subjects"
          onClick={() => navigate("/library")}
        >
          <BookmarksIcon size={19} />
        </button>
      </div>

      {!timetableIsWeek ? (
        <>
          {/* Day Header + Today pill */}
          <div style={{ display: "flex", alignItems: "flex-start", justifyContent: "space-between", gap: 10 }}>
            <div>
              <h2 className="tempo-hero-title" style={{ margin: 0, fontSize: 28 }}>
                {dayHeadline}
              </h2>
              <button
                type="button"
                className="tempo-text-action"
                style={{ padding: "2px 0", color: "var(--md-sys-color-on-surface-variant)", fontSize: 13 }}
                onClick={() => setDatePickerOpen(true)}
              >
                <span>{formatFullOrdinalDate(selectedDate)}</span>
                <ExpandMoreIcon size={14} />
              </button>
              {readOnly && (
                <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>View-only linked timetable</div>
              )}
            </div>

            {selectedDate !== todayIso && (
              <button
                type="button"
                className="tempo-pill-btn tonal tempo-pressable"
                style={{ height: 36, padding: "0 14px", fontSize: 13 }}
                onClick={() => setSelectedDate(todayIso)}
              >
                <CalendarIcon size={15} />
                <span>Today</span>
              </button>
            )}
          </div>

          <div className="tempo-timetable-day-grid">
            <div className="tempo-timetable-day-sidebar">
              {/* Week Strip */}
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
            <button
              type="button"
              className="tempo-icon-pill"
              style={{ width: 30, height: 30 }}
              aria-label="Previous week"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, -7))}
            >
              ‹
            </button>
            <div className="tempo-week-strip" style={{ flex: 1 }}>
              {weekDates.map((d, idx) => {
                const selected = d === selectedDate;
                const today = d === todayIso;
                const dayNum = Number(d.slice(8, 10));
                const rawDots = ScheduleResolver.resolveDate(timetable, d)
                  .filter((b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson")
                  .map((b) => argbToHex(b.subject.colour));
                const dayDots = Array.from(new Set(rawDots)).slice(0, 3);
                return (
                  <button
                    key={d}
                    type="button"
                    className={`tempo-day-pill ${selected ? "is-selected" : ""} ${today ? "is-today" : ""}`}
                    onClick={() => setSelectedDate(d)}
                    aria-label={displayDate(d)}
                    aria-pressed={selected}
                  >
                    <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.78 }}>{WEEKDAYS_INITIAL[idx]}</span>
                    <span className="tempo-day-circle" style={{ width: "min(40px, 100%)", height: "auto" }}>{dayNum}</span>
                    <span className="tempo-day-dots" aria-hidden="true">
                      {dayDots.map((hex, di) => (
                        <span key={di} className="tempo-day-dot" style={{ background: hex }} />
                      ))}
                    </span>
                  </button>
                );
              })}
            </div>
            <button
              type="button"
              className="tempo-icon-pill"
              style={{ width: 30, height: 30 }}
              aria-label="Next week"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, 7))}
            >
              ›
            </button>
          </div>

          {/* Summary Row: count + inline cycle/exception/holiday/shared-frees */}
          {(dayLessonStats.count > 0 || timetable.cycle.weeks > 1 || daySharedFrees.length > 0 || holidayMatch || exceptionMatch) && (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <span className="tempo-muted" style={{ fontSize: 13, fontWeight: 600 }}>
                {dayLessonStats.count > 0 && (
                  <>
                    {dayLessonStats.count} {dayLessonStats.count === 1 ? sWord : `${sWord}s`}
                    {dayLessonStats.mins > 0 ? ` · ${formatDuration(dayLessonStats.mins)} scheduled` : ""}
                  </>
                )}
              </span>
              <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                {timetable.cycle.weeks > 1 && (
                  <span className="tempo-choice-chip is-selected" style={{ padding: "2px 10px", fontSize: 11 }}>
                    Week {cycleWeek} of {timetable.cycle.weeks}
                  </span>
                )}
                {exceptionMatch?.closed ? (
                  <span className="tempo-choice-chip" style={{ padding: "2px 10px", fontSize: 11 }}>
                    Day off{exceptionMatch.name ? `: ${exceptionMatch.name}` : ""}
                  </span>
                ) : holidayMatch && !exceptionMatch ? (
                  <span className="tempo-choice-chip" style={{ padding: "2px 10px", fontSize: 11 }}>
                    {holidayMatch.name}
                  </span>
                ) : null}
                {daySharedFrees.length > 0 && (
                  <button
                    type="button"
                    className="tempo-shared-frees-pill tempo-pressable"
                    style={{ border: "none", cursor: "pointer" }}
                    onClick={() => navigate("/compare")}
                  >
                    {daySharedFrees.length} shared {daySharedFrees.length === 1 ? "free" : "frees"}
                  </button>
                )}
              </div>
            </div>
          )}

              {conflicts.length > 0 && (
                <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>
                  <strong>{conflicts.length} schedule overlap{conflicts.length > 1 ? "s" : ""}</strong>
                  <p className="tempo-muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
                    Tap any block below to adjust times.
                  </p>
                </div>
              )}
            </div>

            <div className="tempo-timetable-day-main">
              {blocks.length === 0 ? (
            <div className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "28px 20px" }}>
              <SpinningShapeBadge
                size={60}
                fill="var(--md-sys-color-primary-container)"
                color="var(--md-sys-color-on-primary-container)"
              >
                <CalendarIcon size={24} />
              </SpinningShapeBadge>
              <strong style={{ fontSize: 18 }}>
                {exceptionMatch?.closed
                  ? "A day off"
                  : timetable.person
                    ? `${timetable.person} is off`
                    : "A little breathing room"}
              </strong>
              <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>
                No sessions or active day hours configured for {WEEKDAYS_FULL[isoDayOfWeek(selectedDate) - 1]}.
              </p>
            </div>
          ) : (
            <div className="tempo-timeline">
              {blocks.map((block, index) => {
                const showNowBefore = isToday && !hasActiveBlockNow && nowLineIndex === index;
                const isPast = isPastDate || (isToday && block.time.end <= minute);

                return (
                  <div
                    key={`${block.kind}-${block.time.start}-${block.time.end}-${index}`}
                    className="tempo-stagger"
                    style={{ ["--i" as string]: index, display: "flex", flexDirection: "column", gap: 8 }}
                  >
                    {showNowBefore && <div className="tempo-now-line">Now · {minuteLabel(minute)}</div>}
                    <div className="tempo-timeline-row">
                      <span className="tempo-time-gutter">{minuteLabel(block.time.start)}</span>
                      {renderBlock(block, isPast)}
                    </div>
                  </div>
                );
              })}
              {isToday && !hasActiveBlockNow && nowLineIndex === blocks.length && (
                <div className="tempo-now-line">Now · {minuteLabel(minute)}</div>
              )}
            </div>
          )}
            </div>
          </div>
        </>
      ) : (
        /* Week View matching WeekScreen.kt */
        <>
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <button
              type="button"
              className="tempo-icon-pill tempo-pressable"
              aria-label="Previous week"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, -7))}
            >
              ‹
            </button>
            <div style={{ textAlign: "center" }}>
              <div style={{ fontSize: 22, fontWeight: 700, letterSpacing: "-0.02em" }}>
                {weekHeading}
              </div>
              <div className="tempo-muted" style={{ fontSize: 13 }}>
                {formatWeekRangeLabel(mondayIso, sundayIso)}
              </div>
            </div>
            <button
              type="button"
              className="tempo-icon-pill tempo-pressable"
              aria-label="Next week"
              onClick={() => setSelectedDate(addDaysIso(selectedDate, 7))}
            >
              ›
            </button>
          </div>

          {!isThisWeek && (
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              style={{ alignSelf: "center", height: 34, fontSize: 13 }}
              onClick={() => setSelectedDate(todayIso)}
            >
              This week
            </button>
          )}

          {isThisWeek && (
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              <button
                type="button"
                className={`tempo-choice-chip ${!stillAheadOnly ? "is-selected" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => setStillAheadOnly(false)}
              >
                Whole week
              </button>
              <button
                type="button"
                className={`tempo-choice-chip ${stillAheadOnly ? "is-selected" : ""}`}
                style={{ justifyContent: "center" }}
                onClick={() => setStillAheadOnly(true)}
              >
                Still ahead
              </button>
            </div>
          )}

          {/* 2x2 Summary Stat Grid */}
          <div className="tempo-stat-grid tempo-stagger" style={{ ["--i" as string]: 0 }}>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{weekData.sessions}</div>
              <div className="tempo-stat-label">{sWordPlural}</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.scheduledMin)}</div>
              <div className="tempo-stat-label">Scheduled</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.freeMin)}</div>
              <div className="tempo-stat-label">Free time</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.breakMin)}</div>
              <div className="tempo-stat-label">Breaks</div>
            </div>
          </div>

          {/* WeekXp Card */}
          {progressSummary && (
            <section
              className="tempo-bento-card tempo-stagger"
              style={{
                ["--i" as string]: 1,
                background: "var(--md-sys-color-tertiary-container)",
                color: "var(--md-sys-color-on-tertiary-container)",
                border: "none",
              }}
            >
              <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", marginBottom: 8 }}>
                <strong style={{ fontSize: 17 }}>+{weekXp} XP</strong>
                <span style={{ fontSize: 13, fontWeight: 700 }}>Level {progressSummary.level}</span>
              </div>
              <div className="tempo-progress-track">
                <div className="tempo-progress-fill" style={{ width: `${Math.min(100, (progressSummary.levelXp / progressSummary.levelGoal) * 100)}%`, background: "currentColor" }} />
              </div>
            </section>
          )}

          {/* Frees you share (all friends selected by default) */}
          {(people.length > 0 || weekData.groupRows.length > 0) && (
            <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 12 }}>
              <strong style={{ fontSize: 16 }}>Frees you share</strong>
              {people.length > 0 && (
                <div className="tempo-chip-row">
                  {people.map((p) => {
                    const active = !hiddenFriends.includes(p.name);
                    return (
                      <button
                        key={p.name}
                        type="button"
                        className={`tempo-choice-chip ${active ? "is-selected" : ""}`}
                        style={{ padding: "5px 11px 5px 6px" }}
                        onClick={() => toggleFriendVisible(p.name)}
                      >
                        <span
                          className="tempo-avatar-circle"
                          style={{ width: 22, height: 22, background: avatarPastelColour(p.name), border: "none", marginLeft: 0 }}
                        >
                          {(p.name[0] ?? "?").toUpperCase()}
                        </span>
                        <span>{p.name}</span>
                      </button>
                    );
                  })}
                </div>
              )}

              {weekData.groupRows.length > 0 && (
                <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                  {weekData.groupRows.slice(0, 6).map((gr, idx) => (
                    <button
                      key={`${gr.groupName}-${gr.dateIso}-${gr.start}-${idx}`}
                      type="button"
                      className="tempo-settings-row"
                      style={{
                        padding: "12px 14px",
                        background: gr.everyone ? "var(--md-sys-color-tertiary-container)" : undefined,
                        color: gr.everyone ? "var(--md-sys-color-on-tertiary-container)" : undefined,
                      }}
                      onClick={() => { setSelectedDate(gr.dateIso); setTimetableIsWeek(false); }}
                    >
                      <div>
                        <div style={{ fontWeight: 700, fontSize: 14 }}>
                          {gr.groupName} · {gr.dayName} {minuteLabel(gr.start)}–{minuteLabel(gr.end)}
                        </div>
                        <div style={{ fontSize: 12, opacity: 0.8 }}>
                          {gr.everyone ? "Everyone free" : `${gr.freePeople.length} of ${gr.totalMembers} free`}
                        </div>
                      </div>
                      <FriendAvatarStack names={gr.freePeople} maxVisible={3} />
                    </button>
                  ))}
                </div>
              )}

              {weekData.weekSharedSlots.length === 0 ? (
                <div className="tempo-muted" style={{ fontSize: 13 }}>No overlapping free time found in this range.</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {weekData.weekSharedSlots.slice(0, 12).map((slot, idx) => {
                    const summaryNames =
                      slot.people.length <= 2
                        ? slot.people.join(", ")
                        : `${slot.people.slice(0, 2).join(", ")} and ${slot.people.length - 2} more`;
                    return (
                      <button
                        key={`${slot.dateIso}-${slot.start}-${idx}`}
                        type="button"
                        className="tempo-settings-row"
                        style={{ padding: "12px 14px" }}
                        onClick={() => {
                          setSelectedDate(slot.dateIso);
                          setTimetableIsWeek(false);
                        }}
                      >
                        <div style={{ minWidth: 0 }}>
                          <div style={{ fontWeight: 700, fontSize: 14 }}>
                            {slot.dayName} · {minuteLabel(slot.start)}–{minuteLabel(slot.end)}
                          </div>
                          <div className="tempo-muted" style={{ fontSize: 12 }}>
                            {formatDuration(slot.end - slot.start)} with {summaryNames}
                          </div>
                        </div>
                        <FriendAvatarStack names={slot.people} maxVisible={3} />
                      </button>
                    );
                  })}
                </div>
              )}
            </section>
          )}

          {/* By subject breakdown */}
          {weekData.bySubject.length > 0 && (
            <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 3, display: "flex", flexDirection: "column", gap: 12 }}>
              <strong style={{ fontSize: 16 }}>By subject</strong>
              {weekData.bySubject.map((item) => {
                const hex = argbToHex(item.subject.colour);
                const pct = Math.max(6, Math.round((item.mins / weekData.maxSubjectMins) * 100));
                return (
                  <div key={item.subject.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, minWidth: 0 }}>
                        {ownAppearance.showIcons && <SubjectIconSvg icon={item.subject.icon} size={16} />}
                        <span style={{ overflow: "hidden", textOverflow: "ellipsis", whiteSpace: "nowrap" }}>
                          {item.subject.name}
                        </span>
                      </span>
                      <span className="tempo-muted" style={{ fontSize: 12, fontWeight: 600, flexShrink: 0 }}>
                        {item.sessions} {item.sessions === 1 ? sWord : `${sWord}s`} · {formatDuration(item.mins)}
                      </span>
                    </div>
                    <div className="tempo-progress-track" style={{ height: 6 }}>
                      <div className="tempo-progress-fill" style={{ width: `${pct}%`, background: hex }} />
                    </div>
                  </div>
                );
              })}
            </section>
          )}

          {/* Week at a glance */}
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>Week at a glance</div>
          <div className="tempo-week-grid-scroll tempo-stagger" style={{ ["--i" as string]: 4 }}>
            <div style={{ display: "flex", gap: 6, minWidth: Math.max(360, weekDaysToShow.length * 76) }}>
              {/* Left hour gutter */}
              <div style={{ width: 26, paddingTop: 28, display: "flex", flexDirection: "column", flexShrink: 0 }}>
                {Array.from(
                  { length: weekGridBounds.endHour - weekGridBounds.startHour },
                  (_, i) => weekGridBounds.startHour + i,
                ).map((hr) => (
                  <div key={hr} style={{ height: 60 * 0.9, fontSize: 11, fontWeight: 600, color: "var(--md-sys-color-on-surface-variant)" }}>
                    {String(hr).padStart(2, "0")}
                  </div>
                ))}
              </div>

              <div
                className="tempo-week-grid"
                style={{
                  flex: 1,
                  minWidth: 0,
                  gridTemplateColumns: `repeat(${weekDaysToShow.length}, minmax(64px, 1fr))`,
                  gap: 6,
                }}
              >
                {weekDaysToShow.map((d) => {
                  const dayBlocks = ScheduleResolver.resolveDate(timetable, d);
                  const lanes = scheduleLanes(dayBlocks);
                  const pxPerMin = 0.9;
                  const colHeight = (weekGridBounds.maxEnd - weekGridBounds.minStart) * pxPerMin;
                  const idx = isoDayOfWeek(d) - 1;
                  const colIsToday = d === todayIso;
                  const colIsPast = parseIsoDateUtcMs(d) < parseIsoDateUtcMs(todayIso);
                  const colSharedFrees = sharedFrees(timetable, people, d);

                  return (
                    <div key={d} className="tempo-week-col" style={{ padding: 4 }}>
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(d);
                          setTimetableIsWeek(false);
                        }}
                        style={{
                          border: "none",
                          borderRadius: 999,
                          background: colIsToday ? "var(--md-sys-color-primary)" : "transparent",
                          color: colIsToday ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface)",
                          fontFamily: "var(--tempo-font)",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "center",
                          padding: "3px 6px",
                          cursor: "pointer",
                        }}
                      >
                        {WEEKDAYS_INITIAL[idx]} {Number(d.slice(8, 10))}
                      </button>
                      <div className="tempo-week-canvas" style={{ height: colHeight }}>
                        {/* Soft tertiary shared-free bands */}
                        {colSharedFrees.map((sf, sIdx) => {
                          const top = (sf.time.start - weekGridBounds.minStart) * pxPerMin;
                          const height = Math.max(8, (sf.time.end - sf.time.start) * pxPerMin);
                          return (
                            <div
                              key={`sfband-${sIdx}`}
                              style={{
                                position: "absolute",
                                top,
                                height,
                                left: 1,
                                right: 1,
                                borderRadius: 8,
                                background: "color-mix(in srgb, var(--md-sys-color-tertiary) 24%, transparent)",
                                pointerEvents: "none",
                              }}
                            />
                          );
                        })}

                        {lanes.map((lb, lIdx) => {
                          const top = (lb.block.time.start - weekGridBounds.minStart) * pxPerMin;
                          const height = Math.max(18, (lb.block.time.end - lb.block.time.start) * pxPerMin - 2);
                          const leftPct = (lb.lane / lb.laneCount) * 100;
                          const widthPct = 100 / lb.laneCount;
                          const blockPast = colIsPast || (colIsToday && lb.block.time.end <= minute);

                          if (lb.block.kind === "lesson") {
                            const lesson = lb.block;
                            const bg = argbToHex(lesson.subject.colour);
                            const fg = subjectForeground(lesson.subject.colour);
                            return (
                              <button
                                key={`${lesson.session.id}-${lIdx}`}
                                type="button"
                                className="tempo-week-event"
                                style={{
                                  top,
                                  height,
                                  left: `calc(${leftPct}% + 1px)`,
                                  width: `calc(${widthPct}% - 2px)`,
                                  background: bg,
                                  color: fg,
                                  opacity: blockPast ? 0.5 : 1,
                                  borderRadius: 10,
                                  padding: "4px 5px",
                                }}
                                onClick={() => {
                                  setSelectedDate(d);
                                  setTimetableIsWeek(false);
                                }}
                              >
                                <div style={{ fontWeight: 700, fontSize: 10, lineHeight: 1.15 }}>
                                  {lesson.subject.name}
                                </div>
                              </button>
                            );
                          }
                          if (lb.block.kind === "break") {
                            const brk = lb.block;
                            const accent = breakAccentArgb(brk.scheduled.kind);
                            return (
                              <button
                                key={`${brk.scheduled.id}-${lIdx}`}
                                type="button"
                                className="tempo-week-event"
                                style={{
                                  top,
                                  height,
                                  left: `calc(${leftPct}% + 1px)`,
                                  width: `calc(${widthPct}% - 2px)`,
                                  background: argbToHex(accent),
                                  color: subjectForeground(accent),
                                  opacity: blockPast ? 0.5 : 1,
                                  borderRadius: 8,
                                }}
                                onClick={() => {
                                  setSelectedDate(d);
                                  setTimetableIsWeek(false);
                                }}
                              />
                            );
                          }
                          return null;
                        })}

                        {/* Today's now line */}
                        {colIsToday && minute >= weekGridBounds.minStart && minute <= weekGridBounds.maxEnd && (
                          <div
                            style={{
                              position: "absolute",
                              left: 0,
                              right: 0,
                              top: (minute - weekGridBounds.minStart) * pxPerMin,
                              height: 2,
                              background: "var(--md-sys-color-primary)",
                              pointerEvents: "none",
                            }}
                          />
                        )}
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </>
      )}

      {/* Jump-to-date Bottom Drawer */}
      <ModalSheet
        open={datePickerOpen}
        onClose={() => setDatePickerOpen(false)}
        title="Jump to date"
        subtitle="Inspect any date on your timetable cycle"
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="jump-date-input">Date</label>
          <input
            id="jump-date-input"
            type="date"
            className="tempo-input"
            value={selectedDate}
            onChange={(e) => {
              if (e.target.value) {
                setSelectedDate(e.target.value);
                setDatePickerOpen(false);
              }
            }}
          />
        </div>
        <button
          type="button"
          className="tempo-pill-btn tonal"
          style={{ justifyContent: "center" }}
          onClick={() => {
            setSelectedDate(todayIso);
            setDatePickerOpen(false);
          }}
        >
          Jump to today ({displayDate(todayIso)})
        </button>
      </ModalSheet>
    </div>
  );

  function renderBlock(block: ScheduleBlock, isPast: boolean) {
    const durMin = block.time.end - block.time.start;
    const minHeight = Math.min(150, Math.max(56, Math.round(durMin * 1.1)));
    const radius = durMin < 40 ? 18 : 24;
    const activeNow = isToday && block.time.start <= minute && minute < block.time.end;
    const elapsedPct = activeNow
      ? Math.min(100, Math.max(0, ((minute - block.time.start) / Math.max(1, durMin)) * 100))
      : 0;

    if (block.kind === "lesson") {
      const outlined = ownAppearance.blockStyle === "OUTLINED";
      const bg = outlined ? "var(--md-sys-color-surface)" : argbToHex(block.subject.colour);
      const outlineStroke = subjectOutline(block.subject.colour, surfaceArgb);
      const fg = outlined ? "var(--md-sys-color-on-surface)" : subjectForeground(block.subject.colour);
      const checked = timetable.checkIns.some((c) => c.date === selectedDate && c.sessionId === block.session.id);
      const canCheckInNow =
        progressMode === "STREAKS" &&
        !readOnly &&
        dayDiffFromToday <= 0 &&
        dayDiffFromToday >= -2 &&
        (dayDiffFromToday < 0 || minute >= block.time.start);
      const peersSameSubject = sharedLessonPeople(block.subject, block.time);

      return (
        <div
          className={`tempo-block ${isPast ? "is-past" : ""}`}
          style={{
            minHeight,
            borderRadius: radius,
            background: bg,
            color: fg,
            border: outlined ? `1.5px solid ${outlineStroke}` : "1px solid transparent",
          }}
          onClick={() => !readOnly && onEditSession(block.session, selectedDate)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if ((e.key === "Enter" || e.key === " ") && !readOnly) {
              e.preventDefault();
              onEditSession(block.session, selectedDate);
            }
          }}
        >
          {activeNow && (
            <div className="tempo-block-elapsed" style={{ height: `${elapsedPct}%` }} />
          )}

          <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0, position: "relative", zIndex: 1 }}>
            {ownAppearance.showIcons && (
              <span style={{ paddingTop: 2, flexShrink: 0, color: outlined ? outlineStroke : fg }}>
                <SubjectIconSvg icon={block.subject.icon} size={20} />
              </span>
            )}
            <div style={{ minWidth: 0 }}>
              <div style={{ fontWeight: 700, fontSize: 16 }}>{block.subject.name}</div>
              <div style={{ fontSize: 13, opacity: 0.85, marginTop: 1 }}>
                {minuteLabel(block.time.start)}–{minuteLabel(block.time.end)} · {formatDuration(durMin)}
                {block.session.cycleWeek ? ` · W${block.session.cycleWeek}` : ""}
              </div>
              {ownAppearance.showLocations && block.location && (
                <div style={{ fontSize: 12, opacity: 0.85, marginTop: 2 }}>⌖ {block.location}</div>
              )}
              {block.session.notes && (
                <div style={{ fontSize: 12, opacity: 0.8, marginTop: 2 }}>{block.session.notes}</div>
              )}
              {peersSameSubject.length > 0 && (
                <div style={{ marginTop: 6 }}>
                  <FriendAvatarStack
                    names={peersSameSubject}
                    suffixText={`${peersSameSubject.length} too`}
                  />
                </div>
              )}
            </div>
          </div>

          <div style={{ display: "flex", alignItems: "center", gap: 6, position: "relative", zIndex: 1 }}>
            {activeNow && (
              <span
                style={{
                  fontSize: 11,
                  fontWeight: 700,
                  padding: "3px 8px",
                  borderRadius: 999,
                  background: "var(--md-sys-color-primary)",
                  color: "var(--md-sys-color-on-primary)",
                }}
              >
                Now
              </span>
            )}
            {canCheckInNow && (() => {
              // Android CheckInButton: filled ink circle with a check once attended, a tinted ring before.
              const ink = outlined ? outlineStroke : fg;
              return (
                <button
                  type="button"
                  className={`tempo-check-in${checked ? " is-checked" : ""}`}
                  style={{
                    background: checked ? ink : `color-mix(in srgb, ${ink} 12%, transparent)`,
                    color: checked ? (outlined ? "var(--md-sys-color-surface)" : bg) : ink,
                    border: checked ? "none" : `1.5px solid color-mix(in srgb, ${ink} 50%, transparent)`,
                  }}
                  aria-label={checked ? "Attended. Undo check-in" : "Check in as attended"}
                  aria-pressed={checked}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!checked) navigator.vibrate?.(12);
                    toggleCheckIn(block.session.id);
                  }}
                >
                  {checked ? <CheckFilledIcon size={22} /> : <TaskAltIcon size={22} />}
                </button>
              );
            })()}
          </div>
        </div>
      );
    }

    if (block.kind === "break") {
      const outlined = effectiveBreakStyle(ownAppearance) === "OUTLINED";
      const accent = breakAccentArgb(block.scheduled.kind);
      const bg = outlined ? "var(--md-sys-color-surface)" : argbToHex(accent);
      const outlineStroke = subjectOutline(accent, surfaceArgb);
      const fg = outlined ? "var(--md-sys-color-on-surface)" : subjectForeground(accent);
      const breakIcon =
        block.scheduled.kind === "LUNCH"
          ? "LUNCH"
          : block.scheduled.kind === "CHANGEOVER"
            ? "CHANGEOVER"
            : block.scheduled.kind === "BREAK"
              ? "BREAK"
              : "COFFEE";

      return (
        <button
          type="button"
          className={`tempo-block ${isPast ? "is-past" : ""}`}
          style={{
            minHeight: Math.max(52, minHeight),
            borderRadius: radius,
            background: bg,
            color: fg,
            border: outlined ? `1.5px solid ${outlineStroke}` : "1px solid transparent",
          }}
          onClick={() => !readOnly && onEditBreak(block.scheduled, selectedDate)}
        >
          {activeNow && (
            <div className="tempo-block-elapsed" style={{ height: `${elapsedPct}%` }} />
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 12, position: "relative", zIndex: 1 }}>
            {ownAppearance.showIcons && (
              <span style={{ color: outlined ? outlineStroke : fg }}>
                <SubjectIconSvg icon={breakIcon} size={20} />
              </span>
            )}
            <div>
              <div style={{ fontWeight: 700, fontSize: 15 }}>{block.scheduled.name}</div>
              <div style={{ fontSize: 13, opacity: 0.85 }}>
                {minuteLabel(block.time.start)}–{minuteLabel(block.time.end)} · {formatDuration(durMin)}
              </div>
            </div>
          </div>
          {activeNow && (
            <span
              style={{
                fontSize: 11,
                fontWeight: 700,
                padding: "3px 8px",
                borderRadius: 999,
                background: "var(--md-sys-color-primary)",
                color: "var(--md-sys-color-on-primary)",
                position: "relative",
                zIndex: 1,
              }}
            >
              Now
            </span>
          )}
        </button>
      );
    }

    const overlappingPeople = daySharedFrees
      .filter((sf) => sf.time.start < block.time.end && block.time.start < sf.time.end)
      .flatMap((sf) => sf.people);
    const uniquePeople = Array.from(new Set(overlappingPeople));

    return (
      <button
        type="button"
        className={`tempo-block tempo-block-free ${isPast ? "is-past" : ""}`}
        style={{ borderRadius: 18 }}
        onClick={() => onTapFree(selectedDate, block.time)}
      >
        <span style={{ fontWeight: 600, fontSize: 14 }}>+ {formatDuration(durMin)} free</span>
        {uniquePeople.length > 0 ? (
          <FriendAvatarStack names={uniquePeople} suffixText={`${uniquePeople.length} too`} />
        ) : (
          <span style={{ fontSize: 12 }}>{minuteLabel(block.time.start)}–{minuteLabel(block.time.end)}</span>
        )}
      </button>
    );
  }
}
