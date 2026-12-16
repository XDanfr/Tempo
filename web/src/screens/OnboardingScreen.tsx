import { useMemo, useRef, useState } from "react";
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
import { AccountFlowModal } from "../components/AccountFlowModal";
import { CheckIcon, KeyIcon, SpinningShapeBadge } from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { SubjectIconSvg } from "../components/SubjectIconSvg";

const PURPOSE_DEFAULTS: Record<TimetablePurpose, TimeSpan> = {
  SCHOOL: { start: 525, end: 915 },
  COLLEGE: { start: 540, end: 990 },
  WORK: { start: 540, end: 1050 },
  PERSONAL: { start: 480, end: 1320 },
};

const PURPOSE_SUBTITLES: Record<TimetablePurpose, string> = {
  SCHOOL: "Lessons, periods and breaks",
  COLLEGE: "Lectures, seminars and free time",
  WORK: "Shifts, meetings and focus blocks",
  PERSONAL: "Gym, study, habits and plans",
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
      showError(e instanceof Error ? e.message : "Could not read this .tempo.json file.");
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
              <button type="button" className="tempo-icon-pill tempo-pressable" aria-label="Back" onClick={() => setStep((s) => Math.max(0, s - 1))}>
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
                { label: "Maths", sub: "09:00 · Room 4B", bg: "#a2dfff", delay: 0 },
                { label: "Break", sub: "10:30 · 20m", bg: "#ffb6c6", delay: 1 },
                { label: "Art", sub: "10:50 · Studio", bg: "#ffd59b", delay: 2 },
                { label: "Music", sub: "13:10 · M02", bg: "#d3bcff", delay: 3 },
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
                Your week, in view.
              </h1>
              <p className="tempo-muted" style={{ margin: 0, lineHeight: 1.5 }}>
                Keep your schedule offline, compare free periods, and share encrypted meet-ups.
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
                <span>Sign in</span>
              </button>
              <button
                type="button"
                className="tempo-pill-btn tonal tempo-pressable"
                style={{ width: "100%", height: 50, justifyContent: "center" }}
                onClick={() => setAccountModalOpen(true)}
              >
                <span>Create account</span>
              </button>
              <button
                type="button"
                className="tempo-pill-btn outlined tempo-pressable"
                style={{ width: "100%", height: 50, justifyContent: "center" }}
                onClick={() => setStep(1)}
              >
                <span>Continue without an account</span>
              </button>
              {canSwitchExisting && (
                <button type="button" className="tempo-text-action" style={{ alignSelf: "center" }} onClick={() => setShowTimetables(true)}>
                  Switch existing timetable
                </button>
              )}
            </div>

            <p className="tempo-muted" style={{ margin: 0, fontSize: 12, textAlign: "center" }}>
              Passkeys keep your cloud vault end-to-end encrypted without passwords.
            </p>
          </div>
        )}

        {currentStepId === "purpose" && (
          <>
            <h1 className="tempo-hero-title">What is this timetable for?</h1>
            <p className="tempo-muted" style={{ margin: 0 }}>Tailors wording and default hours—you can change anything later.</p>
            <div className="tempo-settings-list">
              {(["SCHOOL", "COLLEGE", "WORK", "PERSONAL"] as TimetablePurpose[]).map((p) => {
                const selected = purpose === p;
                return (
                  <button
                    key={p}
                    type="button"
                    className="tempo-settings-row"
                    onClick={() => choosePurpose(p)}
                    style={selected ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
                  >
                    <div>
                      <div style={{ fontWeight: 700, fontSize: 16 }}>{PURPOSE_META[p].label}</div>
                      <div className="tempo-muted" style={{ fontSize: 13 }}>
                        {PURPOSE_SUBTITLES[p]} · {minuteLabel(PURPOSE_DEFAULTS[p].start)}–{minuteLabel(PURPOSE_DEFAULTS[p].end)}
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
                Import a Tempo timetable instead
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
            <h1 className="tempo-hero-title">Your week &amp; hours</h1>
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="onb-name">Timetable name</label>
              <input id="onb-name" className="tempo-input" value={name} onChange={(e) => setName(e.target.value)} />
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">Active days</span>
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
                <label className="tempo-field-label" htmlFor="onb-start">Day starts</label>
                <input id="onb-start" type="time" className="tempo-input" value={startStr} onChange={(e) => setStartStr(e.target.value)} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-end">Day ends</label>
                <input id="onb-end" type="time" className="tempo-input" value={endStr} onChange={(e) => setEndStr(e.target.value)} />
              </div>
            </div>

            <div className="tempo-field">
              <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
                <span className="tempo-field-label">Cycle length</span>
                <span className="tempo-muted" style={{ fontSize: 12 }}>
                  {cycleWeeks === 1 ? "Single repeating week" : `${cycleWeeks}-week rotation`}
                </span>
              </div>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
                <input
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
                    aria-label="A date in week 1"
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
            <h1 className="tempo-hero-title">Periods &amp; breaks</h1>
            <div className="tempo-field">
              <span className="tempo-field-label">Periods per day</span>
              <div style={{ display: "grid", gridTemplateColumns: "repeat(6, 1fr)", gap: 6 }}>
                {[3, 4, 5, 6, 7, 8].map((n) => (
                  <button
                    key={n}
                    type="button"
                    className={`tempo-choice-chip ${periodCount === n ? "is-selected" : ""}`}
                    style={{ justifyContent: "center", height: 42, borderRadius: 16 }}
                    onClick={() => setPeriodCount(n)}
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
            <div style={{ display: "grid", gridTemplateColumns: "repeat(3, 1fr)", gap: 8 }}>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-break">Break (m)</label>
                <input id="onb-break" type="number" min={0} max={90} className="tempo-input" value={breakMin} onChange={(e) => setBreakMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-lunch">Lunch (m)</label>
                <input id="onb-lunch" type="number" min={0} max={120} className="tempo-input" value={lunchMin} onChange={(e) => setLunchMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="onb-change">Changeover (m)</label>
                <input id="onb-change" type="number" min={0} max={45} className="tempo-input" value={changeoverMin} onChange={(e) => setChangeoverMin(Math.max(0, Number(e.target.value) || 0))} />
              </div>
            </div>

            {suggestedPlan && suggestedPlan.periods.length > 0 && (
              <div className="tempo-settings-row" style={{ cursor: "default", flexDirection: "column", alignItems: "stretch", gap: 6 }}>
                <strong style={{ fontSize: 13 }}>Suggested day</strong>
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
            <h1 className="tempo-hero-title">Pick your {PURPOSE_META[purpose].subjectWord}s</h1>
            <p className="tempo-muted" style={{ margin: 0 }}>Tap suggestions or add your own.</p>
            <div className="tempo-chip-row">
              {PURPOSE_SUGGESTIONS[purpose].map((label) => {
                const selected = subjects.some((s) => s.name.toLowerCase() === label.toLowerCase());
                return (
                  <button
                    key={label}
                    type="button"
                    className={`tempo-choice-chip ${selected ? "is-selected" : ""}`}
                    onClick={() => toggleSuggestion(label)}
                  >
                    {label}
                  </button>
                );
              })}
            </div>
            <div style={{ display: "flex", gap: 8 }}>
              <input
                className="tempo-input"
                placeholder={`Add custom ${PURPOSE_META[purpose].subjectWord}…`}
                value={customSubject}
                onChange={(e) => setCustomSubject(e.target.value)}
                onKeyDown={(e) => { if (e.key === "Enter") addCustom(); }}
              />
              <button type="button" className="tempo-pill-btn tonal" onClick={addCustom}>Add</button>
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
                      title="Tap to remove"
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
            <h1 className="tempo-hero-title">Make it yours</h1>
            <div className="tempo-field">
              <span className="tempo-field-label">Theme colour</span>
              <div className="tempo-chip-row">
                {PRESETS.map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`tempo-choice-chip ${preset === p ? "is-selected" : ""}`}
                    onClick={() => {
                      setPreset(p);
                      void update(null, (t) => ({ ...t, appearance: { ...t.appearance, preset: p } }));
                    }}
                  >
                    {p[0] + p.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">Brightness</span>
              <div className="tempo-segmented">
                {(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => (
                  <button
                    key={m}
                    type="button"
                    className={`tempo-segmented-btn ${mode === m ? "is-active" : ""}`}
                    onClick={() => {
                      setMode(m);
                      void update(null, (t) => ({ ...t, appearance: { ...t.appearance, mode: m } }));
                    }}
                  >
                    {m[0] + m.slice(1).toLowerCase()}
                  </button>
                ))}
              </div>
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">Subject blocks</span>
              <div className="tempo-segmented">
                {(["FILLED", "OUTLINED"] as BlockStyle[]).map((st) => (
                  <button
                    key={st}
                    type="button"
                    className={`tempo-segmented-btn ${blockStyle === st ? "is-active" : ""}`}
                    onClick={() => {
                      setBlockStyle(st);
                      void update(null, (t) => ({ ...t, appearance: { ...t.appearance, blockStyle: st } }));
                    }}
                  >
                    {st === "FILLED" ? "Filled" : "Outlines"}
                  </button>
                ))}
              </div>
            </div>
            <div className="tempo-field">
              <span className="tempo-field-label">Motion</span>
              <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
                {([
                  ["EXPRESSIVE", "Expressive", "Bouncy springs & playful shapes"],
                  ["CALM", "Calm", "Crisp motion & quieter surfaces"],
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
            <div style={{ display: "flex", gap: 8 }}>
              <button
                type="button"
                className={`tempo-choice-chip ${showIcons ? "is-selected" : ""}`}
                onClick={() => setShowIcons((v) => !v)}
              >
                {showIcons && <CheckIcon size={14} />}
                <span>Show icons</span>
              </button>
              <button
                type="button"
                className={`tempo-choice-chip ${showLocations ? "is-selected" : ""}`}
                onClick={() => setShowLocations((v) => !v)}
              >
                {showLocations && <CheckIcon size={14} />}
                <span>Show locations</span>
              </button>
            </div>
          </>
        )}

        {currentStepId === "progress" && (
          <>
            <h1 className="tempo-hero-title">Progress &amp; celebrations</h1>
            <div className="tempo-settings-list">
              {([
                ["OFF", "Keep it simple", "Clean timetable without streaks or badges"],
                ["CELEBRATIONS", "Celebrations", "End-of-day confetti and milestone notes"],
                ["STREAKS", "Celebrations, streaks and XP", "Check in to sessions, build streaks and earn XP"],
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

            <button
              type="button"
              className="tempo-settings-row"
              onClick={() => setAchievementsOn((v) => !v)}
            >
              <div>
                <div style={{ fontWeight: 700 }}>Achievements</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>Permanent milestones discovered across Tempo</div>
              </div>
              <span className={`tempo-switch ${achievementsOn ? "is-on" : ""}`}>
                <span className="tempo-switch-thumb" />
              </span>
            </button>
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
            <h1 className="tempo-hero-title" style={{ margin: 0 }}>You&apos;re all set</h1>
            <p className="tempo-muted" style={{ margin: 0, lineHeight: 1.5 }}>
              <strong>{name || "My timetable"}</strong> · {subjects.length} {PURPOSE_META[purpose].subjectWord}s · {activeDays.length} days · {startStr}–{endStr}
              {cycleWeeks > 1 ? ` · ${cycleWeeks}-week cycle` : ""}
            </p>
          </div>
        )}

        {currentStepId !== "welcome" && (
          <div style={{ display: "flex", justifyContent: "space-between", paddingTop: 6 }}>
            {scoped && step === 0 ? (
              <button type="button" className="tempo-pill-btn outlined" onClick={() => void skipSetup()}>
                Skip setup
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setStep((s) => Math.max(0, s - 1))}>
                Back
              </button>
            )}
            {currentStepId === "done" ? (
              <button type="button" className="tempo-pill-btn" onClick={() => void finishOnboarding()}>
                Open my schedule
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn" onClick={() => setStep((s) => Math.min(steps.length - 1, s + 1))}>
                Continue
              </button>
            )}
          </div>
        )}
        {scoped && canSwitchExisting && (
          <button type="button" className="tempo-text-action" style={{ alignSelf: "center" }} onClick={() => setShowTimetables(true)}>
            Switch existing timetable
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
        title="Import timetable"
        subtitle={importCandidate ? `${importCandidate.name} · ${importCandidate.subjects.length} subjects · ${importCandidate.sessions.length} sessions` : undefined}
        footer={
          importCandidate && (
            <>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setImportCandidate(null)}>Cancel</button>
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  const candidate = importCandidate;
                  setImportCandidate(null);
                  void importTimetable(candidate, collection?.activeId ?? null);
                }}
              >
                Use this timetable
              </button>
            </>
          )
        }
      >
        <p style={{ margin: 0 }}>
          Import <strong>{importCandidate?.name}</strong> and jump straight into Tempo?
        </p>
      </ModalSheet>
    </div>
  );
}
