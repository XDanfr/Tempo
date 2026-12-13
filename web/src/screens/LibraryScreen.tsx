import { useMemo, useState } from "react";
import {
  collectionOwnAppearance,
  Subject,
  SUBJECT_ICONS,
  SubjectIcon,
  subjectWord,
  suggestedSubjectIcon,
  Timetable,
} from "../core/model";
import { removeSubject } from "../core/schedule";
import { argbToHex, SUBJECT_COLOURS, subjectForeground, subjectOutline } from "../design/theme";
import { useTempoStore } from "../state/store";
import { ModalSheet } from "../components/ModalSheet";
import { formatIconName, SubjectIconSvg } from "../components/SubjectIconSvg";

export function LibraryScreen({ timetable, readOnly }: { timetable: Timetable; readOnly: boolean }) {
  const { collection, update } = useTempoStore();
  const [editing, setEditing] = useState<Subject | null>(null);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [colour, setColour] = useState(SUBJECT_COLOURS[0].argb);
  const [icon, setIcon] = useState<SubjectIcon>("NONE");
  const [manualIcon, setManualIcon] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [iconQuery, setIconQuery] = useState("");

  const word = subjectWord(timetable);
  const appearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;
  const outlined = appearance.blockStyle === "OUTLINED";
  const isDark =
    appearance.mode === "DARK" ||
    (appearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const surfaceArgb = isDark ? 0xff11160f : 0xfff8faf6;

  const sessionCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const s of timetable.sessions) {
      map.set(s.subjectId, (map.get(s.subjectId) ?? 0) + 1);
    }
    return map;
  }, [timetable.sessions]);

  const openCreate = () => {
    setIsNew(true);
    setEditing({
      id: crypto.randomUUID(),
      name: "",
      colour: SUBJECT_COLOURS[timetable.subjects.length % SUBJECT_COLOURS.length].argb,
      icon: "NONE",
      location: "",
    });
    setName("");
    setLocation("");
    setColour(SUBJECT_COLOURS[timetable.subjects.length % SUBJECT_COLOURS.length].argb);
    setIcon("NONE");
    setManualIcon(false);
    setConfirmDelete(false);
    setIconQuery("");
  };

  const openEdit = (s: Subject) => {
    if (readOnly) return;
    setIsNew(false);
    setEditing(s);
    setName(s.name);
    setLocation(s.location);
    setColour(s.colour);
    setIcon(s.icon);
    setManualIcon(true);
    setConfirmDelete(false);
    setIconQuery("");
  };

  const handleSave = () => {
    if (!editing || !name.trim()) return;
    const updated: Subject = {
      id: editing.id,
      name: name.trim(),
      colour,
      icon,
      location: location.trim(),
    };
    void update(`${isNew ? "Added" : "Updated"} ${updated.name}`, (t) => ({
      ...t,
      subjects: isNew
        ? [...t.subjects, updated]
        : t.subjects.map((s) => (s.id === updated.id ? updated : s)),
    }));
    setEditing(null);
  };

  const handleDelete = () => {
    if (!editing || isNew) return;
    void update(`Deleted ${editing.name}`, (t) => removeSubject(t, editing.id));
    setEditing(null);
    setConfirmDelete(false);
  };

  const filteredIcons = useMemo(() => {
    const q = iconQuery.trim().toLowerCase();
    return q
      ? SUBJECT_ICONS.filter((ic) => formatIconName(ic).toLowerCase().includes(q))
      : [...SUBJECT_ICONS];
  }, [iconQuery]);

  const selectedSwatchName = SUBJECT_COLOURS.find((sw) => sw.argb === colour)?.name ?? "Custom";
  const editingSessionsCount = editing ? sessionCounts.get(editing.id) ?? 0 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h1 className="tempo-hero-title" style={{ margin: 0 }}>Make it yours</h1>
        <p className="tempo-muted" style={{ margin: "4px 0 12px", fontSize: 14 }}>
          Subjects, work activities and the places you go.
        </p>
        {!readOnly && (
          <button type="button" className="tempo-pill-btn" onClick={openCreate}>
            Add {word}
          </button>
        )}
      </div>

      {timetable.subjects.length === 0 ? (
        <div className="tempo-bento-card">
          <strong>No {word}s yet</strong>
          <p className="tempo-muted" style={{ margin: "4px 0 0" }}>
            Add your first {word} to start scheduling sessions.
          </p>
        </div>
      ) : (
        <div className="tempo-settings-list">
          {timetable.subjects.map((s) => {
            const count = sessionCounts.get(s.id) ?? 0;
            const outlineStroke = subjectOutline(s.colour, surfaceArgb);
            return (
              <button
                key={s.id}
                type="button"
                className="tempo-settings-row"
                style={{
                  background: outlined ? "var(--md-sys-color-surface)" : undefined,
                  border: outlined ? `1.5px solid ${outlineStroke}` : undefined,
                }}
                onClick={() => openEdit(s)}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
                  <span
                    style={{
                      width: 22,
                      height: 22,
                      borderRadius: 999,
                      background: argbToHex(s.colour),
                      border: outlined ? `1.5px solid ${outlineStroke}` : "none",
                      flexShrink: 0,
                    }}
                  />
                  {appearance.showIcons && (
                    <span style={{ color: outlined ? outlineStroke : "var(--md-sys-color-on-surface)" }}>
                      <SubjectIconSvg icon={s.icon} size={19} />
                    </span>
                  )}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{s.name}</div>
                    <div className="tempo-muted" style={{ fontSize: 13 }}>
                      {count} session{count === 1 ? "" : "s"}
                      {s.location ? ` · ${s.location}` : ""}
                    </div>
                  </div>
                </div>
                {!readOnly && <span className="tempo-muted">Edit</span>}
              </button>
            );
          })}
        </div>
      )}

      <ModalSheet
        open={editing !== null}
        onClose={() => { setEditing(null); setConfirmDelete(false); }}
        title={isNew ? `Add ${word}` : `Edit ${word}`}
        footer={
          <>
            {!isNew && !confirmDelete && (
              <button type="button" className="tempo-pill-btn danger" onClick={() => setConfirmDelete(true)} style={{ marginRight: "auto" }}>
                Delete
              </button>
            )}
            {!isNew && confirmDelete && (
              <button type="button" className="tempo-pill-btn danger" onClick={handleDelete} style={{ marginRight: "auto" }}>
                Confirm delete
              </button>
            )}
            <button type="button" className="tempo-pill-btn outlined" onClick={() => { setEditing(null); setConfirmDelete(false); }}>Cancel</button>
            <button type="button" className="tempo-pill-btn" disabled={!name.trim()} onClick={handleSave}>Save</button>
          </>
        }
      >
        {confirmDelete && (
          <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            Deleting also removes {editingSessionsCount} scheduled session{editingSessionsCount === 1 ? "" : "s"}. You can undo it.
          </div>
        )}

        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="lib-name">Name</label>
          <input
            id="lib-name"
            className="tempo-input"
            value={name}
            onChange={(e) => {
              const v = e.target.value;
              setName(v);
              if (isNew && !manualIcon) {
                setIcon(suggestedSubjectIcon(v));
              }
            }}
          />
        </div>

        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="lib-loc">Default room / location</label>
          <input id="lib-loc" className="tempo-input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder="Optional…" />
        </div>

        <div className="tempo-field">
          <span className="tempo-field-label">Colour · {selectedSwatchName}</span>
          <div className="tempo-swatch-grid">
            {SUBJECT_COLOURS.map((sw) => (
              <button
                key={sw.name}
                type="button"
                className={`tempo-swatch ${colour === sw.argb ? "is-selected" : ""}`}
                style={{ width: 44, height: 44, background: argbToHex(sw.argb), color: subjectForeground(sw.argb) }}
                aria-label={sw.name}
                onClick={() => setColour(sw.argb)}
              >
                {colour === sw.argb ? "✓" : ""}
              </button>
            ))}
          </div>
        </div>

        <div className="tempo-field">
          <span className="tempo-field-label">Icon ({formatIconName(icon)})</span>
          <input
            className="tempo-input"
            placeholder="Search 63 icons…"
            value={iconQuery}
            onChange={(e) => setIconQuery(e.target.value)}
          />
          <div className="tempo-icon-grid">
            {filteredIcons.map((ic) => (
              <button
                key={ic}
                type="button"
                className={`tempo-icon-cell ${icon === ic ? "is-selected" : ""}`}
                title={formatIconName(ic)}
                onClick={() => {
                  setIcon(ic);
                  setManualIcon(true);
                }}
              >
                {ic === "NONE" ? "None" : <SubjectIconSvg icon={ic} size={20} />}
              </button>
            ))}
          </div>
        </div>
      </ModalSheet>
    </div>
  );
}
