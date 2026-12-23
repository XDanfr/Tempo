import { ThemePreset } from "../core/model";
import { WeekRecap } from "../core/schedule";
import { hexToArgb, presetColorScheme, subjectForeground, TempoColorRoles } from "../design/theme";
import {
  blendHex,
  canvasToPngBlob,
  drawRoundedRect,
  drawScallopedBadge,
  drawTempoFooter,
  drawTruncatedText,
  ensureContrastHex,
  ensureExportFontsReady,
  EXPRESSIVE_CARD_RADIUS,
  fontSpec,
  sanitizePngFilename,
  shareOrDownloadPng,
  SharePngResult,
  STORY_HEIGHT,
  STORY_SAFE_BOTTOM,
  STORY_SAFE_TOP,
  STORY_WIDTH,
  TROPHY_ICON_PATH,
} from "./canvasCore";
import { drawQrCode, generateQrMatrix } from "./qrCode";

export interface StoryCardResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
}

export interface HandleStoryCardOptions {
  handle: string;
  preset: ThemePreset;
  dark: boolean;
  eyebrow: string;
  ctaLabel: string;
}

export interface WeeklyRecapStoryCardOptions {
  recap: WeekRecap;
  level: number;
  totalXp: number;
  streak: number;
  bestDayLabel: string | null;
  preset: ThemePreset;
  dark: boolean;
  eyebrow: string;
  title: string;
  attendanceLabel: string;
  xpLabel: string;
  streakLabel: string;
  levelLabel: string;
  bestDayTitle: string;
  streakValue: string;
  levelValue: string;
  totalXpLabel: string;
}

export interface AchievementStoryCardOptions {
  title: string;
  detail: string;
  unlockedDateLabel?: string;
  badgeColorHex: string;
  preset: ThemePreset;
  dark: boolean;
  eyebrow: string;
  xpBonusLabel: string;
}

function createStoryCanvas(scheme: TempoColorRoles): {
  canvas: HTMLCanvasElement;
  ctx: CanvasRenderingContext2D | null;
} {
  const canvas = document.createElement("canvas");
  canvas.width = STORY_WIDTH;
  canvas.height = STORY_HEIGHT;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = scheme.background;
    ctx.fillRect(0, 0, STORY_WIDTH, STORY_HEIGHT);

    // Subtle Expressive tonal accent card behind the safe area
    const padX = 64;
    const cardY = STORY_SAFE_TOP;
    const cardH = STORY_HEIGHT - STORY_SAFE_TOP - STORY_SAFE_BOTTOM;
    drawRoundedRect(ctx, padX, cardY, STORY_WIDTH - padX * 2, cardH, 40);
    ctx.fillStyle = scheme.surfaceContainerLow;
    ctx.fill();
    ctx.strokeStyle = blendHex(scheme.surfaceContainerLow, scheme.outlineVariant, 0.5);
    ctx.lineWidth = 2;
    ctx.stroke();
  }
  return { canvas, ctx };
}

function drawCenteredText(
  ctx: CanvasRenderingContext2D,
  text: string,
  centerX: number,
  y: number,
  maxWidth: number,
): void {
  const w = Math.min(maxWidth, ctx.measureText(text).width);
  drawTruncatedText(ctx, text, centerX - w / 2, y, maxWidth);
}

/**
 * Renders a fixed 1080×1920 (9:16) Story PNG for a public `@handle` QR code.
 * Privacy: includes ONLY the public `https://tempo.xdan.cc/@<handle>` URL.
 */
export function renderHandleStoryCard(options: HandleStoryCardOptions): StoryCardResult {
  const scheme = presetColorScheme(options.preset, options.dark);
  const { canvas, ctx } = createStoryCanvas(scheme);
  if (!ctx) return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };

  const cleanHandle = options.handle.replace(/^@+/, "").trim();
  const profileUrl = `https://tempo.xdan.cc/@${cleanHandle}`;
  const surfaceBg = scheme.surfaceContainerLow;
  const padX = 112;
  const innerW = STORY_WIDTH - padX * 2;
  const centerX = STORY_WIDTH / 2;

  // Eyebrow pill
  ctx.font = fontSpec(600, 26);
  const eyebrowW = ctx.measureText(options.eyebrow).width;
  const pillW = Math.min(innerW, eyebrowW + 56);
  const pillH = 54;
  const pillY = STORY_SAFE_TOP + 88;
  drawRoundedRect(ctx, centerX - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = scheme.primaryContainer;
  ctx.fill();
  ctx.fillStyle = ensureContrastHex(scheme.primaryContainer, scheme.onPrimaryContainer, 4.5);
  drawCenteredText(ctx, options.eyebrow, centerX, pillY + 36, pillW - 32);

  // @handle headline
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurface, 4.5);
  ctx.font = fontSpec(700, 68);
  drawCenteredText(ctx, `@${cleanHandle}`, centerX, pillY + 148, innerW);

  // High-contrast scannable QR card
  const qrOuterSize = 620;
  const qrOuterX = Math.round(centerX - qrOuterSize / 2);
  const qrOuterY = pillY + 216;
  drawRoundedRect(ctx, qrOuterX, qrOuterY, qrOuterSize, qrOuterSize, 36);
  ctx.fillStyle = "#ffffff";
  ctx.fill();
  ctx.strokeStyle = blendHex(surfaceBg, scheme.outlineVariant, 0.7);
  ctx.lineWidth = 3;
  ctx.stroke();

  const matrix = generateQrMatrix(profileUrl);
  const qrPad = 36;
  drawQrCode(ctx, matrix, qrOuterX + qrPad, qrOuterY + qrPad, qrOuterSize - qrPad * 2, "#111613", "#ffffff", 2);

  // Public URL pill
  const urlText = `tempo.xdan.cc/@${cleanHandle}`;
  ctx.font = fontSpec(600, 30);
  const urlPillW = Math.min(innerW, ctx.measureText(urlText).width + 64);
  const urlPillH = 66;
  const urlPillY = qrOuterY + qrOuterSize + 52;
  drawRoundedRect(ctx, centerX - urlPillW / 2, urlPillY, urlPillW, urlPillH, urlPillH / 2);
  ctx.fillStyle = scheme.secondaryContainer;
  ctx.fill();
  ctx.fillStyle = ensureContrastHex(scheme.secondaryContainer, scheme.onSecondaryContainer, 4.5);
  drawCenteredText(ctx, urlText, centerX, urlPillY + 43, urlPillW - 36);

  // Scan CTA caption
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurfaceVariant, 4.5);
  ctx.font = fontSpec(500, 26);
  drawCenteredText(ctx, options.ctaLabel, centerX, urlPillY + 126, innerW);

  // Shared Tempo footer
  const footerY = STORY_HEIGHT - STORY_SAFE_BOTTOM - 104;
  drawTempoFooter(ctx, {
    x: padX,
    y: footerY,
    width: innerW,
    scheme,
    scale: 1.05,
    bgHex: surfaceBg,
  });

  return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };
}

/**
 * Renders a fixed 1080×1920 (9:16) Story PNG for a Weekly Recap card.
 * Privacy: includes ONLY aggregate weekly numbers (attendance, XP, streak, level, best day).
 */
export function renderWeeklyRecapStoryCard(options: WeeklyRecapStoryCardOptions): StoryCardResult {
  const scheme = presetColorScheme(options.preset, options.dark);
  const { canvas, ctx } = createStoryCanvas(scheme);
  if (!ctx) return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };

  const surfaceBg = scheme.surfaceContainerLow;
  const padX = 112;
  const innerW = STORY_WIDTH - padX * 2;
  const centerX = STORY_WIDTH / 2;

  // Eyebrow pill
  ctx.font = fontSpec(600, 26);
  const eyebrowW = ctx.measureText(options.eyebrow).width;
  const pillW = Math.min(innerW, eyebrowW + 56);
  const pillH = 54;
  const pillY = STORY_SAFE_TOP + 84;
  drawRoundedRect(ctx, padX, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = scheme.primaryContainer;
  ctx.fill();
  ctx.fillStyle = ensureContrastHex(scheme.primaryContainer, scheme.onPrimaryContainer, 4.5);
  drawTruncatedText(ctx, options.eyebrow, padX + 28, pillY + 36, pillW - 56);

  // Headline
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurface, 4.5);
  ctx.font = fontSpec(700, 62);
  drawTruncatedText(ctx, options.title, padX, pillY + 136, innerW);

  // Hero attendance card
  const heroY = pillY + 186;
  const heroH = 290;
  drawRoundedRect(ctx, padX, heroY, innerW, heroH, 32);
  ctx.fillStyle = scheme.tertiaryContainer;
  ctx.fill();

  const heroFg = ensureContrastHex(scheme.tertiaryContainer, scheme.onTertiaryContainer, 4.5);
  const heroMuted = ensureContrastHex(
    scheme.tertiaryContainer,
    blendHex(heroFg, scheme.tertiaryContainer, 0.16),
    4.5,
  );
  const ratioText = `${options.recap.attended} / ${options.recap.scheduled}`;
  const pct =
    options.recap.scheduled > 0
      ? Math.min(1, Math.max(0, options.recap.attended / options.recap.scheduled))
      : 0;

  ctx.fillStyle = heroMuted;
  ctx.font = fontSpec(600, 26);
  drawTruncatedText(ctx, options.attendanceLabel, padX + 40, heroY + 62, innerW - 80);

  ctx.fillStyle = heroFg;
  ctx.font = fontSpec(700, 86);
  drawTruncatedText(ctx, ratioText, padX + 40, heroY + 166, innerW - 80);

  // Attendance progress bar
  const trackX = padX + 40;
  const trackY = heroY + 214;
  const trackW = innerW - 80;
  const trackH = 22;
  drawRoundedRect(ctx, trackX, trackY, trackW, trackH, trackH / 2);
  ctx.fillStyle = blendHex(scheme.tertiaryContainer, heroFg, 0.2);
  ctx.fill();
  if (pct > 0) {
    drawRoundedRect(ctx, trackX, trackY, Math.max(trackH, Math.round(trackW * pct)), trackH, trackH / 2);
    ctx.fillStyle = heroFg;
    ctx.fill();
  }

  // 2x2 Expressive Bento Stat Grid
  const gridY = heroY + heroH + 34;
  const gap = 24;
  const tileW = Math.round((innerW - gap) / 2);
  const tileH = 216;
  const stats = [
    { label: options.xpLabel, value: `+${options.recap.xp} XP`, bg: scheme.surfaceContainerHigh },
    { label: options.streakLabel, value: options.streakValue, bg: scheme.surfaceContainerHigh },
    { label: options.levelLabel, value: options.levelValue, bg: scheme.secondaryContainer },
    {
      label: options.bestDayTitle,
      value: options.bestDayLabel ?? "—",
      bg: scheme.surfaceContainerHigh,
    },
  ];

  stats.forEach((stat, idx) => {
    const col = idx % 2;
    const row = Math.floor(idx / 2);
    const tx = padX + col * (tileW + gap);
    const ty = gridY + row * (tileH + gap);
    drawRoundedRect(ctx, tx, ty, tileW, tileH, EXPRESSIVE_CARD_RADIUS);
    ctx.fillStyle = stat.bg;
    ctx.fill();

    const labelColor = ensureContrastHex(stat.bg, scheme.onSurfaceVariant, 4.5);
    const valueColor = ensureContrastHex(stat.bg, scheme.onSurface, 4.5);

    ctx.fillStyle = labelColor;
    ctx.font = fontSpec(600, 24);
    drawTruncatedText(ctx, stat.label, tx + 32, ty + 62, tileW - 64);

    ctx.fillStyle = valueColor;
    ctx.font = fontSpec(700, 48);
    drawTruncatedText(ctx, stat.value, tx + 32, ty + 148, tileW - 64);
  });

  // Total XP caption
  const captionY = gridY + tileH * 2 + gap + 62;
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurfaceVariant, 4.5);
  ctx.font = fontSpec(600, 26);
  drawCenteredText(ctx, options.totalXpLabel, centerX, captionY, innerW);

  // Shared Tempo footer
  const footerY = STORY_HEIGHT - STORY_SAFE_BOTTOM - 104;
  drawTempoFooter(ctx, {
    x: padX,
    y: footerY,
    width: innerW,
    scheme,
    scale: 1.05,
    bgHex: surfaceBg,
  });

  return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };
}

/**
 * Renders a fixed 1080×1920 (9:16) Story PNG for an unlocked Achievement badge.
 * Privacy: includes ONLY the unlocked badge title, detail, and optional unlock date.
 */
export function renderAchievementStoryCard(options: AchievementStoryCardOptions): StoryCardResult {
  const scheme = presetColorScheme(options.preset, options.dark);
  const { canvas, ctx } = createStoryCanvas(scheme);
  if (!ctx) return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };

  const surfaceBg = scheme.surfaceContainerLow;
  const padX = 112;
  const innerW = STORY_WIDTH - padX * 2;
  const centerX = STORY_WIDTH / 2;

  // Eyebrow pill
  ctx.font = fontSpec(600, 26);
  const eyebrowW = ctx.measureText(options.eyebrow).width;
  const pillW = Math.min(innerW, eyebrowW + 56);
  const pillH = 54;
  const pillY = STORY_SAFE_TOP + 116;
  drawRoundedRect(ctx, centerX - pillW / 2, pillY, pillW, pillH, pillH / 2);
  ctx.fillStyle = scheme.primaryContainer;
  ctx.fill();
  ctx.fillStyle = ensureContrastHex(scheme.primaryContainer, scheme.onPrimaryContainer, 4.5);
  drawCenteredText(ctx, options.eyebrow, centerX, pillY + 36, pillW - 32);

  // Expressive Scalloped Badge with Trophy icon
  const badgeCenterY = pillY + 320;
  const badgeRadius = 172;
  const badgeIconInk = ensureContrastHex(
    options.badgeColorHex,
    subjectForeground(hexToArgb(options.badgeColorHex)),
    4.5,
  );
  drawScallopedBadge(
    ctx,
    centerX,
    badgeCenterY,
    badgeRadius,
    9,
    options.badgeColorHex,
    TROPHY_ICON_PATH,
    badgeIconInk,
  );

  // Badge title
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurface, 4.5);
  ctx.font = fontSpec(700, 62);
  drawCenteredText(ctx, options.title, centerX, badgeCenterY + badgeRadius + 104, innerW);

  // Badge detail
  ctx.fillStyle = ensureContrastHex(surfaceBg, scheme.onSurfaceVariant, 4.5);
  ctx.font = fontSpec(500, 32);
  drawCenteredText(ctx, options.detail, centerX, badgeCenterY + badgeRadius + 168, innerW);

  // XP bonus + optional unlocked date pill
  const metaText = options.unlockedDateLabel
    ? `${options.xpBonusLabel} · ${options.unlockedDateLabel}`
    : options.xpBonusLabel;
  ctx.font = fontSpec(600, 26);
  const metaPillW = Math.min(innerW, ctx.measureText(metaText).width + 64);
  const metaPillH = 60;
  const metaPillY = badgeCenterY + badgeRadius + 228;
  drawRoundedRect(ctx, centerX - metaPillW / 2, metaPillY, metaPillW, metaPillH, metaPillH / 2);
  ctx.fillStyle = scheme.secondaryContainer;
  ctx.fill();
  ctx.fillStyle = ensureContrastHex(scheme.secondaryContainer, scheme.onSecondaryContainer, 4.5);
  drawCenteredText(ctx, metaText, centerX, metaPillY + 39, metaPillW - 36);

  // Shared Tempo footer
  const footerY = STORY_HEIGHT - STORY_SAFE_BOTTOM - 104;
  drawTempoFooter(ctx, {
    x: padX,
    y: footerY,
    width: innerW,
    scheme,
    scale: 1.05,
    bgHex: surfaceBg,
  });

  return { canvas, width: STORY_WIDTH, height: STORY_HEIGHT };
}

export async function exportAndShareStoryCanvas(
  renderFn: () => StoryCardResult,
  filenameBase: string,
  shareTitle: string,
): Promise<SharePngResult | null> {
  await ensureExportFontsReady();
  const { canvas } = renderFn();
  const blob = await canvasToPngBlob(canvas);
  if (!blob) return null;
  return shareOrDownloadPng(blob, sanitizePngFilename(filenameBase), shareTitle);
}
