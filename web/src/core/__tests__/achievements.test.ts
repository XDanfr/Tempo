import { describe, expect, it, vi } from "vitest";
import {
  ACHIEVEMENT_UNLOCKED_EVENT,
  ACHIEVEMENT_XP,
  ACHIEVEMENTS,
  achievementBonusXp,
  evaluateAchievements,
  getUnlockedMap,
  recordAchievementEvent,
} from "../achievements";
import { createCollection, createTimetable, defaultAppearance, Subject, Timetable } from "../model";

function makeSubjects(count: number): Subject[] {
  return Array.from({ length: count }, (_, i) => ({
    id: `subj-${i}`,
    name: `Subject ${i + 1}`,
    colour: 0xff4caf50,
    icon: "BOOK",
    location: "",
  }));
}

function makeTimetable(overrides: Partial<Timetable> = {}): Timetable {
  return createTimetable({
    name: "My timetable",
    onboarded: true,
    days: [{ day: 1, time: { start: 540, end: 900 } }],
    ...overrides,
  });
}

describe("achievements", () => {
  it("records achievement events, tracks bonus XP, and announces after initial seed", () => {
    const events: string[][] = [];
    const listener = (e: Event) => {
      events.push((e as CustomEvent<string[]>).detail);
    };
    window.addEventListener(ACHIEVEMENT_UNLOCKED_EVENT, listener);

    // First unlock is treated as quiet seed
    recordAchievementEvent("WEEK_AT_A_GLANCE");
    expect(getUnlockedMap().WEEK_AT_A_GLANCE).toBeTypeOf("number");
    expect(achievementBonusXp()).toBe(ACHIEVEMENT_XP);
    expect(events).toHaveLength(0);

    // Duplicate event does not add XP or announce
    recordAchievementEvent("WEEK_AT_A_GLANCE");
    expect(achievementBonusXp()).toBe(ACHIEVEMENT_XP);
    expect(events).toHaveLength(0);

    // Subsequent unlock announces via CustomEvent
    recordAchievementEvent("SECOND_THOUGHTS");
    expect(achievementBonusXp()).toBe(2 * ACHIEVEMENT_XP);
    expect(events).toEqual([["SECOND_THOUGHTS"]]);

    window.removeEventListener(ACHIEVEMENT_UNLOCKED_EVENT, listener);
  });

  it("evaluates timetable, friend, share, and progress achievements with accurate progress counters", () => {
    const subjects = makeSubjects(5);
    const active = makeTimetable({
      subjects,
      sessions: [
        {
          id: "s1",
          subjectId: "subj-0",
          day: 1,
          time: { start: 540, end: 600 },
          location: "R1",
          notes: "",
          cycleWeek: null,
        },
      ],
      appearance: {
        ...defaultAppearance(),
        preset: "OCEAN",
        mode: "DARK",
      },
      holidays: [{ id: "h1", name: "Break", startDate: "2026-12-20", endDate: "2026-12-25" }],
      cycle: { weeks: 2, anchorDate: "2026-01-05" },
      checkIns: [
        { date: "2026-01-05", sessionId: "s1" },
        { date: "2026-01-12", sessionId: "s1" },
        { date: "2026-01-19", sessionId: "s1" },
        { date: "2026-01-26", sessionId: "s1" },
        { date: "2026-02-02", sessionId: "s1" },
      ],
      progress: "STREAKS",
    });

    const collection = createCollection({
      activeId: "mine",
      timetables: [{ id: "mine", timetable: active, updatedAt: 100 }],
      progress: "STREAKS",
    });

    const friend = makeTimetable({
      person: "Alex",
      days: [{ day: 1, time: { start: 540, end: 900 } }],
      sessions: [],
    });

    const res = evaluateAchievements(collection, active, "2026-02-02", [{ name: "Alex", timetable: friend }], true);

    expect(res.items).toHaveLength(ACHIEVEMENTS.length);
    const unlockedIds = new Set(res.items.filter((i) => i.unlocked).map((i) => i.id));
    expect(unlockedIds.has("FIRST_TIMETABLE")).toBe(true);
    expect(unlockedIds.has("FIRST_SESSION")).toBe(true);
    expect(unlockedIds.has("FULL_LIBRARY")).toBe(true);
    expect(unlockedIds.has("MAKE_IT_YOURS")).toBe(true);
    expect(unlockedIds.has("TIME_OFF")).toBe(true);
    expect(unlockedIds.has("IN_ROTATION")).toBe(true);
    expect(unlockedIds.has("SHARE_THE_LOVE")).toBe(true);
    expect(unlockedIds.has("FRIEND_ADDED")).toBe(true);
    expect(unlockedIds.has("FREE_TOGETHER")).toBe(true);
    expect(unlockedIds.has("FIRST_CHECK_IN")).toBe(true);
    expect(unlockedIds.has("ON_A_ROLL")).toBe(true);

    const fullLibrary = res.items.find((i) => i.id === "FULL_LIBRARY");
    expect(fullLibrary?.currentProgress).toBe(5);
    const onARoll = res.items.find((i) => i.id === "ON_A_ROLL");
    expect(onARoll?.currentProgress).toBe(5);
    expect(res.bonusXp).toBe(unlockedIds.size * ACHIEVEMENT_XP);
  });

  it("detects standalone PWA mode and announces newly earned achievements in definition order", () => {
    const active = makeTimetable({ onboarded: false });
    const col = createCollection({
      activeId: "mine",
      timetables: [{ id: "mine", timetable: active, updatedAt: 1 }],
    });

    // First quiet seed with nothing earned
    evaluateAchievements(col, active, "2026-02-02", [], false);

    // Enable standalone display-mode matchMedia
    vi.spyOn(window, "matchMedia").mockImplementation(
      (query: string) =>
        ({
          matches: query === "(display-mode: standalone)",
          media: query,
          onchange: null,
          addListener: vi.fn(),
          removeListener: vi.fn(),
          addEventListener: vi.fn(),
          removeEventListener: vi.fn(),
          dispatchEvent: vi.fn(() => false),
        }) as unknown as MediaQueryList,
    );

    const announced: string[][] = [];
    const onUnlock = (e: Event) => announced.push((e as CustomEvent<string[]>).detail);
    window.addEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);

    const updated = makeTimetable({ onboarded: true });
    const updatedCol = createCollection({
      activeId: "mine",
      timetables: [{ id: "mine", timetable: updated, updatedAt: 2 }],
    });

    evaluateAchievements(updatedCol, updated, "2026-02-02", [], false);
    expect(announced).toEqual([["FIRST_TIMETABLE", "ON_THE_HOME_SCREEN"]]);

    window.removeEventListener(ACHIEVEMENT_UNLOCKED_EVENT, onUnlock);
  });
});
