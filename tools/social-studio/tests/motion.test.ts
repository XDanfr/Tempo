import { describe, expect, it } from "vitest";
import {
  getExpressiveShapePath,
  interpolateExpressiveShapePath,
} from "../src/expressiveShapes";
import { parseManifestContent } from "../src/manifest";
import {
  colorRolesToCssVars,
  computeContinuousStageState,
  lerpColorRoles,
  lerpHexColor,
  resolveMotionTokens,
} from "../src/motionTokens";
import { resolveStudioTheme } from "../src/themeTokens";

describe("M3E motion tokens, Oklab transitions, and SVG shape morphing", () => {
  it("resolves distinct Expressive and Calm spring configs with non-overshooting effects", () => {
    const expressive = resolveMotionTokens("EXPRESSIVE");
    const calm = resolveMotionTokens("CALM");

    expect(expressive.fastSpatial.stiffness).toBeGreaterThan(expressive.spatial.stiffness);
    expect(expressive.spatial.stiffness).toBeGreaterThan(expressive.slowSpatial.stiffness);
    expect(expressive.effects.overshootClamping).toBe(true);
    expect(calm.spatial.overshootClamping).toBe(true);
    expect(calm.spatial.damping).toBeGreaterThan(expressive.spatial.damping);
  });

  it("interpolates hex colors and full TempoColorRoles smoothly in Oklab space", () => {
    const forestDark = resolveStudioTheme("FOREST", "DARK", "EXPRESSIVE");
    const oceanDark = resolveStudioTheme("OCEAN", "DARK", "EXPRESSIVE");

    expect(lerpHexColor("#b7f397", "#a2dfff", 0)).toBe("#b7f397");
    expect(lerpHexColor("#b7f397", "#a2dfff", 1)).toBe("#a2dfff");
    const mid = lerpHexColor("#b7f397", "#a2dfff", 0.5);
    expect(mid).toMatch(/^#[0-9a-f]{6}$/);
    expect(mid).not.toBe("#b7f397");
    expect(mid).not.toBe("#a2dfff");

    const midRoles = lerpColorRoles(forestDark.roles, oceanDark.roles, 0.5);
    expect(midRoles.primary).toMatch(/^#[0-9a-f]{6}$/);
    expect(midRoles.surface).toMatch(/^#[0-9a-f]{6}$/);
    expect(midRoles.primary).not.toBe(forestDark.roles.primary);
    expect(midRoles.primary).not.toBe(oceanDark.roles.primary);

    const cssVars = colorRolesToCssVars(midRoles);
    expect(cssVars["--md-sys-color-primary"]).toBe(midRoles.primary);
    expect(cssVars["--md-sys-color-surface-container-high"]).toBe(midRoles.surfaceContainerHigh);
  });

  it("morphs M3E SVG background shape contours smoothly across all shape kinds", () => {
    const from = getExpressiveShapePath("cookie-8");
    const to = getExpressiveShapePath("clover");
    const mid = interpolateExpressiveShapePath("cookie-8", "clover", 0.5);

    expect(interpolateExpressiveShapePath("cookie-8", "clover", 0)).toBe(from);
    expect(interpolateExpressiveShapePath("cookie-8", "clover", 1)).toBe(to);
    expect(mid.startsWith("M")).toBe(true);
    expect(mid.endsWith("Z")).toBe(true);
    expect(mid).not.toBe(from);
    expect(mid).not.toBe(to);

    const pillMid = interpolateExpressiveShapePath("soft-pill", "sunny", 0.5);
    expect(pillMid.startsWith("M")).toBe(true);
    expect(pillMid.endsWith("Z")).toBe(true);
  });

  it("computes overlapping continuous-stage transition windows across scene boundaries", () => {
    const scenes = [
      { startFrame: 0, durationInFrames: 96 },
      { startFrame: 96, durationInFrames: 64 },
      { startFrame: 160, durationInFrames: 80 },
    ];

    const midScene0 = computeContinuousStageState(40, scenes, 14);
    expect(midScene0).toEqual({ activeIndex: 0, fromIndex: 0, toIndex: 0, blend: 0 });

    const onBoundary = computeContinuousStageState(96, scenes, 14);
    expect(onBoundary.fromIndex).toBe(0);
    expect(onBoundary.toIndex).toBe(1);
    expect(onBoundary.blend).toBeCloseTo(0.5, 4);

    const midScene1 = computeContinuousStageState(130, scenes, 14);
    expect(midScene1).toEqual({ activeIndex: 1, fromIndex: 1, toIndex: 1, blend: 0 });
  });

  it("validates declarative reel scene morph options with backwards-compatible default", () => {
    const manifest = parseManifestContent(
      JSON.stringify({
        id: "morph-test",
        title: "Morph Test",
        reel: {
          scenes: [
            { id: "s1", headline: "Live check-ins", morph: "now-checkin" },
            { id: "s2", headline: "Encrypted pins", morph: "meetup-rsvp" },
            { id: "s3", headline: "Plain scene" },
          ],
        },
      }),
      "json",
    );

    expect(manifest.reel?.scenes[0].morph).toBe("now-checkin");
    expect(manifest.reel?.scenes[1].morph).toBe("meetup-rsvp");
    expect(manifest.reel?.scenes[2].morph).toBe("none");
  });

  it("validates native liveView, secondaryLiveView, and hideCheckInButton options for Android framing", () => {
    const manifest = parseManifestContent(
      JSON.stringify({
        id: "native-live-test",
        title: "Native Live Test",
        reel: {
          scenes: [
            {
              id: "android-now",
              headline: "Android Now screen",
              liveView: "now",
              deviceFrame: "android",
              hideCheckInButton: true,
              morph: "now-checkin",
            },
            {
              id: "web-split",
              kind: "split",
              headline: "Desktop & mobile",
              liveView: "timetable-week",
              secondaryLiveView: "timetable-day",
              deviceFrame: "desktop",
            },
          ],
        },
      }),
      "json",
    );

    expect(manifest.reel?.scenes[0].liveView).toBe("now");
    expect(manifest.reel?.scenes[0].hideCheckInButton).toBe(true);
    expect(manifest.reel?.scenes[1].liveView).toBe("timetable-week");
    expect(manifest.reel?.scenes[1].secondaryLiveView).toBe("timetable-day");
  });
});
