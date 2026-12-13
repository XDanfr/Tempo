import { describe, expect, it } from "vitest";
import { decodeCollection, decodeTimetable, decodeTransfer, encodeCollection, encodeTransfer } from "../codec";
import { createCollection, createTimetable } from "../model";

describe("Codec & Transfer", () => {
  it("migrates schema v1 onboarding steps and upgrades to schema v3", () => {
    const v1Json = JSON.stringify({
      schemaVersion: 1,
      name: "School",
      onboarded: false,
      onboardingStep: 1,
      subjects: [{ id: "s1", name: "Maths", colour: 0xffb7f397 }],
      sessions: [{ id: "l1", subjectId: "s1", day: 1, time: { start: 540, end: 600 } }],
    });
    const migrated = decodeTimetable(v1Json);
    expect(migrated.schemaVersion).toBe(3);
    expect(migrated.onboardingStep).toBe(2);
  });

  it("round-trips collection and .tempo.json transfer", () => {
    const tt = createTimetable({
      onboarded: true,
      subjects: [{ id: "s1", name: "Music", colour: 0xffd3bcff, icon: "MUSIC", location: "Studio" }],
      sessions: [{ id: "l1", subjectId: "s1", day: 3, time: { start: 660, end: 750 }, location: "", notes: "Bring headphones", cycleWeek: null }],
    });
    const col = createCollection({ timetables: [{ id: "local", timetable: tt, updatedAt: 1234 }], profileName: "Dan" });
    const decodedCol = decodeCollection(encodeCollection(col));
    expect(decodedCol.profileName).toBe("Dan");
    expect(decodedCol.timetables[0].timetable.sessions[0].notes).toBe("Bring headphones");

    const decodedTransfer = decodeTransfer(encodeTransfer(tt));
    expect(decodedTransfer.subjects[0].icon).toBe("MUSIC");
  });

  it("rejects deeply nested JSON (>32) and oversized files (>2 MiB)", () => {
    const deep = "{".repeat(33) + "}".repeat(33);
    expect(() => decodeTransfer(deep)).toThrow(/nested too deeply/i);

    const huge = "a".repeat(2 * 1024 * 1024 + 10);
    expect(() => decodeTransfer(huge)).toThrow(/smaller than 2 MB/i);
  });
});
