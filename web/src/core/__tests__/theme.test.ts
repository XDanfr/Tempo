import { describe, expect, it } from "vitest";
import { defaultAppearance, normalizeSeasonalTheme, SELECTABLE_SEASONAL_THEMES, setFixedNow } from "../model";
import {
  activeCalendarSeason,
  applyTempoTheme,
  buildProfileThemeVars,
  colourContrast,
  exportPaletteScheme,
  hexToArgb,
  luminanceArgb,
  presetColorScheme,
  seasonalColorScheme,
  seasonalSeedArgb,
  seedColorScheme,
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

  it("generates contrast-safe schemes from arbitrary custom seeds and respects Plus gating", () => {
    const testSeeds = [0xff000000, 0xffffffff, 0xff6750a4, 0xff0055cc, 0xffff2244, 0xff123456];
    for (const seed of testSeeds) {
      for (const dark of [false, true]) {
        const scheme = seedColorScheme(seed, dark);
        expect(scheme.primary).toMatch(/^#[0-9a-f]{6}$/);
        expect(
          colourContrast(hexToArgb(scheme.onPrimaryContainer), hexToArgb(scheme.primaryContainer)),
          `seed ${seed.toString(16)} (${dark ? "dark" : "light"}) onPrimaryContainer`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          colourContrast(hexToArgb(scheme.primary), hexToArgb(scheme.surface)),
          `seed ${seed.toString(16)} (${dark ? "dark" : "light"}) primary on surface`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          colourContrast(hexToArgb(scheme.onPrimary), hexToArgb(scheme.primary)),
          `seed ${seed.toString(16)} (${dark ? "dark" : "light"}) onPrimary on primary`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    const appearance = { ...defaultAppearance(), preset: "OCEAN" as const, mode: "DARK" as const, customThemeSeed: 0xffff66aa };
    const fallbackScheme = applyTempoTheme(appearance, true, null, false);
    expect(fallbackScheme).toEqual(presetColorScheme("OCEAN", true));
    // Ensure customThemeSeed is preserved on the appearance object even when gated off.
    expect(appearance.customThemeSeed).toBe(0xffff66aa);

    const customScheme = applyTempoTheme(appearance, true, null, true);
    expect(customScheme).toEqual(seedColorScheme(0xffff66aa, true));
    expect(customScheme.primary).not.toBe(fallbackScheme.primary);

    // dynamicColour takes precedence over customThemeSeed even when Plus is enabled.
    const dynamicScheme = applyTempoTheme({ ...appearance, dynamicColour: true }, true, null, true);
    expect(dynamicScheme).toEqual(presetColorScheme("MATERIAL_YOU", true));
  });

  it("maps all 7 holiday seasonalTheme seeds, palettes, normalizes legacy names, sets data-tempo-season, and enforces WCAG contrast", () => {
    expect(SELECTABLE_SEASONAL_THEMES).toEqual([
      "AUTO",
      "NEW_YEARS",
      "VALENTINES",
      "ST_PATRICKS",
      "EASTER",
      "HALLOWEEN",
      "BONFIRE",
      "CHRISTMAS",
    ]);
    expect(normalizeSeasonalTheme("WINTER")).toBe("CHRISTMAS");
    expect(normalizeSeasonalTheme("BLOSSOM")).toBe("EASTER");
    expect(normalizeSeasonalTheme("SOLSTICE")).toBe("AUTO");
    expect(normalizeSeasonalTheme("NEW_YEARS")).toBe("NEW_YEARS");
    expect(normalizeSeasonalTheme("VALENTINES")).toBe("VALENTINES");
    expect(normalizeSeasonalTheme("BONFIRE")).toBe("BONFIRE");
    expect(normalizeSeasonalTheme("HALLOWEEN")).toBe("HALLOWEEN");
    expect(normalizeSeasonalTheme(undefined)).toBe("AUTO");

    expect(seasonalSeedArgb("AUTO")).toBeNull();
    expect(seasonalSeedArgb("NEW_YEARS")).toBe(0xffe8c97a);
    expect(seasonalSeedArgb("VALENTINES")).toBe(0xffd81b60);
    expect(seasonalSeedArgb("ST_PATRICKS")).toBe(0xff1ec96b);
    expect(seasonalSeedArgb("EASTER")).toBe(0xffc9a7ff);
    expect(seasonalSeedArgb("BLOSSOM")).toBe(0xffc9a7ff);
    expect(seasonalSeedArgb("HALLOWEEN")).toBe(0xffff6d1a);
    expect(seasonalSeedArgb("BONFIRE")).toBe(0xffff6b2b);
    expect(seasonalSeedArgb("CHRISTMAS")).toBe(0xff7bcbff);
    expect(seasonalSeedArgb("WINTER")).toBe(0xff7bcbff);
    expect(seasonalSeedArgb("SOLSTICE")).toBeNull();

    // Number fallback
    expect(activeCalendarSeason(1)).toBe("NEW_YEARS");
    expect(activeCalendarSeason(2)).toBe("VALENTINES");
    expect(activeCalendarSeason(4)).toBe("EASTER");
    expect(activeCalendarSeason(10)).toBe("HALLOWEEN");
    expect(activeCalendarSeason(11)).toBe("BONFIRE");
    expect(activeCalendarSeason(12)).toBe("CHRISTMAS");
    expect(activeCalendarSeason(6)).toBeNull();

    // Exact date windows for all 7 holidays
    expect(activeCalendarSeason(new Date(2026, 0, 1))).toBe("NEW_YEARS");
    expect(activeCalendarSeason(new Date(2026, 0, 7))).toBe("NEW_YEARS");
    expect(activeCalendarSeason(new Date(2026, 0, 8))).toBeNull();
    expect(activeCalendarSeason(new Date(2026, 1, 9))).toBeNull();
    expect(activeCalendarSeason(new Date(2026, 1, 10))).toBe("VALENTINES");
    expect(activeCalendarSeason(new Date(2026, 1, 16))).toBe("VALENTINES");
    expect(activeCalendarSeason(new Date(2026, 1, 17))).toBeNull();
    expect(activeCalendarSeason(new Date(2026, 2, 14))).toBe("ST_PATRICKS");
    expect(activeCalendarSeason(new Date(2026, 2, 17))).toBe("ST_PATRICKS");
    expect(activeCalendarSeason(new Date(2026, 2, 18))).toBe("ST_PATRICKS");
    expect(activeCalendarSeason(new Date(2026, 2, 19))).toBe("EASTER");
    expect(activeCalendarSeason(new Date(2026, 3, 25))).toBe("EASTER");
    expect(activeCalendarSeason(new Date(2026, 3, 26))).toBeNull();
    expect(activeCalendarSeason(new Date(2026, 9, 1))).toBe("HALLOWEEN");
    expect(activeCalendarSeason(new Date(2026, 9, 31))).toBe("HALLOWEEN");
    expect(activeCalendarSeason(new Date(2026, 10, 1))).toBe("BONFIRE");
    expect(activeCalendarSeason(new Date(2026, 10, 7))).toBe("BONFIRE");
    expect(activeCalendarSeason(new Date(2026, 10, 8))).toBeNull();
    expect(activeCalendarSeason(new Date(2026, 11, 1))).toBe("CHRISTMAS");
    expect(activeCalendarSeason(new Date(2026, 11, 31))).toBe("CHRISTMAS");

    // Verify signature dark palettes & contrast across all 7 holidays
    const newYearsDark = seasonalColorScheme("NEW_YEARS", true)!;
    expect(newYearsDark.background).toBe("#0B0B0F");
    expect(newYearsDark.primary).toBe("#E8C97A");
    expect(newYearsDark.tertiary).toBe("#D6DCE8");

    const valentinesDark = seasonalColorScheme("VALENTINES", true)!;
    expect(valentinesDark.background).toBe("#2A0914");
    expect(valentinesDark.primary).toBe("#FF9EB5");
    expect(valentinesDark.tertiary).toBe("#FFD6E0");

    const bonfireDark = seasonalColorScheme("BONFIRE", true)!;
    expect(bonfireDark.background).toBe("#0C1324");
    expect(bonfireDark.primary).toBe("#FFD166");
    expect(bonfireDark.tertiary).toBe("#FF6B2B");

    const halloweenDark = seasonalColorScheme("HALLOWEEN", true)!;
    expect(halloweenDark.background).toBe("#1b0e07");
    expect(halloweenDark.surface).toBe("#1b0e07");

    for (const season of ["NEW_YEARS", "VALENTINES", "ST_PATRICKS", "EASTER", "HALLOWEEN", "BONFIRE", "CHRISTMAS"] as const) {
      for (const dark of [false, true]) {
        const s = seasonalColorScheme(season, dark)!;
        expect(
          colourContrast(hexToArgb(s.primary), hexToArgb(s.surface)),
          `${season} (${dark ? "dark" : "light"}) primary on surface`,
        ).toBeGreaterThanOrEqual(4.5);
        expect(
          colourContrast(hexToArgb(s.onPrimaryContainer), hexToArgb(s.primaryContainer)),
          `${season} (${dark ? "dark" : "light"}) onPrimaryContainer on primaryContainer`,
        ).toBeGreaterThanOrEqual(4.5);
      }
    }

    // Export holiday palettes including Midnight Gold are contrast-safe
    for (const id of ["HALLOWEEN", "CHRISTMAS", "ST_PATRICKS", "EASTER", "MIDNIGHT_GOLD"] as const) {
      for (const dark of [false, true]) {
        const s = exportPaletteScheme(id, dark);
        expect(colourContrast(hexToArgb(s.primary), hexToArgb(s.surface))).toBeGreaterThanOrEqual(4.5);
        expect(colourContrast(hexToArgb(s.onPrimaryContainer), hexToArgb(s.primaryContainer))).toBeGreaterThanOrEqual(4.5);
      }
    }

    try {
      // October AUTO with seasonalEnabled applies Halloween orange & data-tempo-season="halloween"
      setFixedNow(new Date(2026, 9, 15));
      const base = { ...defaultAppearance(), preset: "FOREST" as const, mode: "DARK" as const };
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(seasonalColorScheme("HALLOWEEN", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("halloween");
      // Disabled seasonalTouches falls back to preset and removes data-tempo-season
      expect(applyTempoTheme(base, true, null, false, false)).toEqual(presetColorScheme("FOREST", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBeNull();

      // December AUTO applies Christmas blue
      setFixedNow(new Date(2026, 11, 20));
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(seasonalColorScheme("CHRISTMAS", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("christmas");

      // St. Patrick's window AUTO applies emerald clover green
      setFixedNow(new Date(2026, 2, 17));
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(seasonalColorScheme("ST_PATRICKS", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("st-patricks");

      // Easter window AUTO applies pastel lavender
      setFixedNow(new Date(2026, 3, 5));
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(seasonalColorScheme("EASTER", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("easter");

      // Bonfire Night window AUTO applies sparkler gold & midnight navy
      setFixedNow(new Date(2026, 10, 5));
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(seasonalColorScheme("BONFIRE", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("bonfire");

      // Off-season AUTO uses preset, while Plus manual season works year-round EVEN when seasonalEnabled is false!
      setFixedNow(new Date(2026, 6, 10));
      expect(applyTempoTheme(base, true, null, false, true)).toEqual(presetColorScheme("FOREST", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBeNull();
      const legacyBlossom = { ...base, seasonalTheme: "BLOSSOM" as const };
      expect(applyTempoTheme(legacyBlossom, true, null, false, true)).toEqual(presetColorScheme("FOREST", true));
      expect(applyTempoTheme(legacyBlossom, true, null, true, false)).toEqual(seasonalColorScheme("EASTER", true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBe("easter");

      // customThemeSeed takes precedence over seasonal theme when Plus is active
      const withCustom = { ...legacyBlossom, customThemeSeed: 0xff6750a4 };
      expect(applyTempoTheme(withCustom, true, null, true, true)).toEqual(seedColorScheme(0xff6750a4, true));
      expect(document.documentElement.getAttribute("data-tempo-season")).toBeNull();
    } finally {
      setFixedNow(null);
    }

    // buildProfileThemeVars is gated to Plus and returns scoped --md-sys-color-* variables
    const profilePresetApp = { ...defaultAppearance(), profileThemePreset: "ROSE" as const };
    expect(buildProfileThemeVars(profilePresetApp, false, true)).toBeNull();
    const roseVars = buildProfileThemeVars(profilePresetApp, true, true);
    expect(roseVars?.["--md-sys-color-primary"]).toBe(presetColorScheme("ROSE", true).primary);

    const profileSeedApp = { ...defaultAppearance(), profileThemeSeed: 0xff22aa77, profileThemePreset: "ROSE" as const };
    const seedVars = buildProfileThemeVars(profileSeedApp, true, false);
    expect(seedVars?.["--md-sys-color-primary"]).toBe(seedColorScheme(0xff22aa77, false).primary);
    expect(buildProfileThemeVars(defaultAppearance(), true, true)).toBeNull();
  });
});
