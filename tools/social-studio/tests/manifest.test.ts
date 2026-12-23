import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  INSTAGRAM_POST_HEIGHT,
  INSTAGRAM_POST_WIDTH,
  INSTAGRAM_REEL_HEIGHT,
  INSTAGRAM_REEL_WIDTH,
  loadManifestFile,
  MIN_SAFE_MARGIN_X,
  MIN_SAFE_MARGIN_Y,
  parseManifestContent,
} from "../src/manifest";
import { STUDIO_ROOT } from "../src/paths";

describe("campaign manifest validation", () => {
  it("loads and validates the bundled release-0.8.2.yaml manifest", () => {
    const manifestPath = path.join(STUDIO_ROOT, "manifests", "release-0.8.2.yaml");
    const manifest = loadManifestFile(manifestPath);

    expect(manifest.id).toBe("release-0-8-2");
    expect(manifest.theme).toBe("FOREST");
    expect(manifest.mode).toBe("DARK");
    expect(manifest.captures.length).toBeGreaterThanOrEqual(4);
    expect(manifest.carousel?.slides.length).toBe(5);
    expect(manifest.reel?.scenes.length).toBe(4);
    expect(INSTAGRAM_POST_WIDTH).toBe(1080);
    expect(INSTAGRAM_POST_HEIGHT).toBe(1350);
    expect(INSTAGRAM_REEL_WIDTH).toBe(1080);
    expect(INSTAGRAM_REEL_HEIGHT).toBe(1920);
  });

  it("parses valid JSON manifests cleanly", () => {
    const json = JSON.stringify({
      id: "spot-check",
      title: "Tempo Feature Spotlight",
      theme: "OCEAN",
      mode: "LIGHT",
      captures: [{ id: "main", source: "web", view: "timetable-day", viewport: "mobile" }],
      carousel: {
        slides: [{ id: "s1", headline: "Calm daily view", captureId: "main" }],
      },
      reel: {
        bpm: 120,
        scenes: [{ id: "r1", headline: "Calm daily view", captureId: "main" }],
      },
    });
    const manifest = parseManifestContent(json, "json");
    expect(manifest.theme).toBe("OCEAN");
    expect(manifest.mode).toBe("LIGHT");
    expect(manifest.carousel?.safeMargins.horizontal).toBeGreaterThanOrEqual(MIN_SAFE_MARGIN_X);
    expect(manifest.carousel?.safeMargins.vertical).toBeGreaterThanOrEqual(MIN_SAFE_MARGIN_Y);
  });

  it("rejects unknown captureId references in carousel slides and reel scenes", () => {
    const badYaml = `
id: broken-ref
title: Broken Ref
captures:
  - id: existing
    source: web
    view: now
carousel:
  slides:
    - id: s1
      headline: Hello
      captureId: missing-cap
`;
    expect(() => parseManifestContent(badYaml, "yaml")).toThrow(/Unknown captureId.*missing-cap/);
  });

  it("rejects safe text margins smaller than Instagram minimum guardrails", () => {
    const badJson = JSON.stringify({
      id: "tight-margins",
      title: "Too Tight",
      carousel: {
        safeMargins: { horizontal: 20, vertical: 40 },
        slides: [{ id: "s1", headline: "Clipped" }],
      },
    });
    expect(() => parseManifestContent(badJson, "json")).toThrow();
  });

  it("rejects duplicate capture IDs", () => {
    const badJson = JSON.stringify({
      id: "dup-caps",
      title: "Duplicate Captures",
      captures: [
        { id: "dup", source: "web", view: "now" },
        { id: "dup", source: "web", view: "groups" },
      ],
    });
    expect(() => parseManifestContent(badJson, "json")).toThrow(/Duplicate capture id/);
  });
});
