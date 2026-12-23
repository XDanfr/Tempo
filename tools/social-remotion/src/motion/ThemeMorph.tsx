import {
  argbToHex,
  hexToArgb,
  lerpArgb,
  presetColorScheme,
  type TempoColorRoles,
  type ThemePreset,
} from "../design/tokens";
import { expressiveSpring } from "./expressiveSpring";

const COLOR_ROLE_KEYS: ReadonlyArray<keyof TempoColorRoles> = [
  "primary",
  "onPrimary",
  "primaryContainer",
  "onPrimaryContainer",
  "secondary",
  "onSecondary",
  "secondaryContainer",
  "onSecondaryContainer",
  "tertiary",
  "onTertiary",
  "tertiaryContainer",
  "onTertiaryContainer",
  "error",
  "onError",
  "errorContainer",
  "onErrorContainer",
  "inversePrimary",
  "surfaceTint",
  "background",
  "onBackground",
  "surface",
  "onSurface",
  "surfaceVariant",
  "onSurfaceVariant",
  "outline",
  "outlineVariant",
  "inverseSurface",
  "inverseOnSurface",
  "surfaceBright",
  "surfaceDim",
  "surfaceContainerLowest",
  "surfaceContainerLow",
  "surfaceContainer",
  "surfaceContainerHigh",
  "surfaceContainerHighest",
  "primaryFixed",
  "primaryFixedDim",
  "onPrimaryFixed",
  "onPrimaryFixedVariant",
  "secondaryFixed",
  "secondaryFixedDim",
  "onSecondaryFixed",
  "onSecondaryFixedVariant",
  "tertiaryFixed",
  "tertiaryFixedDim",
  "onTertiaryFixed",
  "onTertiaryFixedVariant",
  "scrim",
  "shadow",
];

/**
 * Perceptually interpolates every Material 3 color role between two schemes
 * in Oklab space using lerpArgb from web/src/design/theme.ts.
 */
export function interpolateColorSchemes(
  from: TempoColorRoles,
  to: TempoColorRoles,
  t: number,
): TempoColorRoles {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return from;
  if (clamped >= 1) return to;

  const result = { ...from };
  for (const key of COLOR_ROLE_KEYS) {
    result[key] = argbToHex(lerpArgb(hexToArgb(from[key]), hexToArgb(to[key]), clamped));
  }
  return result;
}

export interface ThemeMorphKeyframe {
  frame: number;
  preset: ThemePreset;
  dark: boolean;
}

/**
 * Animates smoothly across an ordered sequence of theme presets using the
 * Material 3 Expressive `effects` spring (dampingRatio = 1, stiffness = 1600),
 * matching TempoTheme.kt's `animateColorScheme`.
 */
export function useAnimatedThemeScheme(
  frame: number,
  fps: number,
  keyframes: ReadonlyArray<ThemeMorphKeyframe>,
): { scheme: TempoColorRoles; activePreset: ThemePreset; dark: boolean } {
  if (keyframes.length === 0) {
    return {
      scheme: presetColorScheme("FOREST", true),
      activePreset: "FOREST",
      dark: true,
    };
  }

  let currentIndex = 0;
  for (let i = 0; i < keyframes.length; i++) {
    if (frame >= keyframes[i].frame) {
      currentIndex = i;
    } else {
      break;
    }
  }

  const current = keyframes[currentIndex];
  const targetScheme = presetColorScheme(current.preset, current.dark);

  if (currentIndex === 0) {
    return { scheme: targetScheme, activePreset: current.preset, dark: current.dark };
  }

  const previous = keyframes[currentIndex - 1];
  const prevScheme = presetColorScheme(previous.preset, previous.dark);
  const progress = expressiveSpring({
    frame,
    fps,
    delay: current.frame,
    token: "effects",
  });

  return {
    scheme: interpolateColorSchemes(prevScheme, targetScheme, progress),
    activePreset: current.preset,
    dark: current.dark,
  };
}
