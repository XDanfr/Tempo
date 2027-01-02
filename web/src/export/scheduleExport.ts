import { displayDate, minuteLabel, ThemePreset } from "../core/model";
import { ImageRow, ScheduleImagePlan } from "../core/schedule";
import {
  argbToHex,
  ExportPaletteId,
  exportPaletteScheme,
  hexToArgb,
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
import { drawFourLeafCloverShape, drawHolidayExportBackdrop } from "./holidayCanvas";

export type ExportAspectPreset = "AUTO" | "POST_4_5" | "SQUARE_1_1" | "STORY_9_16";
export type ExportLayoutStyle = "LIST" | "GRID" | "LANDSCAPE_GRID";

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
  paletteId?: ExportPaletteId;
  dark: boolean;
  showTitle: boolean;
  showFooter: boolean;
  subtitle: string;
  emptyDayLabel: string;
  moreLabel: (count: number) => string;
  layout?: ExportLayoutStyle;
  showIcons?: boolean;
  showLegend?: boolean;
  legendTitle?: string;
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
  if (options.layout === "LANDSCAPE_GRID") {
    return renderScheduleGridCanvas(plan, options, true);
  }
  const useGrid = plan.days.length > 1 && (options.layout === "GRID" || options.aspect !== "AUTO");
  if (useGrid) {
    return renderScheduleGridCanvas(plan, options, false);
  }

  const spec = EXPORT_ASPECT_SPECS[options.aspect];
  const width = spec.width ?? plan.width;
  const scheme: TempoColorRoles = exportPaletteScheme(options.paletteId ?? options.preset, options.dark);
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
  drawHolidayExportBackdrop(ctx, options.paletteId, width, totalHeight, scheme, metrics.padX, metrics.topMargin);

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
        drawScheduleCard(
          ctx,
          row,
          metrics.padX,
          y,
          contentW,
          rh,
          metrics.scale,
          scheme,
          surfaceArgb,
          options.showIcons !== false,
          options.paletteId === "ST_PATRICKS",
        );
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
  showIcons = true,
  cloverMedallion = false,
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
  const hasIcon = showIcons && row.icon !== "NONE";
  let textStartX = x + innerPadX;

  if (hasIcon) {
    const chipSize = Math.round(46 * scale);
    const chipX = x + innerPadX;
    const chipY = y + Math.round((h - chipSize) / 2);
    const chipBg = iconChipBackground(cardBgHex, scheme);

    ctx.fillStyle = chipBg;
    if (cloverMedallion) {
      drawFourLeafCloverShape(ctx, chipX + chipSize / 2, chipY + chipSize / 2, chipSize * 0.56, 0);
    } else {
      drawCircle(ctx, chipX + chipSize / 2, chipY + chipSize / 2, chipSize / 2);
      ctx.fill();
    }

    const iconSize = Math.round(24 * scale);
    const preferredIconColor = row.colour !== null ? argbToHex(row.colour) : primaryTextHex;
    const iconColor = ensureContrastHex(chipBg, preferredIconColor, 3.0);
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

interface LegendItem {
  title: string;
  colour: number | null;
  icon: ImageRow["icon"];
  outlined: boolean;
}

function isFreeRow(row: ImageRow): boolean {
  return row.colour === null && row.outlined && row.title === "Free";
}

function collectLegendItems(plan: ScheduleImagePlan): LegendItem[] {
  const seen = new Map<string, LegendItem>();
  for (const day of plan.days) {
    for (const row of day.rows) {
      if (isFreeRow(row)) continue;
      const key = `${row.title}|${row.colour ?? "none"}|${row.icon}`;
      if (!seen.has(key)) {
        seen.set(key, {
          title: row.title,
          colour: row.colour,
          icon: row.icon,
          outlined: row.outlined,
        });
      }
    }
  }
  return Array.from(seen.values());
}

function weekdayShortLabel(isoDate: string): string {
  const [y, m, d] = isoDate.split("-").map(Number);
  const dt = new Date(Date.UTC(y, (m || 1) - 1, d || 1));
  try {
    return new Intl.DateTimeFormat(undefined, { weekday: "short", timeZone: "UTC" }).format(dt);
  } catch {
    const names = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
    return names[dt.getUTCDay()] ?? isoDate;
  }
}

function renderScheduleGridCanvas(
  plan: ScheduleImagePlan,
  options: ScheduleRenderOptions,
  landscape = false,
): ScheduleRenderResult {
  const spec = EXPORT_ASPECT_SPECS[options.aspect];
  const width = landscape ? 1920 : (spec.width ?? plan.width);
  const wScale = landscape ? 1.15 : width / 1080;
  const scheme: TempoColorRoles = exportPaletteScheme(options.paletteId ?? options.preset, options.dark);
  const surfaceArgb = hexToArgb(scheme.surfaceContainerLow);
  const showIcons = options.showIcons !== false;
  const showLegend = landscape;

  const padX = Math.round((landscape ? 64 : options.aspect === "AUTO" ? 40 : 52) * wScale);
  const topMargin = landscape ? Math.round(52 * wScale) : (spec.safeTop > 0 ? Math.round(spec.safeTop * wScale) : Math.round(52 * wScale));
  const bottomMargin = landscape ? Math.round(44 * wScale) : (spec.safeBottom > 0 ? Math.round(spec.safeBottom * wScale) : Math.round(48 * wScale));
  const footerH = options.showFooter ? Math.round(62 * wScale) : 0;
  const footerGap = options.showFooter ? Math.round(18 * wScale) : 0;
  const headerH = options.showTitle ? Math.round(100 * wScale) : Math.round(46 * wScale);
  const dayHeaderH = Math.round(52 * wScale);
  const contentW = Math.max(1, width - padX * 2);

  // Keep Mon-Fri always; include weekend days when they contain scheduled items.
  const visibleDays = plan.days.filter(
    (day, idx) => idx < 5 || day.rows.some((r) => !isFreeRow(r)),
  );
  const days = visibleDays.length > 0 ? visibleDays : plan.days;

  const activeRows = days.flatMap((d) => d.rows.filter((r) => !isFreeRow(r)));
  const rawMin = activeRows.length > 0 ? Math.min(...activeRows.map((r) => r.time.start)) : 8 * 60;
  const rawMax = activeRows.length > 0 ? Math.max(...activeRows.map((r) => r.time.end)) : 17 * 60;
  const startMin = Math.floor(rawMin / 60) * 60;
  const endMin = Math.max(startMin + 60, Math.ceil(rawMax / 60) * 60);
  const totalMinutes = Math.max(60, endMin - startMin);

  const legendItems = showLegend ? collectLegendItems(plan) : [];
  const legendRowsEst = legendItems.length > 0 ? Math.max(1, Math.ceil(legendItems.length / 4)) : 0;
  const legendChipH = Math.round(36 * wScale);
  const legendGapY = Math.round(8 * wScale);
  const legendH = legendItems.length > 0
    ? Math.round(34 * wScale) + legendRowsEst * (legendChipH + legendGapY) + Math.round(14 * wScale)
    : 0;

  const totalHeight = landscape
    ? 1080
    : spec.height !== null
      ? spec.height
      : Math.max(
        Math.round(width * 0.55),
        Math.round(
          topMargin + headerH + dayHeaderH + (totalMinutes / 60) * (88 * wScale) + legendH + footerGap + footerH + bottomMargin,
        ),
      );

  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = totalHeight;
  const ctx = canvas.getContext("2d");

  const totalRendered = activeRows.length;
  if (!ctx) {
    return {
      canvas,
      width,
      height: totalHeight,
      renderedRows: totalRendered,
      truncatedCount: 0,
      safeTop: topMargin,
      safeBottom: bottomMargin,
    };
  }

  // Background
  ctx.fillStyle = scheme.background;
  ctx.fillRect(0, 0, width, totalHeight);
  drawHolidayExportBackdrop(ctx, options.paletteId, width, totalHeight, scheme, padX, topMargin);

  const footerTopY = totalHeight - bottomMargin - footerH;

  // Measure actual legend wrapping before computing available grid height
  const placedChips: Array<{ item: LegendItem; x: number; y: number; w: number }> = [];
  let actualLegendH = 0;
  if (legendItems.length > 0) {
    const chipPadX = Math.round(14 * wScale);
    const chipGapX = Math.round(10 * wScale);
    const dotSize = Math.round(12 * wScale);
    ctx.font = fontSpec(500, 17 * wScale);
    let cx = 0;
    let cy = Math.round(30 * wScale);
    for (const item of legendItems) {
      const iconW = showIcons && item.icon !== "NONE" ? Math.round(22 * wScale) : 0;
      const textW = ctx.measureText(item.title).width;
      const chipW = Math.min(contentW, Math.round(chipPadX * 2 + dotSize + 8 * wScale + iconW + textW));
      if (cx > 0 && cx + chipW > contentW) {
        cx = 0;
        cy += legendChipH + legendGapY;
      }
      placedChips.push({ item, x: cx, y: cy, w: chipW });
      cx += chipW + chipGapX;
    }
    actualLegendH = cy + legendChipH + Math.round(16 * wScale);
  }

  // Header
  const titleColor = ensureContrastHex(scheme.background, scheme.onBackground, 4.5);
  const subtitleColor = ensureContrastHex(scheme.background, scheme.onSurfaceVariant, 4.5);
  const accentColor = ensureContrastHex(scheme.background, scheme.primary, 4.5);
  let y = topMargin;
  if (options.showTitle) {
    ctx.fillStyle = titleColor;
    ctx.font = fontSpec(700, 40 * wScale);
    drawTruncatedText(ctx, plan.title, padX, y + Math.round(40 * wScale), contentW);
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(500, 21 * wScale);
    drawTruncatedText(ctx, options.subtitle, padX, y + Math.round(74 * wScale), contentW);
    y += headerH;
  } else {
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(600, 23 * wScale);
    drawTruncatedText(ctx, options.subtitle, padX, y + Math.round(28 * wScale), contentW);
    y += headerH;
  }

  const gridTop = y + dayHeaderH;
  const gridHeight = Math.max(
    Math.round(180 * wScale),
    footerTopY - footerGap - actualLegendH - gridTop,
  );
  const gridBottom = gridTop + gridHeight;
  const pxPerMin = gridHeight / totalMinutes;

  const timeAxisW = Math.round(68 * wScale);
  const colGap = Math.round(8 * wScale);
  const gridLeft = padX + timeAxisW;
  const gridW = Math.max(1, contentW - timeAxisW);
  const colW = (gridW - colGap * (days.length - 1)) / Math.max(1, days.length);

  // Day column headers
  days.forEach((day, idx) => {
    const colLeft = gridLeft + idx * (colW + colGap);
    const centerX = colLeft + colW / 2;
    const shortName = weekdayShortLabel(day.date);
    ctx.fillStyle = accentColor;
    ctx.font = fontSpec(700, 20 * wScale);
    const nw = ctx.measureText(shortName).width;
    ctx.fillText(shortName, centerX - nw / 2, y + Math.round(22 * wScale));

    const dayNum = String(Number(day.date.split("-")[2] || "1"));
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(500, 15 * wScale);
    const dw = ctx.measureText(dayNum).width;
    ctx.fillText(dayNum, centerX - dw / 2, y + Math.round(42 * wScale));
  });

  // Hourly gridlines & labels
  const gridLineColor = blendHex(scheme.background, scheme.outlineVariant, 0.55);
  ctx.fillStyle = subtitleColor;
  ctx.font = fontSpec(500, 15 * wScale);
  for (let m = startMin; m <= endMin; m += 60) {
    const ly = Math.round(gridTop + (m - startMin) * pxPerMin);
    ctx.fillStyle = gridLineColor;
    ctx.fillRect(gridLeft, ly, gridW, Math.max(1, Math.round(1 * wScale)));
    const label = minuteLabel(m % (24 * 60));
    const lw = ctx.measureText(label).width;
    ctx.fillStyle = subtitleColor;
    const labelY = Math.min(gridBottom, Math.max(gridTop + Math.round(12 * wScale), ly + Math.round(5 * wScale)));
    ctx.fillText(label, gridLeft - Math.round(10 * wScale) - lw, labelY);
  }

  // Draw every non-free block in its day column (ZERO "+N more" truncation)
  const cellRadius = Math.min(Math.round(14 * wScale), Math.round(colW * 0.14));
  const cellPadX = Math.round(8 * wScale);
  const cellPadY = Math.round(6 * wScale);

  days.forEach((day, idx) => {
    const colLeft = gridLeft + idx * (colW + colGap);
    const dayRows = day.rows.filter((r) => !isFreeRow(r)).sort((a, b) => a.time.start - b.time.start);
    dayRows.forEach((row, rowIdx) => {
      const top = gridTop + (row.time.start - startMin) * pxPerMin + Math.round(1.5 * wScale);
      const rawBottom = gridTop + (row.time.end - startMin) * pxPerMin - Math.round(1.5 * wScale);
      const nextRow = dayRows[rowIdx + 1];
      const nextStartTop = nextRow ? gridTop + (nextRow.time.start - startMin) * pxPerMin - Math.round(2 * wScale) : null;
      const minBottom = nextStartTop !== null ? Math.min(top + Math.round(24 * wScale), nextStartTop) : top + Math.round(24 * wScale);
      const bottom = Math.max(top + Math.round(8 * wScale), Math.max(rawBottom, minBottom));
      const cellH = bottom - top;

      drawRoundedRect(ctx, colLeft, top, colW, cellH, cellRadius);
      let cellBgHex: string;
      let cellFgHex: string;
      let cellSubHex: string;
      if (row.colour !== null && !row.outlined) {
        cellBgHex = argbToHex(row.colour);
        ctx.fillStyle = cellBgHex;
        ctx.fill();
        cellFgHex = ensureContrastHex(cellBgHex, subjectForeground(row.colour), 4.5);
        cellSubHex = ensureContrastHex(cellBgHex, blendHex(cellFgHex, cellBgHex, 0.18), 4.5);
      } else {
        cellBgHex = scheme.surfaceContainerLow;
        ctx.fillStyle = cellBgHex;
        ctx.fill();
        ctx.strokeStyle = row.colour !== null ? subjectOutline(row.colour, surfaceArgb) : scheme.outlineVariant;
        ctx.lineWidth = Math.max(1.5, Math.round(1.5 * wScale));
        ctx.stroke();
        cellFgHex = ensureContrastHex(cellBgHex, scheme.onSurface, 4.5);
        cellSubHex = ensureContrastHex(cellBgHex, scheme.onSurfaceVariant, 4.5);
      }

      ctx.save();
      ctx.beginPath();
      ctx.rect(colLeft + 2, top + 2, Math.max(0, colW - 4), Math.max(0, cellH - 4));
      ctx.clip();

      const isTiny = cellH < Math.round(28 * wScale);
      const effPadY = isTiny ? Math.round(2 * wScale) : cellPadY;
      let cy = top + effPadY;
      if (showIcons && row.icon !== "NONE" && cellH >= Math.round(46 * wScale)) {
        const iconSize = Math.min(Math.round(18 * wScale), Math.round(cellH * 0.3));
        if (options.paletteId === "ST_PATRICKS") {
          const medBg = iconChipBackground(cellBgHex, scheme);
          ctx.fillStyle = medBg;
          drawFourLeafCloverShape(ctx, colLeft + cellPadX + iconSize / 2, cy + iconSize / 2, iconSize * 0.72, 0);
          drawSubjectIcon(
            ctx,
            row.icon,
            colLeft + cellPadX + Math.round(iconSize * 0.1),
            cy + Math.round(iconSize * 0.1),
            Math.round(iconSize * 0.8),
            ensureContrastHex(medBg, cellFgHex, 3.0),
          );
        } else {
          drawSubjectIcon(ctx, row.icon, colLeft + cellPadX, cy, iconSize, cellFgHex);
        }
        cy += iconSize + Math.round(4 * wScale);
      }

      const titlePx = isTiny
        ? Math.max(10 * wScale, Math.min(12.5 * wScale, cellH - 5 * wScale))
        : cellH < Math.round(40 * wScale)
          ? 13 * wScale
          : cellH < Math.round(62 * wScale)
            ? 15 * wScale
            : 16 * wScale;
      ctx.fillStyle = cellFgHex;
      ctx.font = fontSpec(700, titlePx);
      const titleBaseline = isTiny ? top + Math.round((cellH + titlePx * 0.72) / 2) : cy + Math.round(titlePx);
      drawTruncatedText(ctx, row.title, colLeft + cellPadX, titleBaseline, colW - cellPadX * 2);
      cy = titleBaseline + Math.round(titlePx * 0.35);

      if (!isTiny && row.location && cy + Math.round(14 * wScale) <= bottom - cellPadY) {
        ctx.fillStyle = cellSubHex;
        ctx.font = fontSpec(500, 12 * wScale);
        drawTruncatedText(ctx, row.location, colLeft + cellPadX, cy + Math.round(11 * wScale), colW - cellPadX * 2);
      }

      ctx.restore();
    });
  });

  // Optional Key / Legend
  if (placedChips.length > 0) {
    const legendTop = gridBottom + Math.round(16 * wScale);
    ctx.fillStyle = subtitleColor;
    ctx.font = fontSpec(700, 18 * wScale);
    ctx.fillText(options.legendTitle ?? "Key", padX, legendTop + Math.round(18 * wScale));

    const chipPadX = Math.round(14 * wScale);
    const dotSize = Math.round(12 * wScale);
    for (const chip of placedChips) {
      const cx = padX + chip.x;
      const cy = legendTop + chip.y;
      const chipBgHex = chip.item.colour !== null && !chip.item.outlined
        ? argbToHex(chip.item.colour)
        : scheme.surfaceContainerLow;
      const chipFgHex = chip.item.colour !== null && !chip.item.outlined
        ? ensureContrastHex(chipBgHex, subjectForeground(chip.item.colour), 4.5)
        : ensureContrastHex(chipBgHex, scheme.onSurface, 4.5);

      drawRoundedRect(ctx, cx, cy, chip.w, legendChipH, legendChipH / 2);
      ctx.fillStyle = chipBgHex;
      ctx.fill();

      let tx = cx + chipPadX;
      drawCircle(ctx, tx + dotSize / 2, cy + legendChipH / 2, dotSize / 2);
      ctx.fillStyle = chip.item.colour !== null ? argbToHex(chip.item.colour) : scheme.primary;
      ctx.fill();
      if (chip.item.colour !== null && !chip.item.outlined) {
        ctx.strokeStyle = chipFgHex;
        ctx.lineWidth = Math.max(1, Math.round(1 * wScale));
        ctx.stroke();
      }
      tx += dotSize + Math.round(8 * wScale);

      if (showIcons && chip.item.icon !== "NONE") {
        const isize = Math.round(16 * wScale);
        drawSubjectIcon(ctx, chip.item.icon, tx, cy + Math.round((legendChipH - isize) / 2), isize, chipFgHex);
        tx += Math.round(22 * wScale);
      }

      ctx.fillStyle = chipFgHex;
      ctx.font = fontSpec(600, 16 * wScale);
      drawTruncatedText(ctx, chip.item.title, tx, cy + Math.round(legendChipH * 0.65), chip.w - (tx - cx) - chipPadX);
    }
  }

  if (options.showFooter) {
    drawTempoFooter(ctx, {
      x: padX,
      y: footerTopY,
      width: contentW,
      scheme,
      scale: wScale,
      bgHex: scheme.background,
    });
  }

  return {
    canvas,
    width,
    height: totalHeight,
    renderedRows: totalRendered,
    truncatedCount: 0,
    safeTop: topMargin,
    safeBottom: bottomMargin,
  };
}
