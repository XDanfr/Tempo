import { displayDate, minuteLabel, ThemePreset } from "../core/model";
import { ImageRow, ScheduleImagePlan } from "../core/schedule";
import {
  argbToHex,
  hexToArgb,
  presetColorScheme,
  subjectForeground,
  subjectOutline,
  TempoColorRoles,
} from "../design/theme";
import {
  blendHex,
  drawCircle,
  drawRoundedRect,
  drawSubjectIcon,
  drawTempoFooter,
  drawTruncatedText,
  ensureContrastHex,
  EXPRESSIVE_CARD_RADIUS,
  fontSpec,
  iconChipBackground,
  STORY_HEIGHT,
  STORY_SAFE_BOTTOM,
  STORY_SAFE_TOP,
  STORY_WIDTH,
} from "./canvasCore";

export type ExportAspectPreset = "AUTO" | "POST_4_5" | "SQUARE_1_1" | "STORY_9_16";

export interface AspectPresetSpec {
  preset: ExportAspectPreset;
  width: number | null;
  height: number | null;
  safeTop: number;
  safeBottom: number;
}

export const EXPORT_ASPECT_SPECS: Record<ExportAspectPreset, AspectPresetSpec> = {
  AUTO: { preset: "AUTO", width: null, height: null, safeTop: 0, safeBottom: 0 },
  POST_4_5: { preset: "POST_4_5", width: 1080, height: 1350, safeTop: 0, safeBottom: 0 },
  SQUARE_1_1: { preset: "SQUARE_1_1", width: 1080, height: 1080, safeTop: 0, safeBottom: 0 },
  STORY_9_16: {
    preset: "STORY_9_16",
    width: STORY_WIDTH,
    height: STORY_HEIGHT,
    safeTop: STORY_SAFE_TOP,
    safeBottom: STORY_SAFE_BOTTOM,
  },
};

export function isSocialAspectPreset(aspect: ExportAspectPreset): boolean {
  return aspect !== "AUTO";
}

export function resolveExportWidth(aspect: ExportAspectPreset, customWidth: number): number {
  const spec = EXPORT_ASPECT_SPECS[aspect];
  return spec.width ?? Math.max(480, Math.min(2048, Math.round(customWidth) || 1080));
}

export interface ScheduleRenderOptions {
  aspect: ExportAspectPreset;
  preset: ThemePreset;
  dark: boolean;
  showTitle: boolean;
  showFooter: boolean;
  subtitle: string;
  emptyDayLabel: string;
  moreLabel: (count: number) => string;
}

export interface ScheduleRenderResult {
  canvas: HTMLCanvasElement;
  width: number;
  height: number;
  renderedRows: number;
  truncatedCount: number;
  safeTop: number;
  safeBottom: number;
}

interface LayoutMetrics {
  scale: number;
  padX: number;
  topMargin: number;
  bottomMargin: number;
  headerH: number;
  footerH: number;
  dayHeaderH: number;
  rowBaseH: number;
  rowNotesExtraH: number;
  rowGap: number;
  dayGap: number;
  pillH: number;
}

function rowHeightFor(row: ImageRow, metrics: LayoutMetrics): number {
  return row.notes ? metrics.rowBaseH + metrics.rowNotesExtraH : metrics.rowBaseH;
}

function buildMetrics(
  width: number,
  aspect: ExportAspectPreset,
  showTitle: boolean,
  showFooter: boolean,
  scale: number,
): LayoutMetrics {
  const spec = EXPORT_ASPECT_SPECS[aspect];
  const wScale = width / 1080;
  const s = wScale * scale;
  const padX = Math.round(56 * wScale);
  const basePadY = Math.round(52 * wScale);
  const topMargin = spec.safeTop > 0 ? Math.round(spec.safeTop * wScale) : basePadY;
  const bottomMargin = spec.safeBottom > 0 ? Math.round(spec.safeBottom * wScale) : basePadY;
  const headerH = showTitle ? Math.round(108 * s) : Math.round(48 * s);
  const footerH = showFooter ? Math.round(62 * wScale) : 0;
  return {
    scale: s,
    padX,
    topMargin,
    bottomMargin,
    headerH,
    footerH,
    dayHeaderH: Math.round(44 * s),
    rowBaseH: Math.round(82 * s),
    rowNotesExtraH: Math.round(24 * s),
    rowGap: Math.round(12 * s),
    dayGap: Math.round(24 * s),
    pillH: Math.round(44 * wScale),
  };
}

function measureDaysHeight(plan: ScheduleImagePlan, metrics: LayoutMetrics, showDayHeader: boolean): number {
  let h = 0;
  for (let i = 0; i < plan.days.length; i++) {
    const day = plan.days[i];
    if (showDayHeader) h += metrics.dayHeaderH;
    if (day.rows.length === 0) {
      h += metrics.rowBaseH + metrics.rowGap;
    } else {
      for (const row of day.rows) {
        h += rowHeightFor(row, metrics) + metrics.rowGap;
      }
    }
    if (i < plan.days.length - 1) h += metrics.dayGap;
  }
  return h;
}

export function renderScheduleCanvas(
  plan: ScheduleImagePlan,
  options: ScheduleRenderOptions,
): ScheduleRenderResult {
  const spec = EXPORT_ASPECT_SPECS[options.aspect];
  const width = spec.width ?? plan.width;
  const scheme: TempoColorRoles = presetColorScheme(options.preset, options.dark);
  const surfaceArgb = hexToArgb(scheme.surfaceContainerLow);
  const showDayHeaders = plan.days.length > 1;

  // Choose scale: fixed frames try comfortable scales first, down to 0.72 before truncating.
  let metrics = buildMetrics(width, options.aspect, options.showTitle, options.showFooter, 1);
  let totalHeight: number;

  if (spec.height !== null) {
    totalHeight = spec.height;
    const availableForDays =
      totalHeight - metrics.topMargin - metrics.bottomMargin - metrics.footerH - metrics.headerH;
    const candidateScales = [1, 0.92, 0.85, 0.78, 0.72];
    for (const candidate of candidateScales) {
      const m = buildMetrics(width, options.aspect, options.showTitle, options.showFooter, candidate);
      const avail = totalHeight - m.topMargin - m.bottomMargin - m.footerH - m.headerH;
      metrics = m;
      if (measureDaysHeight(plan, m, showDayHeaders) <= avail) {
        break;
      }
    }
    void availableForDays;
  } else {
    const contentH = measureDaysHeight(plan, metrics, showDayHeaders);
    totalHeight = Math.max(
      Math.round(width * 0.45),
      metrics.topMargin + metrics.headerH + contentH + metrics.footerH + metrics.bottomMargin,
    );
  }

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");

  // Compute total rows so even without a 2D context we return accurate metadata
  const totalRowCount = plan.days.reduce((sum, d) => sum + d.rows.length, 0);
  if (!ctx) {
    return {
      canvas,
      width,
      height: totalHeight,
      renderedRows: 0,
      truncatedCount: totalRowCount,
      safeTop: metrics.topMargin,
      safeBottom: metrics.bottomMargin,
    };
  }

  // Background
  ctx.fillStyle = scheme.background;
  ctx.fillRect(0, 0, width, totalHeight);

  // Subtle decorative card frame on fixed social presets
  const contentW = width - metrics.padX * 2;
  const footerTopY = totalHeight - metrics.bottomMargin - metrics.footerH;

  // Header
  const titleColor = ensureContrastHex(scheme.background, scheme.onBackground, 4.5);
  const subtitleColor = ensureContrastHex(scheme.background, scheme.onSurfaceVariant, 4.5);
  let y = metrics.topMargin;

  if (options.showTitle) {
    ctx.fillStyle = titleColor;
    ctx.font = fontSpec(700, 42 * metrics.scale);
    drawTruncatedText(ctx, plan.title, metrics.padX, y + Math.round(44 * metrics.scale), contentW);
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(500, 22 * metrics.scale);
    drawTruncatedText(ctx, options.subtitle, metrics.padX, y + Math.round(80 * metrics.scale), contentW);
    y += metrics.headerH;
  } else {
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(600, 24 * metrics.scale);
    drawTruncatedText(ctx, options.subtitle, metrics.padX, y + Math.round(30 * metrics.scale), contentW);
    y += metrics.headerH;
  }

  // Determine vertical limit (reserving space for "+N more" pill when fixed frame overflows)
  const contentBottomLimit =
    spec.height !== null
      ? footerTopY - Math.round(14 * (width / 1080))
      : totalHeight - metrics.bottomMargin - metrics.footerH;
  const pillReserve = metrics.pillH + Math.round(14 * (width / 1080));

  // Pre-calculate whether all rows fit without truncation
  const fullContentHeight = measureDaysHeight(plan, metrics, showDayHeaders);
  const willOverflow = spec.height !== null && y + fullContentHeight > contentBottomLimit;
  const effectiveLimit = willOverflow ? contentBottomLimit - pillReserve : contentBottomLimit;

  let renderedRows = 0;
  let truncatedCount = 0;
  let stopped = false;

  const dayHeadingColor = ensureContrastHex(scheme.background, scheme.primary, 4.5);

  for (let dIdx = 0; dIdx < plan.days.length; dIdx++) {
    const day = plan.days[dIdx];
    if (stopped) {
      truncatedCount += day.rows.length;
      continue;
    }

    if (showDayHeaders) {
      const minNeeded = metrics.dayHeaderH + (day.rows.length > 0 ? rowHeightFor(day.rows[0], metrics) : metrics.rowBaseH);
      if (y + minNeeded > effectiveLimit) {
        stopped = true;
        truncatedCount += day.rows.length;
        continue;
      }
      ctx.fillStyle = dayHeadingColor;
      ctx.font = fontSpec(700, 24 * metrics.scale);
      drawTruncatedText(ctx, displayDate(day.date), metrics.padX, y + Math.round(28 * metrics.scale), contentW);
      y += metrics.dayHeaderH;
    }

    if (day.rows.length === 0) {
      if (y + metrics.rowBaseH <= effectiveLimit) {
        drawRoundedRect(ctx, metrics.padX, y, contentW, metrics.rowBaseH, EXPRESSIVE_CARD_RADIUS);
        ctx.fillStyle = scheme.surfaceContainerLow;
        ctx.fill();
        ctx.strokeStyle = scheme.outlineVariant;
        ctx.lineWidth = 2;
        ctx.stroke();

        ctx.fillStyle = ensureContrastHex(scheme.surfaceContainerLow, scheme.onSurfaceVariant, 4.5);
        ctx.font = fontSpec(500, 21 * metrics.scale);
        drawTruncatedText(
          ctx,
          options.emptyDayLabel,
          metrics.padX + Math.round(24 * metrics.scale),
          y + Math.round(metrics.rowBaseH * 0.58),
          contentW - Math.round(48 * metrics.scale),
        );
        y += metrics.rowBaseH + metrics.rowGap;
      }
    } else {
      for (let rIdx = 0; rIdx < day.rows.length; rIdx++) {
        const row = day.rows[rIdx];
        const rh = rowHeightFor(row, metrics);
        if (y + rh > effectiveLimit) {
          stopped = true;
          truncatedCount += day.rows.length - rIdx;
          break;
        }
        drawScheduleCard(ctx, row, metrics.padX, y, contentW, rh, metrics.scale, scheme, surfaceArgb);
        renderedRows++;
        y += rh + metrics.rowGap;
      }
    }

    if (!stopped && dIdx < plan.days.length - 1) {
      y += metrics.dayGap;
    }
  }

  // Render "+N more" pill cleanly above the footer when truncated
  if (truncatedCount > 0) {
    const pillText = options.moreLabel(truncatedCount);
    const pillScale = width / 1080;
    ctx.font = fontSpec(600, 20 * pillScale);
    const textW = ctx.measureText(pillText).width;
    const pillW = Math.min(contentW, Math.round(textW + 44 * pillScale));
    const pillX = metrics.padX + Math.round((contentW - pillW) / 2);
    const pillY = Math.min(contentBottomLimit - metrics.pillH, y + Math.round(6 * pillScale));

    drawRoundedRect(ctx, pillX, pillY, pillW, metrics.pillH, metrics.pillH / 2);
    ctx.fillStyle = scheme.secondaryContainer;
    ctx.fill();

    ctx.fillStyle = ensureContrastHex(scheme.secondaryContainer, scheme.onSecondaryContainer, 4.5);
    ctx.fillText(pillText, pillX + Math.round((pillW - textW) / 2), pillY + Math.round(metrics.pillH * 0.65));
  }

  // Optional Tempo attribution footer
  if (options.showFooter) {
    drawTempoFooter(ctx, {
      x: metrics.padX,
      y: footerTopY,
      width: contentW,
      scheme,
      scale: width / 1080,
      bgHex: scheme.background,
    });
  }

  return {
    canvas,
    width,
    height: totalHeight,
    renderedRows,
    truncatedCount,
    safeTop: metrics.topMargin,
    safeBottom: metrics.bottomMargin,
  };
}

function drawScheduleCard(
  ctx: CanvasRenderingContext2D,
  row: ImageRow,
  x: number,
  y: number,
  w: number,
  h: number,
  scale: number,
  scheme: TempoColorRoles,
  surfaceArgb: number,
): void {
  drawRoundedRect(ctx, x, y, w, h, EXPRESSIVE_CARD_RADIUS);

  let cardBgHex: string;
  let primaryTextHex: string;
  let secondaryTextHex: string;

  if (row.colour !== null && !row.outlined) {
    cardBgHex = argbToHex(row.colour);
    ctx.fillStyle = cardBgHex;
    ctx.fill();
    primaryTextHex = ensureContrastHex(cardBgHex, subjectForeground(row.colour), 4.5);
    secondaryTextHex = ensureContrastHex(
      cardBgHex,
      blendHex(primaryTextHex, cardBgHex, 0.18),
      4.5,
    );
  } else {
    cardBgHex = scheme.surfaceContainerLow;
    ctx.fillStyle = cardBgHex;
    ctx.fill();
    ctx.strokeStyle = row.colour !== null ? subjectOutline(row.colour, surfaceArgb) : scheme.outlineVariant;
    ctx.lineWidth = Math.max(2, Math.round(2.5 * scale));
    ctx.stroke();
    primaryTextHex = ensureContrastHex(cardBgHex, scheme.onSurface, 4.5);
    secondaryTextHex = ensureContrastHex(cardBgHex, scheme.onSurfaceVariant, 4.5);
  }

  const innerPadX = Math.round(22 * scale);
  const hasIcon = row.icon !== "NONE";
  let textStartX = x + innerPadX;

  if (hasIcon) {
    const chipSize = Math.round(46 * scale);
    const chipX = x + innerPadX;
    const chipY = y + Math.round((h - chipSize) / 2);
    const chipBg = iconChipBackground(cardBgHex, scheme);

    drawCircle(ctx, chipX + chipSize / 2, chipY + chipSize / 2, chipSize / 2);
    ctx.fillStyle = chipBg;
    ctx.fill();

    const iconSize = Math.round(24 * scale);
    const iconColor = ensureContrastHex(chipBg, primaryTextHex, 4.5);
    drawSubjectIcon(
      ctx,
      row.icon,
      chipX + Math.round((chipSize - iconSize) / 2),
      chipY + Math.round((chipSize - iconSize) / 2),
      iconSize,
      iconColor,
    );
    textStartX = chipX + chipSize + Math.round(16 * scale);
  }

  // Right-aligned time range
  const timeStr = `${minuteLabel(row.time.start)}–${minuteLabel(row.time.end)}`;
  ctx.font = fontSpec(600, 20 * scale);
  const timeW = ctx.measureText(timeStr).width;
  const timeX = x + w - innerPadX - timeW;
  const maxTextW = Math.max(40, timeX - textStartX - Math.round(16 * scale));

  ctx.fillStyle = secondaryTextHex;
  const timeBaselineY = row.notes
    ? y + Math.round(h * 0.44)
    : y + Math.round(h * 0.57);
  ctx.fillText(timeStr, timeX, timeBaselineY);

  // Title (+ optional location)
  const titleLabel = row.location ? `${row.title} · ${row.location}` : row.title;
  ctx.fillStyle = primaryTextHex;
  ctx.font = fontSpec(700, 24 * scale);
  const titleBaselineY = row.notes
    ? y + Math.round(h * 0.44)
    : y + Math.round(h * 0.58);
  drawTruncatedText(ctx, titleLabel, textStartX, titleBaselineY, maxTextW);

  // Optional notes line
  if (row.notes) {
    ctx.fillStyle = secondaryTextHex;
    ctx.font = fontSpec(500, 18 * scale);
    drawTruncatedText(ctx, row.notes, textStartX, y + Math.round(h * 0.77), maxTextW);
  }
}
