import { useEffect, useId, useMemo, useState } from "react";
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
  selectedPreset,
  Session,
  sessionWord,
  Subject,
  TimeSpan,
  Timetable,
  todayIsoLocal,
} from "../core/model";
import {
  Progress,
  ScheduleBlock,
  scheduleLanes,
  ScheduleResolver,
  SharedFree,
  sharedFrees,
} from "../core/schedule";
import { computeWeekSummary } from "../core/weekSummary";
import { argbToHex, breakAccentArgb, subjectForeground, subjectOutline, themeSurfaceArgb } from "../design/theme";
import { getActiveLocale, localizedSessionWord, t as translate, useI18n } from "../i18n";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { SegmentedChoiceGroup, ToggleChip, ToggleChipGroup } from "../components/AccessibleControls";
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
import { SwipePager } from "../components/SwipePager";
import { TimetableNowCard } from "../components/TimetableNowCard";
import { fetchGroups, GroupSnapshot } from "../services/social";

const MONTH_KEYS = [
  "wh_month_jan",
  "wh_month_feb",
  "wh_month_mar",
  "wh_month_apr",
  "wh_month_may",
  "wh_month_jun",
  "wh_month_jul",
  "wh_month_aug",
  "wh_month_sep",
  "wh_month_oct",
  "wh_month_nov",
  "wh_month_dec",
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

function formatDuration(minutes: number): string {
  if (minutes < 60) return translate("wh_dur_m", { minutes });
  const h = Math.floor(minutes / 60);
  const m = minutes % 60;
  return m === 0
    ? translate("wh_dur_h", { hours: h })
    : translate("wh_dur_hm", { hours: h, minutes: m });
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
  const month = translate(MONTH_KEYS[m - 1]);
  if (getActiveLocale() === "zh") {
    return translate("wh_full_date_zh", { year: y, month, day: d });
  }
  return translate("wh_full_date_en", { day: ordinal(d), month, year: y });
}

function formatWeekRangeLabel(startIso: string, endIso: string): string {
  const [, m1, d1] = startIso.split("-").map(Number);
  const [, m2, d2] = endIso.split("-").map(Number);
  if (m1 === m2) {
    return translate("wh_week_range_same_month", {
      startDay: d1,
      endDay: d2,
      month: translate(MONTH_KEYS[m1 - 1]),
    });
  }
  return translate("wh_week_range_diff_month", {
    startDay: d1,
    startMonth: translate(SHORT_MONTH_KEYS[m1 - 1]),
    endDay: d2,
    endMonth: translate(SHORT_MONTH_KEYS[m2 - 1]),
  });
}

interface TimetableScreenProps {
  timetable: Timetable;
  readOnly: boolean;
  navigate: (to: string) => void;
  onEditSession: (session: Session, dateIso: string) => void;
  onEditBreak: (brk: ScheduledBreak, dateIso: string) => void;
  onTapFree: (dateIso: string, span: TimeSpan) => void;
}

const WEEKDAY_FULL_KEYS = [
  "weekday_mon",
  "weekday_tue",
  "weekday_wed",
  "weekday_thu",
  "weekday_fri",
  "weekday_sat",
  "weekday_sun",
] as const;

const WEEKDAY_INITIAL_KEYS = [
  "wh_weekday_initial_mon",
  "wh_weekday_initial_tue",
  "wh_weekday_initial_wed",
  "wh_weekday_initial_thu",
  "wh_weekday_initial_fri",
  "wh_weekday_initial_sat",
  "wh_weekday_initial_sun",
] as const;

export function TimetableScreen({
  timetable,
  readOnly,
  navigate,
  onEditSession,
  onEditBreak,
  onTapFree,
}: TimetableScreenProps) {
  const { t, tp } = useI18n();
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
  const freesHeadingId = useId();

  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();
  const ownAppearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;
  const progressMode = collection ? collectionProgressMode(collection) : timetable.progress;
  const isDark =
    ownAppearance.mode === "DARK" ||
    (ownAppearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const surfaceArgb = themeSurfaceArgb(selectedPreset(ownAppearance), isDark);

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
      if (e.defaultPrevented) return;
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
    weekDelta === 0
      ? t("wh_this_week")
      : weekDelta === 1
        ? t("wh_next_week")
        : weekDelta === -1
          ? t("wh_last_week")
          : t("action_week");

  const dayDiffFromToday = daysBetweenIso(todayIso, selectedDate);
  const dayHeadline =
    dayDiffFromToday === 0
      ? t("action_today")
      : dayDiffFromToday === 1
        ? t("wh_tomorrow")
        : dayDiffFromToday === -1
          ? t("wh_yesterday")
          : t(WEEKDAY_FULL_KEYS[isoDayOfWeek(selectedDate) - 1]);

  const weekDates = useMemo(
    () => Array.from({ length: 7 }, (_, i) => addDaysIso(mondayIso, i)),
    [mondayIso],
  );

  // Android ScheduleScreen parity: on a lesson block, show friends in the same subject at overlapping times
  const sharedLessonPeople = (lessonSubject: Subject, span: TimeSpan, dateIso: string): string[] => {
    if (people.length === 0) return [];
    const targetName = lessonSubject.name.trim().toLowerCase();
    const matched: string[] = [];
    for (const p of people) {
      const pBlocks = ScheduleResolver.resolveDate(p.timetable, dateIso);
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

  const toggleCheckIn = (sessionId: string, dateIso: string) => {
    const exists = timetable.checkIns.some((c) => c.date === dateIso && c.sessionId === sessionId);
    void update(exists ? t("wh_undo_removed_checkin") : t("home_checked_in"), (tt) => ({
      ...tt,
      checkIns: exists
        ? tt.checkIns.filter((c) => !(c.date === dateIso && c.sessionId === sessionId))
        : [...tt.checkIns, { date: dateIso, sessionId }],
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

  const weekData = useMemo(
    () =>
      computeWeekSummary({
        timetable,
        weekDates,
        todayIso,
        minute,
        effectiveAhead,
        people,
        hiddenFriends,
        groups,
        accountId,
      }),
    [timetable, weekDates, todayIso, minute, effectiveAhead, people, hiddenFriends, groups, accountId],
  );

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

  const sWord = localizedSessionWord(sessionWord(timetable));
  const sWordPlural = sWord === "activity" ? "Activities" : `${sWord[0].toUpperCase()}${sWord.slice(1)}s`;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      {/* Top Day / Week Switcher + Subjects Library Button */}
      <div className="tempo-day-week-row">
        <div className="tempo-day-week-pill" role="tablist" aria-label={t("wh_schedule_view_aria")}>
          <button
            type="button"
            role="tab"
            aria-selected={!timetableIsWeek}
            className={`tempo-segmented-btn ${!timetableIsWeek ? "is-active" : ""}`}
            onClick={() => setTimetableIsWeek(false)}
          >
            {t("action_day")}
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={timetableIsWeek}
            className={`tempo-segmented-btn ${timetableIsWeek ? "is-active" : ""}`}
            onClick={() => setTimetableIsWeek(true)}
          >
            {t("action_week")}
          </button>
        </div>

        <button
          type="button"
          className="tempo-icon-pill tempo-pressable"
          style={{ width: 42, height: 42 }}
          aria-label={t("wh_subjects_and_library")}
          title={t("library_subjects")}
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
                <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{t("wh_view_only_linked")}</div>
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
                <span>{t("action_today")}</span>
              </button>
            )}
          </div>

          <div className="tempo-timetable-day-grid">
            <div className="tempo-timetable-day-sidebar">
              {/* Week Strip (swipe left/right shifts by 7 days) */}
              <div style={{ display: "flex", alignItems: "center", gap: 4 }}>
                <button
                  type="button"
                  className="tempo-icon-pill"
                  style={{ width: 30, height: 30, flexShrink: 0 }}
                  aria-label={t("wh_previous_week")}
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, -7))}
                >
                  ‹
                </button>
                <SwipePager
                  pageKey={mondayIso}
                  onStep={(delta) => setSelectedDate(addDaysIso(selectedDate, delta * 7))}
                  style={{ flex: 1 }}
                  ariaLabel={t("wh_week_strip_aria")}
                  renderPage={(offset) => {
                    const paneMonday = addDaysIso(mondayIso, offset * 7);
                    const paneDates = Array.from({ length: 7 }, (_, i) => addDaysIso(paneMonday, i));
                    return (
                      <SegmentedChoiceGroup
                        variant="day-pill"
                        aria-label={t("wh_week_strip_aria")}
                        value={selectedDate}
                        onChange={setSelectedDate}
                        options={paneDates.map((d, idx) => {
                          const today = d === todayIso;
                          const dayNum = Number(d.slice(8, 10));
                          const rawDots = ScheduleResolver.resolveDate(timetable, d)
                            .filter((b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson")
                            .map((b) => argbToHex(b.subject.colour));
                          const dayDots = Array.from(new Set(rawDots)).slice(0, 3);
                          return {
                            value: d,
                            "aria-label": displayDate(d),
                            className: today ? "is-today" : undefined,
                            label: (
                              <>
                                <span style={{ fontSize: 12, fontWeight: 700, opacity: 0.78 }}>{t(WEEKDAY_INITIAL_KEYS[idx])}</span>
                                <span className="tempo-day-circle" style={{ width: "min(40px, 100%)", height: "auto" }}>{dayNum}</span>
                                <span className="tempo-day-dots" aria-hidden="true">
                                  {dayDots.map((hex, di) => (
                                    <span key={di} className="tempo-day-dot" style={{ background: hex }} />
                                  ))}
                                </span>
                              </>
                            ),
                          };
                        })}
                      />
                    );
                  }}
                />
                <button
                  type="button"
                  className="tempo-icon-pill"
                  style={{ width: 30, height: 30, flexShrink: 0 }}
                  aria-label={t("wh_next_week_aria")}
                  onClick={() => setSelectedDate(addDaysIso(selectedDate, 7))}
                >
                  ›
                </button>
              </div>
            </div>

            <div className="tempo-timetable-day-main">
              {/* Day Timeline SwipePager (renders previous, current, next day side by side) */}
              <SwipePager
                pageKey={selectedDate}
                onStep={(delta) => setSelectedDate(addDaysIso(selectedDate, delta))}
                ariaLabel={t("wh_day_timetable_aria")}
                renderPage={(offset) => renderDayPane(addDaysIso(selectedDate, offset), offset === 0)}
              />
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
              aria-label={t("wh_previous_week")}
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
              aria-label={t("wh_next_week_aria")}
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
              {t("wh_this_week")}
            </button>
          )}

          {isThisWeek && (
            <SegmentedChoiceGroup
              variant="segmented"
              aria-label={t("wh_this_week")}
              className="tempo-week-scope-toggle"
              value={stillAheadOnly}
              onChange={setStillAheadOnly}
              options={[
                { value: false, label: t("wh_whole_week") },
                { value: true, label: t("wh_still_ahead") },
              ]}
            />
          )}

          {/* 2x2 Summary Stat Grid */}
          <div className="tempo-stat-grid tempo-stagger" style={{ ["--i" as string]: 0 }}>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{weekData.sessions}</div>
              <div className="tempo-stat-label">{sWordPlural}</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.scheduledMin)}</div>
              <div className="tempo-stat-label">{t("wh_scheduled")}</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.freeMin)}</div>
              <div className="tempo-stat-label">{t("wh_free_time")}</div>
            </div>
            <div className="tempo-stat-card" style={{ background: "var(--md-sys-color-surface-container-high)", border: "none", borderRadius: 20 }}>
              <div className="tempo-stat-val">{formatDuration(weekData.breakMin)}</div>
              <div className="tempo-stat-label">{t("wh_breaks")}</div>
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
                <span style={{ fontSize: 13, fontWeight: 700 }}>{t("profile_level", { level: progressSummary.level })}</span>
              </div>
              <div className="tempo-progress-track">
                <div className="tempo-progress-fill" style={{ width: `${Math.min(100, (progressSummary.levelXp / progressSummary.levelGoal) * 100)}%`, background: "currentColor" }} />
              </div>
            </section>
          )}

          {/* Frees you share (all friends selected by default) */}
          {(people.length > 0 || weekData.groupRows.length > 0) && (
            <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 2, display: "flex", flexDirection: "column", gap: 12 }}>
              <strong id={freesHeadingId} style={{ fontSize: 16 }}>{t("wh_frees_you_share")}</strong>
              {people.length > 0 && (
                <ToggleChipGroup aria-labelledby={freesHeadingId}>
                  {people.map((p) => {
                    const active = !hiddenFriends.includes(p.name);
                    return (
                      <ToggleChip
                        key={p.name}
                        pressed={active}
                        style={{ padding: "5px 11px 5px 6px" }}
                        onToggle={() => toggleFriendVisible(p.name)}
                      >
                        <span
                          className="tempo-avatar-circle"
                          aria-hidden="true"
                          style={{ width: 22, height: 22, background: avatarPastelColour(p.name), border: "none", marginLeft: 0 }}
                        >
                          {(p.name[0] ?? "?").toUpperCase()}
                        </span>
                        <span>{p.name}</span>
                      </ToggleChip>
                    );
                  })}
                </ToggleChipGroup>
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
                          {gr.everyone
                            ? t("wh_everyone_free")
                            : t("wh_x_of_y_free", { free: gr.freePeople.length, total: gr.totalMembers })}
                        </div>
                      </div>
                      <FriendAvatarStack names={gr.freePeople} maxVisible={3} />
                    </button>
                  ))}
                </div>
              )}

              {weekData.weekSharedSlots.length === 0 ? (
                <div className="tempo-muted" style={{ fontSize: 13 }}>{t("wh_no_overlapping_range")}</div>
              ) : (
                <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                  {weekData.weekSharedSlots.slice(0, 12).map((slot, idx) => {
                    const summaryNames =
                      slot.people.length <= 2
                        ? slot.people.join(", ")
                        : t("wh_names_and_more", {
                            names: slot.people.slice(0, 2).join(", "),
                            count: slot.people.length - 2,
                          });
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
                            {t("wh_duration_with_names", {
                              duration: formatDuration(slot.end - slot.start),
                              names: summaryNames,
                            })}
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
              <strong style={{ fontSize: 16 }}>{t("wh_by_subject")}</strong>
              {weekData.bySubject.map((item) => {
                const hex = argbToHex(item.subject.colour);
                const pct = Math.max(6, Math.round((item.mins / weekData.maxSubjectMins) * 100));
                return (
                  <div key={item.subject.id} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                    <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700, fontSize: 14, minWidth: 0 }}>
                        {ownAppearance.showIcons && (
                          <span className="tempo-subject-icon-medallion is-sm">
                            <SubjectIconSvg icon={item.subject.icon} size={16} />
                          </span>
                        )}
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
          <div style={{ fontWeight: 700, fontSize: 16, marginTop: 4 }}>{t("wh_week_at_a_glance")}</div>
          <div className="tempo-week-grid-scroll tempo-stagger" style={{ ["--i" as string]: 4 }}>
            <div style={{ display: "flex", gap: 6, width: "100%", minWidth: 0 }}>
              {/* Compact 24px left hour gutter */}
              <div style={{ width: 24, paddingTop: 28, display: "flex", flexDirection: "column", flexShrink: 0 }}>
                {Array.from(
                  { length: weekGridBounds.endHour - weekGridBounds.startHour },
                  (_, i) => weekGridBounds.startHour + i,
                ).map((hr) => (
                  <div key={hr} style={{ height: 60 * 0.9, fontSize: 11, fontWeight: 700, color: "var(--md-sys-color-on-surface-variant)" }}>
                    {String(hr).padStart(2, "0")}
                  </div>
                ))}
              </div>

              <div
                className="tempo-week-grid"
                style={{
                  flex: 1,
                  minWidth: 0,
                  gridTemplateColumns: `repeat(${weekDaysToShow.length}, minmax(0, 1fr))`,
                  gap: 5,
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
                  const colSharedFrees = weekData.sharedByDate[d] ?? [];

                  return (
                    <div key={d} className="tempo-week-col">
                      <button
                        type="button"
                        onClick={() => {
                          setSelectedDate(d);
                          setTimetableIsWeek(false);
                        }}
                        aria-label={t("wh_open_day_aria", {
                          weekday: t(WEEKDAY_FULL_KEYS[idx]),
                          day: Number(d.slice(8, 10)),
                        })}
                        style={{
                          width: "100%",
                          minHeight: 24,
                          border: "none",
                          borderRadius: 999,
                          background: colIsToday ? "var(--md-sys-color-primary)" : "transparent",
                          color: colIsToday ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface)",
                          fontFamily: "var(--tempo-font)",
                          fontSize: 12,
                          fontWeight: 700,
                          textAlign: "center",
                          padding: "3px 2px",
                          whiteSpace: "nowrap",
                          cursor: "pointer",
                        }}
                      >
                        {t(WEEKDAY_INITIAL_KEYS[idx])} {Number(d.slice(8, 10))}
                      </button>
                      <div className="tempo-week-canvas" style={{ height: colHeight }}>
                        {/* Soft tertiary shared-free bands (filtered by visiblePeople & effectiveAhead) */}
                        {colSharedFrees.map((sf, sIdx) => {
                          const top = (sf.time.start - weekGridBounds.minStart) * pxPerMin;
                          const height = Math.max(8, (sf.time.end - sf.time.start) * pxPerMin);
                          return (
                            <div
                              key={`sfband-${sIdx}`}
                              data-shared-free-band={sf.people.join(",")}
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
                          const durMin = lb.block.time.end - lb.block.time.start;
                          const top = (lb.block.time.start - weekGridBounds.minStart) * pxPerMin;
                          const height = Math.max(24, durMin * pxPerMin - 2);
                          const leftPct = (lb.lane / lb.laneCount) * 100;
                          const widthPct = 100 / lb.laneCount;
                          const blockPast = colIsPast || (colIsToday && lb.block.time.end <= minute);

                          if (lb.block.kind === "lesson") {
                            const lesson = lb.block;
                            const bg = argbToHex(lesson.subject.colour);
                            const fg = subjectForeground(lesson.subject.colour);
                            const maxLines = Math.max(1, Math.min(4, Math.floor(durMin / 20)));
                            return (
                              <button
                                key={`${lesson.session.id}-${lIdx}`}
                                type="button"
                                className="tempo-week-event"
                                aria-label={t("wh_event_time_aria", {
                                  title: lesson.subject.name,
                                  weekday: t(WEEKDAY_FULL_KEYS[idx]),
                                  start: minuteLabel(lesson.time.start),
                                  end: minuteLabel(lesson.time.end),
                                })}
                                style={{
                                  top,
                                  height,
                                  minHeight: 24,
                                  left: `calc(${leftPct}% + 1px)`,
                                  width: `calc(${widthPct}% - 2px)`,
                                  background: bg,
                                  color: fg,
                                  opacity: blockPast ? 0.5 : 1,
                                  borderRadius: 9,
                                }}
                                onClick={() => {
                                  setSelectedDate(d);
                                  setTimetableIsWeek(false);
                                }}
                              >
                                <span
                                  className="tempo-week-event-label"
                                  style={{ WebkitLineClamp: maxLines }}
                                >
                                  {lesson.subject.name}
                                </span>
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
                                aria-label={t("wh_event_time_aria", {
                                  title: brk.scheduled.name,
                                  weekday: t(WEEKDAY_FULL_KEYS[idx]),
                                  start: minuteLabel(brk.time.start),
                                  end: minuteLabel(brk.time.end),
                                })}
                                style={{
                                  top,
                                  height,
                                  minHeight: 24,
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
                            className="tempo-week-now-line"
                            style={{ top: (minute - weekGridBounds.minStart) * pxPerMin }}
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
        title={t("wh_jump_to_date")}
        subtitle={t("wh_jump_to_date_subtitle")}
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="jump-date-input">{t("wh_date")}</label>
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
          {t("wh_jump_to_today", { date: displayDate(todayIso) })}
        </button>
      </ModalSheet>
    </div>
  );

  function renderDayPane(paneDate: string, isCenter: boolean) {
    const paneCycleWeek = ScheduleResolver.cycleWeek(timetable, paneDate);
    const paneBlocks = ScheduleResolver.resolveDate(timetable, paneDate);
    const paneConflicts = ScheduleResolver.blockConflicts(
      ScheduleResolver.resolvedTemplate(timetable, paneDate),
      isoDayOfWeek(paneDate),
    );
    const paneSharedFrees = sharedFrees(timetable, people, paneDate);

    let lessonCount = 0;
    let lessonMins = 0;
    for (const b of paneBlocks) {
      if (b.kind === "lesson") {
        lessonCount++;
        lessonMins += b.time.end - b.time.start;
      }
    }

    const paneMs = parseIsoDateUtcMs(paneDate);
    const paneHoliday = timetable.holidays.find(
      (h) => paneMs >= parseIsoDateUtcMs(h.startDate) && paneMs <= parseIsoDateUtcMs(h.endDate),
    );
    const paneException = timetable.exceptions.find((e) => e.date === paneDate);
    const paneIsToday = paneDate === todayIso;
    const paneIsPast = paneMs < parseIsoDateUtcMs(todayIso);
    const paneDayDiff = daysBetweenIso(todayIso, paneDate);
    const paneHasActiveNow = paneIsToday && paneBlocks.some((b) => b.time.start <= minute && minute < b.time.end);

    let paneNowLineIndex = -1;
    if (paneIsToday && !paneHasActiveNow && paneBlocks.length > 0) {
      paneNowLineIndex = paneBlocks.findIndex((b) => minute < b.time.end);
      if (paneNowLineIndex === -1) paneNowLineIndex = paneBlocks.length;
    }

    return (
      <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
        {/* Live NowCard rendered above today's timeline in Day mode */}
        {paneIsToday && (
          <TimetableNowCard
            timetable={timetable}
            blocks={paneBlocks}
            dateIso={paneDate}
            shared={paneSharedFrees}
            appearance={ownAppearance}
            progressMode={progressMode}
            readOnly={readOnly}
            clockEnabled={isCenter && !timetableIsWeek && paneIsToday}
            onEditSession={onEditSession}
            onEditBreak={onEditBreak}
            onTapFree={onTapFree}
            onSelectDate={setSelectedDate}
          />
        )}

        {/* Summary Row: count + inline cycle/exception/holiday/shared-frees */}
        {(lessonCount > 0 || timetable.cycle.weeks > 1 || paneSharedFrees.length > 0 || paneHoliday || paneException) && (
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
            <span className="tempo-muted" style={{ fontSize: 13, fontWeight: 600 }}>
              {lessonCount > 0 && (
                <>
                  {lessonCount} {lessonCount === 1 ? sWord : `${sWord}s`}
                  {lessonMins > 0 ? ` · ${t("wh_duration_scheduled", { duration: formatDuration(lessonMins) })}` : ""}
                </>
              )}
            </span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
              {timetable.cycle.weeks > 1 && (
                <span className="tempo-choice-chip is-selected" style={{ padding: "2px 10px", fontSize: 11 }}>
                  {t("wh_week_of_cycle", { week: paneCycleWeek, total: timetable.cycle.weeks })}
                </span>
              )}
              {paneException?.closed ? (
                <span className="tempo-choice-chip" style={{ padding: "2px 10px", fontSize: 11 }}>
                  {paneException.name ? t("wh_day_off_named", { name: paneException.name }) : t("wh_day_off")}
                </span>
              ) : paneHoliday && !paneException ? (
                <span className="tempo-choice-chip" style={{ padding: "2px 10px", fontSize: 11 }}>
                  {paneHoliday.name}
                </span>
              ) : null}
              {paneSharedFrees.length > 0 && (
                <button
                  type="button"
                  className="tempo-shared-frees-pill tempo-pressable"
                  style={{ border: "none", cursor: "pointer" }}
                  onClick={() => navigate("/compare")}
                >
                  {tp("wh_shared_free_one", "wh_shared_free_other", paneSharedFrees.length)}
                </button>
              )}
            </div>
          </div>
        )}

        {paneConflicts.length > 0 && (
          <div className="tempo-bento-card" style={{ borderColor: "var(--md-sys-color-error)" }}>
            <strong>{tp("wh_schedule_overlap_one", "wh_schedule_overlap_other", paneConflicts.length)}</strong>
            <p className="tempo-muted" style={{ margin: "2px 0 0", fontSize: 13 }}>
              {t("wh_tap_block_adjust")}
            </p>
          </div>
        )}

        {paneBlocks.length === 0 ? (
          <div className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 10, padding: "28px 20px" }}>
            <SpinningShapeBadge
              size={60}
              fill="var(--md-sys-color-primary-container)"
              color="var(--md-sys-color-on-primary-container)"
            >
              <CalendarIcon size={24} />
            </SpinningShapeBadge>
            <strong style={{ fontSize: 18 }}>
              {paneException?.closed
                ? t("wh_a_day_off")
                : timetable.person
                  ? t("wh_person_is_off", { name: timetable.person })
                  : t("wh_breathing_room")}
            </strong>
            <p className="tempo-muted" style={{ margin: 0, fontSize: 13 }}>
              {t("wh_no_sessions_for_day", { weekday: t(WEEKDAY_FULL_KEYS[isoDayOfWeek(paneDate) - 1]) })}
            </p>
          </div>
        ) : (
          <div className="tempo-timeline">
            {paneBlocks.map((block, index) => {
              const showNowBefore = paneIsToday && !paneHasActiveNow && paneNowLineIndex === index;
              const isPast = paneIsPast || (paneIsToday && block.time.end <= minute);

              return (
                <div
                  key={`${block.kind}-${block.time.start}-${block.time.end}-${index}`}
                  className="tempo-stagger"
                  style={{ ["--i" as string]: index, display: "flex", flexDirection: "column", gap: 8 }}
                >
                  {showNowBefore && <div className="tempo-now-line">{t("nav_now")} · {minuteLabel(minute)}</div>}
                  <div className="tempo-timeline-row">
                    <span className="tempo-time-gutter">{minuteLabel(block.time.start)}</span>
                    {renderBlock(block, isPast, paneDate, paneIsToday, paneDayDiff, paneSharedFrees)}
                  </div>
                </div>
              );
            })}
            {paneIsToday && !paneHasActiveNow && paneNowLineIndex === paneBlocks.length && (
              <div className="tempo-now-line">{t("nav_now")} · {minuteLabel(minute)}</div>
            )}
          </div>
        )}
      </div>
    );
  }

  function renderBlock(
    block: ScheduleBlock,
    isPast: boolean,
    paneDate: string,
    paneIsToday: boolean,
    paneDayDiff: number,
    paneSharedFrees: SharedFree[],
  ) {
    const durMin = block.time.end - block.time.start;
    const minHeight = Math.min(150, Math.max(56, Math.round(durMin * 1.1)));
    const radius = durMin < 40 ? 18 : 24;
    const activeNow = paneIsToday && block.time.start <= minute && minute < block.time.end;
    const elapsedPct = activeNow
      ? Math.min(100, Math.max(0, ((minute - block.time.start) / Math.max(1, durMin)) * 100))
      : 0;

    if (block.kind === "lesson") {
      const outlined = ownAppearance.blockStyle === "OUTLINED";
      const bg = outlined ? "var(--md-sys-color-surface)" : argbToHex(block.subject.colour);
      const outlineStroke = subjectOutline(block.subject.colour, surfaceArgb);
      const fg = outlined ? "var(--md-sys-color-on-surface)" : subjectForeground(block.subject.colour);
      const checked = timetable.checkIns.some((c) => c.date === paneDate && c.sessionId === block.session.id);
      const canCheckInNow =
        progressMode === "STREAKS" &&
        !readOnly &&
        paneDayDiff <= 0 &&
        paneDayDiff >= -2 &&
        (paneDayDiff < 0 || minute >= block.time.start);
      const peersSameSubject = sharedLessonPeople(block.subject, block.time, paneDate);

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
          onClick={() => !readOnly && onEditSession(block.session, paneDate)}
          role="button"
          tabIndex={0}
          onKeyDown={(e) => {
            if (e.target !== e.currentTarget) return;
            if ((e.key === "Enter" || e.key === " ") && !readOnly) {
              e.preventDefault();
              onEditSession(block.session, paneDate);
            }
          }}
        >
          {activeNow && (
            <div className="tempo-block-elapsed" style={{ height: `${elapsedPct}%` }} />
          )}

          <div style={{ display: "flex", alignItems: "flex-start", gap: 12, minWidth: 0, position: "relative", zIndex: 1 }}>
            {ownAppearance.showIcons && (
              <span className="tempo-subject-icon-medallion is-md" style={{ marginTop: 1, color: outlined ? outlineStroke : fg }}>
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
                    suffixText={t("wh_count_too", { count: peersSameSubject.length })}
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
                {t("nav_now")}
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
                  aria-label={checked ? t("wh_attended_undo_checkin") : t("wh_checkin_as_attended")}
                  aria-pressed={checked}
                  onClick={(e) => {
                    e.stopPropagation();
                    if (!checked) navigator.vibrate?.(12);
                    toggleCheckIn(block.session.id, paneDate);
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
          onClick={() => !readOnly && onEditBreak(block.scheduled, paneDate)}
        >
          {activeNow && (
            <div className="tempo-block-elapsed" style={{ height: `${elapsedPct}%` }} />
          )}
          <div style={{ display: "flex", alignItems: "center", gap: 12, position: "relative", zIndex: 1 }}>
            {ownAppearance.showIcons && (
              <span className="tempo-subject-icon-medallion is-md" style={{ color: outlined ? outlineStroke : fg }}>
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
              {t("nav_now")}
            </span>
          )}
        </button>
      );
    }

    const overlappingPeople = paneSharedFrees
      .filter((sf) => sf.time.start < block.time.end && block.time.start < sf.time.end)
      .flatMap((sf) => sf.people);
    const uniquePeople = Array.from(new Set(overlappingPeople));

    return (
      <button
        type="button"
        className={`tempo-block tempo-block-free ${isPast ? "is-past" : ""}`}
        style={{ borderRadius: 18 }}
        onClick={() => onTapFree(paneDate, block.time)}
      >
        <span style={{ fontWeight: 600, fontSize: 14 }}>{t("wh_plus_dur_free", { duration: formatDuration(durMin) })}</span>
        {uniquePeople.length > 0 ? (
          <FriendAvatarStack names={uniquePeople} suffixText={t("wh_count_too", { count: uniquePeople.length })} />
        ) : (
          <span style={{ fontSize: 12 }}>{minuteLabel(block.time.start)}–{minuteLabel(block.time.end)}</span>
        )}
      </button>
    );
  }
}
