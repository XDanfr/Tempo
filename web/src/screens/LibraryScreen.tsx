import { useId, useMemo, useState } from "react";
import {
  collectionOwnAppearance,
  selectedPreset,
  Subject,
  SUBJECT_ICONS,
  SubjectIcon,
  subjectWord,
  suggestedSubjectIcon,
  Timetable,
} from "../core/model";
import { removeSubject } from "../core/schedule";
import { argbToHex, SUBJECT_COLOURS, subjectForeground, subjectOutline, themeSurfaceArgb } from "../design/theme";
import { localizedSubjectWord, useI18n } from "../i18n";
import { useTempoStore } from "../state/store";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { plusPlugin } from "../plus";
import { SegmentedChoiceGroup } from "../components/AccessibleControls";
import { ModalSheet } from "../components/ModalSheet";
import { formatIconName, SubjectIconSvg } from "../components/SubjectIconSvg";

export function LibraryScreen({ timetable, readOnly }: { timetable: Timetable; readOnly: boolean }) {
  const { t, tp } = useI18n();
  const colourLabelId = useId();
  const iconLabelId = useId();
  const { collection, update } = useTempoStore();
  const { accountStatus } = useAccountStore();
  const entitled = isPlusEntitled(accountStatus);
  const [editing, setEditing] = useState<Subject | null>(null);
  const [hexPickerOpen, setHexPickerOpen] = useState(false);
  const [plusModalOpen, setPlusModalOpen] = useState(false);
  const [isNew, setIsNew] = useState(false);
  const [name, setName] = useState("");
  const [location, setLocation] = useState("");
  const [colour, setColour] = useState(SUBJECT_COLOURS[0].argb);
  const [icon, setIcon] = useState<SubjectIcon>("NONE");
  const [manualIcon, setManualIcon] = useState(false);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [iconQuery, setIconQuery] = useState("");

  const word = localizedSubjectWord(subjectWord(timetable));
  const appearance = collection ? collectionOwnAppearance(collection) : timetable.appearance;
  const outlined = appearance.blockStyle === "OUTLINED";
  const isDark =
    appearance.mode === "DARK" ||
    (appearance.mode === "SYSTEM" &&
      typeof window !== "undefined" &&
      window.matchMedia("(prefers-color-scheme: dark)").matches);
  const surfaceArgb = themeSurfaceArgb(selectedPreset(appearance), isDark);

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

  const selectedSwatchName = SUBJECT_COLOURS.find((sw) => sw.argb === colour)?.name ?? t("library_colour_custom");
  const editingSessionsCount = editing ? sessionCounts.get(editing.id) ?? 0 : 0;

  return (
    <div style={{ display: "flex", flexDirection: "column", gap: 14 }}>
      <div>
        <h1 className="tempo-hero-title" style={{ margin: 0 }}>{t("library_hero_title")}</h1>
        <p className="tempo-muted" style={{ margin: "4px 0 12px", fontSize: 14 }}>
          {t("library_hero_subtitle")}
        </p>
        {!readOnly && (
          <button type="button" className="tempo-pill-btn" onClick={openCreate}>
            {t("library_add_item", { word })}
          </button>
        )}
      </div>

      {timetable.subjects.length === 0 ? (
        <div className="tempo-bento-card">
          <strong>{t("library_no_subjects")}</strong>
          <p className="tempo-muted" style={{ margin: "4px 0 0" }}>
            {t("library_empty_hint")}
          </p>
        </div>
      ) : (
        <div className="tempo-card-grid">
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
                    <span className="tempo-subject-icon-medallion is-md" style={{ color: outlined ? outlineStroke : "var(--md-sys-color-on-surface)" }}>
                      <SubjectIconSvg icon={s.icon} size={19} />
                    </span>
                  )}
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 15 }}>{s.name}</div>
                    <div className="tempo-muted" style={{ fontSize: 13 }}>
                      {tp("count_sessions_one", "count_sessions_other", count)}
                      {s.location ? ` · ${s.location}` : ""}
                    </div>
                  </div>
                </div>
                {!readOnly && <span className="tempo-muted">{t("action_edit")}</span>}
              </button>
            );
          })}
        </div>
      )}

      <ModalSheet
        open={editing !== null}
        onClose={() => { setEditing(null); setConfirmDelete(false); }}
        title={isNew ? t("library_add_item", { word }) : t("library_edit_item", { word })}
        footer={
          <>
            {!isNew && !confirmDelete && (
              <button type="button" className="tempo-pill-btn danger" onClick={() => setConfirmDelete(true)} style={{ marginRight: "auto" }}>
                {t("action_delete")}
              </button>
            )}
            {!isNew && confirmDelete && (
              <button type="button" className="tempo-pill-btn danger" onClick={handleDelete} style={{ marginRight: "auto" }}>
                {t("library_confirm_delete")}
              </button>
            )}
            <button type="button" className="tempo-pill-btn outlined" onClick={() => { setEditing(null); setConfirmDelete(false); }}>{t("action_cancel")}</button>
            <button type="button" className="tempo-pill-btn" disabled={!name.trim()} onClick={handleSave}>{t("action_save")}</button>
          </>
        }
      >
        {confirmDelete && (
          <div style={{ padding: "10px 12px", borderRadius: 14, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
            {t("library_delete_warning", { count: editingSessionsCount })}
          </div>
        )}

        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="lib-name">{t("library_name")}</label>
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
          <label className="tempo-field-label" htmlFor="lib-loc">{t("library_default_location")}</label>
          <input id="lib-loc" className="tempo-input" value={location} onChange={(e) => setLocation(e.target.value)} placeholder={t("library_optional_placeholder")} />
        </div>

        <div className="tempo-field">
          <span id={colourLabelId} className="tempo-field-label">{t("library_colour_label", { name: selectedSwatchName })}</span>
          <div style={{ display: "flex", flexWrap: "wrap", alignItems: "center", gap: 8 }}>
            <SegmentedChoiceGroup
              variant="swatch"
              aria-labelledby={colourLabelId}
              value={colour}
              onChange={setColour}
              options={SUBJECT_COLOURS.map((sw) => ({
                value: sw.argb,
                "aria-label": sw.name,
                style: { width: 44, height: 44, background: argbToHex(sw.argb), color: subjectForeground(sw.argb) },
                label: colour === sw.argb ? <span aria-hidden="true">✓</span> : null,
              }))}
            />
            {plusPlugin.isPluginInstalled && (
              <button
                type="button"
                className={`tempo-custom-hex-chip ${!SUBJECT_COLOURS.some((sw) => sw.argb === colour) ? "is-selected" : ""}`}
                onClick={() => {
                  if (entitled) setHexPickerOpen(true);
                  else setPlusModalOpen(true);
                }}
              >
                <span
                  className="tempo-custom-hex-dot"
                  style={{
                    background: !SUBJECT_COLOURS.some((sw) => sw.argb === colour)
                      ? argbToHex(colour)
                      : "conic-gradient(#ffb6c6, #ffd59b, #b7f397, #a2dfff, #d3bcff, #ffb6c6)",
                  }}
                  aria-hidden="true"
                />
                <span>{entitled ? "Custom HEX" : "Custom · Plus"}</span>
              </button>
            )}
          </div>
        </div>

        <div className="tempo-field">
          <span id={iconLabelId} className="tempo-field-label">{t("library_icon_label", { name: formatIconName(icon) })}</span>
          <input
            className="tempo-input"
            aria-label={t("library_search_icons")}
            placeholder={t("library_search_icons")}
            value={iconQuery}
            onChange={(e) => setIconQuery(e.target.value)}
          />
          <SegmentedChoiceGroup
            variant="icon"
            aria-labelledby={iconLabelId}
            value={icon}
            onChange={(ic) => {
              setIcon(ic);
              setManualIcon(true);
            }}
            options={filteredIcons.map((ic) => ({
              value: ic,
              "aria-label": formatIconName(ic),
              title: formatIconName(ic),
              label: ic === "NONE" ? t("library_icon_none") : <SubjectIconSvg icon={ic} size={20} aria-hidden />,
            }))}
          />
        </div>
      </ModalSheet>

      <plusPlugin.CustomHexPicker
        open={hexPickerOpen}
        title="Custom subject colour"
        initialArgb={colour}
        onPick={(argb) => setColour(argb)}
        onClose={() => setHexPickerOpen(false)}
      />
      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} />
    </div>
  );
}
