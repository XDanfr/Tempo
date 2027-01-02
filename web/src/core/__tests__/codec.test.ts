import { describe, expect, it } from "vitest";
import { decodeCollection, decodeTimetable, decodeTransfer, encodeCollection, encodeTransfer } from "../codec";
import { createCollection, createTimetable, defaultAppearance } from "../model";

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

  it("handles optional customThemeSeed with full backward compatibility and validation", () => {
    const legacy = JSON.stringify({
      schemaVersion: 3,
      name: "Legacy",
      onboarded: true,
      appearance: {
        preset: "FOREST",
        mode: "DARK",
        dynamicColour: false,
        showIcons: true,
        blockStyle: "FILLED",
        breakStyle: null,
        showLocations: true,
        feel: "EXPRESSIVE",
      },
    });
    expect(decodeTimetable(legacy).appearance.customThemeSeed).toBeNull();

    const withUnsigned = createTimetable({
      onboarded: true,
      appearance: { ...defaultAppearance(), customThemeSeed: 0xff6750a4 },
    });
    expect(decodeTransfer(encodeTransfer(withUnsigned)).appearance.customThemeSeed).toBe(0xff6750a4);

    const withSigned = JSON.stringify({
      schemaVersion: 3,
      name: "Android signed",
      onboarded: true,
      appearance: { ...defaultAppearance(), customThemeSeed: -999999 },
    });
    expect(decodeTimetable(withSigned).appearance.customThemeSeed).toBe(-999999);

    const badFloat = JSON.stringify({
      schemaVersion: 3,
      name: "Bad",
      appearance: { ...defaultAppearance(), customThemeSeed: 12.34 },
    });
    expect(() => decodeTimetable(badFloat)).toThrow();

    const badRange = JSON.stringify({
      schemaVersion: 3,
      name: "Bad",
      appearance: { ...defaultAppearance(), customThemeSeed: 0x1_0000_0000 },
    });
    expect(() => decodeTimetable(badRange)).toThrow();
  });

  it("handles seasonalTheme, profileThemePreset, profileThemeSeed, and profileAvatarShape with validation", () => {
    const legacy = JSON.stringify({
      schemaVersion: 3,
      name: "Legacy",
      onboarded: true,
      appearance: {
        preset: "FOREST",
        mode: "DARK",
        dynamicColour: false,
        showIcons: true,
        blockStyle: "FILLED",
        breakStyle: null,
        showLocations: true,
        feel: "EXPRESSIVE",
      },
    });
    const decodedLegacy = decodeTimetable(legacy).appearance;
    expect(decodedLegacy.seasonalTheme).toBe("AUTO");
    expect(decodedLegacy.profileThemePreset).toBeNull();
    expect(decodedLegacy.profileThemeSeed).toBeNull();
    expect(decodedLegacy.profileAvatarShape).toBeNull();

    const rich = createTimetable({
      onboarded: true,
      appearance: {
        ...defaultAppearance(),
        seasonalTheme: "HALLOWEEN",
        profileThemePreset: "ROSE",
        profileThemeSeed: 0xff22aa77,
        profileAvatarShape: "CLOVER_4",
      },
    });
    const rt = decodeTransfer(encodeTransfer(rich)).appearance;
    expect(rt.seasonalTheme).toBe("HALLOWEEN");
    expect(rt.profileThemePreset).toBe("ROSE");
    expect(rt.profileThemeSeed).toBe(0xff22aa77);
    expect(rt.profileAvatarShape).toBe("CLOVER_4");

    expect(() =>
      decodeTimetable(
        JSON.stringify({
          schemaVersion: 3,
          name: "Bad season",
          appearance: { ...defaultAppearance(), seasonalTheme: "SPOOKY" },
        }),
      ),
    ).toThrow();

    expect(() =>
      decodeTimetable(
        JSON.stringify({
          schemaVersion: 3,
          name: "Bad shape",
          appearance: { ...defaultAppearance(), profileAvatarShape: "TRIANGLE" },
        }),
      ),
    ).toThrow();

    expect(() =>
      decodeTimetable(
        JSON.stringify({
          schemaVersion: 3,
          name: "Bad profile preset",
          appearance: { ...defaultAppearance(), profileThemePreset: "NEON" },
        }),
      ),
    ).toThrow();

    expect(() =>
      decodeTimetable(
        JSON.stringify({
          schemaVersion: 3,
          name: "Bad profile seed",
          appearance: { ...defaultAppearance(), profileThemeSeed: 0x1_0000_0000 },
        }),
      ),
    ).toThrow();
  });

  it("round-trips and validates optional assignments array", () => {
    const tt = createTimetable({
      onboarded: true,
      subjects: [{ id: "s1", name: "History", colour: 0xffffd59b, icon: "HISTORY", location: "B12" }],
      assignments: [
        {
          id: "a1",
          title: "Essay draft",
          subjectId: "s1",
          dueDate: "2026-10-20",
          dueMinute: 540,
          notes: "1200 words",
          completed: false,
        },
      ],
    });
    const decoded = decodeTransfer(encodeTransfer(tt));
    expect(decoded.assignments).toHaveLength(1);
    expect(decoded.assignments?.[0].title).toBe("Essay draft");
    expect(decoded.assignments?.[0].dueMinute).toBe(540);

    // Invalid subject reference rejected
    expect(() =>
      decodeTimetable(
        JSON.stringify({
          schemaVersion: 3,
          name: "Bad assignment",
          assignments: [
            {
              id: "a1",
              title: "Ghost homework",
              subjectId: "missing",
              dueDate: "2026-10-20",
              dueMinute: null,
              notes: "",
              completed: false,
            },
          ],
        }),
      ),
    ).toThrow(/Unknown assignment subject/i);
  });
});
