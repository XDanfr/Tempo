import { useEffect } from "react";
import { continueRender, delayRender, staticFile } from "remotion";
import {
  argbToHex,
  breakAccentArgb,
  colourContrast,
  hexToArgb,
  lerpArgb,
  luminanceArgb,
  presetColorScheme,
  SUBJECT_COLOURS,
  subjectForeground,
  subjectOutline,
  type SubjectColour,
  type TempoColorRoles,
} from "../../../../web/src/design/theme";
import type { ExpressiveFeel, ThemePreset } from "../../../../web/src/core/model";

export {
  argbToHex,
  breakAccentArgb,
  colourContrast,
  hexToArgb,
  lerpArgb,
  luminanceArgb,
  presetColorScheme,
  SUBJECT_COLOURS,
  subjectForeground,
  subjectOutline,
  type ExpressiveFeel,
  type SubjectColour,
  type TempoColorRoles,
  type ThemePreset,
};

export const THEME_PRESETS: readonly ThemePreset[] = [
  "FOREST",
  "OCEAN",
  "AMBER",
  "RED",
  "VIOLET",
  "ROSE",
] as const;

export interface TempoShapeTokens {
  xs: number;
  sm: number;
  md: number;
  lg: number;
  xl: number;
  pill: number;
}

/** Mirrors web/src/design/theme.ts:L306-L318 and TempoTheme.kt:L30-L40. */
export function shapeTokens(feel: ExpressiveFeel = "EXPRESSIVE"): TempoShapeTokens {
  return feel === "EXPRESSIVE"
    ? { xs: 12, sm: 16, md: 24, lg: 28, xl: 32, pill: 999 }
    : { xs: 8, sm: 12, md: 16, lg: 20, xl: 24, pill: 999 };
}

export const TEMPO_FONT_FAMILY = "'Outfit', system-ui, -apple-system, sans-serif";

const FONT_STYLE_ID = "tempo-outfit-font-face";

/**
 * Registers the Outfit variable font from web/public/fonts/outfit-variable.woff2
 * (synced into public/fonts/outfit-variable.woff2) and blocks Remotion frame
 * capture until document.fonts is ready.
 */
export function useTempoFont(): void {
  useEffect(() => {
    if (typeof document === "undefined") return;

    if (!document.getElementById(FONT_STYLE_ID)) {
      const style = document.createElement("style");
      style.id = FONT_STYLE_ID;
      style.textContent = `
        @font-face {
          font-family: 'Outfit';
          src: url('${staticFile("fonts/outfit-variable.woff2")}') format('woff2');
          font-weight: 100 900;
          font-style: normal;
          font-display: block;
        }
      `;
      document.head.appendChild(style);
    }

    const handle = delayRender("Loading Outfit variable font");
    const fontLoad =
      typeof document.fonts?.load === "function"
        ? Promise.all([
            document.fonts.load("400 48px Outfit"),
            document.fonts.load("600 48px Outfit"),
            document.fonts.load("700 48px Outfit"),
            document.fonts.load("800 48px Outfit"),
          ]).then(() => document.fonts.ready)
        : Promise.resolve();

    fontLoad
      .catch(() => undefined)
      .finally(() => {
        continueRender(handle);
      });
  }, []);
}
