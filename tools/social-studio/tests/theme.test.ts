import { describe, expect, it } from "vitest";
import { presetColorScheme as webPresetColorScheme, SUBJECT_COLOURS as WEB_SUBJECT_COLOURS } from "../../../web/src/design/theme";
import {
  CALM_SHAPES,
  EXPRESSIVE_SHAPES,
  loadOutfitFontDataUri,
  resolveStudioTheme,
  TEMPO_PRESETS,
} from "../src/theme";

describe("Tempo design token mapping", () => {
  it("supports all six Tempo color presets in both dark and light modes with exact hex parity", () => {
    expect(TEMPO_PRESETS).toEqual(["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"]);

    for (const preset of TEMPO_PRESETS) {
      for (const mode of ["DARK", "LIGHT"] as const) {
        const dark = mode === "DARK";
        const studio = resolveStudioTheme(preset, mode, "EXPRESSIVE");
        const direct = webPresetColorScheme(preset, dark);

        expect(studio.roles).toEqual(direct);
        expect(studio.roles.primary).toMatch(/^#[0-9a-f]{6}$/i);
        expect(studio.roles.background).toMatch(/^#[0-9a-f]{6}$/i);
        expect(studio.shapes).toEqual(EXPRESSIVE_SHAPES);
      }
    }
  });

  it("exposes Material 3 Calm shapes when feel is CALM and all 12 subject colours", () => {
    const calm = resolveStudioTheme("VIOLET", "LIGHT", "CALM");
    expect(calm.shapes).toEqual(CALM_SHAPES);
    expect(calm.subjectPalette).toHaveLength(WEB_SUBJECT_COLOURS.length);
    expect(calm.subjectPalette).toHaveLength(12);
    for (const swatch of calm.subjectPalette) {
      expect(swatch.hex).toMatch(/^#[0-9a-f]{6}$/i);
      expect(swatch.foreground).toMatch(/^#[0-9a-f]{6}$/i);
    }
  });

  it("loads the bundled Outfit variable woff2 font directly from web/public/fonts", () => {
    const dataUri = loadOutfitFontDataUri();
    expect(dataUri.startsWith("data:font/woff2;base64,")).toBe(true);
    expect(dataUri.length).toBeGreaterThan(10_000);
  });
});
