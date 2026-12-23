import type { ExpressiveFeel, ThemePreset } from "../../../web/src/core/model";
import {
  argbToHex,
  presetColorScheme,
  SUBJECT_COLOURS,
  subjectForeground,
  type TempoColorRoles,
} from "../../../web/src/design/theme";

export const TEMPO_PRESETS = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"] as const;
export type StudioThemePreset = (typeof TEMPO_PRESETS)[number];
export type StudioThemeMode = "DARK" | "LIGHT";

const PRESET_DISPLAY_LABELS: Record<StudioThemePreset, string> = {
  FOREST: "Forest",
  OCEAN: "Ocean",
  AMBER: "Amber",
  RED: "Red",
  VIOLET: "Violet",
  ROSE: "Rose",
};

const MODE_DISPLAY_LABELS: Record<StudioThemeMode, string> = {
  DARK: "Dark",
  LIGHT: "Light",
};

/**
 * Formats an internal theme preset enum into natural sentence/display case
 * (e.g. "FOREST" -> "Forest") so ALL-CAPS enum values never leak into rendered assets.
 */
export function formatPresetLabel(preset: StudioThemePreset): string {
  return PRESET_DISPLAY_LABELS[preset];
}

export function formatModeLabel(mode: StudioThemeMode): string {
  return MODE_DISPLAY_LABELS[mode];
}

export interface ShapeTokens {
  xs: string;
  sm: string;
  md: string;
  lg: string;
  xl: string;
  pill: string;
}

/**
 * Material 3 Expressive and Calm shape tokens matching web/src/design/theme.ts:L306-L309.
 */
export const EXPRESSIVE_SHAPES: ShapeTokens = {
  xs: "12px",
  sm: "16px",
  md: "24px",
  lg: "28px",
  xl: "32px",
  pill: "9999px",
};

export const CALM_SHAPES: ShapeTokens = {
  xs: "8px",
  sm: "12px",
  md: "16px",
  lg: "20px",
  xl: "24px",
  pill: "9999px",
};

export interface SubjectSwatch {
  name: string;
  hex: string;
  foreground: string;
}

export interface StudioTheme {
  preset: StudioThemePreset;
  mode: StudioThemeMode;
  dark: boolean;
  feel: ExpressiveFeel;
  roles: TempoColorRoles;
  shapes: ShapeTokens;
  meetupTeal: string;
  breakAmber: string;
  subjectPalette: SubjectSwatch[];
}

export function resolveStudioTheme(
  preset: StudioThemePreset = "FOREST",
  mode: StudioThemeMode = "DARK",
  feel: ExpressiveFeel = "EXPRESSIVE",
): StudioTheme {
  const dark = mode === "DARK";
  const roles = presetColorScheme(preset as ThemePreset, dark);
  const shapes = feel === "EXPRESSIVE" ? EXPRESSIVE_SHAPES : CALM_SHAPES;
  const subjectPalette: SubjectSwatch[] = SUBJECT_COLOURS.map((entry) => ({
    name: entry.name,
    hex: argbToHex(entry.argb),
    foreground: subjectForeground(entry.argb),
  }));

  return {
    preset,
    mode,
    dark,
    feel,
    roles,
    shapes,
    meetupTeal: dark ? "#7DD3DB" : "#006874",
    breakAmber: dark ? "#F5C77E" : "#825500",
    subjectPalette,
  };
}

export function buildOutfitFontFaceCss(fontSourceUrl: string): string {
  return `@font-face {
  font-family: "Outfit";
  src: url("${fontSourceUrl}") format("woff2");
  font-weight: 100 900;
  font-style: normal;
  font-display: block;
}`;
}

export { argbToHex, presetColorScheme, SUBJECT_COLOURS, subjectForeground };
export type { ExpressiveFeel, TempoColorRoles, ThemePreset };
