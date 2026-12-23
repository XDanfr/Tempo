import { SubjectIcon } from "../core/model";
import { getSubjectIconPath } from "../components/SubjectIconSvg";
import {
  argbToHex,
  colourContrast,
  hexToArgb,
  lerpArgb,
  luminanceArgb,
  TempoColorRoles,
} from "../design/theme";

export const EXPRESSIVE_CARD_RADIUS = 24;
export const STORY_WIDTH = 1080;
export const STORY_HEIGHT = 1920;
export const STORY_SAFE_TOP = 216;
export const STORY_SAFE_BOTTOM = 200;

export const FONT_FAMILY = 'Outfit, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
/** Exact 5-bar filled Tempo logo paths from web/public/icons/tempo-icon.svg (viewBox 0 0 108 108). */
export const TEMPO_LOGO_BAR_PATHS: readonly string[] = [
  "M35 30h4q5 0 5 5v38q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z",
  "M52 30h4q5 0 5 5v11q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z",
  "M69 30h4q5 0 5 5v24q0 5-5 5h-4q-5 0-5-5V35q0-5 5-5Z",
  "M52 55h4q5 0 5 5v13q0 5-5 5h-4q-5 0-5-5V60q0-5 5-5Z",
  "M69 68h4q5 0 5 5v0q0 5-5 5h-4q-5 0-5-5v0q0-5 5-5Z",
];
export const TROPHY_ICON_PATH =
  "M7 4h10v4a5 5 0 0 1-10 0V4ZM7 6H4v2a3 3 0 0 0 3 3M17 6h3v2a3 3 0 0 1-3 3M12 13v4M9 20h6M10 17h4";

export function fontSpec(weight: 400 | 500 | 600 | 700, px: number): string {
  return `${weight} ${Math.round(px)}px ${FONT_FAMILY}`;
}

export async function ensureExportFontsReady(): Promise<void> {
  const fonts = typeof document !== "undefined" ? document.fonts : undefined;
  if (!fonts) return;
  try {
    await fonts.ready;
    if (typeof fonts.load === "function") {
      await Promise.allSettled([
        fonts.load('500 16px "Outfit"'),
        fonts.load('600 16px "Outfit"'),
        fonts.load('700 16px "Outfit"'),
      ]);
    }
  } catch {
    // Proceed with fallback font rendering if font loading API rejects
  }
}

/**
 * Guarantees WCAG AA text contrast (>= minRatio, default 4.5:1) against bgHex.
 * If preferredFgHex already meets the threshold it is returned unchanged;
 * otherwise it is perceptually shifted in Oklab toward white or black until compliant.
 */
export function ensureContrastHex(bgHex: string, preferredFgHex: string, minRatio = 4.5): string {
  const bgArgb = hexToArgb(bgHex);
  const fgArgb = hexToArgb(preferredFgHex);
  if (colourContrast(bgArgb, fgArgb) >= minRatio) {
    return preferredFgHex;
  }
  const whiteContrast = colourContrast(bgArgb, 0xffffffff);
  const blackContrast = colourContrast(bgArgb, 0xff000000);
  const target = whiteContrast >= blackContrast ? 0xffffffff : 0xff000000;
  for (let step = 1; step <= 100; step++) {
    const candidate = lerpArgb(fgArgb, target, step / 100);
    if (colourContrast(bgArgb, candidate) >= minRatio) {
      return argbToHex(candidate);
    }
  }
  return argbToHex(target);
}

/**
 * Returns a semi-transparent hex/rgba color blended over a solid background hex.
 */
export function blendHex(baseHex: string, overlayHex: string, t: number): string {
  return argbToHex(lerpArgb(hexToArgb(baseHex), hexToArgb(overlayHex), t));
}

export function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number,
): void {
  const radius = Math.max(0, Math.min(r, w / 2, h / 2));
  ctx.beginPath();
  if (typeof ctx.roundRect === "function") {
    ctx.roundRect(x, y, w, h, radius);
    return;
  }
  if (typeof ctx.moveTo === "function" && typeof ctx.quadraticCurveTo === "function") {
    ctx.moveTo(x + radius, y);
    ctx.lineTo(x + w - radius, y);
    ctx.quadraticCurveTo(x + w, y, x + w, y + radius);
    ctx.lineTo(x + w, y + h - radius);
    ctx.quadraticCurveTo(x + w, y + h, x + w - radius, y + h);
    ctx.lineTo(x + radius, y + h);
    ctx.quadraticCurveTo(x, y + h, x, y + h - radius);
    ctx.lineTo(x, y + radius);
    ctx.quadraticCurveTo(x, y, x + radius, y);
    ctx.closePath();
  }
}

export function drawCircle(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
): void {
  if (typeof ctx.arc === "function") {
    ctx.beginPath();
    ctx.arc(cx, cy, radius, 0, Math.PI * 2);
    return;
  }
  drawRoundedRect(ctx, cx - radius, cy - radius, radius * 2, radius * 2, radius);
}

export function truncateText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
): string {
  if (maxWidth <= 0) return "";
  if (ctx.measureText(text).width <= maxWidth) return text;
  const ellipsis = "…";
  const ellipsisW = ctx.measureText(ellipsis).width;
  if (ellipsisW >= maxWidth) return ellipsis;
  let lo = 0;
  let hi = text.length;
  while (lo < hi) {
    const mid = Math.ceil((lo + hi) / 2);
    if (ctx.measureText(text.slice(0, mid)).width + ellipsisW <= maxWidth) {
      lo = mid;
    } else {
      hi = mid - 1;
    }
  }
  return text.slice(0, lo).trimEnd() + ellipsis;
}

export function drawTruncatedText(
  ctx: CanvasRenderingContext2D,
  text: string,
  x: number,
  y: number,
  maxWidth: number,
): void {
  ctx.fillText(truncateText(ctx, text, maxWidth), x, y);
}

export function drawSvgPath2D(
  ctx: CanvasRenderingContext2D,
  pathD: string,
  x: number,
  y: number,
  size: number,
  color: string,
  strokeWidth = 2.0,
): void {
  if (
    typeof Path2D === "undefined" ||
    typeof ctx.save !== "function" ||
    typeof ctx.restore !== "function" ||
    typeof ctx.translate !== "function" ||
    typeof ctx.scale !== "function"
  ) {
    return;
  }
  const scale = size / 24;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(scale, scale);
  ctx.strokeStyle = color;
  ctx.lineWidth = strokeWidth;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  ctx.stroke(new Path2D(pathD));
  ctx.restore();
}

export function drawSubjectIcon(
  ctx: CanvasRenderingContext2D,
  icon: SubjectIcon,
  x: number,
  y: number,
  size: number,
  color: string,
): void {
  const pathD = getSubjectIconPath(icon);
  if (!pathD) return;
  drawSvgPath2D(ctx, pathD, x, y, size, color, 2.0);
}

export function drawScallopedBadge(
  ctx: CanvasRenderingContext2D,
  cx: number,
  cy: number,
  radius: number,
  lobes: number,
  fillHex: string,
  iconPathD: string,
  iconColorHex: string,
): void {
  if (typeof ctx.moveTo === "function" && typeof ctx.quadraticCurveTo === "function") {
    const rValley = radius * 0.825;
    const rControl = radius * 1.02;
    const step = (Math.PI * 2) / lobes;
    ctx.beginPath();
    for (let i = 0; i < lobes; i++) {
      const a1 = i * step - Math.PI / 2;
      const aMid = a1 + step / 2;
      const a2 = (i + 1) * step - Math.PI / 2;
      const x1 = cx + Math.cos(a1) * rValley;
      const y1 = cy + Math.sin(a1) * rValley;
      const qx = cx + Math.cos(aMid) * rControl;
      const qy = cy + Math.sin(aMid) * rControl;
      const x2 = cx + Math.cos(a2) * rValley;
      const y2 = cy + Math.sin(a2) * rValley;
      if (i === 0) ctx.moveTo(x1, y1);
      ctx.quadraticCurveTo(qx, qy, x2, y2);
    }
    if (typeof ctx.closePath === "function") ctx.closePath();
    ctx.fillStyle = fillHex;
    ctx.fill();
  } else {
    drawCircle(ctx, cx, cy, radius * 0.9);
    ctx.fillStyle = fillHex;
    ctx.fill();
  }
  const iconSize = radius * 0.95;
  drawSvgPath2D(ctx, iconPathD, cx - iconSize / 2, cy - iconSize / 2, iconSize, iconColorHex, 2.0);
}

export interface TempoFooterOptions {
  x: number;
  y: number;
  width: number;
  scheme: TempoColorRoles;
  scale?: number;
  bgHex?: string;
}

export function drawTempoLogo(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  size: number,
  colorHex: string,
): void {
  const s = size / 108;
  ctx.save();
  ctx.translate(x, y);
  ctx.scale(s, s);
  ctx.fillStyle = colorHex;
  if (typeof Path2D !== "undefined") {
    for (const d of TEMPO_LOGO_BAR_PATHS) {
      ctx.fill(new Path2D(d));
    }
  } else {
    // Minimal Canvas fallback when Path2D is unavailable
    ctx.fillRect(30, 30, 14, 48);
    ctx.fillRect(47, 30, 14, 21);
    ctx.fillRect(64, 30, 14, 34);
    ctx.fillRect(47, 55, 14, 23);
    ctx.fillRect(64, 68, 14, 10);
  }
  ctx.restore();
}

export function drawTempoFooter(
  ctx: CanvasRenderingContext2D,
  { x, y, width, scheme, scale = 1, bgHex }: TempoFooterOptions,
): void {
  const surfaceBg = bgHex ?? scheme.background;
  const dividerColor = blendHex(surfaceBg, scheme.outlineVariant, 0.55);
  ctx.fillStyle = dividerColor;
  ctx.fillRect(x, y, width, Math.max(1, Math.round(1.5 * scale)));

  const markSize = Math.round(30 * scale);
  const textY = y + Math.round(36 * scale);
  const brandColor = ensureContrastHex(surfaceBg, scheme.primary, 4.5);
  const urlColor = ensureContrastHex(surfaceBg, scheme.onSurfaceVariant, 4.5);

  drawTempoLogo(ctx, x - Math.round(6 * scale), textY - Math.round(markSize * 0.72), markSize, brandColor);

  ctx.fillStyle = brandColor;
  ctx.font = fontSpec(700, Math.round(20 * scale));
  ctx.fillText("Tempo", x + markSize + Math.round(2 * scale), textY);

  ctx.fillStyle = urlColor;
  ctx.font = fontSpec(500, Math.round(17 * scale));
  const domain = "tempo.xdan.cc";
  const domainW = ctx.measureText(domain).width;
  ctx.fillText(domain, x + width - domainW, textY);
}

export function iconChipBackground(cardBgHex: string, scheme: TempoColorRoles): string {
  const isLight = luminanceArgb(hexToArgb(cardBgHex)) > 0.35;
  return isLight
    ? blendHex(cardBgHex, "#ffffff", 0.55)
    : blendHex(cardBgHex, scheme.surfaceContainerHighest, 0.35);
}

export function sanitizePngFilename(baseName: string): string {
  const clean = baseName.replace(/[^\p{L}\p{N} ._-]/gu, "_").trim();
  return `${clean || "Tempo"}.png`;
}

export function canvasToPngBlob(canvas: HTMLCanvasElement): Promise<Blob | null> {
  return new Promise((resolve) => {
    canvas.toBlob((blob) => resolve(blob), "image/png");
  });
}

export function downloadPngBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = filename;
  a.click();
  URL.revokeObjectURL(url);
}

export type SharePngResult = "shared" | "downloaded" | "aborted";

export async function shareOrDownloadPng(
  blob: Blob,
  filename: string,
  title: string,
): Promise<SharePngResult> {
  if (typeof navigator === "undefined" || typeof navigator.share !== "function") {
    downloadPngBlob(blob, filename);
    return "downloaded";
  }
  const file = new File([blob], filename, { type: "image/png" });
  if (typeof navigator.canShare === "function" && navigator.canShare({ files: [file] })) {
    try {
      await navigator.share({ files: [file], title });
      return "shared";
    } catch (e) {
      if (typeof e === "object" && e !== null && "name" in e && (e as { name?: unknown }).name === "AbortError") {
        return "aborted";
      }
      downloadPngBlob(blob, filename);
      return "downloaded";
    }
  }
  downloadPngBlob(blob, filename);
  return "downloaded";
}
