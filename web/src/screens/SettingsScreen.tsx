import { useEffect, useId, useState } from "react";
import {
  Appearance,
  BlockStyle,
  collectionOwnAppearance,
  collectionProgressMode,
  displayDate,
  effectiveBreakStyle,
  ExpressiveFeel,
  isReadOnlyTimetable,
  minuteLabel,
  normalizeSeasonalTheme,
  parseMinute,
  ProgressMode,
  PURPOSE_META,
  SeasonalTheme,
  ThemeMode,
  ThemePreset,
  Timetable,
  TimetablePurpose,
  todayIsoLocal,
} from "../core/model";
import { downloadIcsFile, importIcsToTimetable } from "../core/ics";
import { PeriodPlanner } from "../core/schedule";
import { LATEST_VERSION } from "../core/releases";
import { argbToHex, hexToArgb, presetColorScheme, SEASON_METADATA, seedColorScheme } from "../design/theme";
import { LOCALE_OPTIONS, LocalePreference, TranslationKey, useI18n } from "../i18n";
import { plusPlugin } from "../plus";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { useInstallPrompt } from "../state/installPrompt";
import { useTempoStore } from "../state/store";
import { SegmentedChoiceGroup, TempoSwitch, TempoSwitchRow, ToggleChip } from "../components/AccessibleControls";
import { useSeasonalTouches } from "../components/SeasonalSnow";
import { BookmarksIcon, CalendarIcon, CheckIcon, ClockIcon, ExpandMoreIcon, EyeIcon, FlameIcon, InstallAppIcon, NewReleasesIcon, PaletteIcon, TempoPlusEmblem } from "../components/Icons";
import { HolidayMotifId, HolidayThemePreviewCard } from "../components/HolidayMotifs";
import { registerEscapeHandler, unregisterEscapeHandler } from "../components/modalStack";

type SubPage = "root" | "appearance" | "progress" | "language" | "dates" | "hours" | "periods";

function isScheduleSubPage(p: SubPage): boolean {
  return p === "dates" || p === "hours" || p === "periods";
}

const DAY_ABBR_KEYS: TranslationKey[] = [
  "weekday_short_mon",
  "weekday_short_tue",
  "weekday_short_wed",
  "weekday_short_thu",
  "weekday_short_fri",
  "weekday_short_sat",
  "weekday_short_sun",
];
const DAY_NAME_KEYS: TranslationKey[] = [
  "weekday_mon",
  "weekday_tue",
  "weekday_wed",
  "weekday_thu",
  "weekday_fri",
  "weekday_sat",
  "weekday_sun",
];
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

const HOLIDAY_OPTIONS: Array<{ id: HolidayMotifId & SeasonalTheme; label: string; dot: string; windowLabel: string }> = [
  { id: "NEW_YEARS", ...SEASON_METADATA.NEW_YEARS },
  { id: "VALENTINES", ...SEASON_METADATA.VALENTINES },
  { id: "ST_PATRICKS", ...SEASON_METADATA.ST_PATRICKS },
  { id: "EASTER", ...SEASON_METADATA.EASTER },
  { id: "HALLOWEEN", ...SEASON_METADATA.HALLOWEEN },
  { id: "BONFIRE", ...SEASON_METADATA.BONFIRE },
  { id: "CHRISTMAS", ...SEASON_METADATA.CHRISTMAS },
];

const PURPOSE_KEYS: Record<TimetablePurpose, TranslationKey> = {
  SCHOOL: "purpose_school",
  COLLEGE: "purpose_college",
  WORK: "purpose_work",
  PERSONAL: "purpose_personal",
};

const PROGRESS_KEYS: Record<ProgressMode, TranslationKey> = {
  OFF: "progress_off",
  CELEBRATIONS: "progress_celebrations",
  STREAKS: "progress_streaks",
};

export function SettingsScreen({
  timetable,
  readOnly,
  onOpenWhatsNew,
}: {
  timetable: Timetable;
  readOnly: boolean;
  onOpenWhatsNew?: () => void;
}) {
  const { t, tp, preference: localePref, setPreference: setLocalePref } = useI18n();
  const idPrefix = useId();
  const presetLabelId = `${idPrefix}-preset`;
  const feelLabelId = `${idPrefix}-feel`;
  const brightnessLabelId = `${idPrefix}-brightness`;
  const subjectBlocksLabelId = `${idPrefix}-subject-blocks`;
  const breakBlocksLabelId = `${idPrefix}-break-blocks`;
  const purposeLabelId = `${idPrefix}-purpose`;
  const humanPreset = (p: ThemePreset) => t(PRESET_KEYS[p]);
  const humanMode = (m: ThemeMode) => t(MODE_KEYS[m]);
  const humanProgress = (p: ProgressMode) => t(PROGRESS_KEYS[p]);
  const localeLabel = (code: LocalePreference) =>
    code === "system" ? t("language_system") : code === "en" ? t("language_en") : t("language_zh");
  const DAY_NAMES = DAY_NAME_KEYS.map((k) => t(k));
  const DAY_ABBR = DAY_ABBR_KEYS.map((k) => t(k));
  const {
    collection,
    update,
    select,
    setOwnAppearance,
    previewAppearance,
    setPreviewAppearance,
    clearPreviewAppearance,
    setProgress,
    setAchievements,
    importTimetable,
    info,
    showError,
  } = useTempoStore();
  const { canInstall, isInstalled, promptInstall } = useInstallPrompt();
  const { accountId, accountStatus, refreshAccountStatus, setShowPlusBadge, openPlusOnboarding } = useAccountStore();
  const entitled = isPlusEntitled(accountStatus);
  const [seasonalTouches, setSeasonalTouches] = useSeasonalTouches();
  const [plusModalOpen, setPlusModalOpen] = useState(false);
  const [profileThemeOpen, setProfileThemeOpen] = useState(false);
  const [customHexOpen, setCustomHexOpen] = useState(false);
  const [holidaysOpen, setHolidaysOpen] = useState(() => {
    const initial = collection ? collectionOwnAppearance(collection).seasonalTheme : timetable.appearance.seasonalTheme;
    return normalizeSeasonalTheme(initial) !== "AUTO";
  });
  const [plusCheckBusy, setPlusCheckBusy] = useState(false);
  const [plusNote, setPlusNote] = useState<string | null>(null);

  const [page, setPage] = useState<SubPage>(() => {
    try {
      const target = sessionStorage.getItem("tempo-settings-section");
      if (target) sessionStorage.removeItem("tempo-settings-section");
      if (target === "appearance" || target === "progress" || target === "language") {
        return target;
      }
      if (!readOnly && (target === "dates" || target === "hours" || target === "periods")) {
        return target;
      }
    } catch {
      // ignore
    }
    return "root";
  });

  const [holidayName, setHolidayName] = useState("");
  const [holidayStart, setHolidayStart] = useState(todayIsoLocal());
  const [holidayEnd, setHolidayEnd] = useState(todayIsoLocal());
  const [editingHolidayId, setEditingHolidayId] = useState<string | null>(null);

  const [dayOffDate, setDayOffDate] = useState(todayIsoLocal());
  const [dayOffName, setDayOffName] = useState("");
  const [dayOffClosed, setDayOffClosed] = useState(true);
  const [cycleWarn, setCycleWarn] = useState<string | null>(null);
  const [periodCount, setPeriodCount] = useState(Math.max(1, timetable.periods.length || 4));
  const [customPeriodName, setCustomPeriodName] = useState("");
  const [customPeriodStart, setCustomPeriodStart] = useState("09:00");
  const [customPeriodEnd, setCustomPeriodEnd] = useState("10:00");

  useEffect(() => {
    setCycleWarn(null);
  }, [page]);

  useEffect(() => {
    return () => {
      clearPreviewAppearance();
    };
  }, [clearPreviewAppearance]);

  useEffect(() => {
    if (readOnly && isScheduleSubPage(page)) {
      setPage("root");
    }
  }, [readOnly, page]);

  useEffect(() => {
    if (page === "root") return;
    const id = Symbol("settings-subpage");
    registerEscapeHandler(id, () => setPage("root"));
    return () => unregisterEscapeHandler(id);
  }, [page]);

  const ownEntry = collection?.timetables.find((entry) => !isReadOnlyTimetable(entry.timetable)) ?? null;

  const appearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;
  const progressMode = collection ? collectionProgressMode(collection) : timetable.progress;
  const achievementsOn = collection?.achievements !== false;
  const isDark =
    appearance.mode === "DARK" ||
    (appearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);

  const patchAppearance = (patch: Partial<Appearance>) => {
    void setOwnAppearance({ ...appearance, ...patch });
  };

  const activeDayAbbrs = timetable.days
    .slice()
    .sort((a, b) => a.day - b.day)
    .map((d) => DAY_ABBR[d.day - 1])
    .join(" ");

  const effectivePage: SubPage = readOnly && isScheduleSubPage(page) ? "root" : page;
  const activeSection: Exclude<SubPage, "root"> = effectivePage === "root" ? "appearance" : effectivePage;

  const renderDetailPanel = () => {
    if (activeSection === "appearance") {
      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← {t("nav_settings")}
          </button>
          <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h2 style={{ margin: 0 }}>{t("settings_appearance")}</h2>

          <div className="tempo-field">
            <span id={presetLabelId} className="tempo-field-label">{t("appearance_preset_label")}</span>
            <SegmentedChoiceGroup
              variant="card"
              className="tempo-preset-grid"
              aria-labelledby={presetLabelId}
              value={appearance.preset}
              onChange={(p) => patchAppearance({ preset: p, dynamicColour: false, customThemeSeed: null })}
              options={PRESETS.map((p) => {
                const scheme = presetColorScheme(p, isDark);
                const selected = appearance.preset === p && appearance.customThemeSeed == null;
                return {
                  value: p,
                  style: {
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: 10,
                    borderColor: selected ? "var(--md-sys-color-primary)" : undefined,
                    borderWidth: selected ? 2 : 1,
                  },
                  label: (
                    <>
                      <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                        {[scheme.primary, scheme.tertiary, scheme.surfaceContainerHigh].map((sw, idx) => (
                          <span
                            key={idx}
                            aria-hidden="true"
                            style={{
                              width: 24,
                              height: 24,
                              borderRadius: 999,
                              background: sw,
                              border: "1px solid color-mix(in srgb, var(--md-sys-color-outline) 35%, transparent)",
                            }}
                          />
                        ))}
                      </div>
                      <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", width: "100%" }}>
                        <strong style={{ fontSize: 14 }}>{humanPreset(p)}</strong>
                        <span className="tempo-muted" style={{ fontSize: 11 }}>{selected ? t("appearance_selected") : t("appearance_preset_badge")}</span>
                      </div>
                    </>
                  ),
                };
              })}
            />
          </div>

          {plusPlugin.isPluginInstalled && (() => {
            const activeShownSeason = normalizeSeasonalTheme(
              previewAppearance?.seasonalTheme ?? appearance.seasonalTheme,
            );
            const holidaySelected = activeShownSeason !== "AUTO";
            const expanded = holidaysOpen || holidaySelected;
            const activeHolidayMeta = holidaySelected
              ? HOLIDAY_OPTIONS.find((h) => h.id === activeShownSeason) ?? null
              : null;

            return (
              <div className="tempo-holiday-collapsible">
                <button
                  type="button"
                  className={`tempo-holiday-collapsible-toggle ${expanded ? "is-open" : ""}`}
                  aria-expanded={expanded}
                  onClick={() => setHolidaysOpen((prev) => !prev)}
                >
                  <div className="tempo-holiday-collapsible-title">
                    <span>Holiday &amp; Plus themes</span>
                    <span className="tempo-holiday-card-plus-badge is-inline" aria-hidden="true">+</span>
                    {activeHolidayMeta && (
                      <span className="tempo-holiday-active-pill">
                        {activeHolidayMeta.label}
                      </span>
                    )}
                  </div>
                  <span className={`tempo-holiday-chevron ${expanded ? "is-open" : ""}`} aria-hidden="true">
                    <ExpandMoreIcon size={18} />
                  </span>
                </button>

                {expanded && (
                  <div className="tempo-holiday-collapsible-body">
                    <div className="tempo-holiday-grid">
                      {HOLIDAY_OPTIONS.map((opt) => {
                        const selected = activeShownSeason === opt.id;
                        return (
                          <HolidayThemePreviewCard
                            key={opt.id}
                            id={opt.id}
                            label={opt.label}
                            subtitle={opt.windowLabel}
                            dark={isDark}
                            selected={selected}
                            showPlusBadge
                            onClick={() => {
                              if (!entitled) {
                                setPreviewAppearance({
                                  ...appearance,
                                  seasonalTheme: opt.id,
                                  customThemeSeed: null,
                                  dynamicColour: false,
                                });
                                return;
                              }
                              if (!seasonalTouches) {
                                setSeasonalTouches(true);
                              }
                              patchAppearance({
                                seasonalTheme: opt.id,
                                customThemeSeed: null,
                              });
                            }}
                          />
                        );
                      })}
                    </div>
                    <div className="tempo-holiday-footer-row">
                      <span className="tempo-muted" style={{ fontSize: 11.5 }}>
                        {entitled
                          ? "Tap any holiday to apply year-round, or switch back to Auto (calendar)."
                          : "Tap any holiday to live-preview — Get Tempo Plus to keep it year-round."}
                      </span>
                      {holidaySelected && (
                        <button
                          type="button"
                          className="tempo-choice-chip"
                          style={{ height: 30, fontSize: 12, padding: "0 11px", flexShrink: 0 }}
                          onClick={() => {
                            if (!entitled) {
                              clearPreviewAppearance();
                            } else {
                              patchAppearance({ seasonalTheme: "AUTO" });
                            }
                          }}
                        >
                          Use Auto (calendar)
                        </button>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })()}

          {plusPlugin.isPluginInstalled && (
            <div className="tempo-custom-theme-row">
              <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0, flex: 1 }}>
                {(() => {
                  const activeSeed = appearance.customThemeSeed;
                  const seedPreview =
                    activeSeed != null ? seedColorScheme(activeSeed, isDark) : null;
                  return (
                    <span
                      className="tempo-custom-hex-dot"
                      style={{
                        width: 28,
                        height: 28,
                        background: seedPreview
                          ? seedPreview.primary
                          : "conic-gradient(#ffb6c6, #ffd59b, #b7f397, #a2dfff, #d3bcff, #ffb6c6)",
                      }}
                      aria-hidden="true"
                    />
                  );
                })()}
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 700, fontSize: 14 }}>Custom HEX theme</div>
                  <div className="tempo-muted" style={{ fontSize: 12 }}>
                    {appearance.customThemeSeed != null
                      ? entitled
                        ? `Active: ${argbToHex(appearance.customThemeSeed).toUpperCase()}`
                        : `Saved (${argbToHex(appearance.customThemeSeed).toUpperCase()}) · requires active Tempo Plus`
                      : entitled
                        ? "Seed the entire app with any hex colour"
                        : "Available with Tempo Plus"}
                  </div>
                </div>
              </div>
              <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                {appearance.customThemeSeed != null && (
                  <button
                    type="button"
                    className="tempo-choice-chip"
                    onClick={() => patchAppearance({ customThemeSeed: null })}
                  >
                    Clear
                  </button>
                )}
                <button
                  type="button"
                  className={entitled ? "tempo-pill-btn tonal" : "tempo-badge-pill tempo-badge-plus-cta"}
                  style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
                  onClick={() => setCustomHexOpen(true)}
                >
                  {entitled ? (appearance.customThemeSeed != null ? "Change" : "Pick colour") : "Preview"}
                </button>
              </div>
            </div>
          )}

          <div className="tempo-field">
            <span id={brightnessLabelId} className="tempo-field-label">{t("appearance_brightness")}</span>
            <SegmentedChoiceGroup
              variant="segmented"
              aria-labelledby={brightnessLabelId}
              value={appearance.mode}
              onChange={(m) => patchAppearance({ mode: m })}
              options={(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => ({
                value: m,
                label: humanMode(m),
              }))}
            />
          </div>

          <div className="tempo-field">
            <span id={feelLabelId} className="tempo-field-label">{t("appearance_feel")}</span>
            <SegmentedChoiceGroup
              variant="card"
              className=""
              style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}
              aria-labelledby={feelLabelId}
              value={appearance.feel}
              onChange={(f) => patchAppearance({ feel: f })}
              options={([
                ["EXPRESSIVE", t("feel_expressive"), t("feel_expressive_desc")],
                ["CALM", t("feel_calm"), t("feel_calm_desc")],
              ] as Array<[ExpressiveFeel, string, string]>).map(([f, title, desc]) => ({
                value: f,
                style: {
                  flexDirection: "column",
                  alignItems: "flex-start",
                  gap: 4,
                  borderColor: appearance.feel === f ? "var(--md-sys-color-primary)" : undefined,
                  borderWidth: appearance.feel === f ? 2 : 1,
                },
                label: (
                  <>
                    <strong>{title}</strong>
                    <span className="tempo-muted" style={{ fontSize: 12 }}>{desc}</span>
                  </>
                ),
              }))}
            />
          </div>

          <div className="tempo-field">
            <span id={subjectBlocksLabelId} className="tempo-field-label">{t("appearance_subject_blocks")}</span>
            <SegmentedChoiceGroup
              variant="segmented"
              aria-labelledby={subjectBlocksLabelId}
              value={appearance.blockStyle}
              onChange={(s) => patchAppearance({ blockStyle: s })}
              options={(["FILLED", "OUTLINED"] as BlockStyle[]).map((s) => ({
                value: s,
                label: s === "FILLED" ? t("appearance_filled") : t("appearance_outlined"),
              }))}
            />
          </div>

          <div className="tempo-field">
            <span id={breakBlocksLabelId} className="tempo-field-label">{t("appearance_break_blocks")}</span>
            <SegmentedChoiceGroup
              variant="segmented"
              aria-labelledby={breakBlocksLabelId}
              value={effectiveBreakStyle(appearance)}
              onChange={(s) => patchAppearance({ breakStyle: s })}
              options={(["FILLED", "OUTLINED"] as BlockStyle[]).map((s) => ({
                value: s,
                label: s === "FILLED" ? t("appearance_filled") : t("appearance_outlined"),
              }))}
            />
          </div>

          <TempoSwitchRow
            checked={appearance.showIcons}
            onChange={(next) => patchAppearance({ showIcons: next })}
          >
            <span>{t("appearance_show_icons")}</span>
          </TempoSwitchRow>

          <TempoSwitchRow
            checked={appearance.showLocations}
            onChange={(next) => patchAppearance({ showLocations: next })}
          >
            <span>{t("appearance_show_locations")}</span>
          </TempoSwitchRow>

          <TempoSwitchRow
            checked={seasonalTouches}
            onChange={(next) => setSeasonalTouches(next)}
          >
            <div style={{ display: "flex", flexDirection: "column", gap: 2 }}>
              <span>{t("appearance_seasonal_touches")}</span>
              <span className="tempo-muted" style={{ fontSize: 12 }}>
                {t("appearance_seasonal_touches_desc")}
              </span>
            </div>
          </TempoSwitchRow>
        </section>
        </>
      );
    }

    if (activeSection === "language") {
      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← {t("nav_settings")}
          </button>
          <p className="tempo-muted" style={{ margin: "0 0 8px", fontSize: 13 }}>
            {t("language_description")}
          </p>
          <div className="tempo-settings-list">
            {LOCALE_OPTIONS.map((option) => (
              <button
                key={option.code}
                type="button"
                className="tempo-settings-row"
                style={localePref === option.code ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
                onClick={() => setLocalePref(option.code)}
              >
                <span style={{ fontWeight: 700 }}>{localeLabel(option.code)}</span>
                {localePref === option.code && (
                  <span style={{ color: "var(--md-sys-color-primary)" }}><CheckIcon size={18} /></span>
                )}
              </button>
            ))}
          </div>
        </>
      );
    }

    if (activeSection === "progress") {
      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← {t("nav_settings")}
          </button>
          <div className="tempo-settings-list">
          {([
            ["OFF", t("progress_off")],
            ["CELEBRATIONS", t("progress_celebrations")],
            ["STREAKS", t("progress_streaks")],
          ] as const).map(([val, title]) => (
            <button
              key={val}
              type="button"
              className="tempo-settings-row"
              style={progressMode === val ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
              onClick={() => void setProgress(val as ProgressMode)}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                <FlameIcon size={18} />
                <span style={{ fontWeight: 700 }}>{title}</span>
              </div>
              {progressMode === val && (
                <span style={{ color: "var(--md-sys-color-primary)" }}><CheckIcon size={18} /></span>
              )}
            </button>
          ))}
          <TempoSwitchRow
            checked={achievementsOn && progressMode !== "OFF"}
            disabled={progressMode === "OFF"}
            onChange={(next) => void setAchievements(next)}
          >
            <span>{t("settings_achievement_notices")}</span>
          </TempoSwitchRow>
          </div>
        </>
      );
    }

    if (activeSection === "dates" && !readOnly) {
      const highestAssignedWeek = Math.max(
        0,
        ...timetable.sessions.map((s) => s.cycleWeek ?? 0),
        ...timetable.breaks.map((b) => b.cycleWeek ?? 0),
      );

      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← {t("nav_settings")}
          </button>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0 }}>{t("dates_week_cycle")}</h2>
          {cycleWarn && (
            <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
              {cycleWarn}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="cyc-weeks">{t("dates_cycle_length")}</label>
              <input
                id="cyc-weeks"
                type="number"
                min={1}
                max={52}
                className="tempo-input"
                value={timetable.cycle.weeks}
                onChange={(e) => {
                  const w = Math.max(1, Math.min(52, Number(e.target.value) || 1));
                  if (highestAssignedWeek > w) {
                    setCycleWarn(t("dates_cycle_warn", { week: highestAssignedWeek }));
                    return;
                  }
                  setCycleWarn(null);
                  void update("Updated cycle length", (t) => ({
                    ...t,
                    cycle: { ...t.cycle, weeks: w },
                  }));
                }}
              />
            </div>
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="cyc-anchor">{t("dates_anchor_date")}</label>
              <input
                id="cyc-anchor"
                type="date"
                className="tempo-input"
                value={timetable.cycle.anchorDate}
                onChange={(e) => {
                  if (!e.target.value) return;
                  void update("Updated anchor date", (t) => ({
                    ...t,
                    cycle: { ...t.cycle, anchorDate: e.target.value },
                  }));
                }}
              />
            </div>
          </div>
        </section>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0 }}>{t("dates_holidays")}</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input className="tempo-input" style={{ flex: "1 1 160px" }} aria-label={t("dates_holiday_placeholder")} placeholder={t("dates_holiday_placeholder")} value={holidayName} onChange={(e) => setHolidayName(e.target.value)} />
            <input type="date" className="tempo-input" style={{ width: "auto" }} aria-label={`${t("dates_holidays")} ${t("wy_ed_start")}`} value={holidayStart} onChange={(e) => setHolidayStart(e.target.value)} />
            <input type="date" className="tempo-input" style={{ width: "auto" }} aria-label={`${t("dates_holidays")} ${t("wy_ed_end")}`} value={holidayEnd} onChange={(e) => setHolidayEnd(e.target.value)} />
            <button
              type="button"
              className="tempo-pill-btn"
              disabled={!holidayName.trim() || holidayEnd < holidayStart}
              onClick={() => {
                const clean = holidayName.trim();
                const id = editingHolidayId ?? crypto.randomUUID();
                void update(`${editingHolidayId ? "Updated" : "Added"} holiday ${clean}`, (t) => ({
                  ...t,
                  holidays: [
                    ...t.holidays.filter((x) => x.id !== id),
                    { id, name: clean, startDate: holidayStart, endDate: holidayEnd },
                  ],
                }));
                setHolidayName("");
                setEditingHolidayId(null);
              }}
            >
              {editingHolidayId ? t("action_save") : t("action_add")}
            </button>
          </div>
          {timetable.holidays.map((h) => (
            <div key={h.id} className="tempo-settings-row" style={{ cursor: "default" }}>
              <button
                type="button"
                style={{ border: "none", background: "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", flex: 1 }}
                onClick={() => {
                  setEditingHolidayId(h.id);
                  setHolidayName(h.name);
                  setHolidayStart(h.startDate);
                  setHolidayEnd(h.endDate);
                }}
              >
                <strong>{h.name}</strong>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{displayDate(h.startDate)} – {displayDate(h.endDate)}</div>
              </button>
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={() => void update(`Removed ${h.name}`, (t) => ({ ...t, holidays: t.holidays.filter((x) => x.id !== h.id) }))}
              >
                {t("action_delete")}
              </button>
            </div>
          ))}
        </section>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0 }}>{t("dates_exceptions_title")}</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input type="date" className="tempo-input" style={{ width: "auto" }} aria-label={t("wh_date")} value={dayOffDate} onChange={(e) => setDayOffDate(e.target.value)} />
            <input className="tempo-input" style={{ flex: "1 1 160px" }} aria-label={t("dates_label_placeholder")} placeholder={t("dates_label_placeholder")} value={dayOffName} onChange={(e) => setDayOffName(e.target.value)} />
            <ToggleChip
              pressed={dayOffClosed}
              onToggle={() => setDayOffClosed((v) => !v)}
            >
              {dayOffClosed ? t("dates_day_off") : t("dates_custom_schedule")}
            </ToggleChip>
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                const existing = timetable.exceptions.find((x) => x.date === dayOffDate);
                void update(`Updated ${displayDate(dayOffDate)}`, (t) => ({
                  ...t,
                  exceptions: [
                    ...t.exceptions.filter((x) => x.date !== dayOffDate),
                    {
                      date: dayOffDate,
                      name: dayOffName.trim(),
                      closed: dayOffClosed,
                      sessions: dayOffClosed ? [] : existing?.sessions ?? [],
                      breaks: dayOffClosed ? [] : existing?.breaks ?? [],
                    },
                  ],
                }));
                setDayOffName("");
              }}
            >
              {t("dates_save_date")}
            </button>
          </div>
          {timetable.exceptions.map((ex) => (
            <div key={ex.date} className="tempo-settings-row" style={{ cursor: "default" }}>
              <button
                type="button"
                style={{ border: "none", background: "transparent", color: "inherit", font: "inherit", textAlign: "left", cursor: "pointer", flex: 1 }}
                onClick={() => {
                  setDayOffDate(ex.date);
                  setDayOffName(ex.name);
                  setDayOffClosed(ex.closed);
                }}
              >
                <strong>{displayDate(ex.date)}</strong>
                <div className="tempo-muted" style={{ fontSize: 12 }}>
                  {ex.closed ? `${t("dates_closed")}${ex.name ? ` · ${ex.name}` : ""}` : `${t("dates_custom_sessions", { count: ex.sessions.length })}${ex.name ? ` · ${ex.name}` : ""}`}
                </div>
              </button>
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={() => void update("Removed exception", (t) => ({ ...t, exceptions: t.exceptions.filter((x) => x.date !== ex.date) }))}
              >
                {t("action_clear")}
              </button>
            </div>
          ))}
        </section>
        </>
      );
    }

    if (activeSection === "hours" && !readOnly) {
      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← {t("nav_settings")}
          </button>
          <div className="tempo-settings-list">
          {DAY_NAMES.map((dayName, idx) => {
            const day = idx + 1;
            const entry = timetable.days.find((d) => d.day === day);
            const dayLabelId = `${idPrefix}-hours-day-${day}`;
            return (
              <div key={dayName} className="tempo-settings-row" style={{ cursor: "default", flexWrap: "wrap" }}>
                <div id={dayLabelId} style={{ minWidth: 110, fontWeight: 700 }}>{dayName}</div>
                {entry ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="time"
                      className="tempo-input"
                      aria-label={`${dayName} ${t("wy_ed_start")}`}
                      style={{ width: "auto", padding: "6px 10px" }}
                      value={minuteLabel(entry.time.start)}
                      onChange={(e) => {
                        const s = parseMinute(e.target.value);
                        if (s !== null && s < entry.time.end) {
                          void update(`Updated ${dayName} hours`, (t) => ({
                            ...t,
                            days: t.days.map((d) => (d.day === day ? { ...d, time: { ...d.time, start: s } } : d)),
                          }));
                        }
                      }}
                    />
                    <span>–</span>
                    <input
                      type="time"
                      className="tempo-input"
                      aria-label={`${dayName} ${t("wy_ed_end")}`}
                      style={{ width: "auto", padding: "6px 10px" }}
                      value={minuteLabel(entry.time.end)}
                      onChange={(e) => {
                        const en = parseMinute(e.target.value);
                        if (en !== null && en > entry.time.start) {
                          void update(`Updated ${dayName} hours`, (t) => ({
                            ...t,
                            days: t.days.map((d) => (d.day === day ? { ...d, time: { ...d.time, end: en } } : d)),
                          }));
                        }
                      }}
                    />
                  </div>
                ) : (
                  <span className="tempo-muted">{t("action_off")}</span>
                )}
                <TempoSwitch
                  checked={Boolean(entry)}
                  aria-labelledby={dayLabelId}
                  onChange={() => {
                    void update(`Toggled ${dayName}`, (t) => ({
                      ...t,
                      days: entry
                        ? t.days.filter((d) => d.day !== day)
                        : [...t.days, { day, time: { start: 540, end: 990 } }].sort((a, b) => a.day - b.day),
                    }));
                  }}
                />
              </div>
            );
          })}
          </div>
        </>
      );
    }

    if (readOnly) {
      return null;
    }

    return (
      <>
        <button
          type="button"
          className="tempo-pill-btn outlined tempo-mobile-only-back"
          style={{ alignSelf: "flex-start" }}
          onClick={() => setPage("root")}
        >
          ← {t("nav_settings")}
        </button>
        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0 }}>{t("settings_periods")}</h2>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="number"
              min={1}
              max={10}
              aria-label={t("wy_onb_periods_per_day")}
              className="tempo-input"
              style={{ width: 96 }}
              value={periodCount}
              onChange={(e) => setPeriodCount(Math.max(1, Math.min(10, Number(e.target.value) || 1)))}
            />
            <button
              type="button"
              className="tempo-pill-btn"
              onClick={() => {
                const daySpan = timetable.days[0]?.time ?? { start: 540, end: 990 };
                const activeDays = timetable.days.map((d) => d.day);
                const plan = PeriodPlanner.plan(daySpan, periodCount, { break_: 20, lunch: 50, changeover: 10 }, activeDays.length ? activeDays : [1, 2, 3, 4, 5]);
                if (plan) {
                  void update("Generated periods", (t) => ({ ...t, periods: plan.periods, breaks: plan.breaks }));
                }
              }}
            >
              {t("periods_generate")}
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 10 }}>
            <input className="tempo-input" style={{ flex: "1 1 120px" }} aria-label={t("library_name")} placeholder={t("periods_placeholder", { number: timetable.periods.length + 1 })} value={customPeriodName} onChange={(e) => setCustomPeriodName(e.target.value)} />
            <input type="time" className="tempo-input" style={{ width: "auto" }} aria-label={t("wy_ed_start")} value={customPeriodStart} onChange={(e) => setCustomPeriodStart(e.target.value)} />
            <input type="time" className="tempo-input" style={{ width: "auto" }} aria-label={t("wy_ed_end")} value={customPeriodEnd} onChange={(e) => setCustomPeriodEnd(e.target.value)} />
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                const s = parseMinute(customPeriodStart);
                const en = parseMinute(customPeriodEnd);
                if (s === null || en === null || en <= s) return;
                const pName = customPeriodName.trim() || t("periods_placeholder", { number: timetable.periods.length + 1 });
                void update(`Added ${pName}`, (t) => ({
                  ...t,
                  periods: [...t.periods, { id: crypto.randomUUID(), name: pName, time: { start: s, end: en }, location: "", colour: null }],
                }));
                setCustomPeriodName("");
              }}
            >
              {t("periods_add")}
            </button>
          </div>

          {timetable.periods.map((p) => (
            <div key={p.id} className="tempo-settings-row" style={{ cursor: "default" }}>
              <div>
                <strong>{p.name}</strong>
                <div className="tempo-muted" style={{ fontSize: 13 }}>{minuteLabel(p.time.start)}–{minuteLabel(p.time.end)}</div>
              </div>
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={() => void update(`Removed ${p.name}`, (t) => ({ ...t, periods: t.periods.filter((x) => x.id !== p.id) }))}
              >
                {t("action_delete")}
              </button>
            </div>
          ))}
        </section>
      </>
    );
  };

  return (
    <div className={`tempo-two-pane ${effectivePage === "root" ? "is-root" : "has-detail"}`}>
      <div className="tempo-two-pane-list">
        <div className="tempo-field-label" style={{ color: "var(--md-sys-color-primary)", marginBottom: -4 }}>{t("settings_section_app")}</div>
        <div className="tempo-settings-list">
          <button
            type="button"
            className={`tempo-settings-row ${activeSection === "appearance" ? "is-active-desktop" : ""}`}
            onClick={() => setPage("appearance")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <PaletteIcon size={19} />
              <div>
                <div style={{ fontWeight: 700 }}>{t("settings_appearance")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>
                  {humanPreset(appearance.preset)} · {humanMode(appearance.mode)}
                </div>
              </div>
            </div>
            <span>→</span>
          </button>
          <button
            type="button"
            className={`tempo-settings-row ${activeSection === "progress" ? "is-active-desktop" : ""}`}
            onClick={() => setPage("progress")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <FlameIcon size={19} />
              <div>
                <div style={{ fontWeight: 700 }}>{t("settings_progress")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>{humanProgress(progressMode)}</div>
              </div>
            </div>
            <span>→</span>
          </button>
          <button
            type="button"
            className={`tempo-settings-row ${activeSection === "language" ? "is-active-desktop" : ""}`}
            onClick={() => setPage("language")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <span aria-hidden="true" style={{ fontSize: 18, lineHeight: 1 }}>🌐</span>
              <div>
                <div style={{ fontWeight: 700 }}>{t("settings_language")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>{localeLabel(localePref)}</div>
              </div>
            </div>
            <span>→</span>
          </button>
          <button
            type="button"
            className="tempo-settings-row"
            onClick={() => onOpenWhatsNew?.()}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <NewReleasesIcon size={19} />
              <div>
                <div style={{ fontWeight: 700 }}>{t("settings_whats_new")}</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>
                  {t("settings_version_label", { version: LATEST_VERSION })}
                </div>
              </div>
            </div>
            <span>→</span>
          </button>
          {canInstall && !isInstalled && (
            <button
              type="button"
              className="tempo-settings-row"
              onClick={() => void promptInstall()}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <InstallAppIcon size={19} />
                <div>
                  <div style={{ fontWeight: 700 }}>{t("settings_install_app")}</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>
                    {t("settings_install_app_desc")}
                  </div>
                </div>
              </div>
              <span>→</span>
            </button>
          )}
        </div>

        {readOnly ? (
          <section
            aria-label={t("wh_view_only")}
            className="tempo-readonly-banner"
            style={{ borderRadius: 22 }}
          >
            <div className="tempo-readonly-banner-main">
              <span className="tempo-readonly-banner-icon" aria-hidden="true">
                <EyeIcon size={18} />
              </span>
              <div className="tempo-readonly-banner-text">
                <span className="tempo-readonly-banner-title">
                  {timetable.person
                    ? t("wh_viewing_friend_timetable", { name: timetable.person })
                    : t("wh_viewing_timetable", { name: timetable.name })}
                </span>
                <span className="tempo-readonly-banner-subtitle">
                  {t("settings_view_only_notice")}
                </span>
              </div>
            </div>
            {ownEntry && (
              <button
                type="button"
                className="tempo-pill-btn tempo-pressable"
                style={{ height: 34, fontSize: 12, padding: "0 16px", flexShrink: 0 }}
                onClick={() => void select(ownEntry.id)}
              >
                {t("wh_switch_to_mine")}
              </button>
            )}
          </section>
        ) : (
          <div className="tempo-settings-list">
            <div className="tempo-field-label" style={{ color: "var(--md-sys-color-primary)", marginTop: 8 }}>{timetable.name}</div>
            <div className="tempo-bento-card" style={{ padding: 14 }}>
              <span id={purposeLabelId} className="tempo-field-label">{t("settings_timetable_for")}</span>
              <SegmentedChoiceGroup
                variant="chip"
                aria-labelledby={purposeLabelId}
                style={{ marginTop: 8 }}
                value={timetable.purpose}
                onChange={(p) => void update(`Changed purpose to ${PURPOSE_META[p].label}`, (t) => ({ ...t, purpose: p }))}
                options={(["SCHOOL", "COLLEGE", "WORK", "PERSONAL"] as TimetablePurpose[]).map((p) => ({
                  value: p,
                  label: t(PURPOSE_KEYS[p]),
                }))}
              />
            </div>
            <button
              type="button"
              className={`tempo-settings-row ${activeSection === "dates" ? "is-active-desktop" : ""}`}
              onClick={() => setPage("dates")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <CalendarIcon size={19} />
                <div>
                  <div style={{ fontWeight: 700 }}>{t("settings_schedule")}</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>
                    {t("settings_cycle_weeks", { count: timetable.cycle.weeks })} · {t("settings_holidays_count", { count: timetable.holidays.length })}
                  </div>
                </div>
              </div>
              <span>→</span>
            </button>
            <button
              type="button"
              className={`tempo-settings-row ${activeSection === "hours" ? "is-active-desktop" : ""}`}
              onClick={() => setPage("hours")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <ClockIcon size={19} />
                <div>
                  <div style={{ fontWeight: 700 }}>{t("settings_hours")}</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>{activeDayAbbrs || t("action_off")}</div>
                </div>
              </div>
              <span>→</span>
            </button>
            <button
              type="button"
              className={`tempo-settings-row ${activeSection === "periods" ? "is-active-desktop" : ""}`}
              onClick={() => setPage("periods")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <BookmarksIcon size={19} />
                <div>
                  <div style={{ fontWeight: 700 }}>{t("settings_periods")}</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>
                    {timetable.periods.length === 0 ? t("action_off") : tp("count_periods_one", "count_periods_other", timetable.periods.length)}
                  </div>
                </div>
              </div>
              <span>→</span>
            </button>
            {plusPlugin.isPluginInstalled && (
              <>
                <button
                  type="button"
                  className="tempo-settings-row"
                  onClick={() => window.dispatchEvent(new CustomEvent("tempo:open-assignments"))}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                    <CheckIcon size={19} />
                    <div>
                      <div style={{ fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>Assignments</span>
                        {!entitled && <span className="tempo-plus-inline-pip" aria-hidden="true">+</span>}
                      </div>
                      <div className="tempo-muted" style={{ fontSize: 13 }}>
                        {(timetable.assignments ?? []).filter((a) => !a.completed).length} upcoming homework items
                      </div>
                    </div>
                  </div>
                  <span>→</span>
                </button>
                <div className="tempo-settings-row" style={{ cursor: "default", flexWrap: "wrap", gap: 8 }}>
                  <div style={{ display: "flex", alignItems: "center", gap: 12, flex: "1 1 180px" }}>
                    <CalendarIcon size={19} />
                    <div>
                      <div style={{ fontWeight: 700, display: "inline-flex", alignItems: "center", gap: 6 }}>
                        <span>Calendar (.ics) sync</span>
                        {!entitled && <span className="tempo-plus-inline-pip" aria-hidden="true">+</span>}
                      </div>
                      <div className="tempo-muted" style={{ fontSize: 13 }}>
                        Export or import RFC 5545 calendars
                      </div>
                    </div>
                  </div>
                  <div style={{ display: "flex", gap: 6 }}>
                    <button
                      type="button"
                      className="tempo-choice-chip"
                      onClick={() => {
                        if (!entitled) {
                          setPlusModalOpen(true);
                          return;
                        }
                        const input = document.createElement("input");
                        input.type = "file";
                        input.accept = ".ics,text/calendar";
                        input.onchange = async () => {
                          const file = input.files?.[0];
                          if (!file) return;
                          try {
                            const text = await file.text();
                            const baseName = file.name.replace(/\.ics$/i, "").trim() || "Imported calendar";
                            const parsed = importIcsToTimetable(text, baseName);
                            if (parsed.sessions.length === 0 && (parsed.assignments?.length ?? 0) === 0) {
                              showError("No events found in this .ics calendar file.");
                              return;
                            }
                            await importTimetable(parsed, null);
                            info(`Imported ${parsed.name}`);
                          } catch (e) {
                            showError(e instanceof Error ? e.message : "Could not parse .ics file.");
                          }
                        };
                        input.click();
                      }}
                    >
                      Import
                    </button>
                    <button
                      type="button"
                      className="tempo-choice-chip"
                      onClick={() => {
                        if (!entitled) {
                          setPlusModalOpen(true);
                          return;
                        }
                        downloadIcsFile(timetable);
                        info(`Exported ${timetable.name}.ics`);
                      }}
                    >
                      Export
                    </button>
                  </div>
                </div>
              </>
            )}
          </div>
        )}

        <section
          className={
            plusPlugin.isPluginInstalled
              ? "tempo-plus-vibrant-card tempo-plus-settings-card"
              : "tempo-bento-card tempo-plus-settings-card"
          }
          style={{ display: "flex", flexDirection: "column", gap: 10 }}
        >
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}>
            <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
              <button
                type="button"
                onClick={() => setPlusModalOpen(true)}
                aria-label="Tempo Plus"
                style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer", display: "inline-flex" }}
              >
                <TempoPlusEmblem size={40} variant="gold" />
              </button>
              <div>
                <h2 style={{ margin: 0, fontSize: 17 }}>Tempo Plus</h2>
                <div className={plusPlugin.isPluginInstalled ? "tempo-plus-vibrant-sub" : "tempo-muted"} style={{ fontSize: 12 }}>
                  {entitled
                    ? `Active${accountStatus?.plus.seq != null ? ` · #${accountStatus.plus.seq}${accountStatus.plus.seq >= 0 && accountStatus.plus.seq <= 10 ? " · Early Supporter" : ""}` : ""}`
                    : plusPlugin.isPluginInstalled
                      ? "$5 one-time on GitHub Sponsors · Web & Android"
                      : "Available on Google Play and Tempo Web"}
                </div>
              </div>
            </div>
            <button
              type="button"
              className={
                entitled
                  ? "tempo-pill-btn tonal"
                  : plusPlugin.isPluginInstalled
                    ? "tempo-pill-btn tempo-plus-cta-btn"
                    : "tempo-pill-btn"
              }
              style={{ height: 34, padding: "0 14px", fontSize: 12.5 }}
              onClick={() => setPlusModalOpen(true)}
            >
              {entitled ? "Manage" : plusPlugin.isPluginInstalled ? "Explore" : "Learn more"}
            </button>
          </div>

          {entitled && accountStatus?.plus ? (
            <>
              <TempoSwitchRow
                checked={accountStatus.plus.showBadge}
                onChange={(next) => void setShowPlusBadge(next).catch(() => setPlusNote("Could not update badge setting."))}
              >
                <span>Show + supporter badge next to name</span>
              </TempoSwitchRow>
              {plusPlugin.isPluginInstalled && (
                <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
                  {plusPlugin.ProfileThemeModal && (
                    <button
                      type="button"
                      className="tempo-choice-chip tempo-pressable"
                      onClick={() => setProfileThemeOpen(true)}
                    >
                      <PaletteIcon size={14} />
                      <span>Profile theme</span>
                    </button>
                  )}
                  <button
                    type="button"
                    className="tempo-choice-chip tempo-pressable"
                    onClick={() => openPlusOnboarding()}
                  >
                    <span>Replay Plus welcome</span>
                  </button>
                </div>
              )}
            </>
          ) : plusPlugin.isPluginInstalled && accountId ? (
            <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <button
                type="button"
                className="tempo-text-action"
                disabled={plusCheckBusy}
                onClick={async () => {
                  setPlusCheckBusy(true);
                  setPlusNote(null);
                  try {
                    const next = await refreshAccountStatus();
                    setPlusNote(
                      next?.plus.active
                        ? "Tempo Plus restored!"
                        : "No active Tempo Plus entitlement found yet.",
                    );
                  } finally {
                    setPlusCheckBusy(false);
                  }
                }}
              >
                {plusCheckBusy ? "Checking…" : "Restore purchases"}
              </button>
              {plusNote && <span className="tempo-muted" style={{ fontSize: 12 }}>{plusNote}</span>}
            </div>
          ) : (
            <p className={plusPlugin.isPluginInstalled ? "tempo-plus-vibrant-sub" : "tempo-muted"} style={{ margin: 0, fontSize: 12.5, lineHeight: 1.45 }}>
              {plusPlugin.isPluginInstalled
                ? "Custom HEX, profile palettes & shapes, holiday themes, assignments, .ics sync & extra exports."
                : "Plus extras aren't bundled in this open-source build. All core features remain free."}
            </p>
          )}
        </section>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>{t("settings_about_author")}</h2>
            <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>
              {t("settings_about_web_version", { version: LATEST_VERSION })}
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <button
              type="button"
              className="tempo-pill-btn tonal tempo-pressable"
              onClick={() => onOpenWhatsNew?.()}
            >
              {t("settings_whats_new")}
            </button>
            <a className="tempo-pill-btn outlined" href="https://github.com/sponsors/XDanfr" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              {t("settings_sponsor")}
            </a>
            <a className="tempo-text-action" href="https://github.com/XDanfr/Tempo" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              {t("settings_github")}
            </a>
            <a className="tempo-text-action" href="https://xdan.cc/tempo/privacy/" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              {t("settings_privacy")}
            </a>
          </div>
        </section>
      </div>

      <div className="tempo-two-pane-detail">
        {renderDetailPanel()}
      </div>

      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} />
      {plusPlugin.ProfileThemeModal && (
        <plusPlugin.ProfileThemeModal
          open={profileThemeOpen}
          onClose={() => setProfileThemeOpen(false)}
        />
      )}
      <plusPlugin.CustomHexPicker
        open={customHexOpen}
        title={entitled ? "Custom theme colour" : "Preview custom theme colour"}
        previewMode={!entitled}
        initialArgb={
          (previewAppearance?.customThemeSeed ?? appearance.customThemeSeed) ??
          hexToArgb(presetColorScheme(appearance.preset, isDark).primary)
        }
        onPreview={(argb) => {
          if (!entitled) {
            setPreviewAppearance({ ...appearance, customThemeSeed: argb, dynamicColour: false });
          }
        }}
        onPick={(argb) => {
          if (entitled) {
            patchAppearance({ customThemeSeed: argb, dynamicColour: false });
          } else {
            setPreviewAppearance({ ...appearance, customThemeSeed: argb, dynamicColour: false });
          }
        }}
        onClose={() => {
          setCustomHexOpen(false);
          if (!entitled) clearPreviewAppearance();
        }}
      />
    </div>
  );
}
