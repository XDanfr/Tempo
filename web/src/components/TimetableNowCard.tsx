import { useEffect, useMemo, useState } from "react";
import {
  addDaysIso,
  Appearance,
  getNow,
  isoDayOfWeek,
  minuteLabel,
  ProgressMode,
  ScheduledBreak,
  Session,
  SubjectIcon,
  TimeSpan,
  Timetable,
  todayIsoLocal,
} from "../core/model";
import { ScheduleBlock, ScheduleResolver, SharedFree } from "../core/schedule";
import { argbToHex, breakAccentArgb, subjectForeground } from "../design/theme";
import { t as translate, useI18n } from "../i18n";
import { ConfettiCanvas } from "./ConfettiCanvas";
import { CalendarIcon, CheckIcon, CircularProgressRing, FriendAvatarStack, ScallopedBadge } from "./Icons";
import { SubjectIconSvg } from "./SubjectIconSvg";

const WEEKDAY_KEYS = [
  "weekday_mon",
  "weekday_tue",
  "weekday_wed",
  "weekday_thu",
  "weekday_fri",
  "weekday_sat",
  "weekday_sun",
] as const;

/**
 * 1-second aligned clock hook that suspends automatically when disabled or when
 * `document.visibilityState` is hidden, matching Android's visible-only NowCard ticker.
 */
export function useLiveSecondClock(enabled: boolean): Date {
  const [now, setNow] = useState(() => getNow());

  useEffect(() => {
    if (!enabled) return;

    let timer: number | null = null;

    const clear = () => {
      if (timer !== null) {
        window.clearTimeout(timer);
        timer = null;
      }
    };

    const schedule = () => {
      clear();
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        return;
      }
      const delay = 1000 - (Date.now() % 1000);
      timer = window.setTimeout(() => {
        setNow(getNow());
        schedule();
      }, delay);
    };

    const handleVisibility = () => {
      if (typeof document !== "undefined" && document.visibilityState === "hidden") {
        clear();
      } else {
        setNow(getNow());
        schedule();
      }
    };

    setNow(getNow());
    schedule();
    if (typeof document !== "undefined") {
      document.addEventListener("visibilitychange", handleVisibility);
    }

    return () => {
      clear();
      if (typeof document !== "undefined") {
        document.removeEventListener("visibilitychange", handleVisibility);
      }
    };
  }, [enabled]);

  return now;
}

type LessonBlock = Extract<ScheduleBlock, { kind: "lesson" }>;

type NowState =
  | { kind: "during"; block: ScheduleBlock; next: LessonBlock | null }
  | { kind: "upcoming"; next: LessonBlock }
  | { kind: "done"; dateIso: string; lastEnd: number; nextDay: { dateIso: string; lesson: LessonBlock } | null }
  | { kind: "nothing"; dateIso: string; nextDay: { dateIso: string; lesson: LessonBlock } };

function firstLessonAfter(
  timetable: Timetable,
  dateIso: string,
): { dateIso: string; lesson: LessonBlock } | null {
  for (let offset = 1; offset <= 14; offset++) {
    const dayIso = addDaysIso(dateIso, offset);
    const lesson = ScheduleResolver.resolveDate(timetable, dayIso).find(
      (b): b is LessonBlock => b.kind === "lesson",
    );
    if (lesson) return { dateIso: dayIso, lesson };
  }
  return null;
}

function whenLabel(fromIso: string, dayIso: string, startMin: number): string {
  const prefix =
    dayIso === addDaysIso(fromIso, 1)
      ? translate("wh_tomorrow_lower")
      : translate(WEEKDAY_KEYS[isoDayOfWeek(dayIso) - 1]);
  return translate("wh_when_at", { day: prefix, time: minuteLabel(startMin) });
}

function capitalizeFirst(text: string): string {
  return text.length > 0 ? `${text[0].toUpperCase()}${text.slice(1)}` : text;
}

function formatPeopleList(names: string[]): string {
  if (names.length <= 1) return names[0] ?? "";
  if (names.length === 2) return translate("wh_two_people", { a: names[0], b: names[1] });
  return translate("wh_many_people", { list: names.slice(0, -1).join(", "), last: names[names.length - 1] });
}

function formatCountdown(secondsLeft: number): string {
  const safe = Math.max(0, Math.floor(secondsLeft));
  if (safe < 60) return translate("wh_countdown_s", { seconds: safe });
  const minutes = Math.floor(safe / 60);
  if (minutes >= 60) {
    const h = Math.floor(minutes / 60);
    const m = minutes % 60;
    return m === 0 ? translate("wh_dur_h", { hours: h }) : translate("wh_dur_hm", { hours: h, minutes: m });
  }
  return translate("wh_dur_m", { minutes: minutes + 1 });
}

export interface TimetableNowCardProps {
  timetable: Timetable;
  blocks: ScheduleBlock[];
  dateIso: string;
  shared: SharedFree[];
  appearance: Appearance;
  progressMode: ProgressMode;
  readOnly: boolean;
  /** Runs the 1-second live interval only when true (today + Day mode + center pane). */
  clockEnabled: boolean;
  onEditSession: (session: Session, dateIso: string) => void;
  onEditBreak: (brk: ScheduledBreak, dateIso: string) => void;
  onTapFree: (dateIso: string, span: TimeSpan) => void;
  onSelectDate: (dateIso: string) => void;
}

/**
 * Live "Now" card rendered above today's timeline in Day mode, matching Android
 * ScheduleScreen.kt `NowCard`.
 */
export function TimetableNowCard({
  timetable,
  blocks,
  dateIso,
  shared,
  appearance,
  progressMode,
  readOnly,
  clockEnabled,
  onEditSession,
  onEditBreak,
  onTapFree,
  onSelectDate,
}: TimetableNowCardProps) {
  const { t } = useI18n();
  const now = useLiveSecondClock(clockEnabled);
  const currentTodayIso = todayIsoLocal(now);

  const nextDay = useMemo(() => firstLessonAfter(timetable, dateIso), [timetable, dateIso]);

  if (currentTodayIso !== dateIso) return null;

  const seconds = now.getHours() * 3600 + now.getMinutes() * 60 + now.getSeconds();
  const minute = Math.floor(seconds / 60);
  const lessons = blocks.filter((b): b is LessonBlock => b.kind === "lesson");
  const currentBlock = ScheduleResolver.current(blocks, minute);
  const next = ScheduleResolver.nextLesson(blocks, minute);

  let state: NowState;
  if (lessons.length === 0) {
    if (!nextDay) return null;
    state = { kind: "nothing", dateIso, nextDay };
  } else if (currentBlock?.kind === "lesson" || (currentBlock !== null && next !== null)) {
    state = { kind: "during", block: currentBlock, next };
  } else if (next !== null) {
    state = { kind: "upcoming", next };
  } else {
    state = {
      kind: "done",
      dateIso,
      lastEnd: Math.max(...lessons.map((l) => l.time.end)),
      nextDay,
    };
  }

  let bgColor = "var(--md-sys-color-primary-container)";
  let fgColor = "var(--md-sys-color-on-primary-container)";
  let iconKey: SubjectIcon | null = null;

  if (state.kind === "during") {
    if (state.block.kind === "lesson") {
      bgColor = argbToHex(state.block.subject.colour);
      fgColor = subjectForeground(state.block.subject.colour);
      iconKey = state.block.subject.icon;
    } else if (state.block.kind === "break") {
      const accent = breakAccentArgb(state.block.scheduled.kind);
      bgColor = argbToHex(accent);
      fgColor = subjectForeground(accent);
      iconKey =
        state.block.scheduled.kind === "LUNCH"
          ? "LUNCH"
          : state.block.scheduled.kind === "CHANGEOVER"
            ? "CHANGEOVER"
            : state.block.scheduled.kind === "BREAK"
              ? "BREAK"
              : "COFFEE";
    }
  } else if (state.kind === "upcoming") {
    bgColor = argbToHex(state.next.subject.colour);
    fgColor = subjectForeground(state.next.subject.colour);
    iconKey = state.next.subject.icon;
  } else if (state.kind === "nothing") {
    bgColor = argbToHex(state.nextDay.lesson.subject.colour);
    fgColor = subjectForeground(state.nextDay.lesson.subject.colour);
    iconKey = state.nextDay.lesson.subject.icon;
  }

  const eyebrow =
    state.kind === "during"
      ? t("wh_eyebrow_now")
      : state.kind === "upcoming"
        ? t("wh_eyebrow_up_next")
        : state.kind === "nothing"
          ? t("wh_eyebrow_next_session")
          : null;

  const title =
    state.kind === "during"
      ? state.block.kind === "lesson"
        ? state.block.subject.name
        : state.block.kind === "break"
          ? state.block.scheduled.name
          : t("wh_free_time")
      : state.kind === "upcoming"
        ? state.next.subject.name
        : state.kind === "done"
          ? t("wh_done_for_today")
          : state.nextDay.lesson.subject.name;

  let detail: string | null = null;
  if (state.kind === "during") {
    const place =
      state.block.kind === "lesson" && appearance.showLocations && state.block.location.trim().length > 0
        ? `${state.block.location} · `
        : "";
    detail = `${place}${t("wh_until_time", { time: minuteLabel(state.block.time.end) })}`;
  } else if (state.kind === "upcoming") {
    const place =
      appearance.showLocations && state.next.location.trim().length > 0 ? ` · ${state.next.location}` : "";
    detail = `${t("wh_starts_at", { time: minuteLabel(state.next.time.start) })}${place}`;
  } else if (state.kind === "nothing") {
    const place =
      appearance.showLocations && state.nextDay.lesson.location.trim().length > 0
        ? ` · ${state.nextDay.lesson.location}`
        : "";
    detail = `${capitalizeFirst(whenLabel(state.dateIso, state.nextDay.dateIso, state.nextDay.lesson.time.start))}${place}`;
  }

  let following: string | null = null;
  if (state.kind === "during" && state.next) {
    following = t("wh_then_at", { subject: state.next.subject.name, time: minuteLabel(state.next.time.start) });
  } else if (state.kind === "done" && state.nextDay) {
    following = t("wh_next_when", {
      subject: state.nextDay.lesson.subject.name,
      when: whenLabel(state.dateIso, state.nextDay.dateIso, state.nextDay.lesson.time.start),
    });
  }

  // Friends also free right now (only while currently in a Free block)
  let sharedFreeNow: { names: string[]; untilMin: number } | null = null;
  if (state.kind === "during" && state.block.kind === "free") {
    const activeEntries = new Map<string, number>();
    for (const sf of shared) {
      if (minute >= sf.time.start && minute < sf.time.end) {
        for (const name of sf.people) {
          const prevEnd = activeEntries.get(name);
          if (prevEnd === undefined || sf.time.end < prevEnd) {
            activeEntries.set(name, sf.time.end);
          }
        }
      }
    }
    if (activeEntries.size > 0) {
      const names = Array.from(activeEntries.keys());
      const untilMin = Math.min(...activeEntries.values());
      sharedFreeNow = { names, untilMin };
    }
  }

  let handleClick: (() => void) | undefined;
  if (state.kind === "during") {
    if (!readOnly) {
      if (state.block.kind === "lesson") {
        const session = state.block.session;
        handleClick = () => onEditSession(session, dateIso);
      } else if (state.block.kind === "break") {
        const brk = state.block.scheduled;
        handleClick = () => onEditBreak(brk, dateIso);
      } else {
        const span = state.block.time;
        handleClick = () => onTapFree(dateIso, span);
      }
    }
  } else if (state.kind === "upcoming") {
    if (!readOnly) {
      const session = state.next.session;
      handleClick = () => onEditSession(session, dateIso);
    }
  } else if (state.kind === "done" && state.nextDay) {
    const targetDate = state.nextDay.dateIso;
    handleClick = () => onSelectDate(targetDate);
  } else if (state.kind === "nothing") {
    const targetDate = state.nextDay.dateIso;
    handleClick = () => onSelectDate(targetDate);
  }

  const renderDial = () => {
    if (state.kind === "during") {
      const span = state.block.time;
      const totalSec = Math.max(1, (span.end - span.start) * 60);
      const leftSec = Math.max(0, span.end * 60 - seconds);
      const progress = Math.max(0, Math.min(1, (totalSec - leftSec) / totalSec));
      return (
        <CircularProgressRing progress={progress} size={78} stroke={5}>
          <span className="tempo-now-countdown">
            <span className="tempo-now-countdown-val">{formatCountdown(leftSec)}</span>
            <span className="tempo-now-countdown-unit">{t("wh_unit_left")}</span>
          </span>
        </CircularProgressRing>
      );
    }

    if (state.kind === "upcoming") {
      const leftSec = Math.max(0, state.next.time.start * 60 - seconds);
      return (
        <span
          className="tempo-now-dial-ring"
          style={{ borderColor: `color-mix(in srgb, ${fgColor} 32%, transparent)` }}
        >
          <span className="tempo-now-countdown">
            <span className="tempo-now-countdown-val">{formatCountdown(leftSec)}</span>
            <span className="tempo-now-countdown-unit">{t("wh_unit_to_go")}</span>
          </span>
        </span>
      );
    }

    if (state.kind === "done") {
      return (
        <ScallopedBadge
          size={66}
          fill={`color-mix(in srgb, ${fgColor} 18%, transparent)`}
          color={fgColor}
        >
          <CheckIcon size={30} />
        </ScallopedBadge>
      );
    }

    return (
      <span className="tempo-now-dial-icon" aria-hidden="true">
        <CalendarIcon size={34} />
      </span>
    );
  };

  const inner = (
    <>
      {state.kind === "done" && progressMode !== "OFF" && (
        <ConfettiCanvas
          active
          dateIso={dateIso}
          feel={appearance.feel}
          progressMode={progressMode}
        />
      )}
      <div className="tempo-now-card-row">
        <div className="tempo-now-card-copy">
          {eyebrow && (
            <div className="tempo-now-eyebrow">
              {appearance.showIcons && iconKey && (
                <SubjectIconSvg icon={iconKey} size={14} />
              )}
              <span>{eyebrow}</span>
            </div>
          )}
          <div className="tempo-now-title">{title}</div>
          {detail && <div className="tempo-now-detail">{detail}</div>}

          {sharedFreeNow && (
            <div className="tempo-now-shared-free">
              <FriendAvatarStack names={sharedFreeNow.names} maxVisible={3} />
              <span>
                {sharedFreeNow.names.length === 1
                  ? t("wh_is_free_too_until", {
                      names: formatPeopleList(sharedFreeNow.names),
                      time: minuteLabel(sharedFreeNow.untilMin),
                    })
                  : t("wh_are_free_too_until", {
                      names: formatPeopleList(sharedFreeNow.names),
                      time: minuteLabel(sharedFreeNow.untilMin),
                    })}
              </span>
            </div>
          )}

          {following && (
            <div
              className="tempo-now-following"
              style={{ borderTopColor: `color-mix(in srgb, ${fgColor} 20%, transparent)` }}
            >
              {following}
            </div>
          )}
        </div>

        <div className="tempo-now-dial">{renderDial()}</div>
      </div>
    </>
  );

  if (handleClick) {
    return (
      <button
        type="button"
        className="tempo-now-card tempo-pressable"
        style={{ background: bgColor, color: fgColor }}
        onClick={handleClick}
        aria-label={`${eyebrow ? `${eyebrow}: ` : ""}${title}${detail ? `, ${detail}` : ""}`}
      >
        {inner}
      </button>
    );
  }

  return (
    <div
      className="tempo-now-card"
      style={{ background: bgColor, color: fgColor }}
      role="status"
      aria-live="polite"
    >
      {inner}
    </div>
  );
}
