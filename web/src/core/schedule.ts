import {
  addDaysIso,
  BreakKind,
  DatedException,
  daysBetweenIso,
  isoDayOfWeek,
  parseIsoDateUtcMs,
  PeriodTemplate,
  ScheduledBreak,
  Session,
  Subject,
  SubjectIcon,
  TimeSpan,
  Timetable,
} from "./model";
import { breakAccentArgb } from "../design/theme";

export type ScheduleBlock =
  | { kind: "lesson"; time: TimeSpan; session: Session; subject: Subject; location: string }
  | { kind: "break"; time: TimeSpan; scheduled: ScheduledBreak }
  | { kind: "free"; time: TimeSpan };

export interface SessionConflict {
  first: Session;
  second: Session;
}

export const ScheduleResolver = {
  cycleWeek(timetable: Timetable, dateIso: string): number {
    const anchorDay = isoDayOfWeek(timetable.cycle.anchorDate);
    const monday = addDaysIso(timetable.cycle.anchorDate, -(anchorDay - 1));
    const weeks = Math.floor(daysBetweenIso(monday, dateIso) / 7);
    const mod = ((weeks % timetable.cycle.weeks) + timetable.cycle.weeks) % timetable.cycle.weeks;
    return mod + 1;
  },

  resolvedTemplate(timetable: Timetable, dateIso: string): Timetable {
    const exception = timetable.exceptions.find((e) => e.date === dateIso);
    const dateMs = parseIsoDateUtcMs(dateIso);
    const closed = exception
      ? exception.closed
      : timetable.holidays.some(
          (h) => dateMs >= parseIsoDateUtcMs(h.startDate) && dateMs <= parseIsoDateUtcMs(h.endDate),
        );
    const week = ScheduleResolver.cycleWeek(timetable, dateIso);
    return {
      ...timetable,
      schemaVersion: 3,
      sessions: closed
        ? []
        : exception
          ? exception.sessions
          : timetable.sessions.filter((s) => s.cycleWeek === null || s.cycleWeek === week),
      breaks: closed
        ? []
        : exception
          ? exception.breaks
          : timetable.breaks.filter((b) => b.cycleWeek === null || b.cycleWeek === week),
      days: closed ? [] : timetable.days,
      exceptions: [],
      holidays: [],
    };
  },

  resolveDate(timetable: Timetable, dateIso: string): ScheduleBlock[] {
    return ScheduleResolver.resolveDay(
      ScheduleResolver.resolvedTemplate(timetable, dateIso),
      isoDayOfWeek(dateIso),
    );
  },

  /** Frees occupy the configured day only. Sessions outside it remain visible. */
  resolveDay(timetable: Timetable, day: number): ScheduleBlock[] {
    if (day < 1 || day > 7) throw new Error(`Invalid day: ${day}`);
    const subjectMap = new Map(timetable.subjects.map((s) => [s.id, s]));
    const lessons: ScheduleBlock[] = timetable.sessions
      .filter((s) => s.day === day)
      .slice()
      .sort((a, b) => a.time.start - b.time.start || a.time.end - b.time.end)
      .map((session) => {
        const subject = subjectMap.get(session.subjectId);
        if (!subject) throw new Error(`Unknown subject ${session.subjectId}`);
        return {
          kind: "lesson",
          time: session.time,
          session,
          subject,
          location: session.location.trim().length > 0 ? session.location : subject.location,
        };
      });

    const breaks: ScheduleBlock[] = timetable.breaks
      .filter((b) => b.days.includes(day))
      .map((scheduled) => ({ kind: "break", time: scheduled.time, scheduled }));

    const occupied = [...lessons, ...breaks].sort((a, b) => a.time.start - b.time.start);
    const dayHours = timetable.days.find((d) => d.day === day)?.time;
    if (!dayHours) return occupied;

    const boundaries = Array.from(
      new Set(
        timetable.periods
          .flatMap((p) => [p.time.start, p.time.end])
          .filter((pt) => pt > dayHours.start && pt < dayHours.end),
      ),
    ).sort((a, b) => a - b);

    const frees: ScheduleBlock[] = [];
    const addFree = (start: number, end: number) => {
      if (end <= start) return;
      const points = [start, ...boundaries.filter((pt) => pt > start && pt < end), end];
      for (let i = 0; i < points.length - 1; i++) {
        frees.push({ kind: "free", time: { start: points[i], end: points[i + 1] } });
      }
    };

    const clamp = (v: number, lo: number, hi: number) => Math.max(lo, Math.min(hi, v));
    let cursor = dayHours.start;
    for (const block of occupied) {
      const start = clamp(block.time.start, dayHours.start, dayHours.end);
      const end = clamp(block.time.end, dayHours.start, dayHours.end);
      addFree(cursor, start);
      cursor = Math.max(cursor, end);
    }
    addFree(cursor, dayHours.end);

    return [...occupied, ...frees].sort((a, b) => a.time.start - b.time.start);
  },

  conflicts(sessions: Session[]): SessionConflict[] {
    const out: SessionConflict[] = [];
    for (let i = 0; i < sessions.length; i++) {
      for (let j = i + 1; j < sessions.length; j++) {
        const a = sessions[i];
        const b = sessions[j];
        if (
          a.day === b.day &&
          (a.cycleWeek === null || b.cycleWeek === null || a.cycleWeek === b.cycleWeek) &&
          a.time.start < b.time.end &&
          b.time.start < a.time.end
        ) {
          out.push({ first: a, second: b });
        }
      }
    }
    return out;
  },

  blockConflicts(timetable: Timetable, day: number): Array<[ScheduleBlock, ScheduleBlock]> {
    const blocks = ScheduleResolver.resolveDay(timetable, day).filter((b) => b.kind !== "free");
    const out: Array<[ScheduleBlock, ScheduleBlock]> = [];
    for (let i = 0; i < blocks.length; i++) {
      for (let j = i + 1; j < blocks.length; j++) {
        const a = blocks[i];
        const b = blocks[j];
        if (a.time.start < b.time.end && b.time.start < a.time.end) out.push([a, b]);
      }
    }
    return out;
  },

  current(blocks: ScheduleBlock[], minute: number): ScheduleBlock | null {
    return blocks.find((b) => minute >= b.time.start && minute < b.time.end) ?? null;
  },

  nextLesson(blocks: ScheduleBlock[], minute: number): Extract<ScheduleBlock, { kind: "lesson" }> | null {
    for (const b of blocks) {
      if (b.kind === "lesson" && b.time.start > minute) return b;
    }
    return null;
  },
};

// ---- Overview, Comparison & Shared Frees ----

export interface UpcomingLesson {
  lesson: Extract<ScheduleBlock, { kind: "lesson" }>;
  date: string;
  startMinute: number;
}

export interface ScheduleOverview {
  current: ScheduleBlock | null;
  next: UpcomingLesson | null;
  boundary: { date: string; minute: number };
}

export function overview(timetable: Timetable, todayIso: string, minute: number): ScheduleOverview {
  const todayBlocks = ScheduleResolver.resolveDate(timetable, todayIso);
  const current = ScheduleResolver.current(todayBlocks, minute);

  let next: UpcomingLesson | null = null;
  for (let offset = 0; offset <= 366; offset++) {
    const date = addDaysIso(todayIso, offset);
    const lesson = ScheduleResolver.resolveDate(timetable, date).find(
      (b): b is Extract<ScheduleBlock, { kind: "lesson" }> =>
        b.kind === "lesson" && (offset > 0 || b.time.start > minute),
    );
    if (lesson) {
      next = { lesson, date, startMinute: lesson.time.start };
      break;
    }
  }

  const boundaryPoints = todayBlocks.flatMap((b) => [b.time.start, b.time.end]).filter((pt) => pt > minute);
  const boundary =
    boundaryPoints.length > 0
      ? { date: todayIso, minute: Math.min(...boundaryPoints) }
      : { date: addDaysIso(todayIso, 1), minute: 0 };

  return { current, next, boundary };
}

export interface ComparisonSlice {
  time: TimeSpan;
  blocks: ScheduleBlock[][];
  sharedFree: boolean;
  occupiedCount: number;
}

export function compareTimetablesDay(timetables: Timetable[], day: number): ComparisonSlice[] {
  if (timetables.length < 2) throw new Error("Need at least 2 timetables to compare");
  const schedules = timetables.map((t) => ScheduleResolver.resolveDay(t, day));
  const points = Array.from(new Set(schedules.flat().flatMap((b) => [b.time.start, b.time.end]))).sort(
    (a, b) => a - b,
  );
  const slices: ComparisonSlice[] = [];
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const blocks = schedules.map((row) => row.filter((blk) => blk.time.start < b && blk.time.end > a));
    if (blocks.some((row) => row.length > 0)) {
      const sharedFree = blocks.every((row) => row.length > 0 && row.every((blk) => blk.kind === "free"));
      const occupiedCount = blocks.filter((row) => row.some((blk) => blk.kind !== "free")).length;
      slices.push({ time: { start: a, end: b }, blocks, sharedFree, occupiedCount });
    }
  }
  return slices;
}

export function compareTimetablesDate(timetables: Timetable[], dateIso: string): ComparisonSlice[] {
  return compareTimetablesDay(
    timetables.map((t) => ScheduleResolver.resolvedTemplate(t, dateIso)),
    isoDayOfWeek(dateIso),
  );
}

export type WeekStatus = "CURRENT" | "UPCOMING" | "DONE" | "EMPTY";

export interface WeekOverview {
  status: WeekStatus;
  block: ScheduleBlock | null;
  next: UpcomingLesson | null;
  boundary: { date: string; minute: number };
}

export function weekOverview(timetable: Timetable, todayIso: string, minute: number): WeekOverview {
  const result = overview(timetable, todayIso, minute);
  const endOfWeek = addDaysIso(todayIso, 7 - isoDayOfWeek(todayIso));
  const endMs = parseIsoDateUtcMs(endOfWeek);
  const next = result.next && parseIsoDateUtcMs(result.next.date) <= endMs ? result.next : null;
  const current = result.current;

  let status: WeekStatus;
  if (current?.kind === "lesson") {
    status = "CURRENT";
  } else if (next !== null && current?.kind === "break") {
    status = "CURRENT";
  } else if (next !== null) {
    status = "UPCOMING";
  } else if (timetable.sessions.length > 0 || timetable.exceptions.some((e) => e.sessions.length > 0)) {
    status = "DONE";
  } else {
    status = "EMPTY";
  }

  return {
    status,
    block: status === "CURRENT" ? current : next?.lesson ?? null,
    next,
    boundary: result.boundary,
  };
}

export interface LaneBlock {
  block: ScheduleBlock;
  lane: number;
  laneCount: number;
}

export function scheduleLanes(blocks: ScheduleBlock[]): LaneBlock[] {
  const ends: number[] = [];
  const assigned = blocks
    .filter((b) => b.kind !== "free")
    .slice()
    .sort((a, b) => a.time.start - b.time.start)
    .map((block) => {
      const available = ends.findIndex((end) => end <= block.time.start);
      let lane: number;
      if (available >= 0) {
        lane = available;
      } else {
        lane = ends.length;
        ends.push(0);
      }
      ends[lane] = block.time.end;
      return { block, lane };
    });
  const laneCount = Math.max(1, ends.length);
  return assigned.map((item) => ({ ...item, laneCount }));
}

function mergeSpans(spans: TimeSpan[]): TimeSpan[] {
  const sorted = spans.slice().sort((a, b) => a.start - b.start);
  const acc: TimeSpan[] = [];
  for (const span of sorted) {
    const last = acc[acc.length - 1];
    if (last && last.end >= span.start) {
      acc[acc.length - 1] = { start: last.start, end: Math.max(last.end, span.end) };
    } else {
      acc.push({ ...span });
    }
  }
  return acc;
}

export interface SharedFree {
  time: TimeSpan;
  people: string[];
}

export function sharedFrees(
  me: Timetable,
  people: Array<{ name: string; timetable: Timetable }>,
  dateIso: string,
): SharedFree[] {
  const perPerson: Array<{ name: string; span: TimeSpan }> = [];
  for (const person of people) {
    const slices = compareTimetablesDate([me, person.timetable], dateIso)
      .filter((s) => s.sharedFree)
      .map((s) => s.time);
    for (const span of mergeSpans(slices)) {
      perPerson.push({ name: person.name, span });
    }
  }
  const byTime = new Map<string, { time: TimeSpan; people: string[] }>();
  for (const item of perPerson) {
    const key = `${item.span.start}:${item.span.end}`;
    const existing = byTime.get(key);
    if (existing) {
      if (!existing.people.includes(item.name)) existing.people.push(item.name);
    } else {
      byTime.set(key, { time: item.span, people: [item.name] });
    }
  }
  return Array.from(byTime.values()).sort((a, b) => a.time.start - b.time.start);
}

export function sharedLessons(
  me: Timetable,
  people: Array<{ name: string; timetable: Timetable }>,
  dateIso: string,
): Record<string, string[]> {
  const lessonKey = (l: Extract<ScheduleBlock, { kind: "lesson" }>) =>
    `${l.subject.name.trim().toLowerCase()}\u0000${l.location.trim().toLowerCase()}`;

  const mine = ScheduleResolver.resolveDate(me, dateIso).filter(
    (b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson" && b.location.trim().length > 0,
  );
  if (mine.length === 0) return {};

  const theirs: Array<{ name: string; lesson: Extract<ScheduleBlock, { kind: "lesson" }>; key: string }> = [];
  for (const p of people) {
    for (const b of ScheduleResolver.resolveDate(p.timetable, dateIso)) {
      if (b.kind === "lesson" && b.location.trim().length > 0) {
        theirs.push({ name: p.name, lesson: b, key: lessonKey(b) });
      }
    }
  }

  const result: Record<string, string[]> = {};
  for (const lesson of mine) {
    const k = lessonKey(lesson);
    const matched = Array.from(
      new Set(
        theirs
          .filter((o) => o.key === k && o.lesson.time.start < lesson.time.end && lesson.time.start < o.lesson.time.end)
          .map((o) => o.name),
      ),
    );
    if (matched.length > 0) result[lesson.session.id] = matched;
  }
  return result;
}

export function everyoneFree(me: Timetable, people: Timetable[], dateIso: string): TimeSpan[] {
  if (people.length === 0) return [];
  return mergeSpans(
    compareTimetablesDate([me, ...people], dateIso)
      .filter((s) => s.sharedFree)
      .map((s) => s.time),
  );
}

export interface GroupFree {
  time: TimeSpan;
  freePeople: string[];
  totalMembers: number;
}

export function isGroupEveryoneFree(gf: GroupFree): boolean {
  return gf.totalMembers > 0 && gf.freePeople.length === gf.totalMembers;
}

export function groupFrees(
  me: Timetable,
  members: Array<{ name: string; timetable: Timetable }>,
  dateIso: string,
): GroupFree[] {
  if (members.length === 0) return [];
  const raw: GroupFree[] = [];
  for (const slice of compareTimetablesDate([me, ...members.map((m) => m.timetable)], dateIso)) {
    const myBlocks = slice.blocks[0];
    if (myBlocks.length === 0 || myBlocks.some((b) => b.kind !== "free")) continue;
    const free: string[] = [];
    for (let i = 0; i < members.length; i++) {
      const b = slice.blocks[i + 1];
      if (b.length > 0 && b.every((blk) => blk.kind === "free")) {
        if (!free.includes(members[i].name)) free.push(members[i].name);
      }
    }
    if (free.length > 0) raw.push({ time: slice.time, freePeople: free, totalMembers: members.length });
  }

  const folded: GroupFree[] = [];
  for (const next of raw) {
    const last = folded[folded.length - 1];
    if (
      last &&
      last.time.end === next.time.start &&
      last.freePeople.length === next.freePeople.length &&
      last.freePeople.every((p, idx) => p === next.freePeople[idx])
    ) {
      folded[folded.length - 1] = {
        ...last,
        time: { start: last.time.start, end: next.time.end },
      };
    } else {
      folded.push(next);
    }
  }
  return folded;
}

export function periodLabel(periods: PeriodTemplate[], span: TimeSpan): string | null {
  const sorted = periods.slice().sort((a, b) => a.time.start - b.time.start);
  const first = sorted.findIndex((p) => p.time.start === span.start);
  let last = -1;
  for (let i = sorted.length - 1; i >= 0; i--) {
    if (sorted[i].time.end === span.end) {
      last = i;
      break;
    }
  }
  if (first === -1 || last === -1 || last < first) return null;
  if (first === last) return sorted[first].name;
  const numRe = /^Period (\d+)$/;
  const a = numRe.exec(sorted[first].name)?.[1];
  const b = numRe.exec(sorted[last].name)?.[1];
  return a && b ? `Periods ${a}–${b}` : `${sorted[first].name} – ${sorted[last].name}`;
}

// ---- Period Planner ----

export interface BreakLengths {
  break_?: number | null;
  lunch?: number | null;
  changeover?: number | null;
}

const BREAK_LABELS: Record<BreakKind, string> = {
  BREAK: "Break",
  LUNCH: "Lunch",
  CHANGEOVER: "Changeover",
  CUSTOM: "Break",
};

export const PeriodPlanner = {
  gapKinds(count: number, lengths: BreakLengths): Array<{ kind: BreakKind; minutes: number } | null> {
    const gaps = Math.max(0, count - 1);
    const lunchAt = gaps >= 2 ? Math.floor(gaps / 2) : 0;
    const out: Array<{ kind: BreakKind; minutes: number } | null> = [];
    for (let index = 0; index < gaps; index++) {
      if (gaps === 1) {
        if (lengths.lunch != null) out.push({ kind: "LUNCH", minutes: lengths.lunch });
        else if (lengths.break_ != null) out.push({ kind: "BREAK", minutes: lengths.break_ });
        else out.push(null);
      } else if (index === lunchAt) {
        out.push(lengths.lunch != null ? { kind: "LUNCH", minutes: lengths.lunch } : null);
      } else if (index === 0) {
        out.push(lengths.break_ != null ? { kind: "BREAK", minutes: lengths.break_ } : null);
      } else {
        out.push(lengths.changeover != null ? { kind: "CHANGEOVER", minutes: lengths.changeover } : null);
      }
    }
    return out;
  },

  plan(
    day: TimeSpan,
    count: number,
    lengths: BreakLengths = { break_: 20, lunch: 50, changeover: 10 },
    days: number[],
  ): { periods: PeriodTemplate[]; breaks: ScheduledBreak[] } | null {
    if (count < 1) return null;
    const gaps = PeriodPlanner.gapKinds(count, lengths);
    const totalGapMinutes = gaps.reduce((acc, g) => acc + (g?.minutes ?? 0), 0);
    const available = day.end - day.start - totalGapMinutes;
    const length = Math.floor(Math.floor(available / count) / 5) * 5;
    if (length < 10) return null;

    const periods: PeriodTemplate[] = [];
    const breaks: ScheduledBreak[] = [];
    let cursor = day.start;
    for (let index = 0; index < count; index++) {
      const end = index === count - 1 ? day.end : cursor + length;
      periods.push({
        id: `p${index + 1}`,
        name: `Period ${index + 1}`,
        time: { start: cursor, end },
        location: "",
        colour: null,
      });
      cursor = end;
      const gap = gaps[index];
      if (gap) {
        breaks.push({
          id: `${gap.kind.toLowerCase()}-${index + 1}`,
          name: BREAK_LABELS[gap.kind],
          days: [...days],
          time: { start: cursor, end: cursor + gap.minutes },
          kind: gap.kind,
          cycleWeek: null,
        });
        cursor += gap.minutes;
      }
    }
    return { periods, breaks };
  },
};

// ---- Progress, XP & Streaks ----

export interface ProgressSummary {
  xp: number;
  level: number;
  levelXp: number;
  levelGoal: number;
  streak: number;
  bestStreak: number;
  paused: boolean;
  checkedInToday: number;
  xpToday: number;
  multiplier: number;
}

export interface WeekRecap {
  attended: number;
  scheduled: number;
  xp: number;
  bestDay: string | null;
}

export const Progress = {
  XP_PER_CHECK_IN: 10,
  FULL_DAY_BONUS: 5,
  MAX_BONUS_DAYS: 10,
  MAX_HISTORY_DAYS: 3650,

  multiplierFor(streakBefore: number): number {
    const clamped = Math.max(0, Math.min(Progress.MAX_BONUS_DAYS, streakBefore));
    return 1 + 0.1 * clamped;
  },

  levelGoal(level: number): number {
    return 100 + 50 * (level - 1);
  },

  xpForDay(timetable: Timetable, dateIso: string, checkIns = timetable.checkIns): number {
    const ids = new Set(checkIns.filter((c) => c.date === dateIso).map((c) => c.sessionId));
    if (ids.size === 0) return 0;
    const lessons = ScheduleResolver.resolveDate(timetable, dateIso)
      .filter((b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson")
      .map((b) => b.session.id);
    const attended = lessons.filter((id) => ids.has(id)).length;
    return attended * Progress.XP_PER_CHECK_IN + (lessons.length > 0 && attended === lessons.length ? Progress.FULL_DAY_BONUS : 0);
  },

  summary(timetable: Timetable, todayIso: string, bonusXp = 0): ProgressSummary {
    const todayMs = parseIsoDateUtcMs(todayIso);
    const minWalkMs = parseIsoDateUtcMs(addDaysIso(todayIso, -Progress.MAX_HISTORY_DAYS));

    const byDate = new Map<string, typeof timetable.checkIns>();
    for (const c of timetable.checkIns) {
      const list = byDate.get(c.date);
      if (list) list.push(c);
      else byDate.set(c.date, [c]);
    }
    const dates = Array.from(byDate.keys())
      .filter((d) => {
        try {
          const ms = parseIsoDateUtcMs(d);
          return ms >= minWalkMs && ms <= todayMs;
        } catch {
          return false;
        }
      })
      .sort();

    const frozen = new Set(timetable.frozenDays);
    const lessonIdsCache = new Map<string, string[]>();
    const lessonIdsForDay = (dayIso: string): string[] => {
      let cached = lessonIdsCache.get(dayIso);
      if (cached !== undefined) return cached;
      cached = ScheduleResolver.resolveDate(timetable, dayIso)
        .filter((b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson")
        .map((b) => b.session.id);
      lessonIdsCache.set(dayIso, cached);
      return cached;
    };
    const scheduledDay = (dayIso: string) =>
      !frozen.has(dayIso) && lessonIdsForDay(dayIso).length > 0;
    const attendedCount = (dayIso: string): number => {
      const dayCheckIns = byDate.get(dayIso);
      if (!dayCheckIns || dayCheckIns.length === 0) return 0;
      const ids = new Set(dayCheckIns.map((c) => c.sessionId));
      return lessonIdsForDay(dayIso).filter((id) => ids.has(id)).length;
    };
    const attended = (dayIso: string) => attendedCount(dayIso) > 0;

    let xp = 0;
    let running = 0;
    let todayMultiplier = 1;
    let xpToday = 0;

    if (dates.length > 0) {
      let walk = dates[0];
      for (let steps = 0; steps <= Progress.MAX_HISTORY_DAYS && parseIsoDateUtcMs(walk) <= todayMs; steps++) {
        if (scheduledDay(walk)) {
          const lessons = lessonIdsForDay(walk);
          const count = attendedCount(walk);
          const base =
            count * Progress.XP_PER_CHECK_IN +
            (lessons.length > 0 && count === lessons.length ? Progress.FULL_DAY_BONUS : 0);
          const multiplier = Progress.multiplierFor(running);
          if (walk === todayIso) todayMultiplier = multiplier;
          if (base > 0) {
            const earned = Math.round(base * multiplier);
            xp += earned;
            if (walk === todayIso) xpToday = earned;
            running++;
          } else if (walk !== todayIso) {
            running = 0;
          }
        }
        walk = addDaysIso(walk, 1);
      }
    }

    xp += bonusXp;
    let level = 1;
    let remaining = xp;
    while (remaining >= Progress.levelGoal(level)) {
      remaining -= Progress.levelGoal(level);
      level++;
    }

    const earliest = dates[0] ?? todayIso;
    const earliestMs = parseIsoDateUtcMs(earliest);

    let streak = 0;
    let misses = 0;
    let paused = false;
    let day = todayIso;
    for (let steps = 0; steps <= Progress.MAX_HISTORY_DAYS && parseIsoDateUtcMs(day) >= earliestMs; steps++) {
      if (scheduledDay(day)) {
        if (attended(day)) {
          streak++;
          misses = 0;
        } else if (day !== todayIso) {
          misses++;
          if (streak === 0 && misses === 1) paused = true;
          if (misses >= 2) break;
        }
      }
      day = addDaysIso(day, -1);
    }
    if (streak === 0) paused = false;

    let best = 0;
    let run = 0;
    let gap = 0;
    day = earliest;
    for (let steps = 0; steps <= Progress.MAX_HISTORY_DAYS && parseIsoDateUtcMs(day) <= todayMs; steps++) {
      if (scheduledDay(day)) {
        if (attended(day)) {
          run++;
          gap = 0;
          best = Math.max(best, run);
        } else if (day !== todayIso) {
          gap++;
          if (gap >= 2) {
            run = 0;
            gap = 0;
          }
        }
      }
      day = addDaysIso(day, 1);
    }

    return {
      xp,
      level,
      levelXp: remaining,
      levelGoal: Progress.levelGoal(level),
      streak,
      bestStreak: Math.max(best, streak),
      paused,
      checkedInToday: attendedCount(todayIso),
      xpToday,
      multiplier: dates.length === 0 ? 1 : todayMultiplier,
    };
  },

  weekRecap(timetable: Timetable, mondayIso: string): WeekRecap {
    const days = Array.from({ length: 7 }, (_, i) => addDaysIso(mondayIso, i));
    let attended = 0;
    let scheduled = 0;
    let bestDay: string | null = null;
    let bestCount = 0;

    for (const day of days) {
      const lessonIds = new Set(
        ScheduleResolver.resolveDate(timetable, day)
          .filter((b): b is Extract<ScheduleBlock, { kind: "lesson" }> => b.kind === "lesson")
          .map((b) => b.session.id),
      );
      scheduled += lessonIds.size;
      const checkedCount = timetable.checkIns.filter((c) => c.date === day && lessonIds.has(c.sessionId)).length;
      attended += checkedCount;
      if (checkedCount > 0 && checkedCount > bestCount) {
        bestCount = checkedCount;
        bestDay = day;
      }
    }

    const xpEnd = Progress.summary(timetable, days[6], 0).xp;
    const xpBefore = Progress.summary(timetable, addDaysIso(mondayIso, -1), 0).xp;
    return { attended, scheduled, xp: xpEnd - xpBefore, bestDay };
  },
};

// ---- Timetable Editing Helpers ----

export function replacementDay(timetable: Timetable, dateIso: string): DatedException {
  const existing = timetable.exceptions.find((e) => e.date === dateIso);
  if (existing) return existing;
  const resolved = ScheduleResolver.resolvedTemplate(timetable, dateIso);
  const day = isoDayOfWeek(dateIso);
  return {
    date: dateIso,
    name: "",
    closed: false,
    sessions: resolved.sessions.filter((s) => s.day === day).map((s) => ({ ...s, cycleWeek: null })),
    breaks: resolved.breaks
      .filter((b) => b.days.includes(day))
      .map((b) => ({ ...b, days: [day], cycleWeek: null })),
  };
}

export function editDate(
  timetable: Timetable,
  dateIso: string,
  transform: (ex: DatedException) => DatedException,
): Timetable {
  return {
    ...timetable,
    schemaVersion: 3,
    exceptions: [...timetable.exceptions.filter((e) => e.date !== dateIso), transform(replacementDay(timetable, dateIso))],
  };
}

export function ensureDayEnabled(timetable: Timetable, day: number, span: TimeSpan): Timetable {
  if (timetable.days.some((d) => d.day === day)) return timetable;
  const template = timetable.days[0]?.time;
  const start = Math.min(template?.start ?? 8 * 60 + 45, span.start);
  const end = Math.max(template?.end ?? 15 * 60 + 15, span.end);
  return {
    ...timetable,
    days: [...timetable.days, { day, time: { start, end } }].sort((a, b) => a.day - b.day),
  };
}

export function editSessions(
  timetable: Timetable,
  dateIso: string | null,
  transform: (sessions: Session[]) => Session[],
): Timetable {
  if (dateIso === null) return { ...timetable, sessions: transform(timetable.sessions) };
  return editDate(timetable, dateIso, (ex) => ({ ...ex, closed: false, sessions: transform(ex.sessions) }));
}

export function editBreaks(
  timetable: Timetable,
  dateIso: string | null,
  transform: (breaks: ScheduledBreak[]) => ScheduledBreak[],
): Timetable {
  if (dateIso === null) return { ...timetable, breaks: transform(timetable.breaks) };
  return editDate(timetable, dateIso, (ex) => ({ ...ex, closed: false, breaks: transform(ex.breaks) }));
}

export function splitSession(session: Session, minute: number, secondId: string): Session[] {
  if (minute <= session.time.start || minute >= session.time.end) throw new Error("Split minute out of bounds");
  if (!secondId.trim() || secondId === session.id) throw new Error("Invalid second session id");
  return [
    { ...session, time: { start: session.time.start, end: minute } },
    { ...session, id: secondId, time: { start: minute, end: session.time.end } },
  ];
}

export function removeSubject(timetable: Timetable, subjectId: string): Timetable {
  return {
    ...timetable,
    subjects: timetable.subjects.filter((s) => s.id !== subjectId),
    sessions: timetable.sessions.filter((s) => s.subjectId !== subjectId),
    exceptions: timetable.exceptions.map((ex) => ({
      ...ex,
      sessions: ex.sessions.filter((s) => s.subjectId !== subjectId),
    })),
  };
}

export interface SessionBatchEdit {
  shiftMinutes?: number;
  day?: number | null;
  changeWeek?: boolean;
  cycleWeek?: number | null;
  location?: string | null;
}

export function applySessionBatchEdit(
  table: Timetable,
  ids: Set<string>,
  edit: SessionBatchEdit,
): Timetable {
  if (ids.size === 0 || !Array.from(ids).every((id) => table.sessions.some((s) => s.id === id))) {
    throw new Error("Select existing sessions");
  }
  const shift = edit.shiftMinutes ?? 0;
  return {
    ...table,
    sessions: table.sessions.map((s) =>
      !ids.has(s.id)
        ? s
        : {
            ...s,
            time: { start: s.time.start + shift, end: s.time.end + shift },
            day: edit.day ?? s.day,
            cycleWeek: edit.changeWeek ? (edit.cycleWeek ?? null) : s.cycleWeek,
            location: edit.location ?? s.location,
          },
    ),
  };
}

// ---- Schedule Image Plan ----

export interface ImagePrivacy {
  timetableName: boolean;
  subjectNames: boolean;
  locations: boolean;
  notes: boolean;
}

export interface ImageRow {
  time: TimeSpan;
  title: string;
  location: string;
  notes: string;
  colour: number | null;
  outlined: boolean;
  icon: SubjectIcon;
}

export interface ImageDay {
  date: string;
  rows: ImageRow[];
}

export interface ScheduleImagePlan {
  title: string;
  days: ImageDay[];
  width: number;
}

function breakKindIcon(kind: BreakKind): SubjectIcon {
  switch (kind) {
    case "LUNCH":
      return "LUNCH";
    case "CHANGEOVER":
      return "CHANGEOVER";
    case "BREAK":
      return "BREAK";
    case "CUSTOM":
      return "REST";
  }
}

export function scheduleImagePlan(
  table: Timetable,
  dateIso: string,
  week: boolean,
  width: number,
  privacy: ImagePrivacy,
): ScheduleImagePlan {
  if (width < 480 || width > 2048) throw new Error("Choose a width between 480 and 2048 pixels");
  const first = week ? addDaysIso(dateIso, -(isoDayOfWeek(dateIso) - 1)) : dateIso;
  const count = week ? 7 : 1;
  const days: ImageDay[] = [];
  for (let offset = 0; offset < count; offset++) {
    const day = addDaysIso(first, offset);
    const blocks: ScheduleBlock[] = [];
    for (const block of ScheduleResolver.resolveDate(table, day)) {
      const prev = blocks[blocks.length - 1];
      if (block.kind === "free" && prev?.kind === "free" && prev.time.end === block.time.start) {
        blocks[blocks.length - 1] = { kind: "free", time: { start: prev.time.start, end: block.time.end } };
      } else {
        blocks.push(block);
      }
    }
    days.push({
      date: day,
      rows: blocks.map((block) => {
        switch (block.kind) {
          case "lesson":
            return {
              time: block.time,
              title: privacy.subjectNames ? block.subject.name : "Session",
              location: privacy.locations ? block.location : "",
              notes: privacy.notes ? block.session.notes : "",
              colour: block.subject.colour,
              outlined: table.appearance.blockStyle === "OUTLINED",
              icon: block.subject.icon,
            };
          case "break":
            return {
              time: block.time,
              title: privacy.subjectNames ? block.scheduled.name : "Break",
              location: "",
              notes: "",
              colour: breakAccentArgb(block.scheduled.kind),
              outlined: (table.appearance.breakStyle ?? table.appearance.blockStyle) === "OUTLINED",
              icon: breakKindIcon(block.scheduled.kind),
            };
          case "free":
            return {
              time: block.time,
              title: "Free",
              location: "",
              notes: "",
              colour: null,
              outlined: true,
              icon: "NONE",
            };
        }
      }),
    });
  }
  return {
    title: privacy.timetableName ? table.name : "Timetable",
    days,
    width,
  };
}
