import { describe, expect, it } from "vitest";
import { colourContrast, luminanceArgb, presetColorScheme, SUBJECT_COLOURS, subjectForeground, subjectOutline } from "../../design/theme";

describe("TempoTheme & SubjectColours", () => {
  it("computes all 6 presets in light and dark modes with Oklab OLED-tinted dark surfaces", () => {
    for (const preset of ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const) {
      for (const dark of [false, true]) {
        const scheme = presetColorScheme(preset, dark);
        expect(scheme.primary).toMatch(/^#[0-9a-f]{6}$/);
        expect(scheme.background).toMatch(/^#[0-9a-f]{6}$/);
        expect(scheme.surfaceContainerHigh).toMatch(/^#[0-9a-f]{6}$/);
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
