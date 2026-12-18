import { describe, expect, it } from "vitest";
import { colourContrast, luminanceArgb, presetColorScheme, SUBJECT_COLOURS, subjectForeground, subjectOutline } from "../../design/theme";

function hexToArgb(hex: string): number {
  return Number.parseInt("ff" + hex.slice(1), 16) >>> 0;
}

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
    const bgArgb = Number.parseInt("ff" + forestDark.background.slice(1), 16);
    expect(luminanceArgb(bgArgb)).toBeLessThan(0.015);
    const pcArgb = Number.parseInt("ff" + forestDark.primaryContainer.slice(1), 16);
    expect(luminanceArgb(pcArgb)).toBeLessThan(0.04);
  });

  it("ensures 4.5:1 foreground contrast and 3:1 outline contrast across all 12 subject swatches", () => {
    const darkSurface = 0xff11160f;
    const lightSurface = 0xfff8faf6;
    for (const swatch of SUBJECT_COLOURS) {
      const fg = subjectForeground(swatch.argb);
      const fgArgb = Number.parseInt("ff" + fg.slice(1), 16);
      expect(colourContrast(fgArgb, swatch.argb)).toBeGreaterThanOrEqual(4.5);

      for (const surface of [darkSurface, lightSurface]) {
        const outline = subjectOutline(swatch.argb, surface);
        const outArgb = Number.parseInt("ff" + outline.slice(1), 16);
        expect(colourContrast(outArgb, surface)).toBeGreaterThanOrEqual(3.0);
      }
    }
  });

  it("ensures >= 4.5:1 WCAG AA contrast for onPrimaryContainer on primaryContainer across all 7 presets", () => {
    const presets = ["FOREST", "MATERIAL_YOU", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const;
    for (const preset of presets) {
      for (const dark of [false, true]) {
        const scheme = presetColorScheme(preset, dark);
        const fgArgb = Number.parseInt("ff" + scheme.onPrimaryContainer.slice(1), 16);
        const bgArgb = Number.parseInt("ff" + scheme.primaryContainer.slice(1), 16);
        expect(
          colourContrast(fgArgb, bgArgb),
          `${preset} (${dark ? "dark" : "light"}) onPrimaryContainer on primaryContainer`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }
  });
});
