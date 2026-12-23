import { describe, expect, it } from "vitest";
import {
  barToFrame,
  beatImpulse,
  beatToFrame,
  framesPerBeat,
  getBeatPosition,
} from "../motion/beatGrid";
import { composeSpringConfig, tempoSpringConfig } from "../motion/expressiveSpring";
import { interpolateColorSchemes } from "../motion/ThemeMorph";
import { presetColorScheme, shapeTokens } from "../design/tokens";
import {
  CarouselDeckPropsSchema,
  FeatureSpotlightPropsSchema,
  ReleaseReelPropsSchema,
} from "../schemas/campaign";
import { parseRenderArgs, resolveMusicChoice } from "../../scripts/render-campaign";
import releaseCampaign from "../../campaigns/v0.8.2-release.json";
import spotlightCampaign from "../../campaigns/feature-chat-pins.json";
import carouselCampaign from "../../campaigns/carousel-v0.8.2.json";

describe("beatGrid", () => {
  it("computes exact frame intervals at 30fps and 60fps", () => {
    expect(framesPerBeat(120, 30)).toBe(15);
    expect(framesPerBeat(120, 60)).toBe(30);
    expect(beatToFrame(4, 120, 30)).toBe(60);
    expect(barToFrame(2, 120, 30)).toBe(120);
  });

  it("tracks bar and beat position accurately", () => {
    const pos = getBeatPosition(75, { bpm: 120, fps: 30, beatsPerBar: 4 });
    expect(pos.beatIndex).toBe(5);
    expect(pos.barIndex).toBe(1);
    expect(pos.beatInBar).toBe(1);
    expect(pos.isDownbeat).toBe(false);

    const downbeat = getBeatPosition(60, { bpm: 120, fps: 30, beatsPerBar: 4 });
    expect(downbeat.barIndex).toBe(1);
    expect(downbeat.beatInBar).toBe(0);
    expect(downbeat.isDownbeat).toBe(true);
  });

  it("emits bounded rhythmic spring impulses without audio", () => {
    const atBeatStart = beatImpulse(0, { bpm: 96, fps: 30 });
    const shortlyAfter = beatImpulse(2, { bpm: 96, fps: 30 });
    expect(atBeatStart).toBeGreaterThanOrEqual(0);
    expect(shortlyAfter).toBeGreaterThan(0);
    expect(shortlyAfter).toBeLessThanOrEqual(1);
  });
});

describe("expressiveSpring", () => {
  it("matches TempoMotion.kt damping ratios and stiffness tokens", () => {
    const fast = tempoSpringConfig("fastSpatial", "EXPRESSIVE");
    expect(fast.stiffness).toBe(800);
    expect(fast.overshootClamping).toBe(false);

    const effects = tempoSpringConfig("effects", "EXPRESSIVE");
    expect(effects.stiffness).toBe(1600);
    expect(effects.damping).toBe(80);
    expect(effects.overshootClamping).toBe(true);

    const custom = composeSpringConfig(0.8, 380);
    expect(custom.stiffness).toBe(380);
    expect(custom.damping).toBeCloseTo(2 * 0.8 * Math.sqrt(380), 2);
  });
});

describe("ThemeMorph & design tokens", () => {
  it("interpolates Oklab color roles smoothly between FOREST and OCEAN", () => {
    const forest = presetColorScheme("FOREST", true);
    const ocean = presetColorScheme("OCEAN", true);
    const mid = interpolateColorSchemes(forest, ocean, 0.5);

    expect(interpolateColorSchemes(forest, ocean, 0)).toEqual(forest);
    expect(interpolateColorSchemes(forest, ocean, 1)).toEqual(ocean);
    expect(mid.primary).not.toBe(forest.primary);
    expect(mid.primary).not.toBe(ocean.primary);
    expect(mid.primary).toMatch(/^#[0-9a-f]{6}$/);
  });

  it("matches web/src/design/theme.ts expressive and calm shape scales", () => {
    expect(shapeTokens("EXPRESSIVE").md).toBe(24);
    expect(shapeTokens("EXPRESSIVE").xl).toBe(32);
    expect(shapeTokens("CALM").md).toBe(16);
    expect(shapeTokens("CALM").xl).toBe(24);
  });
});

describe("campaign JSON schemas", () => {
  it("validates default release, spotlight, and carousel campaign configs", () => {
    expect(ReleaseReelPropsSchema.parse(releaseCampaign).version).toBe("v0.8.2");
    expect(FeatureSpotlightPropsSchema.parse(spotlightCampaign).preset).toBe("FOREST");
    expect(CarouselDeckPropsSchema.parse(carouselCampaign).slides.length).toBeGreaterThanOrEqual(4);
  });
});

describe("render CLI music prompt & flags", () => {
  it("defaults to silent beat-paced motion when user declines music", async () => {
    const opts = parseRenderArgs([]);
    const choice = await resolveMusicChoice(opts, {
      ask: async () => "n",
    });
    expect(choice.enabled).toBe(false);
    expect(choice.src).toBe("");
  });

  it("accepts interactive music path and BPM when user opts in", async () => {
    const answers = ["y", "audio/chill-loop.mp3", "104"];
    let idx = 0;
    const opts = parseRenderArgs([]);
    const choice = await resolveMusicChoice(opts, {
      ask: async () => answers[idx++] ?? "",
    });
    expect(choice.enabled).toBe(true);
    expect(choice.src).toBe("audio/chill-loop.mp3");
    expect(choice.bpm).toBe(104);
  });

  it("respects --no-music and --fps 60 flags without prompting", async () => {
    const opts = parseRenderArgs(["--non-interactive", "--no-music", "--fps", "60"]);
    expect(opts.fps).toBe(60);
    const choice = await resolveMusicChoice(opts);
    expect(choice.enabled).toBe(false);
  });
});
