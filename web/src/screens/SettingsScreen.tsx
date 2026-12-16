import { useEffect, useState } from "react";
import {
  Appearance,
  BlockStyle,
  collectionOwnAppearance,
  collectionProgressMode,
  displayDate,
  effectiveBreakStyle,
  ExpressiveFeel,
  minuteLabel,
  parseMinute,
  ProgressMode,
  PURPOSE_META,
  ThemeMode,
  ThemePreset,
  Timetable,
  TimetablePurpose,
  todayIsoLocal,
} from "../core/model";
import { PeriodPlanner } from "../core/schedule";
import { presetColorScheme } from "../design/theme";
import { useTempoStore } from "../state/store";
import { BookmarksIcon, CalendarIcon, CheckIcon, ClockIcon, FlameIcon, PaletteIcon } from "../components/Icons";

type SubPage = "root" | "appearance" | "progress" | "dates" | "hours" | "periods";

const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
const DAY_ABBR = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];
const PRESETS: ThemePreset[] = ["FOREST", "OCEAN", "AMBER", "RED", "VIOLET", "ROSE"];

function humanPreset(p: ThemePreset): string {
  return p === "MATERIAL_YOU" ? "Material You" : p[0] + p.slice(1).toLowerCase();
}

function humanMode(m: ThemeMode): string {
  return m[0] + m.slice(1).toLowerCase();
}

function humanProgress(p: ProgressMode): string {
  if (p === "OFF") return "Off";
  if (p === "CELEBRATIONS") return "Celebrations";
  return "Streaks and XP";
}

export function SettingsScreen({
  timetable,
  readOnly,
}: {
  timetable: Timetable;
  readOnly: boolean;
}) {
  const {
    collection,
    update,
    setOwnAppearance,
    setProgress,
    setAchievements,
  } = useTempoStore();

  const [page, setPage] = useState<SubPage>(() => {
    try {
      const target = sessionStorage.getItem("tempo-settings-section");
      if (target) sessionStorage.removeItem("tempo-settings-section");
      if (target === "appearance" || target === "progress" || target === "dates" || target === "hours" || target === "periods") {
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

  const activeSection: Exclude<SubPage, "root"> = page === "root" ? "appearance" : page;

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
            ← Settings
          </button>
          <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 16 }}>
          <h2 style={{ margin: 0 }}>Appearance</h2>

          <div className="tempo-field">
            <span className="tempo-field-label">Theme preset</span>
            <div className="tempo-preset-grid">
              {PRESETS.map((p) => {
                const scheme = presetColorScheme(p, isDark);
                const selected = appearance.preset === p;
                return (
                  <button
                    key={p}
                    type="button"
                    className="tempo-settings-row"
                    style={{
                      flexDirection: "column",
                      alignItems: "flex-start",
                      gap: 10,
                      borderColor: selected ? "var(--md-sys-color-primary)" : undefined,
                      borderWidth: selected ? 2 : 1,
                    }}
                    onClick={() => patchAppearance({ preset: p, dynamicColour: false })}
                  >
                    <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                      {[scheme.primary, scheme.tertiary, scheme.surfaceContainerHigh].map((sw, idx) => (
                        <span
                          key={idx}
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
                      <span className="tempo-muted" style={{ fontSize: 11 }}>{selected ? "Selected" : "Preset"}</span>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="tempo-field">
            <span className="tempo-field-label">Brightness</span>
            <div className="tempo-segmented">
              {(["SYSTEM", "LIGHT", "DARK"] as ThemeMode[]).map((m) => (
                <button key={m} type="button" className={`tempo-segmented-btn ${appearance.mode === m ? "is-active" : ""}`} onClick={() => patchAppearance({ mode: m })}>
                  {humanMode(m)}
                </button>
              ))}
            </div>
          </div>

          <div className="tempo-field">
            <span className="tempo-field-label">Feel &amp; motion</span>
            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              {([
                ["EXPRESSIVE", "Expressive", "Bouncy springs & playful shapes"],
                ["CALM", "Calm", "Crisp motion & quieter surfaces"],
              ] as Array<[ExpressiveFeel, string, string]>).map(([f, title, desc]) => (
                <button
                  key={f}
                  type="button"
                  className="tempo-settings-row"
                  style={{
                    flexDirection: "column",
                    alignItems: "flex-start",
                    gap: 4,
                    borderColor: appearance.feel === f ? "var(--md-sys-color-primary)" : undefined,
                    borderWidth: appearance.feel === f ? 2 : 1,
                  }}
                  onClick={() => patchAppearance({ feel: f })}
                >
                  <strong>{title}</strong>
                  <span className="tempo-muted" style={{ fontSize: 12 }}>{desc}</span>
                </button>
              ))}
            </div>
          </div>

          <div className="tempo-field">
            <span className="tempo-field-label">Subject blocks</span>
            <div className="tempo-segmented">
              {(["FILLED", "OUTLINED"] as BlockStyle[]).map((s) => (
                <button key={s} type="button" className={`tempo-segmented-btn ${appearance.blockStyle === s ? "is-active" : ""}`} onClick={() => patchAppearance({ blockStyle: s })}>
                  {s === "FILLED" ? "Filled" : "Outlines"}
                </button>
              ))}
            </div>
          </div>

          <div className="tempo-field">
            <span className="tempo-field-label">Break blocks</span>
            <div className="tempo-segmented">
              {(["FILLED", "OUTLINED"] as BlockStyle[]).map((s) => (
                <button key={s} type="button" className={`tempo-segmented-btn ${effectiveBreakStyle(appearance) === s ? "is-active" : ""}`} onClick={() => patchAppearance({ breakStyle: s })}>
                  {s === "FILLED" ? "Filled" : "Outlines"}
                </button>
              ))}
            </div>
          </div>

          <button type="button" className="tempo-settings-row" onClick={() => patchAppearance({ showIcons: !appearance.showIcons })}>
            <span>Show icons</span>
            <span className={`tempo-switch ${appearance.showIcons ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
          </button>

          <button type="button" className="tempo-settings-row" onClick={() => patchAppearance({ showLocations: !appearance.showLocations })}>
            <span>Show locations</span>
            <span className={`tempo-switch ${appearance.showLocations ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
          </button>
        </section>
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
            ← Settings
          </button>
          <div className="tempo-settings-list">
          {([
            ["OFF", "Off"],
            ["CELEBRATIONS", "Celebrations"],
            ["STREAKS", "Streaks and XP"],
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
          <button
            type="button"
            className="tempo-settings-row"
            disabled={progressMode === "OFF"}
            onClick={() => void setAchievements(!achievementsOn)}
          >
            <span>Achievement notices</span>
            <span className={`tempo-switch ${achievementsOn && progressMode !== "OFF" ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
          </button>
          </div>
        </>
      );
    }

    if (activeSection === "dates") {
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
            ← Settings
          </button>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
          <h2 style={{ margin: 0 }}>Week cycle</h2>
          {cycleWarn && (
            <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
              {cycleWarn}
            </div>
          )}
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="cyc-weeks">Cycle length (1–52 weeks)</label>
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
                    setCycleWarn(`Sessions or breaks are assigned to Week ${highestAssignedWeek}. Move or clear them before shortening the cycle.`);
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
              <label className="tempo-field-label" htmlFor="cyc-anchor">Week 1 anchor date</label>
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
          <h2 style={{ margin: 0 }}>Holidays</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <input className="tempo-input" style={{ flex: "1 1 160px" }} placeholder="Holiday name…" value={holidayName} onChange={(e) => setHolidayName(e.target.value)} />
            <input type="date" className="tempo-input" style={{ width: "auto" }} value={holidayStart} onChange={(e) => setHolidayStart(e.target.value)} />
            <input type="date" className="tempo-input" style={{ width: "auto" }} value={holidayEnd} onChange={(e) => setHolidayEnd(e.target.value)} />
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
              {editingHolidayId ? "Save" : "Add"}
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
                Delete
              </button>
            </div>
          ))}
        </section>

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0 }}>Dated exceptions &amp; days off</h2>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
            <input type="date" className="tempo-input" style={{ width: "auto" }} value={dayOffDate} onChange={(e) => setDayOffDate(e.target.value)} />
            <input className="tempo-input" style={{ flex: "1 1 160px" }} placeholder="Label (optional)…" value={dayOffName} onChange={(e) => setDayOffName(e.target.value)} />
            <button
              type="button"
              className={`tempo-choice-chip ${dayOffClosed ? "is-selected" : ""}`}
              onClick={() => setDayOffClosed((v) => !v)}
            >
              {dayOffClosed ? "Day off" : "Custom schedule"}
            </button>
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
              Save date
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
                  {ex.closed ? `Closed${ex.name ? ` · ${ex.name}` : ""}` : `${ex.sessions.length} custom session(s)${ex.name ? ` · ${ex.name}` : ""}`}
                </div>
              </button>
              <button
                type="button"
                className="tempo-choice-chip"
                onClick={() => void update("Removed exception", (t) => ({ ...t, exceptions: t.exceptions.filter((x) => x.date !== ex.date) }))}
              >
                Clear
              </button>
            </div>
          ))}
        </section>
        </>
      );
    }

    if (activeSection === "hours") {
      return (
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined tempo-mobile-only-back"
            style={{ alignSelf: "flex-start" }}
            onClick={() => setPage("root")}
          >
            ← Settings
          </button>
          <div className="tempo-settings-list">
          {DAY_NAMES.map((dayName, idx) => {
            const day = idx + 1;
            const entry = timetable.days.find((d) => d.day === day);
            return (
              <div key={dayName} className="tempo-settings-row" style={{ cursor: "default", flexWrap: "wrap" }}>
                <div style={{ minWidth: 110, fontWeight: 700 }}>{dayName}</div>
                {entry ? (
                  <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
                    <input
                      type="time"
                      className="tempo-input"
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
                  <span className="tempo-muted">Off</span>
                )}
                <button
                  type="button"
                  className={`tempo-switch ${entry ? "is-on" : ""}`}
                  onClick={() => {
                    void update(`Toggled ${dayName}`, (t) => ({
                      ...t,
                      days: entry
                        ? t.days.filter((d) => d.day !== day)
                        : [...t.days, { day, time: { start: 540, end: 990 } }].sort((a, b) => a.day - b.day),
                    }));
                  }}
                >
                  <span className="tempo-switch-thumb" />
                </button>
              </div>
            );
          })}
          </div>
        </>
      );
    }

    return (
      <>
        <button
          type="button"
          className="tempo-pill-btn outlined tempo-mobile-only-back"
          style={{ alignSelf: "flex-start" }}
          onClick={() => setPage("root")}
        >
          ← Settings
        </button>
        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <h2 style={{ margin: 0 }}>Periods</h2>
          <div style={{ display: "flex", gap: 8, alignItems: "center" }}>
            <input
              type="number"
              min={1}
              max={10}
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
              Generate periods
            </button>
          </div>

          <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center", borderTop: "1px solid color-mix(in srgb, var(--md-sys-color-outline-variant) 35%, transparent)", paddingTop: 10 }}>
            <input className="tempo-input" style={{ flex: "1 1 120px" }} placeholder={`Period ${timetable.periods.length + 1}`} value={customPeriodName} onChange={(e) => setCustomPeriodName(e.target.value)} />
            <input type="time" className="tempo-input" style={{ width: "auto" }} value={customPeriodStart} onChange={(e) => setCustomPeriodStart(e.target.value)} />
            <input type="time" className="tempo-input" style={{ width: "auto" }} value={customPeriodEnd} onChange={(e) => setCustomPeriodEnd(e.target.value)} />
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                const s = parseMinute(customPeriodStart);
                const en = parseMinute(customPeriodEnd);
                if (s === null || en === null || en <= s) return;
                const pName = customPeriodName.trim() || `Period ${timetable.periods.length + 1}`;
                void update(`Added ${pName}`, (t) => ({
                  ...t,
                  periods: [...t.periods, { id: crypto.randomUUID(), name: pName, time: { start: s, end: en }, location: "", colour: null }],
                }));
                setCustomPeriodName("");
              }}
            >
              Add period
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
                Delete
              </button>
            </div>
          ))}
        </section>
      </>
    );
  };

  return (
    <div className={`tempo-two-pane ${page === "root" ? "is-root" : "has-detail"}`}>
      <div className="tempo-two-pane-list">
        <div className="tempo-field-label" style={{ color: "var(--md-sys-color-primary)", marginBottom: -4 }}>App</div>
        <div className="tempo-settings-list">
          <button
            type="button"
            className={`tempo-settings-row ${activeSection === "appearance" ? "is-active-desktop" : ""}`}
            onClick={() => setPage("appearance")}
          >
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <PaletteIcon size={19} />
              <div>
                <div style={{ fontWeight: 700 }}>Appearance</div>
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
                <div style={{ fontWeight: 700 }}>Progress</div>
                <div className="tempo-muted" style={{ fontSize: 13 }}>{humanProgress(progressMode)}</div>
              </div>
            </div>
            <span>→</span>
          </button>
        </div>

        {!readOnly && (
          <div className="tempo-settings-list">
            <div className="tempo-field-label" style={{ color: "var(--md-sys-color-primary)", marginTop: 8 }}>{timetable.name}</div>
            <div className="tempo-bento-card" style={{ padding: 14 }}>
              <span className="tempo-field-label">Timetable for</span>
              <div className="tempo-chip-row" style={{ marginTop: 8 }}>
                {(["SCHOOL", "COLLEGE", "WORK", "PERSONAL"] as TimetablePurpose[]).map((p) => (
                  <button
                    key={p}
                    type="button"
                    className={`tempo-choice-chip ${timetable.purpose === p ? "is-selected" : ""}`}
                    onClick={() => void update(`Changed purpose to ${PURPOSE_META[p].label}`, (t) => ({ ...t, purpose: p }))}
                  >
                    {PURPOSE_META[p].label}
                  </button>
                ))}
              </div>
            </div>
            <button
              type="button"
              className={`tempo-settings-row ${activeSection === "dates" ? "is-active-desktop" : ""}`}
              onClick={() => setPage("dates")}
            >
              <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                <CalendarIcon size={19} />
                <div>
                  <div style={{ fontWeight: 700 }}>Dates and weeks</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>
                    {timetable.cycle.weeks > 1 ? `${timetable.cycle.weeks}-week cycle` : "1-week cycle"} · {timetable.holidays.length} holidays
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
                  <div style={{ fontWeight: 700 }}>Day hours</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>{activeDayAbbrs || "No active days"}</div>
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
                  <div style={{ fontWeight: 700 }}>Periods</div>
                  <div className="tempo-muted" style={{ fontSize: 13 }}>{timetable.periods.length} periods</div>
                </div>
              </div>
              <span>→</span>
            </button>
          </div>
        )}

        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 10 }}>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>Made by XDan</h2>
            <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>
              Tempo Web · Part of Axis · Works offline on your device
            </div>
          </div>
          <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
            <a className="tempo-pill-btn outlined" href="https://github.com/sponsors/XDanfr" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              Sponsor XDan
            </a>
            <a className="tempo-text-action" href="https://github.com/XDanfr/Tempo" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              Tempo on GitHub ↗
            </a>
            <a className="tempo-text-action" href="https://xdan.cc/tempo/privacy/" target="_blank" rel="noopener noreferrer" style={{ textDecoration: "none" }}>
              Privacy Policy ↗
            </a>
          </div>
        </section>
      </div>

      <div className="tempo-two-pane-detail">
        {renderDetailPanel()}
      </div>
    </div>
  );
}
