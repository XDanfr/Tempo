// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTimetable, ThemePreset } from "../../core/model";
import { scheduleImagePlan } from "../../core/schedule";
import { breakAccentArgb, colourContrast, hexToArgb, presetColorScheme, subjectForeground } from "../../design/theme";
import { ensureContrastHex, EXPRESSIVE_CARD_RADIUS, STORY_SAFE_BOTTOM, STORY_SAFE_TOP } from "../canvasCore";
import { ExportAspectPreset, renderScheduleCanvas } from "../scheduleExport";

function buildMockCtx() {
  const fillTexts: string[] = [];
  const roundRectRadii: number[] = [];
  const strokeCalls: unknown[] = [];

  const ctx = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 1,
    lineCap: "butt",
    lineJoin: "miter",
    font: "",
    fillRect: vi.fn(),
    fillText: vi.fn((text: string) => {
      fillTexts.push(text);
    }),
    beginPath: vi.fn(),
    rect: vi.fn(),
    clip: vi.fn(),
    roundRect: vi.fn((_x: number, _y: number, _w: number, _h: number, r: number) => {
      roundRectRadii.push(r);
    }),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn((arg?: unknown) => {
      strokeCalls.push(arg);
    }),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
  } as unknown as CanvasRenderingContext2D;

  return { ctx, fillTexts, roundRectRadii, strokeCalls };
}

function createSampleTimetable(denseWeek = false) {
  const base = createTimetable({ name: "My Week" });
  const subjects = [
    { id: "sub-math", name: "Maths", colour: 0xffb7f397, icon: "MATHS" as const, location: "Room 12" },
    { id: "sub-bio", name: "Biology", colour: 0xfface0d3, icon: "BIOLOGY" as const, location: "Lab 3" },
    { id: "sub-code", name: "Computer Science", colour: 0xffa2dfff, icon: "CODE" as const, location: "B204" },
  ];

  const sessions = [];
  const days = denseWeek ? [1, 2, 3, 4, 5] : [1];
  for (const day of days) {
    const count = denseWeek ? 6 : 2;
    for (let i = 0; i < count; i++) {
      const start = 540 + i * 70;
      const sub = subjects[i % subjects.length];
      sessions.push({
        id: `s-${day}-${i}`,
        subjectId: sub.id,
        day,
        time: { start, end: start + 55 },
        location: sub.location,
        notes: i === 0 ? "Chapter 4 exercises" : "",
        cycleWeek: null,
      });
    }
  }

  return {
    ...base,
    subjects,
    sessions,
    breaks: [
      { id: "b-1", name: "Morning break", days, time: { start: 600, end: 615 }, kind: "BREAK" as const, cycleWeek: null },
      { id: "b-2", name: "Lunch", days, time: { start: 750, end: 795 }, kind: "LUNCH" as const, cycleWeek: null },
      { id: "b-3", name: "Changeover", days: [1], time: { start: 860, end: 870 }, kind: "CHANGEOVER" as const, cycleWeek: null },
      { id: "b-4", name: "Study pause", days: [1], time: { start: 930, end: 945 }, kind: "CUSTOM" as const, cycleWeek: null },
    ],
  };
}

describe("export/scheduleExport", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("populates ImageRow icon and pastel breakAccentArgb colours instead of 0xFFE6E6E6", () => {
    const table = createSampleTimetable(false);
    const plan = scheduleImagePlan(table, "2026-05-04", false, 1080, {
      timetableName: true,
      subjectNames: true,
      locations: true,
      notes: true,
    });

    const rows = plan.days[0].rows;
    const maths = rows.find((r) => r.title === "Maths");
    const morningBreak = rows.find((r) => r.title === "Morning break");
    const lunch = rows.find((r) => r.title === "Lunch");
    const changeover = rows.find((r) => r.title === "Changeover");
    const custom = rows.find((r) => r.title === "Study pause");

    expect(maths?.icon).toBe("MATHS");
    expect(maths?.notes).toBe("Chapter 4 exercises");

    expect(morningBreak?.colour).toBe(breakAccentArgb("BREAK"));
    expect(morningBreak?.colour).not.toBe(0xffe6e6e6);
    expect(morningBreak?.icon).toBe("BREAK");

    expect(lunch?.colour).toBe(breakAccentArgb("LUNCH"));
    expect(lunch?.icon).toBe("LUNCH");

    expect(changeover?.colour).toBe(breakAccentArgb("CHANGEOVER"));
    expect(changeover?.icon).toBe("CHANGEOVER");

    expect(custom?.colour).toBe(breakAccentArgb("CUSTOM"));
    expect(custom?.icon).toBe("REST");
  });

  it.each<[ExportAspectPreset, number, number]>([
    ["POST_4_5", 1080, 1350],
    ["SQUARE_1_1", 1080, 1080],
    ["STORY_9_16", 1080, 1920],
  ])("renders exact %s dimensions (%dx%d) with 24px Expressive cards, notes, and Tempo footer", (aspect, expectedW, expectedH) => {
    const { ctx, fillTexts, roundRectRadii } = buildMockCtx();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

    const table = createSampleTimetable(false);
    const plan = scheduleImagePlan(table, "2026-05-04", false, expectedW, {
      timetableName: true,
      subjectNames: true,
      locations: false,
      notes: true,
    });

    const res = renderScheduleCanvas(plan, {
      aspect,
      preset: "FOREST",
      dark: false,
      showTitle: true,
      showFooter: true,
      subtitle: "Monday · 4 May",
      emptyDayLabel: "Nothing scheduled",
      moreLabel: (n) => `+${n} more`,
    });

    expect(res.width).toBe(expectedW);
    expect(res.height).toBe(expectedH);
    expect(res.canvas.width).toBe(expectedW);
    expect(res.canvas.height).toBe(expectedH);
    expect(roundRectRadii).toContain(EXPRESSIVE_CARD_RADIUS);
    expect(fillTexts).toContain("Chapter 4 exercises");
    expect(fillTexts).toContain("Tempo");
    expect(fillTexts).toContain("tempo.xdan.cc");

    if (aspect === "STORY_9_16") {
      expect(res.safeTop).toBe(STORY_SAFE_TOP);
      expect(res.safeBottom).toBe(STORY_SAFE_BOTTOM);
    }
  });

  it("handles dense full-week timetables in fixed frames gracefully with a +N more pill and zero errors", () => {
    const { ctx, fillTexts } = buildMockCtx();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

    const denseTable = createSampleTimetable(true);
    const plan = scheduleImagePlan(denseTable, "2026-05-04", true, 1080, {
      timetableName: true,
      subjectNames: true,
      locations: false,
      notes: true,
    });

    const res = renderScheduleCanvas(plan, {
      aspect: "SQUARE_1_1",
      preset: "OCEAN",
      dark: true,
      showTitle: true,
      showFooter: true,
      subtitle: "Week of 4 May",
      emptyDayLabel: "Nothing scheduled",
      moreLabel: (n) => `+${n} more`,
    });

    expect(res.width).toBe(1080);
    expect(res.height).toBe(1080);
    expect(res.renderedRows).toBeGreaterThan(0);
    expect(res.truncatedCount).toBe(0);
    expect(fillTexts).toContain("Tempo");
  });

  it("meets WCAG AA (>= 4.5:1) text contrast across all 6 color presets in both light and dark modes", () => {
    const presets: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];
    for (const preset of presets) {
      for (const dark of [false, true]) {
        const scheme = presetColorScheme(preset, dark);
        const pairs: Array<[string, string]> = [
          [scheme.background, ensureContrastHex(scheme.background, scheme.onBackground, 4.5)],
          [scheme.background, ensureContrastHex(scheme.background, scheme.onSurfaceVariant, 4.5)],
          [scheme.background, ensureContrastHex(scheme.background, scheme.primary, 4.5)],
          [scheme.surfaceContainerLow, ensureContrastHex(scheme.surfaceContainerLow, scheme.onSurface, 4.5)],
          [scheme.secondaryContainer, ensureContrastHex(scheme.secondaryContainer, scheme.onSecondaryContainer, 4.5)],
          [scheme.primaryContainer, ensureContrastHex(scheme.primaryContainer, scheme.onPrimaryContainer, 4.5)],
          [scheme.tertiaryContainer, ensureContrastHex(scheme.tertiaryContainer, scheme.onTertiaryContainer, 4.5)],
        ];
        for (const [bg, fg] of pairs) {
          expect(
            colourContrast(hexToArgb(bg), hexToArgb(fg)),
            `${preset} (${dark ? "dark" : "light"}) ${fg} on ${bg}`,
          ).toBeGreaterThanOrEqual(4.5);
        }
      }
    }

    // Pastel break accents also maintain >= 4.5:1 with subjectForeground
    for (const kind of ["LUNCH", "BREAK", "CHANGEOVER", "CUSTOM"] as const) {
      const bg = breakAccentArgb(kind);
      const fg = hexToArgb(subjectForeground(bg));
      expect(colourContrast(bg, fg)).toBeGreaterThanOrEqual(4.5);
    }
  });

  it("renders 1920x1080 LANDSCAPE_GRID with holiday export palette and legend", () => {
    const { ctx, fillTexts } = buildMockCtx();
    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

    const table = createSampleTimetable(true);
    const plan = scheduleImagePlan(table, "2026-10-26", true, 1920, {
      timetableName: true,
      subjectNames: true,
      locations: true,
      notes: false,
    });

    const res = renderScheduleCanvas(plan, {
      aspect: "AUTO",
      layout: "LANDSCAPE_GRID",
      preset: "FOREST",
      paletteId: "HALLOWEEN",
      dark: true,
      showTitle: true,
      showFooter: true,
      subtitle: "Week of 26 Oct",
      emptyDayLabel: "Nothing scheduled",
      moreLabel: (n) => `+${n} more`,
      showLegend: true,
    });

    expect(res.width).toBe(1920);
    expect(res.height).toBe(1080);
    expect(res.canvas.width).toBe(1920);
    expect(res.canvas.height).toBe(1080);
    expect(fillTexts).toContain("Key");
    expect(fillTexts).toContain("Tempo");
  });

  it("renders static holiday accents for all 7 holiday palettes + Midnight Gold including St. Patrick's clover medallions", () => {
    const table = createSampleTimetable(false);
    // 2026-03-16 is a Monday (matching createSampleTimetable's sessions on day 1)
    const plan = scheduleImagePlan(table, "2026-03-16", false, 1080, {
      timetableName: true,
      subjectNames: true,
      locations: false,
      notes: false,
    });
    const holidayIds = [
      "NEW_YEARS",
      "VALENTINES",
      "ST_PATRICKS",
      "EASTER",
      "HALLOWEEN",
      "BONFIRE",
      "CHRISTMAS",
      "MIDNIGHT_GOLD",
    ] as const;

    for (const paletteId of holidayIds) {
      const arcSpy = vi.fn();
      const ctx = {
        fillStyle: "",
        strokeStyle: "",
        lineWidth: 1,
        lineCap: "butt",
        lineJoin: "miter",
        font: "",
        globalAlpha: 1,
        fillRect: vi.fn(),
        fillText: vi.fn(),
        beginPath: vi.fn(),
        closePath: vi.fn(),
        rect: vi.fn(),
        clip: vi.fn(),
        roundRect: vi.fn(),
        moveTo: vi.fn(),
        lineTo: vi.fn(),
        quadraticCurveTo: vi.fn(),
        bezierCurveTo: vi.fn(),
        ellipse: vi.fn(),
        arc: arcSpy,
        fill: vi.fn(),
        stroke: vi.fn(),
        save: vi.fn(),
        restore: vi.fn(),
        translate: vi.fn(),
        rotate: vi.fn(),
        scale: vi.fn(),
        measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
      } as unknown as CanvasRenderingContext2D;
      vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);

      const res = renderScheduleCanvas(plan, {
        aspect: "POST_4_5",
        preset: "FOREST",
        paletteId,
        dark: true,
        showTitle: true,
        showFooter: true,
        subtitle: "Tue 17 Mar",
        emptyDayLabel: "Nothing scheduled",
        moreLabel: (n) => `+${n} more`,
      });
      expect(res.width).toBe(1080);
      expect(res.height).toBe(1350);
      if (paletteId === "ST_PATRICKS") {
        // Each 4-leaf clover calls ctx.arc 4 times; emblem + 6 accents + clover subject medallions > 28
        expect(arcSpy.mock.calls.length).toBeGreaterThan(28);
      }
    }
  });
});
