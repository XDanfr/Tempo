import {
  addDaysIso,
  Appearance,
  BlockStyle,
  CheckIn,
  createCollection,
  createTimetable,
  defaultAppearance,
  ExpressiveFeel,
  getNow,
  isoDayOfWeek,
  ScheduledBreak,
  Session,
  Subject,
  ThemeMode,
  ThemePreset,
  Timetable,
  TimetableCollection,
  todayIsoLocal,
} from "../core/model";
import type { ChatMessage, MeetupPin } from "../services/chat";
import { dmThreadId } from "../services/chat";
import type { FriendsSnapshot, GroupSnapshot } from "../services/social";

export const DEMO_OWNER_ACCOUNT_ID = "showcase_nadia";
export const DEMO_SAMIRA_ACCOUNT_ID = "showcase_samira";
export const DEMO_LEO_ACCOUNT_ID = "showcase_leo";
export const DEMO_GROUP_ID = "showcase_studio_squad";

export interface DemoSocialBundle {
  accountId: string;
  handle: string;
  friends: FriendsSnapshot;
  groups: GroupSnapshot[];
  memberNames: Record<string, string>;
  threads: Record<string, ChatMessage[]>;
}

export type DemoVariant = "university" | "work";

export interface DemoConfig {
  variant: DemoVariant;
  preset?: ThemePreset;
  mode?: ThemeMode;
  blockStyle?: BlockStyle;
  feel?: ExpressiveFeel;
  fixedTime?: Date | null;
}

const DEMO_THEME_MAP: Record<string, ThemePreset> = {
  forest: "FOREST",
  ocean: "OCEAN",
  amber: "AMBER",
  red: "RED",
  violet: "VIOLET",
  rose: "ROSE",
};

const DEMO_MODE_MAP: Record<string, ThemeMode> = {
  dark: "DARK",
  light: "LIGHT",
};

const DEMO_STYLE_MAP: Record<string, BlockStyle> = {
  filled: "FILLED",
  outlined: "OUTLINED",
};

const DEMO_FEEL_MAP: Record<string, ExpressiveFeel> = {
  expressive: "EXPRESSIVE",
  calm: "CALM",
};

const LOCAL_ISO_RE = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})(?::(\d{2}))?$/;

let demoModeActive = false;

export function isDemoModeActive(): boolean {
  return demoModeActive;
}

export function setDemoModeActive(active: boolean): void {
  demoModeActive = active;
}

export function parseFixedTime(raw: string | null): Date | null {
  if (!raw) return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;

  const localMatch = LOCAL_ISO_RE.exec(trimmed);
  if (localMatch) {
    const year = Number(localMatch[1]);
    const month = Number(localMatch[2]);
    const day = Number(localMatch[3]);
    const hour = Number(localMatch[4]);
    const minute = Number(localMatch[5]);
    const second = localMatch[6] ? Number(localMatch[6]) : 0;
    const d = new Date(year, month - 1, day, hour, minute, second, 0);
    if (
      Number.isNaN(d.getTime()) ||
      d.getFullYear() !== year ||
      d.getMonth() !== month - 1 ||
      d.getDate() !== day ||
      d.getHours() !== hour ||
      d.getMinutes() !== minute ||
      d.getSeconds() !== second
    ) {
      return null;
    }
    return d;
  }

  const parsed = new Date(trimmed);
  return Number.isNaN(parsed.getTime()) ? null : parsed;
}

export function parseDemoQuery(search: string): DemoConfig | null {
  if (!search) return null;
  const params = new URLSearchParams(search);
  const rawDemo = params.get("demo")?.trim().toLowerCase();
  if (rawDemo !== "university" && rawDemo !== "work") return null;

  const rawTheme = params.get("theme")?.trim().toLowerCase() ?? "";
  const rawMode = params.get("mode")?.trim().toLowerCase() ?? "";
  const rawStyle = params.get("style")?.trim().toLowerCase() ?? "";
  const rawFeel = params.get("feel")?.trim().toLowerCase() ?? "";
  const fixedTime = parseFixedTime(params.get("fixedTime"));

  return {
    variant: rawDemo,
    preset: DEMO_THEME_MAP[rawTheme],
    mode: DEMO_MODE_MAP[rawMode],
    blockStyle: DEMO_STYLE_MAP[rawStyle],
    feel: DEMO_FEEL_MAP[rawFeel],
    fixedTime,
  };
}

function buildAppearance(config: DemoConfig): Appearance {
  const base = defaultAppearance();
  return {
    ...base,
    preset: config.preset ?? base.preset,
    mode: config.mode ?? base.mode,
    blockStyle: config.blockStyle ?? base.blockStyle,
    feel: config.feel ?? base.feel,
    dynamicColour: false,
  };
}

function buildStreakCheckIns(sessions: Session[], todayIso: string, streakDays = 12): CheckIn[] {
  const byDay = new Map<number, Session[]>();
  for (const s of sessions) {
    const list = byDay.get(s.day) ?? [];
    list.push(s);
    byDay.set(s.day, list);
  }
  for (const list of byDay.values()) {
    list.sort((a, b) => a.time.start - b.time.start);
  }

  const checkIns: CheckIn[] = [];
  let collected = 0;
  let cursor = todayIso;
  let guard = 0;

  while (collected < streakDays && guard < 40) {
    guard++;
    const dow = isoDayOfWeek(cursor);
    const daySessions = byDay.get(dow);
    if (daySessions && daySessions.length > 0) {
      if (cursor === todayIso) {
        // On the active day (e.g. Wed 10:25), only check in the completed morning session
        checkIns.push({ date: cursor, sessionId: daySessions[0].id });
      } else {
        for (const s of daySessions) {
          checkIns.push({ date: cursor, sessionId: s.id });
        }
      }
      collected++;
    }
    cursor = addDaysIso(cursor, -1);
  }

  return checkIns;
}

function buildUniversityFixtures(appearance: Appearance, todayIso: string, nowMs: number): TimetableCollection {
  const mondayIso = addDaysIso(todayIso, -(isoDayOfWeek(todayIso) - 1));

  const subjects: Subject[] = [
    {
      id: "sub-cs201",
      name: "CS 201 — Algorithms & Data Structures",
      colour: 0xffb7f397,
      icon: "CODE",
      location: "Gates 104",
    },
    {
      id: "sub-des110",
      name: "DES 110 — Interaction Design Studio",
      colour: 0xffd3bcff,
      icon: "DESIGN",
      location: "Studio 3B",
    },
    {
      id: "sub-math240",
      name: "MATH 240 — Linear Algebra",
      colour: 0xffa2dfff,
      icon: "MATHS",
      location: "Euler 212",
    },
    {
      id: "sub-bio105",
      name: "BIO 105 — Cognitive Neuroscience",
      colour: 0xffffd59b,
      icon: "BIOLOGY",
      location: "Hall B2",
    },
    {
      id: "sub-writ150",
      name: "WRIT 150 — Technical Writing",
      colour: 0xffffb6c6,
      icon: "WRITING",
      location: "Lib 204",
    },
  ];

  const sessions: Session[] = [
    // Monday (1)
    { id: "uni-mon-1", subjectId: "sub-cs201", day: 1, time: { start: 540, end: 620 }, location: "Gates 104", notes: "Dr. Patel", cycleWeek: null },
    { id: "uni-mon-2", subjectId: "sub-math240", day: 1, time: { start: 640, end: 720 }, location: "Euler 212", notes: "Dr. Kim", cycleWeek: null },
    { id: "uni-mon-3", subjectId: "sub-des110", day: 1, time: { start: 840, end: 930 }, location: "Studio 3B", notes: "Prof. Chen", cycleWeek: null },
    { id: "uni-mon-4", subjectId: "sub-writ150", day: 1, time: { start: 960, end: 1035 }, location: "Lib 204", notes: "M. Okafor", cycleWeek: null },

    // Tuesday (2)
    { id: "uni-tue-1", subjectId: "sub-bio105", day: 2, time: { start: 570, end: 645 }, location: "Hall B2", notes: "Prof. Alvarez", cycleWeek: null },
    { id: "uni-tue-2", subjectId: "sub-des110", day: 2, time: { start: 680, end: 750 }, location: "Studio 3B", notes: "Prof. Chen · Studio Squad critique", cycleWeek: null },
    { id: "uni-tue-3", subjectId: "sub-cs201", day: 2, time: { start: 855, end: 930 }, location: "Gates 104", notes: "Dr. Patel · Lab", cycleWeek: null },

    // Wednesday (3) — canonical hero day (09:00-09:50 MATH 240 checked in, 10:00-11:00 CS 201 active at 10:25, 11:00-11:20 break, 11:20-12:30 DES 110, 12:30-14:00 free, 14:00-15:15 BIO 105)
    { id: "uni-wed-1", subjectId: "sub-math240", day: 3, time: { start: 540, end: 590 }, location: "Euler 212", notes: "Dr. Kim", cycleWeek: null },
    { id: "uni-wed-2", subjectId: "sub-cs201", day: 3, time: { start: 600, end: 660 }, location: "Gates 104", notes: "Dr. Patel", cycleWeek: null },
    { id: "uni-wed-3", subjectId: "sub-des110", day: 3, time: { start: 680, end: 750 }, location: "Studio 3B", notes: "Prof. Chen", cycleWeek: null },
    { id: "uni-wed-4", subjectId: "sub-bio105", day: 3, time: { start: 840, end: 915 }, location: "Hall B2", notes: "Prof. Alvarez", cycleWeek: null },

    // Thursday (4)
    { id: "uni-thu-1", subjectId: "sub-writ150", day: 4, time: { start: 540, end: 615 }, location: "Lib 204", notes: "M. Okafor", cycleWeek: null },
    { id: "uni-thu-2", subjectId: "sub-math240", day: 4, time: { start: 680, end: 740 }, location: "Euler 212", notes: "Dr. Kim · Tutorial", cycleWeek: null },
    { id: "uni-thu-3", subjectId: "sub-cs201", day: 4, time: { start: 840, end: 915 }, location: "Gates 104", notes: "Dr. Patel", cycleWeek: null },
    { id: "uni-thu-4", subjectId: "sub-bio105", day: 4, time: { start: 945, end: 1020 }, location: "Hall B2", notes: "Prof. Alvarez · Seminar", cycleWeek: null },

    // Friday (5)
    { id: "uni-fri-1", subjectId: "sub-des110", day: 5, time: { start: 570, end: 650 }, location: "Studio 3B", notes: "Prof. Chen · Studio Squad pin-up", cycleWeek: null },
    { id: "uni-fri-2", subjectId: "sub-writ150", day: 5, time: { start: 680, end: 745 }, location: "Lib 204", notes: "M. Okafor", cycleWeek: null },
    { id: "uni-fri-3", subjectId: "sub-math240", day: 5, time: { start: 840, end: 910 }, location: "Euler 212", notes: "Dr. Kim", cycleWeek: null },
  ];

  const breaks: ScheduledBreak[] = [
    {
      id: "uni-brk-wed",
      name: "Break",
      days: [3],
      time: { start: 660, end: 680 },
      kind: "BREAK",
      cycleWeek: null,
    },
    {
      id: "uni-brk-mwf",
      name: "Coffee break",
      days: [1, 2, 4, 5],
      time: { start: 655, end: 675 },
      kind: "BREAK",
      cycleWeek: null,
    },
  ];

  const primary: Timetable = createTimetable({
    name: "University — Autumn",
    onboarded: true,
    onboardingStep: 3,
    purpose: "COLLEGE",
    progress: "STREAKS",
    appearance,
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 480, end: 1200 } })),
    periods: [],
    subjects,
    sessions,
    breaks,
    checkIns: buildStreakCheckIns(sessions, todayIso, 12),
    person: null,
  });

  const samiraSubjects: Subject[] = [
    { id: "sam-cs", name: "CS 201 — Algorithms & Data Structures", colour: 0xffb7f397, icon: "CODE", location: "Gates 104" },
    { id: "sam-stat", name: "STAT 210 — Probability", colour: 0xfface0d3, icon: "MATHS", location: "Euler 108" },
    { id: "sam-hci", name: "HCI 220 — Prototyping Lab", colour: 0xffd3bcff, icon: "DESIGN", location: "Studio 2A" },
  ];
  const samira: Timetable = createTimetable({
    name: "Samira's schedule",
    onboarded: true,
    onboardingStep: 3,
    purpose: "COLLEGE",
    progress: "OFF",
    appearance: defaultAppearance(),
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 1080 } })),
    subjects: samiraSubjects,
    sessions: [
      { id: "sam-mon-1", subjectId: "sam-cs", day: 1, time: { start: 540, end: 620 }, location: "Gates 104", notes: "@samira", cycleWeek: null },
      { id: "sam-mon-2", subjectId: "sam-stat", day: 1, time: { start: 840, end: 930 }, location: "Euler 108", notes: "Campus Coffee Lab after", cycleWeek: null },
      { id: "sam-tue-1", subjectId: "sam-hci", day: 2, time: { start: 600, end: 720 }, location: "Studio 2A", notes: "Studio Squad", cycleWeek: null },
      { id: "sam-wed-1", subjectId: "sam-cs", day: 3, time: { start: 600, end: 660 }, location: "Gates 104", notes: "@samira", cycleWeek: null },
      { id: "sam-wed-2", subjectId: "sam-stat", day: 3, time: { start: 680, end: 750 }, location: "Euler 108", notes: "Free 12:30–14:00 · Campus Coffee Lab", cycleWeek: null },
      { id: "sam-wed-3", subjectId: "sam-hci", day: 3, time: { start: 840, end: 930 }, location: "Studio 2A", notes: "Studio Squad", cycleWeek: null },
      { id: "sam-thu-1", subjectId: "sam-stat", day: 4, time: { start: 570, end: 660 }, location: "Euler 108", notes: "@samira", cycleWeek: null },
      { id: "sam-fri-1", subjectId: "sam-hci", day: 5, time: { start: 600, end: 720 }, location: "Studio 2A", notes: "Campus Coffee Lab", cycleWeek: null },
    ],
    breaks: [],
    person: "Samira Patel",
  });

  const leoSubjects: Subject[] = [
    { id: "leo-des", name: "DES 110 — Interaction Design Studio", colour: 0xffd3bcff, icon: "DESIGN", location: "Studio 3B" },
    { id: "leo-arch", name: "ARCH 140 — Spatial Systems", colour: 0xffffd59b, icon: "ART", location: "Atrium 101" },
    { id: "leo-phys", name: "PHYS 180 — Optics & Perception", colour: 0xffa2dfff, icon: "PHYSICS", location: "Maxwell 204" },
  ];
  const leo: Timetable = createTimetable({
    name: "Leo's schedule",
    onboarded: true,
    onboardingStep: 3,
    purpose: "COLLEGE",
    progress: "OFF",
    appearance: defaultAppearance(),
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 1080 } })),
    subjects: leoSubjects,
    sessions: [
      { id: "leo-mon-1", subjectId: "leo-arch", day: 1, time: { start: 600, end: 720 }, location: "Atrium 101", notes: "@leo", cycleWeek: null },
      { id: "leo-tue-1", subjectId: "leo-des", day: 2, time: { start: 680, end: 750 }, location: "Studio 3B", notes: "Studio Squad", cycleWeek: null },
      { id: "leo-wed-1", subjectId: "leo-arch", day: 3, time: { start: 540, end: 630 }, location: "Atrium 101", notes: "@leo", cycleWeek: null },
      { id: "leo-wed-2", subjectId: "leo-des", day: 3, time: { start: 680, end: 750 }, location: "Studio 3B", notes: "Free 12:30–13:30 · Main Quad Lawn", cycleWeek: null },
      { id: "leo-wed-3", subjectId: "leo-phys", day: 3, time: { start: 810, end: 900 }, location: "Maxwell 204", notes: "Main Quad Lawn beforehand", cycleWeek: null },
      { id: "leo-thu-1", subjectId: "leo-phys", day: 4, time: { start: 600, end: 700 }, location: "Maxwell 204", notes: "@leo", cycleWeek: null },
      { id: "leo-fri-1", subjectId: "leo-des", day: 5, time: { start: 570, end: 650 }, location: "Studio 3B", notes: "Studio Squad", cycleWeek: null },
    ],
    breaks: [],
    person: "Leo Chen",
  });

  return createCollection({
    activeId: "demo-uni",
    profileName: "Nadia Lin",
    progress: "STREAKS",
    achievements: true,
    timetables: [
      { id: "demo-uni", timetable: primary, updatedAt: nowMs },
      { id: "demo-samira", timetable: samira, updatedAt: nowMs },
      { id: "demo-leo", timetable: leo, updatedAt: nowMs },
    ],
  });
}

function buildWorkFixtures(appearance: Appearance, todayIso: string, nowMs: number): TimetableCollection {
  const mondayIso = addDaysIso(todayIso, -(isoDayOfWeek(todayIso) - 1));

  const subjects: Subject[] = [
    { id: "wrk-sync", name: "Team Standup & Sync", colour: 0xffa2dfff, icon: "MEETING", location: "Room Pine 2" },
    { id: "wrk-deep", name: "Deep Focus — Core Build", colour: 0xffb7f397, icon: "CODE", location: "Quiet Pod B" },
    { id: "wrk-design", name: "Product Design Review", colour: 0xffd3bcff, icon: "DESIGN", location: "Studio Loft" },
    { id: "wrk-arch", name: "Systems Architecture", colour: 0xffffd59b, icon: "ENGINEERING", location: "Boardroom 4" },
    { id: "wrk-ops", name: "1:1s & Sprint Ops", colour: 0xffffb6c6, icon: "WORK", location: "Lounge 3" },
  ];

  const sessions: Session[] = [
    // Monday (1)
    { id: "wrk-mon-1", subjectId: "wrk-sync", day: 1, time: { start: 540, end: 575 }, location: "Room Pine 2", notes: "Sprint kickoff", cycleWeek: null },
    { id: "wrk-mon-2", subjectId: "wrk-deep", day: 1, time: { start: 600, end: 720 }, location: "Quiet Pod B", notes: "API milestones", cycleWeek: null },
    { id: "wrk-mon-3", subjectId: "wrk-design", day: 1, time: { start: 840, end: 915 }, location: "Studio Loft", notes: "Studio Squad", cycleWeek: null },

    // Tuesday (2)
    { id: "wrk-tue-1", subjectId: "wrk-sync", day: 2, time: { start: 540, end: 570 }, location: "Room Pine 2", notes: "Daily sync", cycleWeek: null },
    { id: "wrk-tue-2", subjectId: "wrk-arch", day: 2, time: { start: 600, end: 710 }, location: "Boardroom 4", notes: "RFC walkthrough", cycleWeek: null },
    { id: "wrk-tue-3", subjectId: "wrk-deep", day: 2, time: { start: 840, end: 960 }, location: "Quiet Pod B", notes: "Feature delivery", cycleWeek: null },

    // Wednesday (3)
    { id: "wrk-wed-1", subjectId: "wrk-sync", day: 3, time: { start: 540, end: 585 }, location: "Room Pine 2", notes: "Mid-sprint check-in", cycleWeek: null },
    { id: "wrk-wed-2", subjectId: "wrk-deep", day: 3, time: { start: 600, end: 660 }, location: "Quiet Pod B", notes: "Core build block", cycleWeek: null },
    { id: "wrk-wed-3", subjectId: "wrk-design", day: 3, time: { start: 680, end: 750 }, location: "Studio Loft", notes: "Prototype critique", cycleWeek: null },
    { id: "wrk-wed-4", subjectId: "wrk-arch", day: 3, time: { start: 840, end: 930 }, location: "Boardroom 4", notes: "Latency review", cycleWeek: null },

    // Thursday (4)
    { id: "wrk-thu-1", subjectId: "wrk-ops", day: 4, time: { start: 540, end: 600 }, location: "Lounge 3", notes: "Weekly 1:1s", cycleWeek: null },
    { id: "wrk-thu-2", subjectId: "wrk-deep", day: 4, time: { start: 630, end: 750 }, location: "Quiet Pod B", notes: "Release prep", cycleWeek: null },
    { id: "wrk-thu-3", subjectId: "wrk-design", day: 4, time: { start: 840, end: 915 }, location: "Studio Loft", notes: "QA polish", cycleWeek: null },

    // Friday (5)
    { id: "wrk-fri-1", subjectId: "wrk-sync", day: 5, time: { start: 570, end: 630 }, location: "Room Pine 2", notes: "Sprint demo", cycleWeek: null },
    { id: "wrk-fri-2", subjectId: "wrk-ops", day: 5, time: { start: 680, end: 740 }, location: "Lounge 3", notes: "Retrospective", cycleWeek: null },
    { id: "wrk-fri-3", subjectId: "wrk-deep", day: 5, time: { start: 840, end: 930 }, location: "Quiet Pod B", notes: "Docs & wrap-up", cycleWeek: null },
  ];

  const breaks: ScheduledBreak[] = [
    {
      id: "wrk-brk-wed",
      name: "Coffee break",
      days: [3],
      time: { start: 660, end: 680 },
      kind: "BREAK",
      cycleWeek: null,
    },
  ];

  const primary: Timetable = createTimetable({
    name: "Product Team — Sprint 14",
    onboarded: true,
    onboardingStep: 3,
    purpose: "WORK",
    progress: "STREAKS",
    appearance,
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 510, end: 1080 } })),
    periods: [],
    subjects,
    sessions,
    breaks,
    checkIns: buildStreakCheckIns(sessions, todayIso, 12),
    person: null,
  });

  const samira: Timetable = createTimetable({
    name: "Samira's schedule",
    onboarded: true,
    onboardingStep: 3,
    purpose: "WORK",
    progress: "OFF",
    appearance: defaultAppearance(),
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 1050 } })),
    subjects: [
      { id: "wsam-eng", name: "Platform Engineering", colour: 0xfface0d3, icon: "CODE", location: "Pod A" },
      { id: "wsam-sync", name: "Team Standup & Sync", colour: 0xffa2dfff, icon: "MEETING", location: "Room Pine 2" },
    ],
    sessions: [
      { id: "wsam-wed-1", subjectId: "wsam-sync", day: 3, time: { start: 540, end: 585 }, location: "Room Pine 2", notes: "@samira", cycleWeek: null },
      { id: "wsam-wed-2", subjectId: "wsam-eng", day: 3, time: { start: 600, end: 750 }, location: "Pod A", notes: "Campus Coffee Lab at 12:30", cycleWeek: null },
      { id: "wsam-wed-3", subjectId: "wsam-eng", day: 3, time: { start: 840, end: 960 }, location: "Pod A", notes: "@samira", cycleWeek: null },
    ],
    breaks: [],
    person: "Samira Patel",
  });

  const leo: Timetable = createTimetable({
    name: "Leo's schedule",
    onboarded: true,
    onboardingStep: 3,
    purpose: "WORK",
    progress: "OFF",
    appearance: defaultAppearance(),
    cycle: { weeks: 2, anchorDate: mondayIso },
    days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 1050 } })),
    subjects: [
      { id: "wleo-des", name: "Product Design Review", colour: 0xffd3bcff, icon: "DESIGN", location: "Studio Loft" },
      { id: "wleo-res", name: "User Research", colour: 0xffffd59b, icon: "PERSON", location: "Research Lab" },
    ],
    sessions: [
      { id: "wleo-wed-1", subjectId: "wleo-des", day: 3, time: { start: 680, end: 750 }, location: "Studio Loft", notes: "Main Quad Lawn walk at 12:30", cycleWeek: null },
      { id: "wleo-wed-2", subjectId: "wleo-res", day: 3, time: { start: 810, end: 915 }, location: "Research Lab", notes: "@leo", cycleWeek: null },
    ],
    breaks: [],
    person: "Leo Chen",
  });

  return createCollection({
    activeId: "demo-work",
    profileName: "Nadia Lin",
    progress: "STREAKS",
    achievements: true,
    timetables: [
      { id: "demo-work", timetable: primary, updatedAt: nowMs },
      { id: "demo-samira", timetable: samira, updatedAt: nowMs },
      { id: "demo-leo", timetable: leo, updatedAt: nowMs },
    ],
  });
}

export function buildDemoCollection(config: DemoConfig, now?: Date): TimetableCollection {
  const effectiveNow = config.fixedTime ?? now ?? new Date();
  const todayIso = todayIsoLocal(effectiveNow);
  const nowMs = effectiveNow.getTime();
  const appearance = buildAppearance(config);
  return config.variant === "work"
    ? buildWorkFixtures(appearance, todayIso, nowMs)
    : buildUniversityFixtures(appearance, todayIso, nowMs);
}

export function buildDemoSocialBundle(variant: DemoVariant = "university", now?: Date): DemoSocialBundle {
  const effectiveNow = now ?? getNow();
  const heroMs = effectiveNow.getTime();
  const isWork = variant === "work";
  const groupName = isWork ? "Product Design Pod" : "Studio Squad";
  const coffeePin: MeetupPin = {
    id: "showcase_pin_coffee",
    name: isWork ? "Roastery Espresso Bar" : "Campus Coffee Lab",
    detail: isWork ? "North Mezzanine · Quiet booth" : "Student Union · Ground Floor",
    latitude: 51.5246,
    longitude: -0.1340,
    iconKey: "coffee",
    untilEpochMs: heroMs + 215 * 60_000,
    note: isWork ? "Quick coffee sync before afternoon design review" : "Free 12:30–14:00 today — saving a table!",
    spanStartMin: 750,
    spanEndMin: 840,
    kind: "meetup",
  };
  const quadPin: MeetupPin = {
    id: "showcase_pin_quad",
    name: isWork ? "Canal Terrace Walk" : "Main Quad Lawn",
    detail: isWork ? "South Exit · 15 min loop" : "Central Courtyard · Benches",
    latitude: 51.5241,
    longitude: -0.1329,
    iconKey: "walk",
    untilEpochMs: heroMs + 185 * 60_000,
    note: isWork ? "Fresh air lap after standup" : "Or we can sit outside if the sun holds!",
    spanStartMin: 750,
    spanEndMin: 810,
    kind: "meetup",
  };

  const samiraDmId = dmThreadId(DEMO_OWNER_ACCOUNT_ID, DEMO_SAMIRA_ACCOUNT_ID);
  const leoDmId = dmThreadId(DEMO_OWNER_ACCOUNT_ID, DEMO_LEO_ACCOUNT_ID);

  const friends: FriendsSnapshot = {
    friends: [
      {
        accountId: DEMO_SAMIRA_ACCOUNT_ID,
        profile: { name: "Samira Patel", level: 4, achievements: 8, link: null },
        handle: "samira",
        displayName: "Samira Patel",
        identityPub: "demo-pub-samira",
      },
      {
        accountId: DEMO_LEO_ACCOUNT_ID,
        profile: { name: "Leo Chen", level: 3, achievements: 6, link: null },
        handle: "leo",
        displayName: "Leo Chen",
        identityPub: "demo-pub-leo",
      },
    ],
    incoming: [],
    outgoing: [],
  };

  const groups: GroupSnapshot[] = [
    {
      id: DEMO_GROUP_ID,
      name: groupName,
      ownerId: DEMO_OWNER_ACCOUNT_ID,
      isOwner: true,
      rev: 4,
      members: [
        {
          accountId: DEMO_OWNER_ACCOUNT_ID,
          entry: { name: "Nadia Lin", link: null },
          identityPub: "demo-pub-nadia",
          handle: "nadia",
          displayName: "Nadia Lin",
        },
        {
          accountId: DEMO_SAMIRA_ACCOUNT_ID,
          entry: { name: "Samira Patel", link: null },
          identityPub: "demo-pub-samira",
          handle: "samira",
          displayName: "Samira Patel",
        },
        {
          accountId: DEMO_LEO_ACCOUNT_ID,
          entry: { name: "Leo Chen", link: null },
          identityPub: "demo-pub-leo",
          handle: "leo",
          displayName: "Leo Chen",
        },
      ],
    },
  ];

  const groupMessages: ChatMessage[] = [
    {
      id: "sq_msg_1",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_SAMIRA_ACCOUNT_ID,
      createdAt: heroMs - 22 * 60_000,
      payload: {
        v: 1,
        type: "pin",
        text: isWork
          ? "Free 12:30–14:00 today — grabbing a booth at Roastery Espresso Bar!"
          : "Free 12:30–14:00 today — saving a table at Campus Coffee Lab!",
        pin: coffeePin,
      },
    },
    {
      id: "sq_msg_2",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_OWNER_ACCOUNT_ID,
      createdAt: heroMs - 18 * 60_000,
      payload: {
        v: 1,
        type: "rsvp",
        text: "",
        replyToPinId: coffeePin.id,
        rsvp: "going",
      },
    },
    {
      id: "sq_msg_3",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_LEO_ACCOUNT_ID,
      createdAt: heroMs - 14 * 60_000,
      payload: {
        v: 1,
        type: "text",
        text: isWork
          ? "Count me in for the first hour — I have User Research at 13:30."
          : "Count me in for the first hour — I have DES 110 at 13:30.",
      },
    },
    {
      id: "sq_msg_4",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_LEO_ACCOUNT_ID,
      createdAt: heroMs - 11 * 60_000,
      payload: {
        v: 1,
        type: "rsvp",
        text: "",
        replyToPinId: coffeePin.id,
        rsvp: "going",
      },
    },
    {
      id: "sq_msg_5",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_LEO_ACCOUNT_ID,
      createdAt: heroMs - 8 * 60_000,
      payload: {
        v: 1,
        type: "pin",
        text: isWork
          ? "Or we can take a quick Canal Terrace Walk if it stays sunny!"
          : "Or we can sit outside on Main Quad Lawn if the sun holds!",
        pin: quadPin,
      },
    },
    {
      id: "sq_msg_6",
      threadId: DEMO_GROUP_ID,
      senderId: DEMO_OWNER_ACCOUNT_ID,
      createdAt: heroMs - 4 * 60_000,
      payload: {
        v: 1,
        type: "text",
        text: isWork
          ? "See you both at 12:30 right after design review wraps!"
          : "See you both at 12:30 right after Prof. Chen wraps up!",
      },
    },
  ];

  const samiraDmMessages: ChatMessage[] = [
    {
      id: "sam_dm_1",
      threadId: samiraDmId,
      senderId: DEMO_SAMIRA_ACCOUNT_ID,
      createdAt: heroMs - 20 * 60_000,
      payload: {
        v: 1,
        type: "pin",
        text: `Meet at ${coffeePin.name} during our 12:30–14:00 free?`,
        pin: { ...coffeePin, id: "showcase_pin_coffee_dm" },
      },
    },
    {
      id: "sam_dm_2",
      threadId: samiraDmId,
      senderId: DEMO_OWNER_ACCOUNT_ID,
      createdAt: heroMs - 15 * 60_000,
      payload: {
        v: 1,
        type: "rsvp",
        text: "",
        replyToPinId: "showcase_pin_coffee_dm",
        rsvp: "going",
      },
    },
  ];

  const leoDmMessages: ChatMessage[] = [
    {
      id: "leo_dm_1",
      threadId: leoDmId,
      senderId: DEMO_LEO_ACCOUNT_ID,
      createdAt: heroMs - 10 * 60_000,
      payload: {
        v: 1,
        type: "pin",
        text: `Hanging out at ${quadPin.name} 12:30–13:30!`,
        pin: { ...quadPin, id: "showcase_pin_quad_dm" },
      },
    },
  ];

  return {
    accountId: DEMO_OWNER_ACCOUNT_ID,
    handle: "nadia",
    friends,
    groups,
    memberNames: {
      [DEMO_OWNER_ACCOUNT_ID]: "Nadia Lin",
      [DEMO_SAMIRA_ACCOUNT_ID]: "Samira Patel",
      [DEMO_LEO_ACCOUNT_ID]: "Leo Chen",
    },
    threads: {
      [DEMO_GROUP_ID]: groupMessages,
      [samiraDmId]: samiraDmMessages,
      [leoDmId]: leoDmMessages,
    },
  };
}
