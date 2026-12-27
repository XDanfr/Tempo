import {
  isoDayOfWeek,
  parseIsoDateUtcMs,
  Subject,
  TimeSpan,
  Timetable,
} from "./model";
import {
  groupFrees,
  isGroupEveryoneFree,
  ScheduleResolver,
  SharedFree,
  sharedFrees,
} from "./schedule";
import { GroupSnapshot, memberDisplayName } from "../services/social";

const WEEKDAYS_FULL = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

export interface WeekPerson {
  name: string;
  timetable: Timetable;
}

export interface WeekSubjectSummary {
  subject: Subject;
  sessions: number;
  mins: number;
}

export interface WeekSharedSlot {
  dateIso: string;
  dayName: string;
  start: number;
  end: number;
  people: string[];
}

export interface WeekGroupRow {
  groupName: string;
  dateIso: string;
  dayName: string;
  start: number;
  end: number;
  freePeople: string[];
  totalMembers: number;
  everyone: boolean;
}

export interface WeekSummaryData {
  sessions: number;
  scheduledMin: number;
  freeMin: number;
  breakMin: number;
  bySubject: WeekSubjectSummary[];
  maxSubjectMins: number;
  weekSharedSlots: WeekSharedSlot[];
  /** Filtered by visiblePeople (excluding hiddenFriends) and clipped by effectiveAhead. */
  sharedByDate: Record<string, SharedFree[]>;
  groupRows: WeekGroupRow[];
}

/**
 * Clips a TimeSpan to only the portion strictly after [cutoffMinute] on [todayIso] when
 * [effectiveAhead] is active, matching Android WeekScreen.kt lines 58-61 and 140-161.
 * Returns null if the span is completely in the past.
 */
export function clipSpanForCutoff(
  span: TimeSpan,
  dateIso: string,
  todayIso: string,
  cutoffMinute: number,
  effectiveAhead: boolean,
): TimeSpan | null {
  if (!effectiveAhead) {
    return span.end > span.start ? span : null;
  }
  const dateMs = parseIsoDateUtcMs(dateIso);
  const todayMs = parseIsoDateUtcMs(todayIso);
  if (dateMs < todayMs) return null;
  if (dateMs > todayMs) return span.end > span.start ? span : null;
  const start = Math.max(span.start, cutoffMinute);
  if (span.end <= start) return null;
  return { start, end: span.end };
}

export interface ComputeWeekSummaryParams {
  timetable: Timetable;
  weekDates: string[];
  todayIso: string;
  minute: number;
  effectiveAhead: boolean;
  people: WeekPerson[];
  hiddenFriends: string[];
  groups: GroupSnapshot[];
  accountId: string | null;
}

export function computeWeekSummary({
  timetable,
  weekDates,
  todayIso,
  minute,
  effectiveAhead,
  people,
  hiddenFriends,
  groups,
  accountId,
}: ComputeWeekSummaryParams): WeekSummaryData {
  let sessions = 0;
  let scheduledMin = 0;
  let freeMin = 0;
  let breakMin = 0;
  const bySubjectMap = new Map<string, WeekSubjectSummary>();

  for (const d of weekDates) {
    for (const b of ScheduleResolver.resolveDate(timetable, d)) {
      const clipped = clipSpanForCutoff(b.time, d, todayIso, minute, effectiveAhead);
      if (!clipped) continue;
      const dur = clipped.end - clipped.start;
      if (dur <= 0) continue;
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
  const weekSharedSlots: WeekSharedSlot[] = [];
  const sharedByDate: Record<string, SharedFree[]> = {};

  for (const d of weekDates) {
    const dayClamped: SharedFree[] = [];
    for (const sf of sharedFrees(timetable, visiblePeople, d)) {
      const clipped = clipSpanForCutoff(sf.time, d, todayIso, minute, effectiveAhead);
      if (!clipped) continue;
      dayClamped.push({ time: clipped, people: sf.people });
      weekSharedSlots.push({
        dateIso: d,
        dayName: WEEKDAYS_FULL[isoDayOfWeek(d) - 1],
        start: clipped.start,
        end: clipped.end,
        people: sf.people,
      });
    }
    sharedByDate[d] = dayClamped;
  }

  const groupRows: WeekGroupRow[] = [];
  for (const g of groups) {
    const memberTables = g.members
      .filter((m) => m.accountId !== accountId && m.entry?.link)
      .map((m) => {
        const label = memberDisplayName(m);
        const found = people.find((p) => p.name === label);
        return found ? { name: label, timetable: found.timetable } : null;
      })
      .filter((x): x is WeekPerson => x !== null);
    if (memberTables.length === 0) continue;
    for (const d of weekDates) {
      for (const gf of groupFrees(timetable, memberTables, d)) {
        const clipped = clipSpanForCutoff(gf.time, d, todayIso, minute, effectiveAhead);
        if (!clipped) continue;
        groupRows.push({
          groupName: g.name,
          dateIso: d,
          dayName: WEEKDAYS_FULL[isoDayOfWeek(d) - 1],
          start: clipped.start,
          end: clipped.end,
          freePeople: gf.freePeople,
          totalMembers: gf.totalMembers,
          everyone: isGroupEveryoneFree(gf),
        });
      }
    }
  }

  return {
    sessions,
    scheduledMin,
    freeMin,
    breakMin,
    bySubject,
    maxSubjectMins,
    weekSharedSlots,
    sharedByDate,
    groupRows,
  };
}
