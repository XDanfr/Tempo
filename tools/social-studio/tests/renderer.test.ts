import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";
import { buildSlideHtml } from "../src/carouselRenderer";
import {
  buildExpressiveBackgroundShapes,
  getExpressiveShapePath,
} from "../src/expressiveShapes";
import { parseManifestContent } from "../src/manifest";
import {
  formatModeLabel,
  formatPresetLabel,
  resolveStudioTheme,
  TEMPO_PRESETS,
} from "../src/themeTokens";

// 1x1 transparent PNG for fast deterministic HTML renderer tests
const TINY_PNG = Buffer.from(
  "iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==",
  "base64",
);

describe("M3 Expressive renderer, sentence-case labels, and floating layers", () => {
  it("formats all theme presets and modes in natural sentence/display case without ALL-CAPS", () => {
    for (const preset of TEMPO_PRESETS) {
      const label = formatPresetLabel(preset);
      expect(label).not.toBe(preset);
      expect(label[0]).toBe(label[0].toUpperCase());
      expect(label.slice(1)).toBe(label.slice(1).toLowerCase());
    }
    expect(formatPresetLabel("FOREST")).toBe("Forest");
    expect(formatPresetLabel("OCEAN")).toBe("Ocean");
    expect(formatModeLabel("DARK")).toBe("Dark");
    expect(formatModeLabel("LIGHT")).toBe("Light");
  });

  it("generates Material 3 Expressive SVG background shapes with valid paths", () => {
    const theme = resolveStudioTheme("FOREST", "DARK", "EXPRESSIVE");
    const shapes45 = buildExpressiveBackgroundShapes(0, "4:5", theme);
    const shapes916 = buildExpressiveBackgroundShapes(1, "9:16", theme);

    expect(shapes45.length).toBeGreaterThanOrEqual(3);
    expect(shapes916.length).toBeGreaterThanOrEqual(3);
    for (const s of [...shapes45, ...shapes916]) {
      const d = getExpressiveShapePath(s.kind);
      expect(d.startsWith("M")).toBe(true);
      expect(d.endsWith("Z")).toBe(true);
      expect(s.opacity).toBeGreaterThan(0);
      expect(s.opacity).toBeLessThanOrEqual(0.75);
    }
  });

  it("renders 4:5 slide HTML with zero uppercase transform, M3 SVG shapes, unclipped phone frame, and floating layers", () => {
    const tmpDir = fs.mkdtempSync(path.join(os.tmpdir(), "tempo-slide-html-test-"));
    try {
      const screenPng = path.join(tmpDir, "screen.png");
      const cutoutPng = path.join(tmpDir, "cutout.png");
      fs.writeFileSync(screenPng, TINY_PNG);
      fs.writeFileSync(cutoutPng, TINY_PNG);

      const manifest = parseManifestContent(
        JSON.stringify({
          id: "visual-test",
          title: "Visual Test",
          version: "0.8.2",
          theme: "FOREST",
          mode: "DARK",
          captures: [
            { id: "screen", source: "web", view: "now", viewport: "mobile" },
            {
              id: "cutout",
              source: "web",
              view: "now",
              viewport: "mobile",
              selector: ".tempo-bento-hero-row .tempo-bento-card",
            },
          ],
          carousel: {
            slides: [
              {
                id: "hero",
                template: "hero",
                eyebrow: "Release 0.8.2",
                headline: "Your week, in rhythm.",
                captureId: "screen",
                deviceFrame: "phone",
                layers: [
                  {
                    captureId: "cutout",
                    position: "center-right",
                    width: 360,
                    label: "Live now card",
                  },
                ],
              },
            ],
          },
        }),
        "json",
      );

      const html = buildSlideHtml({
        manifest,
        slide: manifest.carousel!.slides[0],
        slideIndex: 0,
        totalSlides: 1,
        primaryCapturePath: screenPng,
        layerCapturePaths: { cutout: cutoutPng },
        fontDataUri: "data:font/woff2;base64,",
      });

      // Zero ALL-CAPS CSS transform
      expect(html).not.toMatch(/text-transform\s*:\s*uppercase/i);
      // Fallback preset label uses sentence/display case ("Forest", never "FOREST")
      expect(html).toContain("Forest");
      expect(html).not.toContain(">FOREST<");
      // M3 Expressive background shapes present
      expect(html).toContain("m3-bg-layer");
      expect(html).toContain("m3-bg-shape");
      // Sleek modern unclipped phone frame
      expect(html).toContain("phone-camera");
      expect(html).toContain("object-fit: contain");
      expect(html).not.toContain("phone-notch");
      // Floating component cutout rendered with sentence-case chip label
      expect(html).toContain("floating-layer is-card");
      expect(html).toContain("Live now card");
    } finally {
      fs.rmSync(tmpDir, { recursive: true, force: true });
    }
  });
});
