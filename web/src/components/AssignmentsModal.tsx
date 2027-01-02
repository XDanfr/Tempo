import { useMemo, useState } from "react";
import {
  Assignment,
  displayDate,
  minuteLabel,
  parseMinute,
  Timetable,
  todayIsoLocal,
} from "../core/model";
import { argbToHex, subjectForeground } from "../design/theme";
import { useTempoStore } from "../state/store";
import { AddIcon, CheckIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";

type AssignmentTab = "upcoming" | "overdue" | "completed";

interface AssignmentsModalProps {
  open: boolean;
  timetable: Timetable;
  readOnly?: boolean;
  onClose: () => void;
}

export function AssignmentsModal({
  open,
  timetable,
  readOnly = false,
  onClose,
}: AssignmentsModalProps) {
  const { update, info } = useTempoStore();
  const todayIso = todayIsoLocal();

  const [tab, setTab] = useState<AssignmentTab>("upcoming");
  const [subjectFilter, setSubjectFilter] = useState<string | null>(null);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);

  const [title, setTitle] = useState("");
  const [subjectId, setSubjectId] = useState<string | null>(null);
  const [dueDate, setDueDate] = useState(todayIso);
  const [dueTime, setDueTime] = useState("");
  const [notes, setNotes] = useState("");

  const assignments = timetable.assignments ?? [];
  const subjectsById = useMemo(
    () => new Map(timetable.subjects.map((s) => [s.id, s])),
    [timetable.subjects],
  );

  const partitioned = useMemo(() => {
    const filtered = subjectFilter
      ? assignments.filter((a) => a.subjectId === subjectFilter)
      : assignments;
    const byDue = (a: Assignment, b: Assignment) => {
      if (a.dueDate !== b.dueDate) return a.dueDate.localeCompare(b.dueDate);
      return (a.dueMinute ?? 1440) - (b.dueMinute ?? 1440);
    };
    return {
      upcoming: filtered.filter((a) => !a.completed && a.dueDate >= todayIso).sort(byDue),
      overdue: filtered.filter((a) => !a.completed && a.dueDate < todayIso).sort(byDue),
      completed: filtered.filter((a) => a.completed).sort((a, b) => b.dueDate.localeCompare(a.dueDate)),
    };
  }, [assignments, subjectFilter, todayIso]);

  const resetForm = () => {
    setEditingId(null);
    setTitle("");
    setSubjectId(subjectFilter);
    setDueDate(todayIso);
    setDueTime("");
    setNotes("");
    setFormOpen(false);
  };

  const openNewForm = () => {
    setEditingId(null);
    setTitle("");
    setSubjectId(subjectFilter);
    setDueDate(todayIso);
    setDueTime("");
    setNotes("");
    setFormOpen(true);
  };

  const openEditForm = (a: Assignment) => {
    setEditingId(a.id);
    setTitle(a.title);
    setSubjectId(a.subjectId);
    setDueDate(a.dueDate);
    setDueTime(a.dueMinute != null ? minuteLabel(a.dueMinute) : "");
    setNotes(a.notes);
    setFormOpen(true);
  };

  const saveAssignment = () => {
    const cleanTitle = title.trim();
    if (!cleanTitle || !dueDate) return;
    const parsedMinute = dueTime.trim() ? parseMinute(dueTime.trim()) : null;
    const dueMinute = parsedMinute !== null && parsedMinute < 1440 ? parsedMinute : null;
    const id = editingId ?? crypto.randomUUID();
    const existing = editingId ? assignments.find((a) => a.id === editingId) : null;
    const nextItem: Assignment = {
      id,
      title: cleanTitle,
      subjectId,
      dueDate,
      dueMinute,
      notes: notes.trim(),
      completed: existing?.completed ?? false,
    };

    void update(editingId ? `Updated ${cleanTitle}` : `Added ${cleanTitle}`, (tt) => {
      const current = tt.assignments ?? [];
      return {
        ...tt,
        assignments: editingId
          ? current.map((a) => (a.id === id ? nextItem : a))
          : [...current, nextItem],
      };
    });
    info(editingId ? "Assignment updated" : "Assignment added");
    resetForm();
  };

  const toggleCompleted = (a: Assignment) => {
    if (readOnly) return;
    void update(a.completed ? `Reopened ${a.title}` : `Completed ${a.title}`, (tt) => ({
      ...tt,
      assignments: (tt.assignments ?? []).map((item) =>
        item.id === a.id ? { ...item, completed: !item.completed } : item,
      ),
    }));
  };

  const deleteAssignment = (a: Assignment) => {
    if (readOnly) return;
    void update(`Deleted ${a.title}`, (tt) => ({
      ...tt,
      assignments: (tt.assignments ?? []).filter((item) => item.id !== a.id),
    }));
    if (editingId === a.id) resetForm();
  };

  const activeList = partitioned[tab];

  return (
    <ModalSheet
      open={open}
      onClose={() => {
        resetForm();
        onClose();
      }}
      title="Assignments"
      subtitle="Track homework, deadlines & notes"
      maxWidth={580}
      footer={
        <>
          <button
            type="button"
            className="tempo-pill-btn outlined"
            onClick={() => {
              resetForm();
              onClose();
            }}
          >
            Close
          </button>
          {!readOnly && !formOpen && (
            <button type="button" className="tempo-pill-btn" onClick={openNewForm}>
              <AddIcon size={16} />
              <span>Add assignment</span>
            </button>
          )}
        </>
      }
    >
      <div className="tempo-assignments-sheet">
        {/* Tabs */}
        <div className="tempo-assignments-tabs" role="tablist" aria-label="Assignment status">
          {(
            [
              ["upcoming", "Upcoming", partitioned.upcoming.length],
              ["overdue", "Overdue", partitioned.overdue.length],
              ["completed", "Completed", partitioned.completed.length],
            ] as const
          ).map(([key, label, count]) => (
            <button
              key={key}
              type="button"
              role="tab"
              aria-selected={tab === key}
              className={`tempo-assignments-tab ${tab === key ? "is-active" : ""} ${key === "overdue" && count > 0 ? "has-alert" : ""}`}
              onClick={() => setTab(key)}
            >
              <span>{label}</span>
              <span className="tempo-assignments-count">{count}</span>
            </button>
          ))}
        </div>

        {/* Subject filter chips */}
        {timetable.subjects.length > 0 && (
          <div className="tempo-assignments-chips">
            <button
              type="button"
              className={`tempo-choice-chip ${subjectFilter === null ? "is-selected" : ""}`}
              onClick={() => setSubjectFilter(null)}
            >
              All subjects
            </button>
            {timetable.subjects.map((sub) => {
              const selected = subjectFilter === sub.id;
              const bg = argbToHex(sub.colour);
              return (
                <button
                  key={sub.id}
                  type="button"
                  className={`tempo-choice-chip ${selected ? "is-selected" : ""}`}
                  style={
                    selected
                      ? { background: bg, color: subjectForeground(sub.colour), borderColor: "transparent" }
                      : undefined
                  }
                  onClick={() => setSubjectFilter(selected ? null : sub.id)}
                >
                  <span
                    className="tempo-assignment-dot"
                    style={{ background: bg }}
                    aria-hidden="true"
                  />
                  <span>{sub.name}</span>
                </button>
              );
            })}
          </div>
        )}

        {/* Inline add/edit form */}
        {!readOnly && formOpen && (
          <div className="tempo-assignment-form">
            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="asg-title">
                Title
              </label>
              <input
                id="asg-title"
                className="tempo-input"
                placeholder="e.g. Chapter 4 problem set"
                value={title}
                onChange={(e) => setTitle(e.target.value)}
              />
            </div>

            {timetable.subjects.length > 0 && (
              <div className="tempo-field">
                <span className="tempo-field-label">Subject</span>
                <div className="tempo-assignments-chips">
                  <button
                    type="button"
                    className={`tempo-choice-chip ${subjectId === null ? "is-selected" : ""}`}
                    onClick={() => setSubjectId(null)}
                  >
                    None
                  </button>
                  {timetable.subjects.map((sub) => {
                    const selected = subjectId === sub.id;
                    const bg = argbToHex(sub.colour);
                    return (
                      <button
                        key={sub.id}
                        type="button"
                        className={`tempo-choice-chip ${selected ? "is-selected" : ""}`}
                        style={
                          selected
                            ? { background: bg, color: subjectForeground(sub.colour), borderColor: "transparent" }
                            : undefined
                        }
                        onClick={() => setSubjectId(sub.id)}
                      >
                        <span
                          className="tempo-assignment-dot"
                          style={{ background: bg }}
                          aria-hidden="true"
                        />
                        <span>{sub.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
            )}

            <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 10 }}>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="asg-date">
                  Due date
                </label>
                <input
                  id="asg-date"
                  type="date"
                  className="tempo-input"
                  value={dueDate}
                  onChange={(e) => setDueDate(e.target.value)}
                />
              </div>
              <div className="tempo-field">
                <label className="tempo-field-label" htmlFor="asg-time">
                  Time (optional)
                </label>
                <input
                  id="asg-time"
                  type="time"
                  className="tempo-input"
                  value={dueTime}
                  onChange={(e) => setDueTime(e.target.value)}
                />
              </div>
            </div>

            <div className="tempo-field">
              <label className="tempo-field-label" htmlFor="asg-notes">
                Notes (optional)
              </label>
              <textarea
                id="asg-notes"
                className="tempo-input"
                rows={2}
                placeholder="Pages, submission link, reminders…"
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            <div style={{ display: "flex", justifyContent: "flex-end", gap: 8 }}>
              <button type="button" className="tempo-pill-btn outlined" onClick={resetForm}>
                Cancel
              </button>
              <button
                type="button"
                className="tempo-pill-btn"
                disabled={!title.trim() || !dueDate}
                onClick={saveAssignment}
              >
                {editingId ? "Save changes" : "Add assignment"}
              </button>
            </div>
          </div>
        )}

        {/* List */}
        {activeList.length === 0 ? (
          <div className="tempo-dashed-card" style={{ justifyContent: "center", padding: "22px 16px" }}>
            <span className="tempo-muted" style={{ fontSize: 13.5 }}>
              {tab === "upcoming"
                ? "No upcoming assignments — you're all caught up!"
                : tab === "overdue"
                  ? "Nothing overdue. Nice work!"
                  : "No completed assignments yet."}
            </span>
          </div>
        ) : (
          <div className="tempo-assignment-list">
            {activeList.map((a) => {
              const sub = a.subjectId ? subjectsById.get(a.subjectId) : undefined;
              const isOverdue = !a.completed && a.dueDate < todayIso;
              return (
                <div
                  key={a.id}
                  className={`tempo-assignment-row ${a.completed ? "is-completed" : ""}`}
                >
                  <button
                    type="button"
                    className={`tempo-assignment-check ${a.completed ? "is-checked" : ""}`}
                    aria-label={a.completed ? `Mark ${a.title} incomplete` : `Mark ${a.title} complete`}
                    aria-pressed={a.completed}
                    disabled={readOnly}
                    onClick={() => toggleCompleted(a)}
                  >
                    {a.completed && <CheckIcon size={14} />}
                  </button>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <div className="tempo-assignment-title">{a.title}</div>
                    <div className="tempo-assignment-meta">
                      {sub && (
                        <span
                          className="tempo-assignment-subject-pill"
                          style={{
                            background: argbToHex(sub.colour),
                            color: subjectForeground(sub.colour),
                          }}
                        >
                          {sub.name}
                        </span>
                      )}
                      <span className={isOverdue ? "tempo-assignment-overdue" : "tempo-muted"}>
                        Due {displayDate(a.dueDate)}
                        {a.dueMinute != null ? ` · ${minuteLabel(a.dueMinute)}` : ""}
                      </span>
                    </div>
                    {a.notes && (
                      <div className="tempo-muted" style={{ fontSize: 12, marginTop: 4, lineHeight: 1.4 }}>
                        {a.notes}
                      </div>
                    )}
                  </div>

                  {!readOnly && (
                    <div style={{ display: "flex", gap: 4, flexShrink: 0 }}>
                      <button
                        type="button"
                        className="tempo-choice-chip"
                        style={{ height: 30, fontSize: 12, padding: "0 10px" }}
                        onClick={() => openEditForm(a)}
                      >
                        Edit
                      </button>
                      <button
                        type="button"
                        className="tempo-choice-chip"
                        style={{
                          height: 30,
                          fontSize: 12,
                          padding: "0 10px",
                          color: "var(--md-sys-color-error)",
                        }}
                        onClick={() => deleteAssignment(a)}
                      >
                        Delete
                      </button>
                    </div>
                  )}
                </div>
              );
            })}
          </div>
        )}
      </div>
    </ModalSheet>
  );
}
