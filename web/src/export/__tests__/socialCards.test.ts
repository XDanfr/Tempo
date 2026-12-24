// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ThemePreset } from "../../core/model";
import { STORY_HEIGHT, STORY_WIDTH } from "../canvasCore";
import {
  exportAndShareStoryCanvas,
  renderAchievementStoryCard,
  renderHandleStoryCard,
  renderWeeklyRecapStoryCard,
} from "../socialCards";

function mockCanvas2D() {
  const fillTexts: string[] = [];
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
    roundRect: vi.fn(),
    moveTo: vi.fn(),
    quadraticCurveTo: vi.fn(),
    closePath: vi.fn(),
    arc: vi.fn(),
    fill: vi.fn(),
    stroke: vi.fn(),
    save: vi.fn(),
    restore: vi.fn(),
    translate: vi.fn(),
    scale: vi.fn(),
    measureText: vi.fn((text: string) => ({ width: text.length * 10 })),
  } as unknown as CanvasRenderingContext2D;
  vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue(ctx);
  return { ctx, fillTexts };
}

describe("export/socialCards", () => {
  beforeEach(() => {
    vi.restoreAllMocks();
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("renders a 1080x1920 @handle QR Story card containing only the public handle URL and Tempo footer", () => {
    const { fillTexts } = mockCanvas2D();

    const result = renderHandleStoryCard({
      handle: "nadia",
      preset: "FOREST",
      dark: false,
      eyebrow: "Add me on Tempo",
      ctaLabel: "Scan to find me on Tempo",
    });

    expect(result.width).toBe(STORY_WIDTH);
    expect(result.height).toBe(STORY_HEIGHT);
    expect(result.canvas.width).toBe(1080);
    expect(result.canvas.height).toBe(1920);
    expect(fillTexts).toContain("@nadia");
    expect(fillTexts).toContain("tempo.xdan.cc/@nadia");
    expect(fillTexts).toContain("Tempo");
    expect(fillTexts).toContain("tempo.xdan.cc");
    expect(fillTexts.join(" ")).not.toMatch(/invite|token|room/i);
  });

  it("renders a 1080x1920 Weekly Recap Story card with aggregate stats across all 6 presets", () => {
    const presets: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];
    for (const preset of presets) {
      const { fillTexts } = mockCanvas2D();
      const result = renderWeeklyRecapStoryCard({
        recap: { attended: 14, scheduled: 16, xp: 240, bestDay: "2026-05-06" },
        level: 4,
        totalXp: 820,
        streak: 7,
        bestDayLabel: "Wed, 6 May",
        preset,
        dark: preset === "VIOLET" || preset === "ROSE",
        eyebrow: "Weekly recap",
        title: "Your progress",
        attendanceLabel: "Sessions attended",
        xpLabel: "Weekly XP",
        streakLabel: "Current streak",
        levelLabel: "Level",
        bestDayTitle: "Best day",
        streakValue: "7 days",
        levelValue: "Level 4",
        totalXpLabel: "820 XP total",
      });

      expect(result.width).toBe(1080);
      expect(result.height).toBe(1920);
      expect(fillTexts).toContain("14 / 16");
      expect(fillTexts).toContain("+240 XP");
      expect(fillTexts).toContain("7 days");
      expect(fillTexts).toContain("Level");
      expect(fillTexts).toContain("Level 4");
      expect(fillTexts).toContain("Wed, 6 May");
      expect(fillTexts).toContain("820 XP total");
      expect(fillTexts).toContain("Tempo");
    }
  });

  it("renders a 1080x1920 Achievement Story card with unlocked badge title and detail", () => {
    const { fillTexts } = mockCanvas2D();

    const result = renderAchievementStoryCard({
      title: "First Week Complete",
      detail: "Checked in to every session for 5 days",
      unlockedDateLabel: "Unlocked 8 May",
      badgeColorHex: "#b7f397",
      preset: "AMBER",
      dark: false,
      eyebrow: "Achievement unlocked",
      xpBonusLabel: "+50 XP unlocked",
    });

    expect(result.width).toBe(1080);
    expect(result.height).toBe(1920);
    expect(fillTexts).toContain("First Week Complete");
    expect(fillTexts).toContain("Checked in to every session for 5 days");
    expect(fillTexts).toContain("Tempo");
  });

  it("exports and shares a Story PNG via navigator.share with File when supported", async () => {
    mockCanvas2D();
    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => {
      cb(new Blob(["png"], { type: "image/png" }));
    });
    const shareMock = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "share", { configurable: true, writable: true, value: shareMock });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue(true),
    });

    const outcome = await exportAndShareStoryCanvas(
      () =>
        renderHandleStoryCard({
          handle: "nadia",
          preset: "FOREST",
          dark: false,
          eyebrow: "Add me on Tempo",
          ctaLabel: "Scan to find me on Tempo",
        }),
      "Tempo-@nadia",
      "@nadia",
    );

    expect(outcome).toBe("shared");
    expect(shareMock).toHaveBeenCalledTimes(1);
  });
});
