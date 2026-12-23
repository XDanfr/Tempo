import { useEffect, useMemo, useState } from "react";
import { displayDate, ThemeMode, ThemePreset, Timetable } from "../core/model";
import { ImagePrivacy, scheduleImagePlan } from "../core/schedule";
import {
  downloadPngBlob,
  ensureExportFontsReady,
  sanitizePngFilename,
  shareOrDownloadPng,
} from "../export/canvasCore";
import {
  ExportAspectPreset,
  ExportLayoutStyle,
  isSocialAspectPreset,
  renderScheduleCanvas,
  resolveExportWidth,
} from "../export/scheduleExport";
import { TranslationKey, useI18n } from "../i18n";
import { useTempoStore } from "../state/store";
import { SegmentedChoiceGroup, TempoSwitchRow } from "./AccessibleControls";
import { DownloadIcon, ShareIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";

interface PngExportModalProps {
  open: boolean;
  timetable: Timetable;
  dateIso: string;
  onClose: () => void;
}

const PRESETS: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];
const PRESET_KEYS: Record<ThemePreset, TranslationKey> = {
  FOREST: "theme_preset_forest",
  OCEAN: "theme_preset_ocean",
  AMBER: "theme_preset_amber",
  MATERIAL_YOU: "theme_preset_material_you",
  RED: "theme_preset_red",
  VIOLET: "theme_preset_violet",
  ROSE: "theme_preset_rose",
};
const MODE_KEYS: Record<ThemeMode, TranslationKey> = {
  SYSTEM: "theme_mode_system",
  LIGHT: "theme_mode_light",
  DARK: "theme_mode_dark",
};
const ASPECT_OPTIONS: Array<{ value: ExportAspectPreset; key: TranslationKey }> = [
  { value: "AUTO", key: "export_format_auto" },
  { value: "POST_4_5", key: "export_format_post_4_5" },
  { value: "SQUARE_1_1", key: "export_format_square_1_1" },
  { value: "STORY_9_16", key: "export_format_story_9_16" },
];

export function PngExportModal({ open, timetable, dateIso, onClose }: PngExportModalProps) {
  const { t } = useI18n();
  const { info } = useTempoStore();
  const [exportDate, setExportDate] = useState(dateIso);
  const [week, setWeek] = useState(false);
  const [layout, setLayout] = useState<ExportLayoutStyle>("LIST");
  const [layoutTouched, setLayoutTouched] = useState(false);
  const [showIcons, setShowIcons] = useState(true);
  const [showLegend, setShowLegend] = useState(false);
  const [legendTouched, setLegendTouched] = useState(false);
  const [aspect, setAspect] = useState<ExportAspectPreset>("AUTO");
  const [customWidth, setCustomWidth] = useState(1080);
  const [preset, setPreset] = useState<ThemePreset>(timetable.appearance.preset);
  const [themeMode, setThemeMode] = useState<ThemeMode>("SYSTEM");
  const [showFooter, setShowFooter] = useState(false);
  const [footerTouched, setFooterTouched] = useState(false);
  const [dimensions, setDimensions] = useState<{ w: number; h: number } | null>(null);
  const [privacy, setPrivacy] = useState<ImagePrivacy>({
    timetableName: true,
    subjectNames: true,
    locations: false,
    notes: false,
  });
  const [previewUrl, setPreviewUrl] = useState<string | null>(null);
  const [pngBlob, setPngBlob] = useState<Blob | null>(null);

  useEffect(() => {
    if (open) {
      setExportDate(dateIso);
      setPreset(timetable.appearance.preset);
      setThemeMode(timetable.appearance.mode);
    }
  }, [open, dateIso, timetable.appearance.preset, timetable.appearance.mode]);

  const handleAspectChange = (next: ExportAspectPreset) => {
    setAspect(next);
    if (!footerTouched) {
      setShowFooter(isSocialAspectPreset(next));
    }
  };

  const effectiveWidth = resolveExportWidth(aspect, customWidth);

  const plan = useMemo(
    () => scheduleImagePlan(timetable, exportDate, week, effectiveWidth, privacy),
    [timetable, exportDate, week, effectiveWidth, privacy],
  );

  useEffect(() => {
    if (!open) return;
    let cancelled = false;
    let urlToRevoke: string | null = null;

    const systemDark = typeof window !== "undefined" && window.matchMedia("(prefers-color-scheme: dark)").matches;
    const dark = themeMode === "DARK" || (themeMode === "SYSTEM" && systemDark);
    const subtitle = week
      ? t("export_week_of", { date: displayDate(plan.days[0].date) })
      : displayDate(exportDate);

    const drawCanvas = () => {
      if (cancelled) return;
      const result = renderScheduleCanvas(plan, {
        aspect,
        preset,
        dark,
        showTitle: privacy.timetableName,
        showFooter,
        subtitle,
        emptyDayLabel: t("home_nothing_scheduled"),
        moreLabel: (count) => t("export_more_items", { count }),
        layout,
        showIcons,
        showLegend,
        legendTitle: t("export_legend_title"),
      });

      setDimensions({ w: result.width, h: result.height });

      result.canvas.toBlob((blob) => {
        if (!blob) return;
        const nextUrl = URL.createObjectURL(blob);
        if (cancelled) {
          URL.revokeObjectURL(nextUrl);
          return;
        }
        setPngBlob(blob);
        urlToRevoke = nextUrl;
        setPreviewUrl(nextUrl);
      }, "image/png");
    };

    const fonts = typeof document !== "undefined" ? document.fonts : undefined;
    if (!fonts) {
      drawCanvas();
    } else {
      void (async () => {
        await ensureExportFontsReady();
        drawCanvas();
      })();
    }

    return () => {
      cancelled = true;
      if (urlToRevoke) URL.revokeObjectURL(urlToRevoke);
    };
  }, [open, plan, aspect, themeMode, preset, week, exportDate, privacy.timetableName, showFooter, layout, showIcons, showLegend]);

  const filename = sanitizePngFilename(plan.title);

  const downloadPng = () => {
    if (!pngBlob) return;
    downloadPngBlob(pngBlob, filename);
    info(t("export_saved"));
    onClose();
  };

  const sharePng = async () => {
    if (!pngBlob) return;
    const outcome = await shareOrDownloadPng(pngBlob, filename, plan.title);
    if (outcome === "aborted") return;
    if (outcome === "downloaded") {
      info(t("export_saved"));
    }
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={t("export_modal_title")}
      subtitle={dimensions ? t("export_modal_subtitle_dims", { width: dimensions.w, height: dimensions.h }) : t("export_modal_subtitle")}
      maxWidth={920}
      footer={
        <>
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>{t("action_close")}</button>
          <button type="button" className="tempo-pill-btn tonal" onClick={downloadPng}>
            <DownloadIcon size={17} />
            <span>{t("export_download_png")}</span>
          </button>
          {typeof navigator !== "undefined" && "share" in navigator && (
            <button type="button" className="tempo-pill-btn" onClick={() => void sharePng()}>
              <ShareIcon size={17} />
              <span>{t("action_share")}</span>
            </button>
          )}
        </>
      }
    >
      <div className="tempo-export-layout">
        <div className="tempo-export-controls">
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", justifyContent: "space-between" }}>
            <SegmentedChoiceGroup
              variant="segmented"
              aria-label={t("wh_schedule_view_aria")}
              value={week}
              onChange={(nextWeek) => {
                setWeek(nextWeek);
                if (!layoutTouched) {
                  const nextLayout: ExportLayoutStyle = nextWeek ? "GRID" : "LIST";
                  setLayout(nextLayout);
                  if (!legendTouched) setShowLegend(nextLayout === "GRID");
                }
              }}
              options={[
                { value: false, label: t("action_day") },
                { value: true, label: t("action_week") },
              ]}
            />
            {week && (
              <SegmentedChoiceGroup
                variant="segmented"
                aria-label={t("export_layout")}
                value={layout}
                onChange={(nextLayout) => {
                  setLayoutTouched(true);
                  setLayout(nextLayout);
                  if (!legendTouched) setShowLegend(nextLayout === "GRID");
                }}
                options={[
                  { value: "GRID" as ExportLayoutStyle, label: t("export_layout_grid") },
                  { value: "LIST" as ExportLayoutStyle, label: t("export_layout_list") },
                ]}
              />
            )}
            <input
              type="date"
              className="tempo-input"
              style={{ width: "auto" }}
              value={exportDate}
              onChange={(e) => e.target.value && setExportDate(e.target.value)}
            />
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 6 }}>
            <span className="tempo-export-section-label">{t("export_format")}</span>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
              <SegmentedChoiceGroup
                variant="chip"
                aria-label={t("export_format")}
                value={aspect}
                onChange={handleAspectChange}
                options={ASPECT_OPTIONS.map((opt) => ({ value: opt.value, label: t(opt.key) }))}
              />
              {aspect === "AUTO" && (
                <label style={{ display: "inline-flex", alignItems: "center", gap: 6, fontSize: 13 }}>
                  <span>{t("export_width")}</span>
                  <input
                    type="number"
                    min={480}
                    max={2048}
                    step={40}
                    className="tempo-input"
                    style={{ width: 92 }}
                    value={customWidth}
                    onChange={(e) => setCustomWidth(Math.max(480, Math.min(2048, Number(e.target.value) || 1080)))}
                  />
                </label>
              )}
            </div>
          </div>

          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8, flexWrap: "wrap" }}>
              <span className="tempo-export-section-label">{t("wy_onb_theme_colour")}</span>
              <SegmentedChoiceGroup
                variant="segmented"
                aria-label={t("appearance_brightness")}
                value={themeMode}
                onChange={setThemeMode}
                options={(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => ({
                  value: m,
                  label: t(MODE_KEYS[m]),
                }))}
              />
            </div>
            <SegmentedChoiceGroup
              variant="chip"
              aria-label={t("wy_onb_theme_colour")}
              value={preset}
              onChange={setPreset}
              options={PRESETS.map((p) => ({ value: p, label: t(PRESET_KEYS[p]) }))}
            />
          </div>

          <div className="tempo-settings-list">
            <TempoSwitchRow
              checked={privacy.timetableName}
              onChange={(next) => setPrivacy((p) => ({ ...p, timetableName: next }))}
            >
              <span>{t("export_timetable_name")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={privacy.subjectNames}
              onChange={(next) => setPrivacy((p) => ({ ...p, subjectNames: next }))}
            >
              <span>{t("export_subject_names")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={showIcons}
              onChange={setShowIcons}
            >
              <span>{t("export_icons")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={showLegend}
              onChange={(next) => {
                setLegendTouched(true);
                setShowLegend(next);
              }}
            >
              <span>{t("export_legend")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={privacy.locations}
              onChange={(next) => setPrivacy((p) => ({ ...p, locations: next }))}
            >
              <span>{t("export_locations")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={privacy.notes}
              onChange={(next) => setPrivacy((p) => ({ ...p, notes: next }))}
            >
              <span>{t("export_notes")}</span>
            </TempoSwitchRow>
            <TempoSwitchRow
              checked={showFooter}
              onChange={(next) => {
                setFooterTouched(true);
                setShowFooter(next);
              }}
            >
              <span>{t("export_tempo_footer")}</span>
            </TempoSwitchRow>
          </div>

          <p className="tempo-muted" style={{ margin: 0, fontSize: 12 }}>
            {t("export_privacy_note")}
          </p>
        </div>

        <div className="tempo-export-preview-stage">
          {previewUrl ? (
            <div className="tempo-export-preview-frame">
              <img
                src={previewUrl}
                alt={t("export_preview_alt")}
                style={{ maxWidth: "100%", maxHeight: "min(62vh, 540px)", width: "auto", height: "auto", display: "block", margin: "0 auto" }}
              />
            </div>
          ) : (
            <div className="tempo-muted" style={{ fontSize: 13, padding: 24 }}>
              {t("export_modal_subtitle")}
            </div>
          )}
        </div>
      </div>
    </ModalSheet>
  );
}
