import { useMemo, useState } from "react";
import { addDaysIso, collectionOwnAppearance, displayDate, isoDayOfWeek, minuteLabel, selectedPreset, todayIsoLocal } from "../core/model";
import { compareTimetablesDate, scheduleLanes, ScheduleResolver } from "../core/schedule";
import { argbToHex, breakAccentArgb, subjectForeground, subjectOutline, themeSurfaceArgb } from "../design/theme";
import { useI18n } from "../i18n";
import { useTempoStore } from "../state/store";
import { SegmentedChoiceGroup } from "../components/AccessibleControls";
import { ModalSheet } from "../components/ModalSheet";
import { SubjectIconSvg } from "../components/SubjectIconSvg";

const WEEKDAYS_INITIAL = ["M", "T", "W", "T", "F", "S", "S"];

export function ComparisonScreen({ navigate: _navigate }: { navigate: (to: string) => void }) {
  const { t } = useI18n();
  const { collection } = useTempoStore();
  const tables = collection?.timetables ?? [];
  const [selectedIds, setSelectedIds] = useState<string[]>(() =>
    tables.slice(0, 2).map((t) => t.id),
  );
  const [dateIso, setDateIso] = useState(todayIsoLocal());
  const [mode, setMode] = useState<"side-by-side" | "together">("side-by-side");
  const [chooseOpen, setChooseOpen] = useState(false);

  const appearance = collection ? collectionOwnAppearance(collection) : null;
  const outlined = appearance?.blockStyle === "OUTLINED";
  const showIcons = appearance?.showIcons ?? true;
  const isDark =
    appearance?.mode === "DARK" ||
    (appearance?.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const surfaceArgb = themeSurfaceArgb(appearance ? selectedPreset(appearance) : "FOREST", isDark);

  const chosen = useMemo(
    () => tables.filter((t) => selectedIds.includes(t.id)),
    [tables, selectedIds],
  );

  const mondayIso = addDaysIso(dateIso, -(isoDayOfWeek(dateIso) - 1));
  const weekDates = useMemo(() => Array.from({ length: 7 }, (_, i) => addDaysIso(mondayIso, i)), [mondayIso]);

  const slices = useMemo(() => {
    if (chosen.length < 2) return [];
    return compareTimetablesDate(
      chosen.map((c) => c.timetable),
      dateIso,
    );
  }, [chosen, dateIso]);

  const sharedFrees = useMemo(() => slices.filter((s) => s.sharedFree), [slices]);
  const totalSharedMinutes = useMemo(
    () => sharedFrees.reduce((acc, s) => acc + (s.time.end - s.time.start), 0),
    [sharedFrees],
  );

  const timelineBounds = useMemo(() => {
    let minStart = 9 * 60;
    let maxEnd = 16 * 60;
    for (const c of chosen) {
      for (const b of ScheduleResolver.resolveDate(c.timetable, dateIso)) {
        if (b.time.start < minStart) minStart = b.time.start;
        if (b.time.end > maxEnd) maxEnd = b.time.end;
      }
    }
    const startH = Math.floor(minStart / 60);
    const endH = Math.ceil(maxEnd / 60);
    return { minStart: startH * 60, maxEnd: Math.max((startH + 4) * 60, endH * 60), startH, endH };
  }, [chosen, dateIso]);

  const togetherAgenda = useMemo(() => {
    if (chosen.length < 2) return [];
    type Item =
      | { kind: "shared-free"; start: number; end: number }
      | { kind: "block"; owner: string; title: string; location: string; start: number; end: number; colour: number; icon: Parameters<typeof SubjectIconSvg>[0]["icon"] };
    const out: Item[] = [];
    for (const sf of sharedFrees) {
      out.push({ kind: "shared-free", start: sf.time.start, end: sf.time.end });
    }
    for (const c of chosen) {
      const owner = c.timetable.person || c.timetable.name;
      for (const b of ScheduleResolver.resolveDate(c.timetable, dateIso)) {
        if (b.kind === "lesson") {
          out.push({
            kind: "block",
            owner,
            title: b.subject.name,
            location: b.location,
            start: b.time.start,
            end: b.time.end,
            colour: b.subject.colour,
            icon: b.subject.icon,
          });
        } else if (b.kind === "break") {
          out.push({
            kind: "block",
            owner,
            title: b.scheduled.name,
            location: "",
            start: b.time.start,
            end: b.time.end,
            colour: breakAccentArgb(b.scheduled.kind),
            icon: b.scheduled.kind === "LUNCH" ? "LUNCH" : "BREAK",
          });
        }
      }
    }
    return out.sort((a, b) => a.start - b.start || a.end - b.end);
  }, [chosen, dateIso, sharedFrees]);

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((x) => x !== id) : [...prev, id],
    );
  };

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", alignItems: "center", gap: 10 }}>
        <div>
          <p className="tempo-muted" style={{ margin: 0, fontSize: 14 }}>
            {displayDate(dateIso)} · {sharedFrees.length > 0 ? t("ws_compare_shared_free_min", { mins: totalSharedMinutes }) : t("ws_compare_no_shared_free")}
          </p>
        </div>
        <button type="button" className="tempo-pill-btn tonal" onClick={() => setChooseOpen(true)}>
          {t("ws_compare_choose_count", { count: chosen.length })}
        </button>
      </div>

      {/* 7-day Mon-Sun bar + date stepper */}
      <div className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "center", gap: 6 }}>
          <button type="button" className="tempo-icon-pill" aria-label={t("ws_compare_prev_day")} onClick={() => setDateIso(addDaysIso(dateIso, -1))}>
            ‹
          </button>
          <SegmentedChoiceGroup
            variant="day-pill"
            aria-label={t("wh_week_strip_aria")}
            style={{ flex: 1 }}
            value={dateIso}
            onChange={setDateIso}
            options={weekDates.map((d, i) => ({
              value: d,
              "aria-label": displayDate(d),
              label: (
                <>
                  <span style={{ fontSize: 11, fontWeight: 700, opacity: 0.78 }}>{WEEKDAYS_INITIAL[i]}</span>
                  <span className="tempo-day-circle">{Number(d.slice(8, 10))}</span>
                </>
              ),
            }))}
          />
          <button type="button" className="tempo-icon-pill" aria-label={t("ws_compare_next_day")} onClick={() => setDateIso(addDaysIso(dateIso, 1))}>
            ›
          </button>
        </div>

        <div style={{ display: "flex", flexWrap: "wrap", justifyContent: "space-between", gap: 10, alignItems: "center" }}>
          <input
            type="date"
            aria-label={t("wh_date")}
            className="tempo-input"
            style={{ width: "auto" }}
            value={dateIso}
            onChange={(e) => { if (e.target.value) setDateIso(e.target.value); }}
          />
          <SegmentedChoiceGroup
            variant="segmented"
            aria-label={t("wh_schedule_view_aria")}
            value={mode}
            onChange={setMode}
            options={[
              { value: "side-by-side" as const, label: t("ws_compare_mode_side") },
              { value: "together" as const, label: t("ws_compare_mode_together") },
            ]}
          />
        </div>
      </div>

      {chosen.length < 2 ? (
        <div className="tempo-bento-card">
          <strong>{t("ws_compare_need_two_title")}</strong>
          <p className="tempo-muted" style={{ margin: "4px 0 0" }}>
            {t("ws_compare_need_two_desc")}
          </p>
        </div>
      ) : mode === "together" ? (
        <div className="tempo-timeline">
          {togetherAgenda.length === 0 ? (
            <div className="tempo-bento-card">
              <p className="tempo-muted" style={{ margin: 0 }}>{t("ws_compare_nothing_scheduled")}</p>
            </div>
          ) : (
            togetherAgenda.map((item, idx) =>
              item.kind === "shared-free" ? (
                <div
                  key={`free-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    padding: "12px 16px",
                    borderRadius: 18,
                    background: "var(--md-sys-color-primary-container)",
                    color: "var(--md-sys-color-on-primary-container)",
                    fontWeight: 700,
                  }}
                >
                  <span>{t("ws_compare_free_together")}</span>
                  <span>{minuteLabel(item.start)}–{minuteLabel(item.end)} ({item.end - item.start}m)</span>
                </div>
              ) : (
                <div
                  key={`blk-${idx}`}
                  style={{
                    display: "flex",
                    justifyContent: "space-between",
                    alignItems: "center",
                    gap: 10,
                    padding: "11px 14px",
                    borderRadius: 18,
                    background: outlined ? "var(--md-sys-color-surface)" : argbToHex(item.colour),
                    color: outlined ? "var(--md-sys-color-on-surface)" : subjectForeground(item.colour),
                    border: outlined ? `1.5px solid ${subjectOutline(item.colour, surfaceArgb)}` : "none",
                  }}
                >
                  <div style={{ display: "flex", alignItems: "center", gap: 10, minWidth: 0 }}>
                    {showIcons && <SubjectIconSvg icon={item.icon} size={18} />}
                    <div style={{ minWidth: 0 }}>
                      <div style={{ fontWeight: 700 }}>{item.title}</div>
                      <div style={{ fontSize: 12, opacity: 0.8 }}>
                        {item.owner}{item.location ? ` · ${item.location}` : ""}
                      </div>
                    </div>
                  </div>
                  <span style={{ fontSize: 12, fontWeight: 600 }}>
                    {minuteLabel(item.start)}–{minuteLabel(item.end)}
                  </span>
                </div>
              ),
            )
          )}
        </div>
      ) : (
        /* Proportional time-aligned vertical timeline with overlap lanes */
        <div className="tempo-week-grid-scroll">
          <div style={{ display: "flex", gap: 8, minWidth: Math.max(460, chosen.length * 140) }}>
            <div style={{ width: 42, paddingTop: 32, display: "flex", flexDirection: "column", flexShrink: 0 }}>
              {Array.from(
                { length: timelineBounds.endH - timelineBounds.startH },
                (_, i) => timelineBounds.startH + i,
              ).map((hr) => (
                <div key={hr} style={{ height: 60 * 1.25, fontSize: 11, fontWeight: 600, color: "var(--md-sys-color-on-surface-variant)" }}>
                  {String(hr).padStart(2, "0")}:00
                </div>
              ))}
            </div>

            <div
              className="tempo-week-grid"
              style={{ flex: 1, minWidth: 0, gridTemplateColumns: `repeat(${chosen.length}, minmax(130px, 1fr))` }}
            >
              {chosen.map((c) => {
                const dayBlocks = ScheduleResolver.resolveDate(c.timetable, dateIso);
                const lanes = scheduleLanes(dayBlocks);
                const pxPerMin = 1.25;
                const canvasH = (timelineBounds.maxEnd - timelineBounds.minStart) * pxPerMin;

                return (
                  <div key={c.id} className="tempo-week-col">
                    <div style={{ fontWeight: 700, fontSize: 13, textAlign: "center", paddingBottom: 4 }}>
                      {c.timetable.person || c.timetable.name}
                    </div>
                    <div className="tempo-week-canvas" style={{ height: canvasH }}>
                      {sharedFrees.map((sf, sIdx) => {
                        const top = (sf.time.start - timelineBounds.minStart) * pxPerMin;
                        const height = Math.max(12, (sf.time.end - sf.time.start) * pxPerMin);
                        return (
                          <div
                            key={`sf-${sIdx}`}
                            style={{
                              position: "absolute",
                              top,
                              height,
                              left: 0,
                              right: 0,
                              borderRadius: 10,
                              background: "color-mix(in srgb, var(--tempo-meetup-teal, #7DD3DB) 18%, transparent)",
                            }}
                          />
                        );
                      })}
                      {lanes.map((lb, lIdx) => {
                        const top = (lb.block.time.start - timelineBounds.minStart) * pxPerMin;
                        const height = Math.max(24, (lb.block.time.end - lb.block.time.start) * pxPerMin - 2);
                        const leftPct = (lb.lane / lb.laneCount) * 100;
                        const widthPct = 100 / lb.laneCount;

                        if (lb.block.kind === "lesson") {
                          const bg = outlined ? "var(--md-sys-color-surface)" : argbToHex(lb.block.subject.colour);
                          const fg = outlined ? "var(--md-sys-color-on-surface)" : subjectForeground(lb.block.subject.colour);
                          const stroke = subjectOutline(lb.block.subject.colour, surfaceArgb);
                          return (
                            <div
                              key={`${lb.block.session.id}-${lIdx}`}
                              className="tempo-week-event"
                              style={{
                                top,
                                height,
                                left: `calc(${leftPct}% + 1px)`,
                                width: `calc(${widthPct}% - 2px)`,
                                background: bg,
                                color: fg,
                                border: outlined ? `1.5px solid ${stroke}` : "none",
                                cursor: "default",
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: 12 }}>{lb.block.subject.name}</div>
                              <div style={{ fontSize: 10, opacity: 0.85 }}>
                                {minuteLabel(lb.block.time.start)}–{minuteLabel(lb.block.time.end)}
                                {lb.block.location ? ` · ${lb.block.location}` : ""}
                              </div>
                            </div>
                          );
                        }
                        if (lb.block.kind === "break") {
                          const acc = breakAccentArgb(lb.block.scheduled.kind);
                          return (
                            <div
                              key={`${lb.block.scheduled.id}-${lIdx}`}
                              className="tempo-week-event"
                              style={{
                                top,
                                height,
                                left: `calc(${leftPct}% + 1px)`,
                                width: `calc(${widthPct}% - 2px)`,
                                background: argbToHex(acc),
                                color: subjectForeground(acc),
                                cursor: "default",
                              }}
                            >
                              <div style={{ fontWeight: 700, fontSize: 11 }}>{lb.block.scheduled.name}</div>
                            </div>
                          );
                        }
                        return null;
                      })}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      <ModalSheet open={chooseOpen} onClose={() => setChooseOpen(false)} title={t("ws_compare_choose_title")}>
        <div className="tempo-settings-list">
          {tables.map((t) => {
            const sel = selectedIds.includes(t.id);
            return (
              <button
                key={t.id}
                type="button"
                className="tempo-settings-row"
                style={sel ? { borderColor: "var(--md-sys-color-primary)", borderWidth: 2 } : undefined}
                onClick={() => toggleId(t.id)}
              >
                <span>{t.timetable.person ? `${t.timetable.person} · ${t.timetable.name}` : t.timetable.name}</span>
                <span>{sel ? "✓" : ""}</span>
              </button>
            );
          })}
        </div>
      </ModalSheet>
    </div>
  );
}
