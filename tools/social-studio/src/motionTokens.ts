import type { ExpressiveFeel } from "../../../web/src/core/model";
import {
  argbToHex,
  hexToArgb,
  lerpArgb,
  type TempoColorRoles,
} from "../../../web/src/design/theme";

export interface RemotionSpringConfig {
  damping: number;
  stiffness: number;
  mass: number;
  overshootClamping?: boolean;
}

export interface TempoMotionTokens {
  /** Matches --tempo-motion-fast-spatial (tactile chips, checkmarks, micro-pops) */
  fastSpatial: RemotionSpringConfig;
  /** Matches --tempo-motion-spatial (cards, morphing containers, floating cutouts) */
  spatial: RemotionSpringConfig;
  /** Matches --tempo-motion-slow-spatial (stage handoffs, device choreography) */
  slowSpatial: RemotionSpringConfig;
  /** Matches --tempo-motion-effects (opacity, tonal fills, non-overshooting) */
  effects: RemotionSpringConfig;
}

/**
 * Material 3 Expressive & Calm spring physics calibrated to Tempo's CSS motion tokens
 * in web/src/styles/tempo.css (`--tempo-motion-*`).
 */
export const EXPRESSIVE_MOTION_TOKENS: TempoMotionTokens = {
  fastSpatial: { damping: 14, stiffness: 250, mass: 0.8 },
  spatial: { damping: 14.5, stiffness: 165, mass: 0.9 },
  slowSpatial: { damping: 16, stiffness: 115, mass: 1.02 },
  effects: { damping: 28, stiffness: 220, mass: 0.85, overshootClamping: true },
};

export const CALM_MOTION_TOKENS: TempoMotionTokens = {
  fastSpatial: { damping: 24, stiffness: 220, mass: 0.9, overshootClamping: true },
  spatial: { damping: 26, stiffness: 160, mass: 0.95, overshootClamping: true },
  slowSpatial: { damping: 28, stiffness: 120, mass: 1.0, overshootClamping: true },
  effects: { damping: 30, stiffness: 200, mass: 0.9, overshootClamping: true },
};

export function resolveMotionTokens(feel: ExpressiveFeel = "EXPRESSIVE"): TempoMotionTokens {
  return feel === "CALM" ? CALM_MOTION_TOKENS : EXPRESSIVE_MOTION_TOKENS;
}

/**
 * Perceptually uniform Oklab hex color interpolation backed directly by
 * Tempo's `lerpArgb` in `web/src/design/theme.ts`.
 */
export function lerpHexColor(hexA: string, hexB: string, t: number): string {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return hexA;
  if (clamped >= 1) return hexB;
  return argbToHex(lerpArgb(hexToArgb(hexA), hexToArgb(hexB), clamped));
}

/**
 * Interpolates all Material 3 tonal color roles in Oklab space so continuous-stage
 * transitions across themes (e.g. Forest Dark -> Ocean Dark -> Violet Dark -> Forest Light)
 * flow organically without abrupt flashes.
 */
export function lerpColorRoles(a: TempoColorRoles, b: TempoColorRoles, t: number): TempoColorRoles {
  const clamped = Math.max(0, Math.min(1, t));
  if (clamped <= 0) return a;
  if (clamped >= 1) return b;
  const result = {} as Record<keyof TempoColorRoles, string>;
  for (const key of Object.keys(a) as Array<keyof TempoColorRoles>) {
    result[key] = lerpHexColor(a[key], b[key], clamped);
  }
  return result as TempoColorRoles;
}

function camelToKebab(str: string): string {
  return str.replace(/([a-z0-9])([A-Z])/g, "$1-$2").toLowerCase();
}

/**
 * Maps TempoColorRoles to exact `--md-sys-color-*` CSS custom properties
 * matching `applyTempoTheme` in `web/src/design/theme.ts`, enabling imported
 * Tempo Web components (`Icons.tsx`, `ScallopedBadge`, `FriendAvatarStack`, etc.)
 * to inherit live interpolated M3E tokens inside Remotion.
 */
export function colorRolesToCssVars(roles: TempoColorRoles): Record<string, string> {
  const vars: Record<string, string> = {};
  for (const [key, value] of Object.entries(roles) as Array<[keyof TempoColorRoles, string]>) {
    vars[`--md-sys-color-${camelToKebab(key)}`] = value;
  }
  return vars;
}

export interface ContinuousStageState {
  /** Scene index whose content is currently primary */
  activeIndex: number;
  /** Previous scene index when inside a cross-scene transition window */
  fromIndex: number;
  /** Next scene index when inside a cross-scene transition window */
  toIndex: number;
  /** 0..1 smooth easing progress between fromIndex and toIndex */
  blend: number;
}

/** Smooth cubic ease-in-out for continuous stage theme & background choreography */
export function easeInOutCubic(t: number): number {
  const x = Math.max(0, Math.min(1, t));
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

/**
 * Computes continuous-stage theme/background transition state for any global frame.
 * Centers the transition window across each scene boundary so outgoing and incoming
 * scenes flow smoothly together on the beat.
 */
export function computeContinuousStageState(
  frame: number,
  scenes: Array<{ startFrame: number; durationInFrames: number }>,
  overlapFrames = 14,
): ContinuousStageState {
  if (scenes.length <= 1) {
    return { activeIndex: 0, fromIndex: 0, toIndex: 0, blend: 0 };
  }

  const halfOverlap = overlapFrames / 2;

  // Check if frame is inside any boundary transition window [boundary - halfOverlap, boundary + halfOverlap]
  for (let i = 0; i < scenes.length - 1; i++) {
    const boundary = scenes[i + 1].startFrame;
    const winStart = boundary - halfOverlap;
    const winEnd = boundary + halfOverlap;
    if (frame >= winStart && frame <= winEnd) {
      const raw = (frame - winStart) / Math.max(1, winEnd - winStart);
      const blend = easeInOutCubic(raw);
      return {
        activeIndex: raw < 0.5 ? i : i + 1,
        fromIndex: i,
        toIndex: i + 1,
        blend,
      };
    }
  }

  // Otherwise locate the owning scene
  for (let i = scenes.length - 1; i >= 0; i--) {
    if (frame >= scenes[i].startFrame) {
      return { activeIndex: i, fromIndex: i, toIndex: i, blend: 0 };
    }
  }

  return { activeIndex: 0, fromIndex: 0, toIndex: 0, blend: 0 };
}
