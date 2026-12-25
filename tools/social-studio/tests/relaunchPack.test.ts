import fs from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { computeBeatGrid } from "../src/beatGrid";
import { generateCaptionMarkdown, lintCaptionText } from "../src/caption";
import { buildSlideHtml } from "../src/carouselRenderer";
import { loadManifestFile } from "../src/manifest";
import { REPO_ROOT, STUDIO_ROOT } from "../src/paths";

const RELAUNCH_DIR = path.join(STUDIO_ROOT, "manifests", "v08-relaunch");
const CAMPAIGN_PLAN_PATH = path.join(REPO_ROOT, "docs", "social", "v08-relaunch", "campaign-plan.md");

const RELAUNCH_MANIFESTS = [
  "post-1-cross-platform-reel.yaml",
  "post-2-whats-new-v08-carousel.yaml",
  "post-3-glance-widget-reel.yaml",
  "post-4-uni-free-time-carousel.yaml",
] as const;

describe("v0.8 Instagram relaunch pack", () => {
  it("validates all 4 relaunch manifests, static assets, and cross-platform caption linting", () => {
    for (const fileName of RELAUNCH_MANIFESTS) {
      const fullPath = path.join(RELAUNCH_DIR, fileName);
      expect(fs.existsSync(fullPath), `Missing manifest: ${fileName}`).toBe(true);

      const manifest = loadManifestFile(fullPath);

      // Verify every static capture file exists in the repository
      for (const cap of manifest.captures) {
        if (cap.source === "static") {
          const assetPath = path.resolve(REPO_ROOT, cap.filePath);
          expect(fs.existsSync(assetPath), `Missing static asset ${cap.filePath} in ${fileName}`).toBe(true);
        }
      }

      // Verify generated caption passes cross-platform & canonical fixture lint
      const captionMd = generateCaptionMarkdown(manifest);
      const lint = lintCaptionText(captionMd);
      expect(lint.ok, `Caption lint issues in ${fileName}: ${JSON.stringify(lint.issues)}`).toBe(true);
    }
  });

  it("matches exact Reel beat durations (~18s for Post 1, ~15s for Post 3) and hides Check in on Android frames", () => {
    const post1 = loadManifestFile(path.join(RELAUNCH_DIR, "post-1-cross-platform-reel.yaml"));
    expect(post1.reel?.enabled).toBe(true);
    const grid1 = computeBeatGrid(
      post1.reel!.scenes,
      post1.reel!.bpm,
      post1.reel!.fps,
      post1.reel!.beatsPerScene,
    );
    expect(grid1.totalDurationSeconds).toBeCloseTo(18.0, 1);
    const androidScene = post1.reel!.scenes.find((s) => s.deviceFrame === "android");
    expect(androidScene?.hideCheckInButton).toBe(true);

    const post3 = loadManifestFile(path.join(RELAUNCH_DIR, "post-3-glance-widget-reel.yaml"));
    expect(post3.reel?.enabled).toBe(true);
    const grid3 = computeBeatGrid(
      post3.reel!.scenes,
      post3.reel!.bpm,
      post3.reel!.fps,
      post3.reel!.beatsPerScene,
    );
    expect(grid3.totalDurationSeconds).toBeCloseTo(15.0, 1);

    // Post 3 must use the up-to-date Glance Widget 2.0 All done showcase rather than outdated widgets-all-done.jpg
    expect(
      post3.captures.some((cap) => cap.source === "static" && cap.filePath.includes("widgets-all-done.jpg")),
    ).toBe(false);
    const allDoneScene = post3.reel!.scenes.find((s) => s.id === "widget-all-done-outro");
    expect(allDoneScene?.widgetShowcase).toBe("all-done");
  });

  it("renders Post 2 (6 slides) and Post 4 (5 slides, including 6-theme showcase) with zero ALL-CAPS", () => {
    const post2 = loadManifestFile(path.join(RELAUNCH_DIR, "post-2-whats-new-v08-carousel.yaml"));
    expect(post2.carousel?.slides.length).toBe(6);

    const post4 = loadManifestFile(path.join(RELAUNCH_DIR, "post-4-uni-free-time-carousel.yaml"));
    expect(post4.carousel?.slides.length).toBe(5);

    const themesSlide = post4.carousel!.slides.find((s) => s.template === "themes");
    expect(themesSlide).toBeDefined();
    const html = buildSlideHtml({
      manifest: post4,
      slide: themesSlide!,
      slideIndex: 3,
      totalSlides: 5,
      fontDataUri: "data:font/woff2;base64,",
    });
    expect(html).not.toMatch(/text-transform\s*:\s*uppercase/i);
    for (const themeName of ["Forest", "Ocean", "Amber", "Red", "Violet", "Rose"]) {
      expect(html).toContain(themeName);
    }
  });

  it("includes campaign-plan.md with bio update, @defo.nott.poppy reply, music checklist, and zero stale Maya references", () => {
    expect(fs.existsSync(CAMPAIGN_PLAN_PATH)).toBe(true);
    const plan = fs.readFileSync(CAMPAIGN_PLAN_PATH, "utf-8");
    expect(plan).toContain("@axis.eco");
    expect(plan).toContain("@defo.nott.poppy");
    expect(plan).toContain("https://www.instagram.com/reel/DeVmtL0I6t7/");
    expect(plan).toContain("@xdan.wav");
    expect(plan).toContain("tempo.xdan.cc");
    expect(plan).not.toMatch(/\bMaya\b/);
    expect(plan).not.toContain("widgets-all-done.jpg");
  });

  it("rejects outdated Android-only phrasing and stale Maya fixture names in lintCaptionText", () => {
    const badAndroidOnly = lintCaptionText("Tempo is an Android-only timetable app.");
    expect(badAndroidOnly.ok).toBe(false);
    expect(badAndroidOnly.issues.some((i) => i.rule === "no-android-only")).toBe(true);

    const badFixture = lintCaptionText("Check out Maya's timetable.");
    expect(badFixture.ok).toBe(false);
    expect(badFixture.issues.some((i) => i.rule === "no-stale-fixture-name")).toBe(true);
  });
});
