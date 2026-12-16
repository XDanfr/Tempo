import { useEffect, useMemo, useRef, useState } from "react";
import {
  BreakKind,
  displayDate,
  isoDayOfWeek,
  minuteLabel,
  parseMinute,
  ScheduledBreak,
  Session,
  sessionWord,
  Subject,
  suggestedSubjectIcon,
  TimeSpan,
  Timetable,
} from "../core/model";
import {
  editBreaks,
  editSessions,
  ensureDayEnabled,
  replacementDay,
  ScheduleResolver,
  sharedFrees,
  splitSession,
} from "../core/schedule";
import { SUBJECT_COLOURS } from "../design/theme";
import { CalendarIcon, FriendAvatarStack, SendNavIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";

const DAY_NAMES = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"];

export interface SessionWarnings {
  overlap: string | null;
  outOfHours: boolean;
}

export function createDraftSubject(
  name: string,
  existingSubjectCount: number,
  id: string = crypto.randomUUID(),
): Subject | null {
  const clean = name.trim();
  if (!clean) return null;
  return {
    id,
    name: clean,
    colour: SUBJECT_COLOURS[existingSubjectCount % SUBJECT_COLOURS.length].argb,
    icon: suggestedSubjectIcon(clean),
    location: "",
  };
}

export function normalizeSessionForScope(
  session: Session,
  dated: string | null,
  day: number,
  cycleWeek: number | null,
): Session {
  return {
    ...session,
    day: dated ? isoDayOfWeek(dated) : day,
    cycleWeek: dated ? null : cycleWeek,
  };
}

export function cycleWeeksOverlap(a: number | null, b: number | null): boolean {
  return a === null || b === null || a === b;
}

export function resolveSessionWarnings(params: {
  timetable: Timetable;
  start: number | null;
  end: number | null;
  datedOnly: boolean;
  targetDateIso: string;
  day: number;
  cycleWeek: number | null;
  editingSessionId?: string | null;
}): SessionWarnings {
  const { timetable, start, end, datedOnly, targetDateIso, day, cycleWeek, editingSessionId = null } = params;
  if (start === null || end === null || end <= start) return { overlap: null, outOfHours: false };
  const effectiveDay = datedOnly ? isoDayOfWeek(targetDateIso) : day;
  const dayHours = timetable.days.find((d) => d.day === effectiveDay)?.time;
  const outOfHours = dayHours ? start < dayHours.start || end > dayHours.end : true;
  const resolvedBlocks = datedOnly
    ? ScheduleResolver.resolveDate(timetable, targetDateIso)
    : ScheduleResolver.resolveDay(
        {
          ...timetable,
          sessions: timetable.sessions.filter((s) => cycleWeeksOverlap(s.cycleWeek, cycleWeek)),
          breaks: timetable.breaks.filter((b) => cycleWeeksOverlap(b.cycleWeek, cycleWeek)),
        },
        day,
      );
  const existingBlocks = resolvedBlocks.filter(
    (b) => b.kind !== "free" && !(b.kind === "lesson" && editingSessionId && b.session.id === editingSessionId),
  );
  const hit = existingBlocks.find((b) => b.time.start < end && start < b.time.end);
  const overlap = hit
    ? hit.kind === "lesson"
      ? `Overlaps ${hit.subject.name} (${minuteLabel(hit.time.start)}–${minuteLabel(hit.time.end)})`
      : hit.kind === "break"
        ? `Overlaps ${hit.scheduled.name} (${minuteLabel(hit.time.start)}–${minuteLabel(hit.time.end)})`
        : null
    : null;
  return { overlap, outOfHours };
}

interface SessionEditorProps {
  open: boolean;
  timetable: Timetable;
  session: Session | null;
  targetDateIso: string;
  initialSpan: TimeSpan | null;
  onClose: () => void;
  onUpdate: (label: string, transform: (t: Timetable) => Timetable) => void;
}

export function SessionEditor({
  open,
  timetable,
  session,
  targetDateIso,
  initialSpan,
  onClose,
  onUpdate,
}: SessionEditorProps) {
  const hasException = timetable.exceptions.some((e) => e.date === targetDateIso);
  const [datedOnly, setDatedOnly] = useState(hasException);
  const [subjectId, setSubjectId] = useState(session?.subjectId ?? timetable.subjects[0]?.id ?? "");
  const [day, setDay] = useState(session?.day ?? isoDayOfWeek(targetDateIso));
  const [startStr, setStartStr] = useState(
    minuteLabel(session?.time.start ?? initialSpan?.start ?? timetable.periods[0]?.time.start ?? 540),
  );
  const [endStr, setEndStr] = useState(
    minuteLabel(session?.time.end ?? initialSpan?.end ?? timetable.periods[0]?.time.end ?? 630),
  );
  const [splitAtStr, setSplitAtStr] = useState("10:00");
  const [location, setLocation] = useState(session?.location ?? "");
  const [notes, setNotes] = useState(session?.notes ?? "");
  const [cycleWeek, setCycleWeek] = useState<number | null>(session?.cycleWeek ?? null);
  const [newSubjName, setNewSubjName] = useState("");
  const [addingSubject, setAddingSubject] = useState(timetable.subjects.length === 0);
  const [error, setError] = useState<string | null>(null);

  // Initialise the form only when the editor opens. Depending on the whole
  // timetable object here reset every field whenever a background sync (or
  // quick-adding a subject) replaced it while the editor was open — typed
  // subject name, day and times all reverted mid-edit.
  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    const sMin = session?.time.start ?? initialSpan?.start ?? timetable.periods[0]?.time.start ?? 540;
    const eMin = session?.time.end ?? initialSpan?.end ?? timetable.periods[0]?.time.end ?? 630;
    setDatedOnly(timetable.exceptions.some((e) => e.date === targetDateIso));
    setSubjectId(session?.subjectId ?? timetable.subjects[0]?.id ?? "");
    setDay(session?.day ?? isoDayOfWeek(targetDateIso));
    setStartStr(minuteLabel(sMin));
    setEndStr(minuteLabel(eMin));
    setSplitAtStr(minuteLabel(Math.floor((sMin + eMin) / 2)));
    setLocation(session?.location ?? "");
    setNotes(session?.notes ?? "");
    setCycleWeek(session?.cycleWeek ?? null);
    setAddingSubject(timetable.subjects.length === 0);
    setNewSubjName("");
    setError(null);
  }, [open, session, targetDateIso, initialSpan, timetable]);

  const word = sessionWord(timetable);

  // Live conflict & out-of-hours warnings matching SessionEditor.kt
  const warnings = useMemo(
    () =>
      resolveSessionWarnings({
        timetable,
        start: parseMinute(startStr),
        end: parseMinute(endStr),
        datedOnly,
        targetDateIso,
        day,
        cycleWeek,
        editingSessionId: session?.id ?? null,
      }),
    [startStr, endStr, datedOnly, day, cycleWeek, timetable, targetDateIso, session],
  );

  const handleQuickAddSubject = () => {
    const subj = createDraftSubject(newSubjName, timetable.subjects.length);
    if (!subj) return;
    onUpdate(`Added ${subj.name}`, (t) => ({ ...t, subjects: [...t.subjects, subj] }));
    setSubjectId(subj.id);
    setNewSubjName("");
    setAddingSubject(false);
  };

  const handleSave = () => {
    const start = parseMinute(startStr);
    const end = parseMinute(endStr);
    if (start === null || end === null || end <= start) {
      setError("End time must be after start time.");
      return;
    }
    const draftSubject = addingSubject ? createDraftSubject(newSubjName, timetable.subjects.length) : null;
    const effectiveSubjectId = draftSubject?.id ?? subjectId;
    if (!effectiveSubjectId) {
      setError("Choose or create a subject first.");
      return;
    }
    const dated = datedOnly ? targetDateIso : null;
    const nextSession: Session = normalizeSessionForScope(
      {
        id: session?.id ?? crypto.randomUUID(),
        subjectId: effectiveSubjectId,
        day,
        time: { start, end },
        location: location.trim(),
        notes: notes.trim(),
        cycleWeek,
      },
      dated,
      day,
      cycleWeek,
    );
    const subjName = draftSubject?.name ?? timetable.subjects.find((s) => s.id === effectiveSubjectId)?.name ?? word;
    onUpdate(`${session ? "Updated" : "Added"} ${subjName}`, (t) => {
      const withSubject = draftSubject ? { ...t, subjects: [...t.subjects, draftSubject] } : t;
      const updated = editSessions(withSubject, dated, (list) => [
        ...list.filter((s) => s.id !== nextSession.id),
        nextSession,
      ]);
      return dated ? updated : ensureDayEnabled(updated, nextSession.day, nextSession.time);
    });
    if (draftSubject) {
      setSubjectId(draftSubject.id);
      setNewSubjName("");
      setAddingSubject(false);
    }
    onClose();
  };

  const handleSplit = () => {
    if (!session) return;
    const start = parseMinute(startStr);
    const end = parseMinute(endStr);
    const splitAt = parseMinute(splitAtStr);
    if (start === null || end === null || splitAt === null || splitAt <= start + 4 || splitAt >= end - 4) {
      setError("Split time must sit at least 5 minutes inside start and end.");
      return;
    }
    const dated = datedOnly ? targetDateIso : null;
    const normalized = normalizeSessionForScope({ ...session, time: { start, end } }, dated, day, cycleWeek);
    const parts = splitSession(normalized, splitAt, crypto.randomUUID());
    onUpdate(`Split ${word}`, (t) => {
      const updated = editSessions(t, dated, (list) => [...list.filter((s) => s.id !== session.id), ...parts]);
      return dated ? updated : ensureDayEnabled(updated, normalized.day, normalized.time);
    });
    onClose();
  };

  const handleDuplicate = () => {
    if (!session) return;
    const dated = datedOnly ? targetDateIso : null;
    const copy = normalizeSessionForScope({ ...session, id: crypto.randomUUID() }, dated, day, cycleWeek);
    onUpdate(`Duplicated ${word}`, (t) => {
      const updated = editSessions(t, dated, (list) => [...list, copy]);
      return dated ? updated : ensureDayEnabled(updated, copy.day, copy.time);
    });
    onClose();
  };

  const handleDelete = () => {
    if (!session) return;
    const dated = datedOnly ? targetDateIso : null;
    onUpdate(`Deleted ${word}`, (t) =>
      editSessions(t, dated, (list) => list.filter((s) => s.id !== session.id)),
    );
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={session ? `Edit ${word}` : `Add ${word}`}
      footer={
        <>
          {session && (
            <button type="button" className="tempo-pill-btn danger" onClick={handleDelete} style={{ marginRight: "auto" }}>
              Delete
            </button>
          )}
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>Cancel</button>
          <button type="button" className="tempo-pill-btn" onClick={handleSave}>Save</button>
        </>
      }
    >
      {error && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
          {error}
        </div>
      )}

      {(warnings.overlap || warnings.outOfHours) && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-tertiary-container)", color: "var(--md-sys-color-on-tertiary-container)", fontSize: 12 }}>
          {warnings.overlap ?? "Outside your usual day hours — saving will extend active hours."}
        </div>
      )}

      {/* Dated Scope Control */}
      <div className="tempo-field">
        <span className="tempo-field-label">Applies to</span>
        <div className="tempo-segmented">
          <button type="button" disabled={hasException} className={`tempo-segmented-btn ${!datedOnly ? "is-active" : ""}`} onClick={() => setDatedOnly(false)}>
            Every week
          </button>
          <button type="button" className={`tempo-segmented-btn ${datedOnly ? "is-active" : ""}`} onClick={() => setDatedOnly(true)}>
            Only {displayDate(targetDateIso)}
          </button>
        </div>
      </div>

      {/* Subject */}
      <div className="tempo-field">
        <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center" }}>
          <label className="tempo-field-label" htmlFor="ed-subj">Subject</label>
          <button type="button" className="tempo-choice-chip" style={{ padding: "3px 10px", fontSize: 12 }} onClick={() => setAddingSubject((v) => !v)}>
            {addingSubject ? "Choose existing" : "+ New subject"}
          </button>
        </div>
        {addingSubject ? (
          <div style={{ display: "flex", gap: 8 }}>
            <input
              className="tempo-input"
              placeholder="Subject name…"
              value={newSubjName}
              onChange={(e) => setNewSubjName(e.target.value)}
              onKeyDown={(e) => { if (e.key === "Enter") handleQuickAddSubject(); }}
            />
            <button type="button" className="tempo-pill-btn tonal" onClick={handleQuickAddSubject}>Add</button>
          </div>
        ) : (
          <select id="ed-subj" className="tempo-select" value={subjectId} onChange={(e) => setSubjectId(e.target.value)}>
            {timetable.subjects.map((s) => (
              <option key={s.id} value={s.id}>{s.name}</option>
            ))}
          </select>
        )}
      </div>

      {/* Period snap chips (fills default room if blank) */}
      {timetable.periods.length > 0 && (
        <div className="tempo-field">
          <span className="tempo-field-label">Snap to period</span>
          <div className="tempo-chip-row">
            {timetable.periods.map((p) => (
              <button
                key={p.id}
                type="button"
                className="tempo-choice-chip"
                onClick={() => {
                  setStartStr(minuteLabel(p.time.start));
                  setEndStr(minuteLabel(p.time.end));
                  if (!location.trim() && p.location) setLocation(p.location);
                }}
              >
                {p.name} ({minuteLabel(p.time.start)})
              </button>
            ))}
          </div>
        </div>
      )}

      {!datedOnly && (
        <div className="tempo-field">
          <span className="tempo-field-label">Day</span>
          <div className="tempo-chip-row">
            {DAY_NAMES.map((lbl, idx) => (
              <button
                key={lbl}
                type="button"
                className={`tempo-choice-chip ${day === idx + 1 ? "is-selected" : ""}`}
                onClick={() => setDay(idx + 1)}
              >
                {lbl}
              </button>
            ))}
          </div>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="ed-start">Start</label>
          <input id="ed-start" type="time" className="tempo-input" value={startStr} onChange={(e) => setStartStr(e.target.value)} />
        </div>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="ed-end">End</label>
          <input id="ed-end" type="time" className="tempo-input" value={endStr} onChange={(e) => setEndStr(e.target.value)} />
        </div>
      </div>

      {!datedOnly && timetable.cycle.weeks > 1 && (
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="ed-week">Cycle week</label>
          <select
            id="ed-week"
            className="tempo-select"
            value={cycleWeek ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCycleWeek(v === 0 ? null : v);
            }}
          >
            <option value={0}>Every week</option>
            {Array.from({ length: timetable.cycle.weeks }, (_, i) => i + 1).map((w) => (
              <option key={w} value={w}>Week {w}</option>
            ))}
          </select>
        </div>
      )}

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="ed-loc">Room / location</label>
        <input id="ed-loc" className="tempo-input" placeholder="Optional override…" value={location} onChange={(e) => setLocation(e.target.value)} />
      </div>

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="ed-notes">Notes</label>
        <textarea id="ed-notes" rows={2} className="tempo-textarea" placeholder="Homework, kit, reminders…" value={notes} onChange={(e) => setNotes(e.target.value)} />
      </div>

      {session && (
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8, alignItems: "center" }}>
          <input
            type="time"
            className="tempo-input"
            aria-label="Split at"
            style={{ width: "auto", padding: "6px 10px" }}
            value={splitAtStr}
            onChange={(e) => setSplitAtStr(e.target.value)}
          />
          <button type="button" className="tempo-choice-chip" onClick={handleSplit}>Split at time</button>
          <button type="button" className="tempo-choice-chip" onClick={handleDuplicate}>Duplicate</button>
        </div>
      )}
    </ModalSheet>
  );
}

interface BreakEditorProps {
  open: boolean;
  timetable: Timetable;
  brk: ScheduledBreak | null;
  targetDateIso: string;
  initialSpan: TimeSpan | null;
  onClose: () => void;
  onUpdate: (label: string, transform: (t: Timetable) => Timetable) => void;
}

export function BreakEditor({
  open,
  timetable,
  brk,
  targetDateIso,
  initialSpan,
  onClose,
  onUpdate,
}: BreakEditorProps) {
  const hasException = timetable.exceptions.some((e) => e.date === targetDateIso);
  const [datedOnly, setDatedOnly] = useState(hasException);
  const [name, setName] = useState(brk?.name ?? "Break");
  const [kind, setKind] = useState<BreakKind>(brk?.kind ?? "BREAK");
  const [days, setDays] = useState<number[]>(brk?.days ?? [isoDayOfWeek(targetDateIso)]);
  const [startStr, setStartStr] = useState(minuteLabel(brk?.time.start ?? initialSpan?.start ?? 630));
  const [endStr, setEndStr] = useState(minuteLabel(brk?.time.end ?? initialSpan?.end ?? 645));
  const [cycleWeek, setCycleWeek] = useState<number | null>(brk?.cycleWeek ?? null);
  const [error, setError] = useState<string | null>(null);

  const wasOpenRef = useRef(false);
  useEffect(() => {
    const justOpened = open && !wasOpenRef.current;
    wasOpenRef.current = open;
    if (!justOpened) return;
    setDatedOnly(timetable.exceptions.some((e) => e.date === targetDateIso));
    setName(brk?.name ?? "Break");
    setKind(brk?.kind ?? "BREAK");
    setDays(brk?.days ?? [isoDayOfWeek(targetDateIso)]);
    setStartStr(minuteLabel(brk?.time.start ?? initialSpan?.start ?? 630));
    setEndStr(minuteLabel(brk?.time.end ?? initialSpan?.end ?? 645));
    setCycleWeek(brk?.cycleWeek ?? null);
    setError(null);
  }, [open, brk, targetDateIso, initialSpan, timetable]);

  const handleSave = () => {
    const start = parseMinute(startStr);
    const end = parseMinute(endStr);
    if (start === null || end === null || end <= start) {
      setError("End time must be after start time.");
      return;
    }
    const cleanName = name.trim() || "Break";
    const dated = datedOnly ? targetDateIso : null;
    const nextBreak: ScheduledBreak = {
      id: brk?.id ?? crypto.randomUUID(),
      name: cleanName,
      kind,
      days: dated ? [isoDayOfWeek(dated)] : days,
      time: { start, end },
      cycleWeek: dated ? null : cycleWeek,
    };
    onUpdate(`${brk ? "Updated" : "Added"} ${cleanName}`, (t) =>
      editBreaks(t, dated, (list) => [...list.filter((b) => b.id !== nextBreak.id), nextBreak]),
    );
    onClose();
  };

  const handleDelete = () => {
    if (!brk) return;
    const dated = datedOnly ? targetDateIso : null;
    onUpdate(`Deleted ${brk.name}`, (t) =>
      editBreaks(t, dated, (list) => list.filter((b) => b.id !== brk.id)),
    );
    onClose();
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={brk ? "Edit break time" : "Add break time"}
      subtitle="Breaks are separate from frees and appear in your day timeline."
      footer={
        <>
          {brk && (
            <button type="button" className="tempo-pill-btn danger" onClick={handleDelete} style={{ marginRight: "auto" }}>
              Delete
            </button>
          )}
          <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>Cancel</button>
          <button type="button" className="tempo-pill-btn" onClick={handleSave}>Save</button>
        </>
      }
    >
      {error && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
          {error}
        </div>
      )}

      <div className="tempo-field">
        <span className="tempo-field-label">Applies to</span>
        <div className="tempo-segmented">
          <button type="button" disabled={hasException} className={`tempo-segmented-btn ${!datedOnly ? "is-active" : ""}`} onClick={() => setDatedOnly(false)}>
            Every week
          </button>
          <button type="button" className={`tempo-segmented-btn ${datedOnly ? "is-active" : ""}`} onClick={() => setDatedOnly(true)}>
            Only {displayDate(targetDateIso)}
          </button>
        </div>
      </div>

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="brk-name">Name</label>
        <input id="brk-name" className="tempo-input" value={name} onChange={(e) => setName(e.target.value)} />
      </div>

      <div className="tempo-field">
        <span className="tempo-field-label">Kind</span>
        <div className="tempo-chip-row">
          {(["BREAK", "LUNCH", "CHANGEOVER", "CUSTOM"] as BreakKind[]).map((k) => (
            <button
              key={k}
              type="button"
              className={`tempo-choice-chip ${kind === k ? "is-selected" : ""}`}
              onClick={() => {
                setKind(k);
                if (!brk) setName(k === "CUSTOM" ? "Break" : k[0] + k.slice(1).toLowerCase());
              }}
            >
              {k[0] + k.slice(1).toLowerCase()}
            </button>
          ))}
        </div>
      </div>

      {!datedOnly && (
        <div className="tempo-field">
          <span className="tempo-field-label">Days</span>
          <div className="tempo-chip-row">
            {DAY_NAMES.map((lbl, idx) => {
              const d = idx + 1;
              const sel = days.includes(d);
              return (
                <button
                  key={lbl}
                  type="button"
                  className={`tempo-choice-chip ${sel ? "is-selected" : ""}`}
                  onClick={() =>
                    setDays((prev) =>
                      prev.includes(d)
                        ? prev.length > 1
                          ? prev.filter((x) => x !== d)
                          : prev
                        : [...prev, d].sort((a, b) => a - b),
                    )
                  }
                >
                  {lbl}
                </button>
              );
            })}
          </div>
        </div>
      )}

      {!datedOnly && timetable.cycle.weeks > 1 && (
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="brk-week">Cycle week</label>
          <select
            id="brk-week"
            className="tempo-select"
            value={cycleWeek ?? 0}
            onChange={(e) => {
              const v = Number(e.target.value);
              setCycleWeek(v === 0 ? null : v);
            }}
          >
            <option value={0}>Every week</option>
            {Array.from({ length: timetable.cycle.weeks }, (_, i) => i + 1).map((w) => (
              <option key={w} value={w}>Week {w}</option>
            ))}
          </select>
        </div>
      )}

      <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="brk-start">Start</label>
          <input id="brk-start" type="time" className="tempo-input" value={startStr} onChange={(e) => setStartStr(e.target.value)} />
        </div>
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="brk-end">End</label>
          <input id="brk-end" type="time" className="tempo-input" value={endStr} onChange={(e) => setEndStr(e.target.value)} />
        </div>
      </div>
    </ModalSheet>
  );
}

interface FreeSlotSheetProps {
  open: boolean;
  timetable: Timetable;
  people: Array<{ name: string; timetable: Timetable }>;
  dateIso: string;
  span: TimeSpan | null;
  readOnly: boolean;
  onClose: () => void;
  onAddSession: (span: TimeSpan) => void;
  onAddBreak: (span: TimeSpan) => void;
}

export function FreeSlotSheet({
  open,
  timetable,
  people,
  dateIso,
  span,
  readOnly,
  onClose,
  onAddSession,
  onAddBreak,
}: FreeSlotSheetProps) {
  if (!span) return null;
  const dur = span.end - span.start;
  const durText = dur < 60 ? `${dur}m` : dur % 60 === 0 ? `${Math.floor(dur / 60)}h` : `${Math.floor(dur / 60)}h ${dur % 60}m`;
  const overlapping = sharedFrees(timetable, people, dateIso).filter(
    (sf) => sf.time.start < span.end && span.start < sf.time.end,
  );
  const rawWord = sessionWord(timetable);
  const capWord = rawWord[0].toUpperCase() + rawWord.slice(1);

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={`${durText} free`}
      subtitle={`${displayDate(dateIso)} · ${minuteLabel(span.start)}–${minuteLabel(span.end)}`}
      footer={
        !readOnly && (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10, width: "100%" }}>
            <button type="button" className="tempo-pill-btn tonal" style={{ justifyContent: "center", height: 48 }} onClick={() => { onClose(); onAddBreak(span); }}>
              <SendNavIcon size={16} />
              <span>Break time</span>
            </button>
            <button type="button" className="tempo-pill-btn" style={{ justifyContent: "center", height: 48 }} onClick={() => { onClose(); onAddSession(span); }}>
              <CalendarIcon size={16} />
              <span>{capWord}</span>
            </button>
          </div>
        )
      }
    >
      {overlapping.length > 0 ? (
        <div style={{ padding: 14, borderRadius: 20, background: "var(--md-sys-color-surface-container-high)", display: "flex", flexDirection: "column", gap: 8 }}>
          <strong style={{ fontSize: 14 }}>Also free during this gap</strong>
          {overlapping.map((sf) => (
            <div key={`${sf.time.start}-${sf.time.end}`} style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 8 }}>
              <FriendAvatarStack names={sf.people} suffixText={sf.people.join(", ")} />
              {(sf.time.start > span.start || sf.time.end < span.end) && (
                <span className="tempo-muted" style={{ fontSize: 12 }}>
                  {minuteLabel(Math.max(sf.time.start, span.start))}–{minuteLabel(Math.min(sf.time.end, span.end))}
                </span>
              )}
            </div>
          ))}
        </div>
      ) : (
        <p className="tempo-muted" style={{ margin: 0 }}>
          {readOnly
            ? "This is a view-only timetable."
            : `Fill this ${durText} gap with a ${rawWord} or scheduled break.`}
        </p>
      )}
    </ModalSheet>
  );
}

export function resolveEditableTable(timetable: Timetable, dateIso: string): Timetable {
  const hasEx = timetable.exceptions.some((e) => e.date === dateIso);
  if (!hasEx) return timetable;
  const rep = replacementDay(timetable, dateIso);
  return { ...timetable, sessions: rep.sessions, breaks: rep.breaks };
}
