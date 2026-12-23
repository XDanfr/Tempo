import type { StudioTheme } from "./themeTokens";

export type ExpressiveShapeKind = "cookie-8" | "cookie-12" | "sunny" | "clover" | "soft-pill";

export interface ExpressiveBgShape {
  id: string;
  kind: ExpressiveShapeKind;
  /** Center X as percentage of canvas width (can bleed off edges for organic framing) */
  xPct: number;
  /** Center Y as percentage of canvas height */
  yPct: number;
  /** Diameter / width in px */
  size: number;
  /** Base rotation in degrees */
  rotation: number;
  /** Fill color from Tempo's tonal color roles */
  fill: string;
  /** Fill opacity (balanced low/subtle so foreground typography stays crisp) */
  opacity: number;
  /** Optional subtle outline stroke for layered depth */
  stroke?: string;
  strokeOpacity?: number;
  /** Subtle Remotion beat pulse multiplier */
  pulseWeight: number;
  /** Gentle rotation drift in degrees over a scene in Remotion */
  driftDeg: number;
}

/**
 * Generates a smooth closed SVG path in a 0..100 x 0..100 viewBox using a polar harmonic curve.
 * Used to craft authentic Material 3 Expressive scalloped cookies, clovers, and sunny bursts.
 */
function buildPolarHarmonicPath(
  lobes: number,
  baseRadius: number,
  amplitude: number,
  phaseOffset = 0,
  samples = 120,
): string {
  const parts: string[] = [];
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    const r = baseRadius + amplitude * Math.cos(lobes * theta + phaseOffset);
    const x = 50 + r * Math.cos(theta);
    const y = 50 + r * Math.sin(theta);
    const cmd = i === 0 ? "M" : "L";
    parts.push(`${cmd}${x.toFixed(2)},${y.toFixed(2)}`);
  }
  parts.push("Z");
  return parts.join(" ");
}

const SHAPE_PATH_CACHE: Record<ExpressiveShapeKind, string> = {
  "cookie-8": buildPolarHarmonicPath(8, 42, 5.2, Math.PI / 8),
  "cookie-12": buildPolarHarmonicPath(12, 43, 3.8, 0),
  sunny: buildPolarHarmonicPath(10, 40, 7.2, 0),
  clover: buildPolarHarmonicPath(4, 36, 10.5, Math.PI / 4),
  // Soft pill / stadium shape centered in 0..100 x 0..100
  "soft-pill":
    "M34,20 H66 A26,26 0 0 1 92,46 V54 A26,26 0 0 1 66,80 H34 A26,26 0 0 1 8,54 V46 A26,26 0 0 1 34,20 Z",
};

export function getExpressiveShapePath(kind: ExpressiveShapeKind): string {
  return SHAPE_PATH_CACHE[kind];
}

/**
 * Computes a curated, deterministic composition of subtle Material 3 Expressive background shapes
 * using Tempo's real tonal container tokens. Varies gracefully per slide/scene index so each
 * frame feels bespoke while preserving calm readability.
 */
export function buildExpressiveBackgroundShapes(
  variantIndex: number,
  aspect: "4:5" | "9:16",
  theme: StudioTheme,
): ExpressiveBgShape[] {
  const { roles, dark } = theme;
  const scale = aspect === "9:16" ? 1.12 : 1;
  const variant = ((variantIndex % 4) + 4) % 4;

  // Slightly softer opacity in dark mode so shapes glow subtly without muddying contrast;
  // slightly richer pastel containers in light mode for an airy M3 Expressive feel.
  const primaryOp = dark ? 0.34 : 0.46;
  const secondaryOp = dark ? 0.28 : 0.42;
  const tertiaryOp = dark ? 0.3 : 0.44;
  const ringOp = dark ? 0.22 : 0.3;

  const presets: ExpressiveBgShape[][] = [
    [
      {
        id: "bg-top-right",
        kind: "cookie-8",
        xPct: 92,
        yPct: 12,
        size: Math.round(420 * scale),
        rotation: 12,
        fill: roles.primaryContainer,
        opacity: primaryOp,
        pulseWeight: 0.035,
        driftDeg: 10,
      },
      {
        id: "bg-mid-left",
        kind: "clover",
        xPct: 6,
        yPct: 58,
        size: Math.round(350 * scale),
        rotation: -18,
        fill: roles.tertiaryContainer,
        opacity: tertiaryOp,
        pulseWeight: 0.028,
        driftDeg: -12,
      },
      {
        id: "bg-bottom-right",
        kind: "sunny",
        xPct: 86,
        yPct: 88,
        size: Math.round(390 * scale),
        rotation: 24,
        fill: roles.secondaryContainer,
        opacity: secondaryOp,
        stroke: roles.primary,
        strokeOpacity: ringOp,
        pulseWeight: 0.04,
        driftDeg: 14,
      },
      {
        id: "bg-accent-pill",
        kind: "soft-pill",
        xPct: 16,
        yPct: 16,
        size: Math.round(210 * scale),
        rotation: -26,
        fill: roles.surfaceContainerHigh,
        opacity: dark ? 0.55 : 0.65,
        stroke: roles.outlineVariant,
        strokeOpacity: 0.4,
        pulseWeight: 0.02,
        driftDeg: 6,
      },
    ],
    [
      {
        id: "bg-top-left",
        kind: "sunny",
        xPct: 10,
        yPct: 11,
        size: Math.round(380 * scale),
        rotation: -14,
        fill: roles.tertiaryContainer,
        opacity: tertiaryOp,
        pulseWeight: 0.036,
        driftDeg: -11,
      },
      {
        id: "bg-mid-right",
        kind: "cookie-12",
        xPct: 94,
        yPct: 54,
        size: Math.round(410 * scale),
        rotation: 8,
        fill: roles.primaryContainer,
        opacity: primaryOp,
        stroke: roles.primary,
        strokeOpacity: ringOp,
        pulseWeight: 0.03,
        driftDeg: 12,
      },
      {
        id: "bg-bottom-left",
        kind: "soft-pill",
        xPct: 14,
        yPct: 88,
        size: Math.round(340 * scale),
        rotation: 22,
        fill: roles.secondaryContainer,
        opacity: secondaryOp,
        pulseWeight: 0.025,
        driftDeg: -8,
      },
    ],
    [
      {
        id: "bg-top-right",
        kind: "clover",
        xPct: 90,
        yPct: 16,
        size: Math.round(400 * scale),
        rotation: 18,
        fill: roles.secondaryContainer,
        opacity: secondaryOp,
        pulseWeight: 0.034,
        driftDeg: 11,
      },
      {
        id: "bg-bottom-left",
        kind: "cookie-8",
        xPct: 8,
        yPct: 82,
        size: Math.round(430 * scale),
        rotation: -12,
        fill: roles.primaryContainer,
        opacity: primaryOp,
        stroke: roles.tertiary,
        strokeOpacity: ringOp,
        pulseWeight: 0.038,
        driftDeg: -13,
      },
      {
        id: "bg-mid-pill",
        kind: "soft-pill",
        xPct: 84,
        yPct: 68,
        size: Math.round(250 * scale),
        rotation: -32,
        fill: roles.tertiaryContainer,
        opacity: tertiaryOp,
        pulseWeight: 0.024,
        driftDeg: 9,
      },
    ],
    [
      {
        id: "bg-top-left",
        kind: "cookie-12",
        xPct: 8,
        yPct: 14,
        size: Math.round(390 * scale),
        rotation: 6,
        fill: roles.primaryContainer,
        opacity: primaryOp,
        pulseWeight: 0.032,
        driftDeg: 10,
      },
      {
        id: "bg-mid-right",
        kind: "clover",
        xPct: 92,
        yPct: 62,
        size: Math.round(380 * scale),
        rotation: -20,
        fill: roles.tertiaryContainer,
        opacity: tertiaryOp,
        stroke: roles.primary,
        strokeOpacity: ringOp,
        pulseWeight: 0.036,
        driftDeg: -12,
      },
      {
        id: "bg-bottom-center",
        kind: "sunny",
        xPct: 24,
        yPct: 92,
        size: Math.round(340 * scale),
        rotation: 15,
        fill: roles.secondaryContainer,
        opacity: secondaryOp,
        pulseWeight: 0.028,
        driftDeg: 9,
      },
    ],
  ];

  return presets[variant];
}

/**
 * Renders the background shapes array as an inline SVG layer string for Playwright HTML slides.
 */
export function renderExpressiveBackgroundHtml(shapes: ExpressiveBgShape[]): string {
  const items = shapes
    .map((s) => {
      const d = getExpressiveShapePath(s.kind);
      const strokeAttr = s.stroke
        ? ` stroke="${s.stroke}" stroke-opacity="${s.strokeOpacity ?? 0.25}" stroke-width="1.2"`
        : "";
      return `<svg class="m3-bg-shape" viewBox="0 0 100 100" aria-hidden="true" style="left:${s.xPct}%; top:${s.yPct}%; width:${s.size}px; height:${s.size}px; transform: translate(-50%, -50%) rotate(${s.rotation}deg);">
        <path d="${d}" fill="${s.fill}" fill-opacity="${s.opacity}"${strokeAttr} />
      </svg>`;
    })
    .join("\n");
  return `<div class="m3-bg-layer" aria-hidden="true">${items}</div>`;
}
