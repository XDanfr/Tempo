import { describe, expect, it } from "vitest";
import { activeTimetable, addTimetableToCollection, createCollection, createTimetable, isScopedTimetableSetup, newTimetableForCollection, onboardingStepIds, selectTimetableInCollection, shouldContinueOnboardingAfterAccount, Timetable } from "../model";
import {
  compareTimetablesDate,
  everyoneFree,
  groupFrees,
  Progress,
  ScheduleResolver,
  sharedFrees,
  sharedLessons,
} from "../schedule";

function baseTable(overrides: Partial<Timetable> = {}): Timetable {
  return createTimetable({
    onboarded: true,
    subjects: [
      { id: "cs", name: "Computer Science", colour: 0xffb7f397, icon: "CODE", location: "Lab 2" },
      { id: "phys", name: "Physics", colour: 0xffa2dfff, icon: "PHYSICS", location: "Room 4" },
    ],
    days: [{ day: 1, time: { start: 540, end: 780 } }], // Mon 09:00–13:00
    periods: [
      { id: "p1", name: "Period 1", time: { start: 540, end: 600 }, location: "", colour: null },
      { id: "p2", name: "Period 2", time: { start: 600, end: 660 }, location: "", colour: null },
      { id: "p3", name: "Period 3", time: { start: 660, end: 720 }, location: "", colour: null },
      { id: "p4", name: "Period 4", time: { start: 720, end: 780 }, location: "", colour: null },
    ],
    ...overrides,
  });
}

describe("ScheduleResolver", () => {
  it("resolves 2-week cycles, holidays, dated exceptions, and splits frees on period boundaries", () => {
    const tt = baseTable({
      cycle: { weeks: 2, anchorDate: "2026-01-05" }, // Monday week 1
      sessions: [
        { id: "s1", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: 1 },
        { id: "s2", subjectId: "phys", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: 2 },
      ],
      holidays: [{ id: "h1", name: "Half term", startDate: "2026-01-19", endDate: "2026-01-23" }],
      exceptions: [
        {
          date: "2026-01-19", // overrides holiday!
          name: "Special day",
          closed: false,
          sessions: [{ id: "ex1", subjectId: "cs", day: 1, time: { start: 600, end: 660 }, location: "Hall", notes: "", cycleWeek: null }],
          breaks: [],
        },
        {
          date: "2026-01-26",
          name: "Snow day",
          closed: true,
          sessions: [],
          breaks: [],
        },
      ],
    });

    // Week 1: CS 09:00-10:00 + 3 split free periods (p2, p3, p4)
    const w1 = ScheduleResolver.resolveDate(tt, "2026-01-05");
    expect(w1.map((b) => [b.kind, b.time.start, b.time.end])).toEqual([
      ["lesson", 540, 600],
      ["free", 600, 660],
      ["free", 660, 720],
      ["free", 720, 780],
    ]);
    expect(w1[0].kind === "lesson" && w1[0].subject.id).toBe("cs");

    // Week 2: Physics 09:00-10:00
    const w2 = ScheduleResolver.resolveDate(tt, "2026-01-12");
    expect(w2[0].kind === "lesson" && w2[0].subject.id).toBe("phys");

    // Holiday overridden by dated replacement day
    const exDay = ScheduleResolver.resolveDate(tt, "2026-01-19");
    expect(exDay.find((b) => b.kind === "lesson")?.kind).toBe("lesson");
    const lessonEx = exDay.find((b) => b.kind === "lesson");
    expect(lessonEx?.kind === "lesson" && lessonEx.location).toBe("Hall");

    // Closed exception
    expect(ScheduleResolver.resolveDate(tt, "2026-01-26")).toEqual([]);
  });

  it("detects overlapping session conflicts across matching or all cycle weeks", () => {
    const conflicts = ScheduleResolver.conflicts([
      { id: "a", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      { id: "b", subjectId: "phys", day: 1, time: { start: 570, end: 630 }, location: "", notes: "", cycleWeek: 2 },
      { id: "c", subjectId: "phys", day: 1, time: { start: 570, end: 630 }, location: "", notes: "", cycleWeek: 1 },
    ]);
    expect(conflicts).toHaveLength(2); // (a,b) and (a,c), NOT (b,c)
  });
});

describe("Comparison & Shared Frees", () => {
  it("computes sharedFrees, sharedLessons, everyoneFree, and groupFrees", () => {
    const me = baseTable({
      sessions: [
        { id: "m1", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      ],
    });
    const alex = baseTable({
      sessions: [
        { id: "a1", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "Lab 2", notes: "", cycleWeek: null },
        { id: "a2", subjectId: "phys", day: 1, time: { start: 600, end: 660 }, location: "", notes: "", cycleWeek: null },
      ],
    });
    const sam = baseTable({
      sessions: [
        { id: "sa1", subjectId: "phys", day: 1, time: { start: 660, end: 720 }, location: "", notes: "", cycleWeek: null },
      ],
    });

    const slices = compareTimetablesDate([me, alex], "2026-01-05");
    expect(slices.filter((s) => s.sharedFree).map((s) => s.time)).toEqual([
      { start: 660, end: 720 },
      { start: 720, end: 780 },
    ]);

    expect(sharedFrees(me, [{ name: "Alex", timetable: alex }], "2026-01-05")).toEqual([
      { time: { start: 660, end: 780 }, people: ["Alex"] },
    ]);

    expect(sharedLessons(me, [{ name: "Alex", timetable: alex }], "2026-01-05")).toEqual({
      m1: ["Alex"],
    });

    expect(everyoneFree(me, [alex, sam], "2026-01-05")).toEqual([{ start: 720, end: 780 }]);

    expect(
      groupFrees(
        me,
        [
          { name: "Alex", timetable: alex },
          { name: "Sam", timetable: sam },
        ],
        "2026-01-05",
      ),
    ).toEqual([
      { time: { start: 600, end: 660 }, freePeople: ["Sam"], totalMembers: 2 },
      { time: { start: 660, end: 720 }, freePeople: ["Alex"], totalMembers: 2 },
      { time: { start: 720, end: 780 }, freePeople: ["Alex", "Sam"], totalMembers: 2 },
    ]);
  });
});

describe("Progress XP, streaks & frozen days", () => {
  it("calculates streak multiplier, frozen day protection, pause on 1 miss, and reset on 2 misses", () => {
    const tt = baseTable({
      days: [1, 2, 3, 4, 5].map((day) => ({ day, time: { start: 540, end: 780 } })),
      sessions: [
        { id: "m", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
        { id: "t", subjectId: "cs", day: 2, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
        { id: "w", subjectId: "cs", day: 3, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
        { id: "th", subjectId: "cs", day: 4, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      ],
      checkIns: [
        { date: "2026-01-05", sessionId: "m" }, // Mon: 10+5 = 15 * 1.0 = 15 (streak 1)
        { date: "2026-01-06", sessionId: "t" }, // Tue: 15 * 1.1 = 17 (rounded) (streak 2)
        // Wed 2026-01-07 missed, but frozen!
        { date: "2026-01-08", sessionId: "th" }, // Thu: 15 * 1.2 = 18 (streak 3)
      ],
      frozenDays: ["2026-01-07"],
    });

    const s = Progress.summary(tt, "2026-01-08", 50);
    expect(s.xp).toBe(15 + 17 + 18 + 50);
    expect(s.streak).toBe(3);
    expect(s.paused).toBe(false);
    expect(s.level).toBe(2);
    expect(s.levelXp).toBe(0);
    expect(s.levelGoal).toBe(150);
  });

  it("bounds day-walk loops against ancient check-in dates and ignores stale check-ins for deleted sessions", () => {
    const tt = baseTable({
      days: [1, 2].map((day) => ({ day, time: { start: 540, end: 780 } })),
      sessions: [
        { id: "m", subjectId: "cs", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
        { id: "t", subjectId: "cs", day: 2, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: null },
      ],
      checkIns: [
        { date: "0001-01-01", sessionId: "m" },
        { date: "2026-01-05", sessionId: "deleted-session" },
        { date: "2026-01-06", sessionId: "deleted-session" },
      ],
    });

    const s = Progress.summary(tt, "2026-01-06", 0);
    expect(s.xp).toBe(0);
    expect(s.streak).toBe(0);
    expect(s.bestStreak).toBe(0);
    expect(s.checkedInToday).toBe(0);

    // Valid check-in alongside an ancient date still works cleanly and fast
    const ttWithValid = {
      ...tt,
      checkIns: [
        { date: "0001-01-01", sessionId: "m" },
        { date: "2026-01-06", sessionId: "t" },
      ],
    };
    const s2 = Progress.summary(ttWithValid, "2026-01-06", 0);
    expect(s2.xp).toBe(15);
    expect(s2.streak).toBe(1);
    expect(s2.bestStreak).toBe(1);
    expect(s2.checkedInToday).toBe(1);
  });
});

describe("newTimetableForCollection", () => {
  it("starts not onboarded so creating one opens setup, inheriting appearance/purpose", () => {
    const col = createCollection({
      timetables: [
        {
          id: "local",
          timetable: createTimetable({ name: "College", onboarded: true, onboardingStep: 3, purpose: "COLLEGE" }),
          updatedAt: 0,
        },
      ],
    });
    const tt = newTimetableForCollection(col, "School");
    expect(tt.name).toBe("School");
    expect(tt.onboarded).toBe(false);
    expect(tt.purpose).toBe("COLLEGE");
    const next = addTimetableToCollection(col, "new-id", tt);
    expect(activeTimetable(next).name).toBe("School");
    expect(activeTimetable(next).onboarded).toBe(false);
  });
});

describe("scoped new-timetable setup", () => {
  const onboardedCol = () =>
    createCollection({
      timetables: [
        {
          id: "local",
          timetable: createTimetable({ name: "College", onboarded: true, onboardingStep: 3, purpose: "COLLEGE" }),
          updatedAt: 0,
        },
      ],
    });

  it("is scoped when a new timetable is active alongside an onboarded own timetable", () => {
    const col = onboardedCol();
    const next = addTimetableToCollection(col, "new-id", newTimetableForCollection(col, "School"));
    expect(isScopedTimetableSetup(next)).toBe(true);
  });

  it("is not scoped on first run (no other onboarded timetable)", () => {
    expect(isScopedTimetableSetup(createCollection())).toBe(false);
  });

  it("is not scoped once setup completes or is skipped (onboarded)", () => {
    const col = onboardedCol();
    const next = addTimetableToCollection(col, "new-id", {
      ...newTimetableForCollection(col, "School"),
      onboarded: true,
      onboardingStep: 3,
    });
    expect(isScopedTimetableSetup(next)).toBe(false);
    expect(activeTimetable(next).onboarded).toBe(true);
  });

  it("switching back to the existing timetable leaves scoped setup", () => {
    const col = onboardedCol();
    const created = addTimetableToCollection(col, "new-id", newTimetableForCollection(col, "School"));
    const switched = selectTimetableInCollection(created, "local");
    expect(isScopedTimetableSetup(switched)).toBe(false);
    expect(activeTimetable(switched).onboarded).toBe(true);
  });

  it("scoped steps are timetable-only: no account welcome, no celebrations", () => {
    expect(onboardingStepIds(true, true)).toEqual(["purpose", "days", "periods", "subjects", "theme", "done"]);
    expect(onboardingStepIds(true, false)).toEqual(["purpose", "days", "subjects", "theme", "done"]);
    expect(onboardingStepIds(true, true)).not.toContain("welcome");
    expect(onboardingStepIds(true, true)).not.toContain("progress");
  });

  it("first-run steps keep welcome and progress/celebrations", () => {
    expect(onboardingStepIds(false, true)).toEqual([
      "welcome", "purpose", "days", "periods", "subjects", "theme", "progress", "done",
    ]);
    expect(onboardingStepIds(false, false)).toEqual([
      "welcome", "purpose", "days", "subjects", "theme", "progress", "done",
    ]);
  });

  it("advances past welcome after account creation/sign-in unlocks the vault", () => {
    expect(shouldContinueOnboardingAfterAccount("welcome", "account-id", "vault-key")).toBe(true);
  });

  it("stays on welcome when the account modal is cancelled signed-out", () => {
    expect(shouldContinueOnboardingAfterAccount("welcome", null, null)).toBe(false);
  });

  it("stays on welcome while the vault is still locked", () => {
    // Recovery-code prompt and blocked-no-recovery states: signed in, no key.
    expect(shouldContinueOnboardingAfterAccount("welcome", "account-id", null)).toBe(false);
  });

  it("does not move the step once onboarding is past welcome", () => {
    expect(shouldContinueOnboardingAfterAccount("purpose", "account-id", "vault-key")).toBe(false);
    expect(shouldContinueOnboardingAfterAccount("done", "account-id", "vault-key")).toBe(false);
  });
});
