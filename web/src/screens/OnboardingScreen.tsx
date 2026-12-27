import { useId, useMemo, useRef, useState } from "react";
import { decodeTransferBytes } from "../core/codec";
import {
  BlockStyle,
  ExpressiveFeel,
  isScopedTimetableSetup,
  minuteLabel,
  onboardingStepIds,
  parseMinute,
  ProgressMode,
  PURPOSE_META,
  shouldContinueOnboardingAfterAccount,
  Subject,
  suggestedSubjectIcon,
  ThemeMode,
  ThemePreset,
  TimeSpan,
  Timetable,
  TimetablePurpose,
  todayIsoLocal,
} from "../core/model";
import { PeriodPlanner } from "../core/schedule";
import { argbToHex, SUBJECT_COLOURS, subjectForeground } from "../design/theme";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { localizedSubjectWord, useI18n } from "../i18n";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { SegmentedChoiceGroup, TempoSwitchRow, ToggleChip, ToggleChipGroup } from "../components/AccessibleControls";
import { CheckIcon, KeyIcon, SpinningShapeBadge } from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { SubjectIconSvg } from "../components/SubjectIconSvg";

const PURPOSE_DEFAULTS: Record<TimetablePurpose, TimeSpan> = {
  SCHOOL: { start: 525, end: 915 },
  COLLEGE: { start: 540, end: 990 },
  WORK: { start: 540, end: 1050 },
  PERSONAL: { start: 480, end: 1320 },
};

const PURPOSE_SUBTITLE_KEYS: Record<TimetablePurpose, "wy_onb_sub_school" | "wy_onb_sub_college" | "wy_onb_sub_work" | "wy_onb_sub_personal"> = {
  SCHOOL: "wy_onb_sub_school",
  COLLEGE: "wy_onb_sub_college",
  WORK: "wy_onb_sub_work",
  PERSONAL: "wy_onb_sub_personal",
};

const PURPOSE_SUGGESTIONS: Record<TimetablePurpose, string[]> = {
  SCHOOL: ["Maths", "English", "Science", "History", "Geography", "Art", "Music", "PE", "Computing", "French", "Spanish", "Drama"],
  COLLEGE: ["Lecture", "Seminar", "Lab", "Tutorial", "Computer Science", "Physics", "Psychology", "Business", "Media", "Study"],
  WORK: ["Shift", "Meeting", "Focus time", "Training", "Commute", "Lunch with team", "Admin", "Calls"],
  PERSONAL: ["Gym", "Run", "Reading", "Music practice", "Cooking", "Study", "Family", "Walk"],
};

const DAY_INITIALS = ["M", "T", "W", "T", "F", "S", "S"];
const PRESETS: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];

export function OnboardingScreen({ timetable }: { timetable: Timetable }) {
  const { t } = useI18n();
  const { update, setProgress, setAchievements, importTimetable, showError, collection, setShowTimetables } = useTempoStore();
  const { syncNow } = useAccountStore();

  const [step, setStep] = useState(0);
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [purpose, setPurpose] = useState<TimetablePurpose>(timetable.purpose ?? "COLLEGE");
  const [name, setName] = useState(timetable.name);
  const [activeDays, setActiveDays] = useState<number[]>(
    timetable.days.length ? timetable.days.map((d) => d.day) : [1, 2, 3, 4, 5],
  );
  const [startStr, setStartStr] = useState(minuteLabel(timetable.days[0]?.time.start ?? 540));
  const [endStr, setEndStr] = useState(minuteLabel(timetable.days[0]?.time.end ?? 990));
  const [cycleWeeks, setCycleWeeks] = useState(Math.max(1, timetable.cycle.weeks));
  const [anchorDate, setAnchorDate] = useState(timetable.cycle.anchorDate || todayIsoLocal());
  const [periodCount, setPeriodCount] = useState(4);
  const [breakMin, setBreakMin] = useState(20);
  const [lunchMin, setLunchMin] = useState(50);
  const [changeoverMin, setChangeoverMin] = useState(10);
  const [subjects, setSubjects] = useState<Subject[]>(timetable.subjects);
  const [customSubject, setCustomSubject] = useState("");
  const [selectedColourIdx, setSelectedColourIdx] = useState(0);
  const [preset, setPreset] = useState<ThemePreset>(timetable.appearance.preset);
  const [mode, setMode] = useState<ThemeMode>(timetable.appearance.mode);
  const [blockStyle, setBlockStyle] = useState<BlockStyle>(timetable.appearance.blockStyle);
  const [feel, setFeel] = useState<ExpressiveFeel>(timetable.appearance.feel);
  const [showIcons, setShowIcons] = useState(timetable.appearance.showIcons);
  const [showLocations, setShowLocations] = useState(timetable.appearance.showLocations);
  const [progressMode, setProgressMode] = useState<ProgressMode>(timetable.progress ?? "CELEBRATIONS");
  const [achievementsOn, setAchievementsOn] = useState(collection?.achievements ?? true);
  const [importCandidate, setImportCandidate] = useState<Timetable | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const idPrefix = useId();
  const periodsLabelId = `${idPrefix}-periods`;
  const subjectsHeadingId = `${idPrefix}-subjects`;
  const themeColourLabelId = `${idPrefix}-theme-colour`;
  const brightnessLabelId = `${idPrefix}-brightness`;
  const blockStyleLabelId = `${idPrefix}-block-style`;

  // A new timetable created from within the app gets a scoped setup:
  // purpose/days/periods/subjects/theme only — no account step, no
  // celebrations step. First-run keeps the full flow.
  const scoped = collection ? isScopedTimetableSetup(collection) : false;
  const includePeriods = purpose === "SCHOOL" || purpose === "COLLEGE";
  const steps = onboardingStepIds(scoped, includePeriods);

  const currentStepId = steps[step] ?? "welcome";
  const canSwitchExisting = (collection?.timetables.length ?? 0) > 1;

  const suggestedPlan = useMemo(() => {
    if (!includePeriods) return null;
    const start = parseMinute(startStr) ?? 540;
    const end = parseMinute(endStr) ?? 990;
    const safeSpan: TimeSpan = end > start ? { start, end } : { start: 540, end: 990 };
    return PeriodPlanner.plan(
      safeSpan,
      periodCount,
      {
        break_: breakMin > 0 ? breakMin : null,
        lunch: lunchMin > 0 ? lunchMin : null,
        changeover: changeoverMin > 0 ? changeoverMin : null,
      },
      activeDays,
    );
  }, [includePeriods, startStr, endStr, periodCount, breakMin, lunchMin, changeoverMin, activeDays]);

  const choosePurpose = (p: TimetablePurpose) => {
    setPurpose(p);
    const span = PURPOSE_DEFAULTS[p];
    setStartStr(minuteLabel(span.start));
    setEndStr(minuteLabel(span.end));
    // In scoped setup the name was chosen at creation — don't overwrite it.
    if (!scoped && (name === "My timetable" || Object.values(PURPOSE_META).some((m) => m.label === name))) {
      setName(PURPOSE_META[p].label);
    }
  };

  const toggleDay = (day: number) => {
    setActiveDays((prev) =>
      prev.includes(day) ? (prev.length > 1 ? prev.filter((d) => d !== day) : prev) : [...prev, day].sort((a, b) => a - b),
    );
  };

  const toggleSuggestion = (label: string) => {
    const exists = subjects.find((s) => s.name.toLowerCase() === label.toLowerCase());
    if (exists) {
      setSubjects((prev) => prev.filter((s) => s.id !== exists.id));
      return;
    }
    const colour = SUBJECT_COLOURS[subjects.length % SUBJECT_COLOURS.length].argb;
    setSubjects((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: label, colour, icon: suggestedSubjectIcon(label), location: "" },
    ]);
  };

  const addCustom = () => {
    const clean = customSubject.trim();
    if (!clean) return;
    const colour = SUBJECT_COLOURS[selectedColourIdx % SUBJECT_COLOURS.length].argb;
    setSubjects((prev) => [
      ...prev,
      { id: crypto.randomUUID(), name: clean, colour, icon: suggestedSubjectIcon(clean), location: "" },
    ]);
    setCustomSubject("");
    setSelectedColourIdx((i) => (i + 1) % SUBJECT_COLOURS.length);
  };

  const handleFileChange = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      const decoded = decodeTransferBytes(bytes);
      setImportCandidate(decoded);
    } catch (e) {
      showError(e instanceof Error ? e.message : t("wy_onb_import_err"));
    }
  };

  const finishOnboarding = async () => {
    const start = parseMinute(startStr) ?? 540;
    const end = parseMinute(endStr) ?? 990;
    const safeSpan: TimeSpan = end > start ? { start, end } : { start: 540, end: 990 };

    if (!scoped) {
      await setProgress(progressMode);
      await setAchievements(achievementsOn);
    }
    await update(null, (t) => ({
      ...t,
      name: name.trim() || "My timetable",
      purpose,
      onboarded: true,
      onboardingStep: 3,
      setupStep: null,
      days: activeDays.map((day) => ({ day, time: safeSpan })),
      periods: suggestedPlan ? suggestedPlan.periods : includePeriods ? t.periods : [],
      breaks: suggestedPlan ? suggestedPlan.breaks : [],
      subjects,
      cycle: { weeks: cycleWeeks, anchorDate },
      appearance: { ...t.appearance, preset, mode, blockStyle, feel, showIcons, showLocations },
      progress: scoped ? t.progress : progressMode,
    }));
  };

  // Scoped setup escape hatch: keep the inherited/default settings, mark
  // the timetable onboarded and land in the app on it. Also the way out if
  // setup was abandoned mid-flow and the app relaunched into it.
  const skipSetup = async () => {
    await update(null, (t) => ({ ...t, onboarded: true, onboardingStep: 3, setupStep: null }));
  };

  const showChromeProgress = currentStepId !== "welcome" && currentStepId !== "done";

  return (
    <div style={{ maxWidth: 560, margin: "18px auto", padding: "0 8px" }}>
      <div className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        {showChromeProgress && (
          <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 12 }}>
            {step > 0 ? (
              <button type="button" className="tempo-icon-pill tempo-pressable" aria-label={t("action_back")} onClick={() => setStep((s) => Math.max(0, s - 1))}>
                ←
              </button>
            ) : (
              <span style={{ width: 40 }} />
            )}
            <div className="tempo-progress-track" style={{ flex: 1 }}>
              <div className="tempo-progress-fill" style={{ width: `${(step / (steps.length - 1)) * 100}%` }} />
            </div>
          </div>
        )}

        {currentStepId === "welcome" && (
          <div style={{ display: "flex", flexDirection: "column", gap: 18, paddingTop: 8 }}>
            {/* Animated sample schedule preview */}
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
              {[
                { label: t("wy_onb_preview_maths"), sub: t("wy_onb_preview_maths_sub"), bg: "#a2dfff", delay: 0 },
                { label: t("wy_onb_preview_break"), sub: t("wy_onb_preview_break_sub"), bg: "#ffb6c6", delay: 1 },
                { label: t("wy_onb_preview_art"), sub: t("wy_onb_preview_art_sub"), bg: "#ffd59b", delay: 2 },
                { label: t("wy_onb_preview_music"), sub: t("wy_onb_preview_music_sub"), bg: "#d3bcff", delay: 3 },
              ].map((b) => (
                <div
                  key={b.label}
                  className="tempo-stagger"
                  style={{
                    ["--i" as string]: b.delay,
                    borderRadius: 18,
                    padding: "12px 14px",
                    background: b.bg,
                    color: "#151a14",
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: 15 }}>{b.label}</div>
                  <div style={{ fontSize: 12, opacity: 0.78 }}>{b.sub}</div>
                </div>
              ))}
            </div>

            <div>
              <h1 className="tempo-hero-title" style={{ margin: "0 0 6px", fontSize: 32 }}>
                {t("wy_onb_welcome_title")}
              </h1>
              <p className="tempo-muted" style={{ margin: 0, lineHeight: 1.5 }}>
                {t("wy_onb_welcome_desc")}
              </p>
            </div>

            <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
              <button
                type="button"
                className="tempo-pill-btn tempo-pressable"
                style={{ width: "100%", height: 50, justifyContent: "center" }}
                onClick={() => setAccountModalOpen(true)}
              >
                <KeyIcon size={17} />
                <span>{t("wy_you_sign_in")}</span>
              </button>
              <button
                type="button"
                className="tempo-pill-btn tonal tempo-pressable"
                style={{ width: "100%", height: 50, justifyContent: "center" }}
                onClick={() => setAccountModalOpen(true)}
              >
                <span>{t("wy_you_create_account")}</span>
              </button>
              <button
                type="button"
                className="tempo-pill-btn outlined tempo-pressable"
                style={{ width: "100%", height: 50, justifyContent: "center" }}
                onClick={() => setStep(1)}
              >
                <span>{t("wy_onb_continue_no_account")}</span>
              </button>
              {canSwitchExisting && (
                <button type="button" className="tempo-text-action" style={{ alignSelf: "center" }} onClick={() => setShowTimetables(true)}>
                  {t("wy_onb_switch_existing")}
                </button>
              )}
            </div>

            <p className="tempo-muted" style={{ margin: 0, fontSize: 12, textAlign: "center" }}>
              {t("wy_onb_passkey_note")}
            </p>
          </div>
        )}

        {currentStepId === "purpose" && (
          <>
            <h1 className="tempo-hero-title">{t("wy_onb_purpose_title")}</h1>
            <p className="tempo-muted" style={{ margin: 0 }}>{t("wy_onb_purpose_desc")}</p>
            <div className="tempo-settings-list">
              {(["SCHOOL", "COLLEGE", "WORK", "PERSONAL"] as TimetablePurpose[]).map((p) => {
                const selected = purpose === p;
                const purposeLabel =
                  p === "SCHOOL" ? t("purpose_school") :
                  p === "COLLEGE" ? t("purpose_college") :
                  p === "WORK" ? t("purpose_work") :
                  t("purpose_personal");
                return (
                  <button
                    key={p}
                    type="button"
                    className="tempo-settings-row"
                    onClick={() => choosePurpose(p)}
                    style={selected ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>{purposeLabel}</div>
                      <div className="tempo-muted" style={{ fontSize: 13 }}>
                        {t(PURPOSE_SUBTITLE_KEYS[p])} · {minuteLabel(PURPOSE_DEFAULTS[p].start)}–{minuteLabel(PURPOSE_DEFAULTS[p].end)}
                      </div>
                    </div>
                    {selected && (
                      <span style={{ color: "var(--md-sys-color-primary)" }}><CheckIcon size={18} /></span>
                    )}
                  </button>
                );
              })}
            </div>
            {!scoped && (
              <button
                type="button"
                className="tempo-text-action"
                style={{ alignSelf: "flex-start" }}
                onClick={() => fileInputRef.current?.click()}
              >
                {t("wy_onb_import_instead")}
              </button>
            )}
            <input
              ref={fileInputRef}
              type="file"
              accept=".json,.tempo.json,application/json"
              hidden
              onChange={(e) => {
                void handleFileChange(e.target.files?.[0]);
                e.currentTarget.value = "";
              }}
            />
          </>
        )}

        {currentStepId === "days" && (
          <>
            <h1 className="tempo-hero-title">{t("wy_onb_days_title")}</h1>
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="onb-name">{t("wy_onb_timetable_name")}</label>
              <input id="onb-name" className="tempo-input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">{t("wy_onb_active_days")}</span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(7, 1fr)", gap: 6 }}>
                {DAY_INITIALS.map((lbl, idx) => {
                  const dayNum = idx + 1;
                  const sel = activeDays.includes(dayNum);
                  return (
                    <button
                      key={`${lbl}-${dayNum}`}
                      type="button"
                      onClick={() => toggleDay(dayNum)}
                      style={{
                        height: 42,
                        borderRadius: 999,
                        border: sel ? "none" : "1px solid var(--md-sys-color-outline-variant)",
                        background: sel ? "var(--md-sys-color-primary)" : "var(--md-sys-color-surface-container-low)",
                        color: sel ? "var(--md-sys-color-on-primary)" : "var(--md-sys-color-on-surface)",
                        fontWeight: 700,
                        fontFamily: "var(--tempo-font)",
                        cursor: "pointer",
                      }}
                    >
                      {lbl}
                    </button>
                  );
                })}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-start">{t("wy_onb_day_starts")}</label>
                <input id="onb-start" type="time" className="tempo-input" value={startStr} onChange={(e) => setStartStr(e.target.value)} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-end">{t("wy_onb_day_ends")}</label>
                <input id="onb-end" type="time" className="tempo-input" value={endStr} onChange={(e) => setEndStr(e.target.value)} />
              </div>
            </div>

            <div className="tempo-field">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <label className="tempo-field-label" htmlFor="onb-cycle">{t("wy_onb_cycle_length")}</label>
                <span className="tempo-muted" style={{ fontSize: 12 }}>
                  {cycleWeeks === 1 ? t("wy_onb_single_repeating") : t("wy_onb_week_rotation", { count: cycleWeeks })}
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
                  id="onb-cycle"
                  type="number"
                  min={1}
                  max={52}
                  className="tempo-input"
                  value={cycleWeeks}
                  onChange={(e) => setCycleWeeks(Math.max(1, Math.min(52, Number(e.target.value) || 1)))}
                />
                {cycleWeeks > 1 && (
                  <input
                    type="date"
                    className="tempo-input"
                    aria-label={t("wy_onb_week1_date_aria")}
                    value={anchorDate}
                    onChange={(e) => e.target.value && setAnchorDate(e.target.value)}
                  />
                )}
              </div>
            </div>
          </>
        )}

        {currentStepId === "periods" && (
          <>
            <h1 className="tempo-hero-title">{t("wy_onb_periods_title")}</h1>
            <div className="tempo-field">
              <span id={periodsLabelId} className="tempo-field-label">{t("wy_onb_periods_per_day")}</span>
              <SegmentedChoiceGroup
                variant="chip"
                aria-labelledby={periodsLabelId}
                className=""
                style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}
                value={periodCount}
                onChange={setPeriodCount}
                options={[3, 4, 5, 6, 7, 8].map((n) => ({
                  value: n,
                  label: n,
                  style: { justifyContent: "center", height: 42, borderRadius: 16 },
                }))}
              />
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-break">{t("wy_onb_break_m")}</label>
                <input id="onb-break" type="number" min={0} max={90} className="tempo-input" value={breakMin} onChange={(e) => setBreakMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-lunch">{t("wy_onb_lunch_m")}</label>
                <input id="onb-lunch" type="number" min={0} max={120} className="tempo-input" value={lunchMin} onChange={(e) => setLunchMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-change">{t("wy_onb_changeover_m")}</label>
                <input id="onb-change" type="number" min={0} max={45} className="tempo-input" value={changeoverMin} onChange={(e) => setChangeoverMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            </div>

            {suggestedPlan && suggestedPlan.periods.length > 0 && (
              <div className="tempo-settings-row" style={{ cursor: "default", flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <strong style={{ fontSize: 13 }}>{t("wy_onb_suggested_day")}</strong>
                {suggestedPlan.periods.map((p) => (
                  <div key={p.id} style={{ display: "flex", justifyContent: "space-between", fontSize: 12 }}>
                    <span>{p.name}</span>
                    <span className="tempo-muted">{minuteLabel(p.time.start)}–{minuteLabel(p.time.end)}</span>
                  </div>
                ))}
              </div>
            )}
          </>
        )}

        {currentStepId === "subjects" && (
          <>
            <h1 id={subjectsHeadingId} className="tempo-hero-title">{t("wy_onb_pick_subjects", { word: localizedSubjectWord(PURPOSE_META[purpose].subjectWord) })}</h1>
            <p className="tempo-muted" style={{ margin: 0 }}>{t("wy_onb_pick_subjects_desc")}</p>
            <ToggleChipGroup aria-labelledby={subjectsHeadingId}>
              {PURPOSE_SUGGESTIONS[purpose].map((label) => {
                const selected = subjects.some((s) => s.name.toLowerCase() === label.toLowerCase());
                return (
                  <ToggleChip
                    key={label}
                    pressed={selected}
                    onToggle={() => toggleSuggestion(label)}
                  >
                    {label}
                  </ToggleChip>
                );
              })}
            </ToggleChipGroup>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="tempo-input"
                aria-label={t("wy_onb_custom_placeholder", { word: localizedSubjectWord(PURPOSE_META[purpose].subjectWord) })}
                placeholder={t("wy_onb_custom_placeholder", { word: localizedSubjectWord(PURPOSE_META[purpose].subjectWord) })}
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addCustom(); }}
              />
              <button type="button" className="tempo-pill-btn tonal" onClick={addCustom}>{t("action_add")}</button>
            </div>
            {subjects.length > 0 && (
              <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
                {subjects.map((s) => {
                  const bg = argbToHex(s.colour);
                  const fg = subjectForeground(s.colour);
                  return (
                    <button
                      key={s.id}
                      type="button"
                      className="tempo-settings-row"
                      style={{ background: bg, color: fg, borderColor: "transparent", padding: "10px 14px", borderRadius: 20 }}
                      onClick={() => setSubjects((prev) => prev.filter((x) => x.id !== s.id))}
                      title={t("wy_onb_tap_remove")}
                    >
                      <span style={{ display: "inline-flex", alignItems: "center", gap: 8, fontWeight: 700 }}>
                        <SubjectIconSvg icon={s.icon} size={17} />
                        <span>{s.name}</span>
                      </span>
                      <span>✕</span>
                    </button>
                  );
                })}
              </div>
            )}
          </>
        )}

        {currentStepId === "theme" && (
          <>
            <h1 className="tempo-hero-title">{t("library_hero_title")}</h1>
            <div className="tempo-field">
              <span id={themeColourLabelId} className="tempo-field-label">{t("wy_onb_theme_colour")}</span>
              <SegmentedChoiceGroup
                variant="chip"
                aria-labelledby={themeColourLabelId}
                value={preset}
                onChange={(p) => {
                  setPreset(p);
                  void update(null, (t) => ({ ...t, appearance: { ...t.appearance, preset: p } }));
                }}
                options={PRESETS.map((p) => {
                  const label =
                    p === "FOREST" ? t("theme_preset_forest") :
                    p === "OCEAN" ? t("theme_preset_ocean") :
                    p === "AMBER" ? t("theme_preset_amber") :
                    p === "RED" ? t("theme_preset_red") :
                    p === "VIOLET" ? t("theme_preset_violet") :
                    p === "ROSE" ? t("theme_preset_rose") :
                    p[0] + p.slice(1).toLowerCase();
                  return { value: p, label };
                })}
              />
            </div>
            <div className="tempo-field">
              <span id={brightnessLabelId} className="tempo-field-label">{t("appearance_brightness")}</span>
              <SegmentedChoiceGroup
                variant="segmented"
                aria-labelledby={brightnessLabelId}
                value={mode}
                onChange={(m) => {
                  setMode(m);
                  void update(null, (t) => ({ ...t, appearance: { ...t.appearance, mode: m } }));
                }}
                options={(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => ({
                  value: m,
                  label: m === "SYSTEM" ? t("theme_mode_system") : m === "LIGHT" ? t("theme_mode_light") : t("theme_mode_dark"),
                }))}
              />
            </div>
            <div className="tempo-field">
              <span id={blockStyleLabelId} className="tempo-field-label">{t("appearance_subject_blocks")}</span>
              <SegmentedChoiceGroup
                variant="segmented"
                aria-labelledby={blockStyleLabelId}
                value={blockStyle}
                onChange={(st) => {
                  setBlockStyle(st);
                  void update(null, (t) => ({ ...t, appearance: { ...t.appearance, blockStyle: st } }));
                }}
                options={(["FILLED", "OUTLINED"] as BlockStyle[]).map((st) => ({
                  value: st,
                  label: st === "FILLED" ? t("appearance_filled") : t("wy_onb_outlines"),
                }))}
              />
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">{t("wy_onb_motion")}</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {([
                  ["EXPRESSIVE", t("feel_expressive"), t("feel_expressive_desc")],
                  ["CALM", t("feel_calm"), t("feel_calm_desc")],
                ] as const).map(([val, title, desc]) => (
                  <button
                    key={val}
                    type="button"
                    className="tempo-settings-row"
                    style={{
                      flexDirection: "column",
                      alignItems: "flex-start",
                      gap: 4,
                      borderColor: feel === val ? "var(--md-sys-color-primary)" : undefined,
                    }}
                    onClick={() => {
                      setFeel(val);
                      void update(null, (t) => ({ ...t, appearance: { ...t.appearance, feel: val } }));
                    }}
                  >
                    <strong>{title}</strong>
                    <span className="tempo-muted" style={{ fontSize: 12 }}>{desc}</span>
                  </button>
                ))}
              </div>
            </div>
            <ToggleChipGroup
              aria-label={t("library_hero_title")}
              className=""
              style={{ display: "flex", gap: 8 }}
            >
              <ToggleChip
                pressed={showIcons}
                onToggle={() => setShowIcons((v) => !v)}
              >
                {showIcons && <CheckIcon size={14} />}
                <span>{t("wy_onb_show_icons")}</span>
              </ToggleChip>
              <ToggleChip
                pressed={showLocations}
                onToggle={() => setShowLocations((v) => !v)}
              >
                {showLocations && <CheckIcon size={14} />}
                <span>{t("appearance_show_locations")}</span>
              </ToggleChip>
            </ToggleChipGroup>
          </>
        )}

        {currentStepId === "progress" && (
          <>
            <h1 className="tempo-hero-title">{t("wy_you_progress_celebrations")}</h1>
            <div className="tempo-settings-list">
              {([
                ["OFF", t("wy_onb_keep_simple"), t("wy_onb_keep_simple_desc")],
                ["CELEBRATIONS", t("progress_celebrations"), t("wy_onb_celebrations_desc")],
                ["STREAKS", t("wy_onb_streaks_title"), t("wy_onb_streaks_desc")],
              ] as const).map(([val, title, desc]) => (
                <button
                  key={val}
                  type="button"
                  className="tempo-settings-row"
                  style={progressMode === val ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
                  onClick={() => setProgressMode(val)}
                >
                  <div>
                    <div style={{ fontWeight: 700 }}>{title}</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>{desc}</div>
                  </div>
                  {progressMode === val && <CheckIcon size={18} />}
                </button>
              ))}
            </div>

            <TempoSwitchRow checked={achievementsOn} onChange={setAchievementsOn}>
              <div>
                <div style={{ fontWeight: 700 }}>{t("profile_achievements")}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{t("wy_onb_achievements_desc")}</div>
              </div>
            </TempoSwitchRow>
          </>
        )}

        {currentStepId === "done" && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 14, padding: "12px 0" }}>
            <SpinningShapeBadge
              size={84}
              fill="var(--md-sys-color-primary-container)"
              color="var(--md-sys-color-on-primary-container)"
            >
              <CheckIcon size={34} />
            </SpinningShapeBadge>
            <h1 className="tempo-hero-title" style={{ margin: 0 }}>{t("wy_onb_done_title")}</h1>
            <p className="tempo-muted" style={{ margin: 0, lineHeight: 1.5 }}>
              <strong>{name || t("wy_onb_default_timetable_name")}</strong> · {t("wy_onb_done_summary", {
                subjects: subjects.length,
                word: localizedSubjectWord(PURPOSE_META[purpose].subjectWord),
                days: activeDays.length,
                start: startStr,
                end: endStr,
              })}
              {cycleWeeks > 1 ? ` · ${t("settings_cycle_weeks", { count: cycleWeeks })}` : ""}
            </p>
          </div>
        )}

        {currentStepId !== "welcome" && (
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6 }}>
            {scoped && step === 0 ? (
              <button type="button" className="tempo-pill-btn outlined" onClick={() => void skipSetup()}>
                {t("wy_onb_skip_setup")}
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                {t("action_back")}
              </button>
            )}
            {currentStepId === "done" ? (
              <button type="button" className="tempo-pill-btn" onClick={() => void finishOnboarding()}>
                {t("wy_onb_open_schedule")}
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}>
                {t("wy_onb_continue")}
              </button>
            )}
          </div>
        )}
        {scoped && canSwitchExisting && (
          <button type="button" className="tempo-text-action" style={{ alignSelf: "center" }} onClick={() => setShowTimetables(true)}>
            {t("wy_onb_switch_existing")}
          </button>
        )}
      </div>

      <AccountFlowModal
        open={accountModalOpen}
        onClose={() => {
          setAccountModalOpen(false);
          // Read fresh account state: this closure may predate the
          // sign-in/register that just completed inside the modal.
          const { accountId, vaultKey } = useAccountStore.getState();
          if (shouldContinueOnboardingAfterAccount(currentStepId, accountId, vaultKey)) {
            setStep(steps.indexOf("purpose"));
          }
          void syncNow(true);
        }}
      />

      <ModalSheet
        open={importCandidate !== null}
        onClose={() => setImportCandidate(null)}
        title={t("wy_onb_import_title")}
        subtitle={importCandidate
          ? t("wy_onb_import_subtitle", {
              name: importCandidate.name,
              subjects: importCandidate.subjects.length,
              sessions: importCandidate.sessions.length,
            })
          : undefined}
        footer={
          importCandidate && (
            <>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setImportCandidate(null)}>{t("action_cancel")}</button>
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  const candidate = importCandidate;
                  setImportCandidate(null);
                  void importTimetable(candidate, collection?.activeId ?? null);
                }}
              >
                {t("wy_onb_use_timetable")}
              </button>
            </>
          )
        }
      >
        <p style={{ margin: 0 }}>
          {t("wy_onb_import_confirm", { name: importCandidate?.name ?? "" })}
        </p>
      </ModalSheet>
    </div>
  );
}
