import { spring, type SpringConfig } from "remotion";
import type { ExpressiveFeel } from "../design/tokens";

export type TempoSpringToken = "fastSpatial" | "spatial" | "slowSpatial" | "effects";

/**
 * Converts Jetpack Compose spring(dampingRatio, stiffness) parameters into
 * Remotion's { damping, stiffness, mass } spring configuration using
 * c = 2 * zeta * sqrt(k * m).
 */
export function composeSpringConfig(
  dampingRatio: number,
  stiffness: number,
  mass = 1,
): SpringConfig {
  const damping = Number((2 * dampingRatio * Math.sqrt(stiffness * mass)).toFixed(3));
  return {
    damping,
    stiffness,
    mass,
    overshootClamping: dampingRatio >= 1,
  };
}

/**
 * Exact Material 3 Expressive & Calm spring vocabulary mirrored from
 * core/designsystem/src/main/java/cc/xdan/tempo/design/TempoMotion.kt.
 */
export function tempoSpringConfig(
  token: TempoSpringToken,
  feel: ExpressiveFeel = "EXPRESSIVE",
): SpringConfig {
  switch (token) {
    case "fastSpatial":
      return feel === "EXPRESSIVE"
        ? composeSpringConfig(0.6, 800)
        : composeSpringConfig(0.9, 1400);
    case "spatial":
      return feel === "EXPRESSIVE"
        ? composeSpringConfig(0.8, 380)
        : composeSpringConfig(0.9, 700);
    case "slowSpatial":
      return feel === "EXPRESSIVE"
        ? composeSpringConfig(0.8, 200)
        : composeSpringConfig(0.9, 300);
    case "effects":
      return composeSpringConfig(1.0, 1600);
  }
}

export const PRESSED_SCALE = 0.97;

export interface ExpressiveSpringOptions {
  frame: number;
  fps: number;
  delay?: number;
  token?: TempoSpringToken;
  feel?: ExpressiveFeel;
  durationInFrames?: number;
}

/** Evaluates a Material 3 Expressive spring value in [0, ~1.1] for Remotion. */
export function expressiveSpring({
  frame,
  fps,
  delay = 0,
  token = "spatial",
  feel = "EXPRESSIVE",
  durationInFrames,
}: ExpressiveSpringOptions): number {
  const localFrame = frame - delay;
  if (localFrame < 0) return 0;
  return spring({
    frame: localFrame,
    fps,
    config: tempoSpringConfig(token, feel),
    durationInFrames,
  });
}
