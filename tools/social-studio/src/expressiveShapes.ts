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

const MORPH_SAMPLES = 120;

interface Point2D {
  x: number;
  y: number;
}

/**
 * Evaluates a closed 120-point polar contour in a 0..100 x 0..100 viewBox for any
 * ExpressiveShapeKind. Because every shape is sampled at identical polar angles
 * theta in [0, 2*PI), linear vertex interpolation between any two shapes produces
 * buttery-smooth, twist-free Material 3 Expressive shape morphing.
 */
function sampleShapeContour(kind: ExpressiveShapeKind, samples = MORPH_SAMPLES): Point2D[] {
  const points: Point2D[] = [];
  for (let i = 0; i < samples; i++) {
    const theta = (i / samples) * Math.PI * 2;
    let r: number;
    switch (kind) {
      case "cookie-8":
        r = 42 + 5.2 * Math.cos(8 * theta + Math.PI / 8);
        break;
      case "cookie-12":
        r = 43 + 3.8 * Math.cos(12 * theta);
        break;
      case "sunny":
        r = 40 + 7.2 * Math.cos(10 * theta);
        break;
      case "clover":
        r = 36 + 10.5 * Math.cos(4 * theta + Math.PI / 4);
        break;
      case "soft-pill": {
        // Superellipse stadium (a=42, b=29, n=4) aligned to the same polar theta
        const ca = Math.abs(Math.cos(theta)) / 42;
        const sb = Math.abs(Math.sin(theta)) / 29;
        r = Math.pow(Math.pow(ca, 4) + Math.pow(sb, 4), -0.25);
        break;
      }
    }
    points.push({
      x: 50 + r * Math.cos(theta),
      y: 50 + r * Math.sin(theta),
    });
  }
  return points;
}

function contourToSvgPath(points: Point2D[]): string {
  const parts: string[] = new Array(points.length + 1);
  for (let i = 0; i < points.length; i++) {
    const p = points[i];
    parts[i] = `${i === 0 ? "M" : "L"}${p.x.toFixed(2)},${p.y.toFixed(2)}`;
  }
  parts[points.length] = "Z";
  return parts.join(" ");
}

const SHAPE_CONTOUR_CACHE: Record<ExpressiveShapeKind, Point2D[]> = {
  "cookie-8": sampleShapeContour("cookie-8"),
  "cookie-12": sampleShapeContour("cookie-12"),
  sunny: sampleShapeContour("sunny"),
  clover: sampleShapeContour("clover"),
  "soft-pill": sampleShapeContour("soft-pill"),
};

const SHAPE_PATH_CACHE: Record<ExpressiveShapeKind, string> = {
  "cookie-8": contourToSvgPath(SHAPE_CONTOUR_CACHE["cookie-8"]),
  "cookie-12": contourToSvgPath(SHAPE_CONTOUR_CACHE["cookie-12"]),
  sunny: contourToSvgPath(SHAPE_CONTOUR_CACHE.sunny),
  clover: contourToSvgPath(SHAPE_CONTOUR_CACHE.clover),
  "soft-pill": contourToSvgPath(SHAPE_CONTOUR_CACHE["soft-pill"]),
};

export function getExpressiveShapePath(kind: ExpressiveShapeKind): string {
  return SHAPE_PATH_CACHE[kind];
}

/**
 * Smoothly morphs between any two Material 3 Expressive shape paths for t in [0, 1].
 */
export function interpolateExpressiveShapePath(
  fromKind: ExpressiveShapeKind,
  toKind: ExpressiveShapeKind,
  t: number,
): string {
  const clamped = Math.max(0, Math.min(1, t));
  if (fromKind === toKind || clamped <= 0) return SHAPE_PATH_CACHE[fromKind];
  if (clamped >= 1) return SHAPE_PATH_CACHE[toKind];

  const a = SHAPE_CONTOUR_CACHE[fromKind];
  const b = SHAPE_CONTOUR_CACHE[toKind];
  const parts: string[] = new Array(a.length + 1);
  for (let i = 0; i < a.length; i++) {
    const x = a[i].x + (b[i].x - a[i].x) * clamped;
    const y = a[i].y + (b[i].y - a[i].y) * clamped;
    parts[i] = `${i === 0 ? "M" : "L"}${x.toFixed(2)},${y.toFixed(2)}`;
  }
  parts[a.length] = "Z";
  return parts.join(" ");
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
