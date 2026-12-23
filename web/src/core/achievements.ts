import { addDaysIso, isoDayOfWeek, Timetable, TimetableCollection } from "./model";
import { Progress, sharedFrees } from "./schedule";
import { isDemoModeActive } from "../demo/demoMode";

export type AchievementId =
  | "FIRST_TIMETABLE"
  | "FIRST_SESSION"
  | "FULL_LIBRARY"
  | "MAKE_IT_YOURS"
  | "WEEK_AT_A_GLANCE"
  | "SECOND_THOUGHTS"
  | "TIME_OFF"
  | "IN_ROTATION"
  | "ON_THE_HOME_SCREEN"
  | "SAFE_KEEPING"
  | "SHARE_THE_LOVE"
  | "FRIEND_ADDED"
  | "FREE_TOGETHER"
  | "FIRST_CHECK_IN"
  | "ON_A_ROLL"
  | "LEVEL_THREE";

export interface AchievementDef {
  id: AchievementId;
  title: string;
  detail: string;
  target?: number;
}

export const ACHIEVEMENT_XP = 25;

export const ACHIEVEMENTS: AchievementDef[] = [
  { id: "FIRST_TIMETABLE", title: "Your week, in view", detail: "Finish setting up a timetable" },
  { id: "FIRST_SESSION", title: "Off to a start", detail: "Add your first session" },
  { id: "FULL_LIBRARY", title: "Well stocked", detail: "Have five subjects or activities", target: 5 },
  { id: "MAKE_IT_YOURS", title: "Make it yours", detail: "Pick a theme or mode other than the default" },
  { id: "WEEK_AT_A_GLANCE", title: "Week at a glance", detail: "Open the Week tab" },
  { id: "SECOND_THOUGHTS", title: "Second thoughts", detail: "Undo a change" },
  { id: "TIME_OFF", title: "Time off", detail: "Add a holiday or a day off" },
  { id: "IN_ROTATION", title: "In rotation", detail: "Set up alternating weeks" },
  { id: "ON_THE_HOME_SCREEN", title: "On the home screen", detail: "Install Tempo as an app" },
  { id: "SAFE_KEEPING", title: "Safe keeping", detail: "Export a backup of a timetable" },
  { id: "SHARE_THE_LOVE", title: "Share the love", detail: "Share a timetable link" },
  { id: "FRIEND_ADDED", title: "Better together", detail: "Add a friend's timetable" },
  { id: "FREE_TOGETHER", title: "Free together", detail: "Have a free that lines up with a friend's" },
  { id: "FIRST_CHECK_IN", title: "Present", detail: "Check in to a session" },
  { id: "ON_A_ROLL", title: "On a roll", detail: "Reach a 5-day streak", target: 5 },
  { id: "LEVEL_THREE", title: "Levelling up", detail: "Reach level 3", target: 3 },
];

const UNLOCKED_KEY = "tempo-achievements-v1";
const EVENTS_KEY = "tempo-achievement-events-v1";
const SEEDED_KEY = "tempo-achievements-seeded-v1";
export const ACHIEVEMENT_UNLOCKED_EVENT = "tempo-achievement-unlocked";

let demoUnlockedMap: Record<string, number> = {};
let demoEventsMap: Record<string, number> = {};

export function resetDemoAchievements(): void {
  demoUnlockedMap = {};
  demoEventsMap = {};
}

/** Announces freshly unlocked achievements (oldest definition first), unless this is the first quiet seed. */
function announce(fresh: AchievementId[]): void {
  if (typeof window === "undefined" || fresh.length === 0 || isDemoModeActive()) return;
  let seeded = false;
  try {
    seeded = localStorage.getItem(SEEDED_KEY) === "1";
    localStorage.setItem(SEEDED_KEY, "1");
  } catch {
    seeded = true;
  }
  if (!seeded) return;
  const order = ACHIEVEMENTS.map((a) => a.id);
  const sorted = [...fresh].sort((a, b) => order.indexOf(a) - order.indexOf(b));
  window.dispatchEvent(new CustomEvent(ACHIEVEMENT_UNLOCKED_EVENT, { detail: sorted }));
}


function readMap(key: string): Record<string, number> {
  if (isDemoModeActive()) {
    const source = key === EVENTS_KEY ? demoEventsMap : demoUnlockedMap;
    return { ...source };
  }
  try {
    const raw = localStorage.getItem(key);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return parsed && typeof parsed === "object" ? (parsed as Record<string, number>) : {};
  } catch {
    return {};
  }
}

function writeMap(key: string, data: Record<string, number>): void {
  if (isDemoModeActive()) {
    if (key === EVENTS_KEY) demoEventsMap = { ...data };
    else demoUnlockedMap = { ...data };
    return;
  }
  try {
    localStorage.setItem(key, JSON.stringify(data));
  } catch {
    // ignore storage quota / unavailable
  }
}

export function recordAchievementEvent(id: AchievementId): void {
  const events = readMap(EVENTS_KEY);
  if (!events[id]) {
    events[id] = Date.now();
    writeMap(EVENTS_KEY, events);
  }
  const unlocked = readMap(UNLOCKED_KEY);
  if (!unlocked[id]) {
    unlocked[id] = Date.now();
    writeMap(UNLOCKED_KEY, unlocked);
    announce([id]);
  }
}

export function getUnlockedMap(): Record<string, number> {
  return readMap(UNLOCKED_KEY);
}

export function achievementBonusXp(): number {
  return Object.keys(readMap(UNLOCKED_KEY)).length * ACHIEVEMENT_XP;
}

export function evaluateAchievements(
  collection: TimetableCollection | null,
  active: Timetable,
  todayIso: string,
  people: Array<{ name: string; timetable: Timetable }>,
  hasOwnedShare: boolean,
): { unlockedAt: Record<string, number>; bonusXp: number; items: Array<AchievementDef & { unlocked: boolean; unlockedAt?: number; currentProgress?: number }> } {
  const mine = (collection?.timetables ?? []).map((t) => t.timetable).filter((t) => t.person === null);
  const events = readMap(EVENTS_KEY);
  const stored = readMap(UNLOCKED_KEY);
  const preBonusXp = Object.keys(stored).length * ACHIEVEMENT_XP;
  const progressMode = collection?.progress ?? active.progress;
  const summary = progressMode === "STREAKS" && active.person === null ? Progress.summary(active, todayIso, preBonusXp) : null;

  const isStandalone =
    typeof window !== "undefined" &&
    (window.matchMedia?.("(display-mode: standalone)").matches ||
      (navigator as Navigator & { standalone?: boolean }).standalone === true);

  const mondayIso = addDaysIso(todayIso, -(isoDayOfWeek(todayIso) - 1));
  const hasSharedFree =
    people.length > 0 &&
    Array.from({ length: 7 }, (_, i) => sharedFrees(active, people, addDaysIso(mondayIso, i))).some((s) => s.length > 0);

  const earned = new Set<AchievementId>();
  if (mine.some((t) => t.onboarded)) earned.add("FIRST_TIMETABLE");
  if (mine.some((t) => t.sessions.length > 0)) earned.add("FIRST_SESSION");
  if (mine.some((t) => t.subjects.length >= 5)) earned.add("FULL_LIBRARY");
  if (mine.some((t) => t.appearance.preset !== "FOREST" || t.appearance.mode !== "SYSTEM")) earned.add("MAKE_IT_YOURS");
  if (mine.some((t) => t.holidays.length > 0 || t.exceptions.some((e) => e.closed))) earned.add("TIME_OFF");
  if (mine.some((t) => t.cycle.weeks > 1)) earned.add("IN_ROTATION");
  if (hasOwnedShare || events.SHARE_THE_LOVE) earned.add("SHARE_THE_LOVE");
  if (people.length > 0) earned.add("FRIEND_ADDED");
  if (hasSharedFree) earned.add("FREE_TOGETHER");
  if (mine.some((t) => t.checkIns.length > 0)) earned.add("FIRST_CHECK_IN");
  if (summary && summary.bestStreak >= 5) earned.add("ON_A_ROLL");
  if (summary && summary.level >= 3) earned.add("LEVEL_THREE");
  if (isStandalone || events.ON_THE_HOME_SCREEN) earned.add("ON_THE_HOME_SCREEN");
  if (events.WEEK_AT_A_GLANCE) earned.add("WEEK_AT_A_GLANCE");
  if (events.SECOND_THOUGHTS) earned.add("SECOND_THOUGHTS");
  if (events.SAFE_KEEPING) earned.add("SAFE_KEEPING");

  const fresh: AchievementId[] = [];
  const now = Date.now();
  for (const id of earned) {
    if (!stored[id]) {
      stored[id] = now;
      fresh.push(id);
    }
  }
  if (fresh.length) {
    writeMap(UNLOCKED_KEY, stored);
    announce(fresh);
  } else if (!isDemoModeActive()) {
    try {
      localStorage.setItem(SEEDED_KEY, "1");
    } catch {
      // ignore
    }
  }

  const maxSubjects = Math.max(active.subjects.length, ...mine.map((t) => t.subjects.length));
  const bestStreak = summary?.bestStreak ?? 0;
  const level = summary?.level ?? 1;

  const items = ACHIEVEMENTS.map((def) => {
    const unlockedTs = stored[def.id];
    let currentProgress: number | undefined;
    if (def.id === "FULL_LIBRARY") currentProgress = Math.min(5, maxSubjects);
    else if (def.id === "ON_A_ROLL") currentProgress = Math.min(5, bestStreak);
    else if (def.id === "LEVEL_THREE") currentProgress = Math.min(3, level);
    return {
      ...def,
      unlocked: Boolean(unlockedTs),
      unlockedAt: unlockedTs,
      currentProgress,
    };
  });

  return {
    unlockedAt: stored,
    bonusXp: Object.keys(stored).length * ACHIEVEMENT_XP,
    items,
  };
}
