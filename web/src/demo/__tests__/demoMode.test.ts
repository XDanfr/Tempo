// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { evaluateAchievements } from "../../core/achievements";
import {
  activeTimetable,
  currentMinuteLocal,
  todayIsoLocal,
  validateCollection,
} from "../../core/model";
import { Progress, ScheduleResolver, sharedFrees } from "../../core/schedule";
import { getTempoDb, readCollection, setMeta, updateCollectionAtomic } from "../../storage/db";
import { resetTempoStoreForTests, useTempoStore } from "../../state/store";
import { buildDemoCollection, buildDemoSocialBundle, DEMO_GROUP_ID, parseDemoQuery, parseFixedTime } from "../demoMode";
import { resolveActivePins } from "../../services/chat";

describe("demoMode URL query parsing", () => {
  it("returns null when demo param is missing or unrecognized", () => {
    expect(parseDemoQuery("")).toBeNull();
    expect(parseDemoQuery("?theme=ocean&mode=dark")).toBeNull();
    expect(parseDemoQuery("?demo=unknown")).toBeNull();
  });

  it("parses university and work variants with all appearance overrides and fixedTime", () => {
    const uni = parseDemoQuery(
      "?demo=university&theme=violet&mode=dark&style=outlined&feel=calm&fixedTime=2026-10-14T10:25:00",
    );
    expect(uni).not.toBeNull();
    expect(uni!.variant).toBe("university");
    expect(uni!.preset).toBe("VIOLET");
    expect(uni!.mode).toBe("DARK");
    expect(uni!.blockStyle).toBe("OUTLINED");
    expect(uni!.feel).toBe("CALM");
    expect(uni!.fixedTime).toBeInstanceOf(Date);
    expect(todayIsoLocal(uni!.fixedTime!)).toBe("2026-10-14");
    expect(currentMinuteLocal(uni!.fixedTime!)).toBe(10 * 60 + 25);

    const work = parseDemoQuery("?demo=WORK&theme=OCEAN&mode=LIGHT&style=FILLED&feel=EXPRESSIVE");
    expect(work).toEqual({
      variant: "work",
      preset: "OCEAN",
      mode: "LIGHT",
      blockStyle: "FILLED",
      feel: "EXPRESSIVE",
      fixedTime: null,
    });
  });

  it("ignores invalid fixedTime values and falls back to null", () => {
    expect(parseFixedTime("not-a-date")).toBeNull();
    expect(parseFixedTime("2026-02-30T10:25:00")).toBeNull();
    const cfg = parseDemoQuery("?demo=university&fixedTime=invalid");
    expect(cfg?.fixedTime).toBeNull();
  });
});

describe("demoMode canonical showcase fixtures", () => {
  it("builds the canonical university fixture aligned with fixedTime 2026-10-14T10:25:00", () => {
    const fixed = parseFixedTime("2026-10-14T10:25:00")!;
    const col = buildDemoCollection({ variant: "university", preset: "OCEAN", mode: "DARK", fixedTime: fixed });
    expect(() => validateCollection(col)).not.toThrow();

    expect(col.profileName).toBe("Nadia Lin");
    expect(col.progress).toBe("STREAKS");

    const primary = activeTimetable(col);
    expect(primary.name).toBe("University — Autumn");
    expect(primary.onboarded).toBe(true);
    expect(primary.cycle.weeks).toBe(2);
    expect(primary.appearance.preset).toBe("OCEAN");
    expect(primary.appearance.mode).toBe("DARK");
    expect(primary.days).toHaveLength(5);
    expect(primary.days[0].time).toEqual({ start: 480, end: 1200 });

    const subjectNames = primary.subjects.map((s) => s.name);
    expect(subjectNames).toEqual([
      "CS 201 — Algorithms & Data Structures",
      "DES 110 — Interaction Design Studio",
      "MATH 240 — Linear Algebra",
      "BIO 105 — Cognitive Neuroscience",
      "WRIT 150 — Technical Writing",
    ]);

    // Canonical Wednesday schedule
    const wedBlocks = ScheduleResolver.resolveDate(primary, "2026-10-14");
    const lessons = wedBlocks.filter((b) => b.kind === "lesson");
    expect(lessons.map((l) => [l.subject.id, l.time.start, l.time.end])).toEqual([
      ["sub-math240", 540, 590],
      ["sub-cs201", 600, 660],
      ["sub-des110", 680, 750],
      ["sub-bio105", 840, 915],
    ]);
    // 11:00-11:20 break
    expect(wedBlocks.some((b) => b.kind === "break" && b.time.start === 660 && b.time.end === 680)).toBe(true);
    // 12:30-14:00 free window
    expect(wedBlocks.some((b) => b.kind === "free" && b.time.start === 750 && b.time.end === 840)).toBe(true);
    // Morning MATH 240 checked in on Wed Oct 14
    expect(primary.checkIns.some((c) => c.date === "2026-10-14" && c.sessionId === "uni-wed-1")).toBe(true);

    // 12-day streak & unlocked achievements
    const summary = Progress.summary(primary, "2026-10-14", 0);
    expect(summary.streak).toBe(12);
    expect(summary.bestStreak).toBe(12);

    // Friends and Wednesday shared free overlaps
    const friends = col.timetables
      .filter((t) => t.timetable.person !== null)
      .map((t) => ({ name: t.timetable.person!, timetable: t.timetable }));
    expect(friends.map((f) => f.name)).toEqual(["Samira Patel", "Leo Chen"]);

    const samiraFrees = sharedFrees(primary, [friends[0]], "2026-10-14");
    expect(samiraFrees.some((f) => f.time.start === 750 && f.time.end === 840)).toBe(true);
    const leoFrees = sharedFrees(primary, [friends[1]], "2026-10-14");
    expect(leoFrees.some((f) => f.time.start === 750 && f.time.end === 810)).toBe(true);

    const ach = evaluateAchievements(col, primary, "2026-10-14", friends, false);
    const unlockedIds = ach.items.filter((i) => i.unlocked).map((i) => i.id);
    expect(unlockedIds).toContain("FULL_LIBRARY");
    expect(unlockedIds).toContain("ON_A_ROLL");
    expect(unlockedIds).toContain("FREE_TOGETHER");
  });

  it("supports date-relative fixture generation when fixedTime is omitted", () => {
    const customNow = new Date(2026, 4, 14, 11, 15, 0); // Thu May 14, 2026
    const col = buildDemoCollection({ variant: "university" }, customNow);
    expect(() => validateCollection(col)).not.toThrow();
    const primary = activeTimetable(col);
    const summary = Progress.summary(primary, todayIsoLocal(customNow), 0);
    expect(summary.streak).toBe(12);
  });

  it("builds a valid work variant fixture with appearance overrides", () => {
    const fixed = parseFixedTime("2026-10-14T10:25:00")!;
    const col = buildDemoCollection({
      variant: "work",
      preset: "AMBER",
      mode: "LIGHT",
      blockStyle: "OUTLINED",
      feel: "CALM",
      fixedTime: fixed,
    });
    expect(() => validateCollection(col)).not.toThrow();
    const primary = activeTimetable(col);
    expect(primary.purpose).toBe("WORK");
    expect(primary.appearance.preset).toBe("AMBER");
    expect(primary.appearance.mode).toBe("LIGHT");
    expect(primary.appearance.blockStyle).toBe("OUTLINED");
    expect(primary.appearance.feel).toBe("CALM");
    expect(Progress.summary(primary, "2026-10-14", 0).streak).toBe(12);
  });
});

describe("demoMode store and IndexedDB isolation", () => {
  it("runs strictly in memory without writing to IndexedDB and restores normal mode when ?demo= is removed", async () => {
    // Seed a real user timetable in IndexedDB first
    const initialReal = await readCollection();
    expect(activeTimetable(initialReal).onboarded).toBe(false);
    await updateCollectionAtomic((c) => ({ ...c, profileName: "Real User" }));

    // Enter demo mode via URL query
    window.history.replaceState(
      null,
      "",
      "/?demo=university&theme=violet&mode=dark&fixedTime=2026-10-14T10:25:00",
    );
    await useTempoStore.getState().init();

    const state = useTempoStore.getState();
    expect(state.demoMode).toBe(true);
    expect(state.demoVariant).toBe("university");
    expect(state.selectedDate).toBe("2026-10-14");
    expect(todayIsoLocal()).toBe("2026-10-14");
    expect(currentMinuteLocal()).toBe(625);
    expect(state.collection?.profileName).toBe("Nadia Lin");

    // Mutate, undo, and redo strictly in memory
    await useTempoStore.getState().setProfileName("Demo Edited");
    expect(useTempoStore.getState().collection?.profileName).toBe("Demo Edited");
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().collection?.profileName).toBe("Nadia Lin");
    await useTempoStore.getState().redo();
    expect(useTempoStore.getState().collection?.profileName).toBe("Demo Edited");

    // Direct DB write guards reject / no-op while demo mode is active
    await expect(updateCollectionAtomic((c) => c)).rejects.toThrow(/demo mode/i);
    await setMeta("demo-should-not-write", "x");

    // Remove ?demo= and re-init -> IndexedDB still has the original Real User untouched
    resetTempoStoreForTests();
    window.history.replaceState(null, "", "/");
    await useTempoStore.getState().init();

    const restored = useTempoStore.getState();
    expect(restored.demoMode).toBe(false);
    expect(restored.collection?.profileName).toBe("Real User");
    expect(activeTimetable(restored.collection!).onboarded).toBe(false);

    const db = await getTempoDb();
    expect(await db.get("meta", "demo-should-not-write")).toBeUndefined();
  });
});

describe("demoMode social, groups, chat, and meetup pin fixtures", () => {
  it("provides deterministic friends, groups, encrypted chat threads, and active meetup pins", () => {
    const heroTime = new Date(2026, 9, 14, 10, 25, 0);
    const uni = buildDemoSocialBundle("university", heroTime);
    expect(uni.friends.friends.map((f) => f.displayName)).toEqual(["Samira Patel", "Leo Chen"]);
    expect(uni.groups).toHaveLength(1);
    expect(uni.groups[0].id).toBe(DEMO_GROUP_ID);
    expect(uni.groups[0].name).toBe("Studio Squad");

    const groupMsgs = uni.threads[DEMO_GROUP_ID] ?? [];
    expect(groupMsgs.length).toBeGreaterThanOrEqual(4);
    const activePins = resolveActivePins(groupMsgs, heroTime.getTime());
    expect(activePins.map((p) => p.pin.name)).toEqual(["Main Quad Lawn", "Campus Coffee Lab"]);

    const work = buildDemoSocialBundle("work", heroTime);
    expect(work.groups[0].name).toBe("Product Design Pod");
    const workPins = resolveActivePins(work.threads[DEMO_GROUP_ID] ?? [], heroTime.getTime());
    expect(workPins.map((p) => p.pin.name)).toEqual(["Canal Terrace Walk", "Roastery Espresso Bar"]);
  });
});
