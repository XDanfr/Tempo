import { describe, expect, it } from "vitest";
import { defaultAppearance } from "../model";
import {
  applyTempoTheme,
  colourContrast,
  hexToArgb,
  luminanceArgb,
  presetColorScheme,
  SUBJECT_COLOURS,
  subjectForeground,
  subjectOutline,
  themeSurfaceArgb,
} from "../../design/theme";

function compositeOver(fgArgb: number, alpha: number, bgArgb: number): number {
  const fr = (fgArgb >>> 16) & 0xff;
  const fg = (fgArgb >>> 8) & 0xff;
  const fb = fgArgb & 0xff;
  const br = (bgArgb >>> 16) & 0xff;
  const bg = (bgArgb >>> 8) & 0xff;
  const bb = bgArgb & 0xff;
  const r = Math.round(fr * alpha + br * (1 - alpha));
  const g = Math.round(fg * alpha + bg * (1 - alpha));
  const b = Math.round(fb * alpha + bb * (1 - alpha));
  return ((0xff << 24) | (r << 16) | (g << 8) | b) >>> 0;
}

describe("TempoTheme & SubjectColours", () => {
  it("computes all 6 presets in light and dark modes with Oklab OLED-tinted dark surfaces", () => {
    for (const preset of ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const) {
      for (const dark of [false, true]) {
        const scheme = presetColorScheme(preset, dark);
        expect(scheme.primary).toMatch(/^#[0-9a-f]{6}$/);
        expect(scheme.background).toMatch(/^#[0-9a-f]{6}$/);
        expect(scheme.surfaceContainerHigh).toMatch(/^#[0-9a-f]{6}$/);

        const primary = hexToArgb(scheme.primary);
        const primaryContainer = hexToArgb(scheme.primaryContainer);
        const onPrimaryContainer = hexToArgb(scheme.onPrimaryContainer);
        const surface = hexToArgb(scheme.surface);
        const onPrimaryContainer85 = compositeOver(onPrimaryContainer, 0.85, primaryContainer);

        expect(colourContrast(primaryContainer, primary)).toBeGreaterThanOrEqual(4.5);
        expect(colourContrast(primaryContainer, onPrimaryContainer)).toBeGreaterThanOrEqual(4.5);
        expect(colourContrast(primaryContainer, onPrimaryContainer85)).toBeGreaterThanOrEqual(4.5);
        expect(colourContrast(primaryContainer, primary)).toBeGreaterThanOrEqual(3.0);
        expect(colourContrast(surface, primary)).toBeGreaterThanOrEqual(3.0);
      }
    }

    const forestDark = presetColorScheme("FOREST", true);
    const bgArgb = hexToArgb(forestDark.background);
    expect(luminanceArgb(bgArgb)).toBeLessThan(0.015);
    const pcArgb = hexToArgb(forestDark.primaryContainer);
    expect(luminanceArgb(pcArgb)).toBeLessThan(0.04);
  });

  it("ensures 4.5:1 foreground contrast and 3:1 outline contrast across all 12 subject swatches and all 6 presets in light and dark modes", () => {
    const presets = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const;
    for (const swatch of SUBJECT_COLOURS) {
      const fg = subjectForeground(swatch.argb);
      const fgArgb = hexToArgb(fg);
      expect(colourContrast(fgArgb, swatch.argb)).toBeGreaterThanOrEqual(4.5);

      for (const preset of presets) {
        for (const dark of [false, true]) {
          const surfaceArgb = themeSurfaceArgb(preset, dark);
          const outline = subjectOutline(swatch.argb, surfaceArgb);
          const outArgb = hexToArgb(outline);
          expect(
            colourContrast(outArgb, surfaceArgb),
            `${swatch.name} on ${preset} (${dark ? "dark" : "light"})`,
          ).toBeGreaterThanOrEqual(3.0);
        }
      }
    }
  });

  it("ensures >= 4.5:1 WCAG AA contrast for onPrimaryContainer on primaryContainer across all 7 presets", () => {
    const presets = ["FOREST", "MATERIAL_YOU", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const;
    for (const preset of presets) {
      for (const dark of [false, true]) {
        const scheme = presetColorScheme(preset, dark);
        const fgArgb = hexToArgb(scheme.onPrimaryContainer);
        const bgArgb = hexToArgb(scheme.primaryContainer);
        expect(
          colourContrast(fgArgb, bgArgb),
          `${preset} (${dark ? "dark" : "light"}) onPrimaryContainer on primaryContainer`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });

  it("binds Material 3 brand and plain typeface tokens to --tempo-font on root and M3eTheme host", () => {
    const host = document.createElement("div");
    applyTempoTheme({ ...defaultAppearance(), preset: "VIOLET", mode: "DARK" }, true, host);
    expect(document.documentElement.style.getPropertyValue("--md-ref-typeface-brand")).toBe("var(--tempo-font)");
    expect(document.documentElement.style.getPropertyValue("--md-ref-typeface-plain")).toBe("var(--tempo-font)");
    expect(host.style.getPropertyValue("--md-ref-typeface-brand")).toBe("var(--tempo-font)");
    expect(host.style.getPropertyValue("--md-ref-typeface-plain")).toBe("var(--tempo-font)");
  });

  it("updates all media-scoped theme-color meta tags on manual Light/Dark overrides and restores media on SYSTEM", () => {
    const lightMeta = document.createElement("meta");
    lightMeta.setAttribute("name", "theme-color");
    lightMeta.setAttribute("media", "(prefers-color-scheme: light)");
    lightMeta.setAttribute("content", "#f7fbf5");

    const darkMeta = document.createElement("meta");
    darkMeta.setAttribute("name", "theme-color");
    darkMeta.setAttribute("media", "(prefers-color-scheme: dark)");
    darkMeta.setAttribute("content", "#0b0f0a");

    document.head.append(lightMeta, darkMeta);
    try {
      // Manual LIGHT override while system is dark: clears media and sets both tags to light background
      const lightScheme = applyTempoTheme({ ...defaultAppearance(), preset: "FOREST", mode: "LIGHT" }, true, null);
      expect(lightMeta.getAttribute("media")).toBeNull();
      expect(darkMeta.getAttribute("media")).toBeNull();
      expect(lightMeta.getAttribute("content")).toBe(lightScheme.background);
      expect(darkMeta.getAttribute("content")).toBe(lightScheme.background);
      expect(lightScheme.background).toBe("#f7fbf5");

      // Manual DARK override while system is light: clears media and sets both tags to dark background
      const darkScheme = applyTempoTheme({ ...defaultAppearance(), preset: "VIOLET", mode: "DARK" }, false, null);
      expect(lightMeta.getAttribute("media")).toBeNull();
      expect(darkMeta.getAttribute("media")).toBeNull();
      expect(lightMeta.getAttribute("content")).toBe(darkScheme.background);
      expect(darkMeta.getAttribute("content")).toBe(darkScheme.background);

      // Returning to SYSTEM restores media attributes with the active preset's light and dark backgrounds
      applyTempoTheme({ ...defaultAppearance(), preset: "VIOLET", mode: "SYSTEM" }, true, null);
      expect(lightMeta.getAttribute("media")).toBe("(prefers-color-scheme: light)");
      expect(darkMeta.getAttribute("media")).toBe("(prefers-color-scheme: dark)");
      expect(lightMeta.getAttribute("content")).toBe(presetColorScheme("VIOLET", false).background);
      expect(darkMeta.getAttribute("content")).toBe(presetColorScheme("VIOLET", true).background);
    } finally {
      lightMeta.remove();
      darkMeta.remove();
    }
  });
});
