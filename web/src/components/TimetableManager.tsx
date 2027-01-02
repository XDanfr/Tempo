import { useRef, useState } from "react";
import { recordAchievementEvent } from "../core/achievements";
import { decodeTransferBytes, encodeTransfer } from "../core/codec";
import { decryptShare, parseShareLink } from "../core/crypto";
import { downloadIcsFile, importIcsToTimetable } from "../core/ics";
import {
  activeTimetable,
  addTimetableToCollection,
  currentMinuteLocal,
  selectTimetableInCollection,
  Timetable,
  todayIsoLocal,
  updateTimetableInCollection,
} from "../core/model";
import { overview } from "../core/schedule";
import { plusPlugin } from "../plus";
import { fetchShareCiphertext, ShareStore } from "../services/shareSync";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { updateCollectionAtomic } from "../storage/db";
import { useI18n } from "../i18n";
import { useTempoStore } from "../state/store";
import { avatarPastelColour, CheckIcon, LinkIcon, PersonIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";
import { ShareSheet } from "./ShareSheet";

interface TimetableManagerProps {
  open: boolean;
  onClose: () => void;
  navigate: (to: string) => void;
}

export function TimetableManager({ open, onClose, navigate }: TimetableManagerProps) {
  const { t } = useI18n();
  const {
    collection,
    refreshFromDb,
    select,
    create,
    rename,
    setTimetablePerson,
    duplicate,
    remove,
    importTimetable,
    info,
    showError,
  } = useTempoStore();

  const [newName, setNewName] = useState("");
  const [renamingId, setRenamingId] = useState<string | null>(null);
  const [renameText, setRenameText] = useState("");
  const [personEditId, setPersonEditId] = useState<string | null>(null);
  const [personName, setPersonName] = useState("");
  const [confirmDeleteId, setConfirmDeleteId] = useState<string | null>(null);
  const [linkModalOpen, setLinkModalOpen] = useState(false);
  const [linkInput, setLinkInput] = useState("");
  const [linkBusy, setLinkBusy] = useState(false);
  const [importPreview, setImportPreview] = useState<Timetable | null>(null);
  const [shareTarget, setShareTarget] = useState<{ id: string; timetable: Timetable } | null>(null);
  const [plusModalOpen, setPlusModalOpen] = useState(false);
  const fileRef = useRef<HTMLInputElement | null>(null);
  const icsFileRef = useRef<HTMLInputElement | null>(null);
  const { accountStatus } = useAccountStore();
  const entitled = isPlusEntitled(accountStatus);

  if (!collection) return null;
  const ownTables = collection.timetables.filter((t) => t.timetable.person === null);
  const peopleTables = collection.timetables.filter((t) => t.timetable.person !== null);
  const active = activeTimetable(collection);
  const todayIso = todayIsoLocal();
  const minute = currentMinuteLocal();

  const handleExport = () => {
    try {
      const json = encodeTransfer(active);
      const blob = new Blob([json], { type: "application/json" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      const safeName = active.name.replace(/[^\p{L}\p{N} ._-]/gu, "_").trim().slice(0, 80) || "Timetable";
      a.href = url;
      a.download = `${safeName}.tempo.json`;
      a.click();
      URL.revokeObjectURL(url);
      recordAchievementEvent("SAFE_KEEPING");
      info(t("wh_exported_name", { name: active.name }));
    } catch (e) {
      showError(e instanceof Error ? e.message : t("wh_export_error"));
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setImportPreview(decodeTransferBytes(bytes));
    } catch (e) {
      showError(e instanceof Error ? e.message : t("wh_import_error"));
    }
  };

  const handleExportIcs = () => {
    if (!entitled) {
      setPlusModalOpen(true);
      return;
    }
    try {
      downloadIcsFile(active);
      info(`Exported ${active.name}.ics`);
    } catch (e) {
      showError(e instanceof Error ? e.message : "Could not export .ics file.");
    }
  };

  const handleIcsFile = async (file: File | undefined) => {
    if (!file) return;
    if (!entitled) {
      setPlusModalOpen(true);
      return;
    }
    try {
      const text = await file.text();
      const baseName = file.name.replace(/\.ics$/i, "").trim() || "Imported calendar";
      const parsed = importIcsToTimetable(text, baseName);
      if (parsed.sessions.length === 0 && (parsed.assignments?.length ?? 0) === 0) {
        showError("No events found in this .ics calendar file.");
        return;
      }
      setImportPreview(parsed);
    } catch (e) {
      showError(e instanceof Error ? e.message : "Could not parse .ics file.");
    }
  };

  const handleAddFromLink = async () => {
    const parsed = parseShareLink(linkInput.trim());
    if (!parsed) {
      showError(t("wh_paste_complete_link"));
      return;
    }
    setLinkBusy(true);
    try {
      const bytes = await fetchShareCiphertext(parsed.id);
      const snapshot = await decryptShare(bytes, parsed.key);
      const sharerName = snapshot.sharer.trim();
      const personName = sharerName || snapshot.timetable.name;
      const baseName = sharerName ? `${sharerName} · ${snapshot.timetable.name}` : snapshot.timetable.name;

      let savedId: string | null = null;
      const committed = await updateCollectionAtomic((col) => {
        const existing = col.timetables.find((entry) => entry.timetable.person === personName);
        const existingNames = new Set(
          col.timetables.filter((entry) => entry.id !== existing?.id).map((entry) => entry.timetable.name),
        );
        let unique = baseName;
        let i = 2;
        while (existingNames.has(unique)) {
          unique = `${baseName} (${i++})`;
        }
        const copy: Timetable = {
          ...snapshot.timetable,
          onboarded: true,
          onboardingStep: 3,
          person: personName,
          name: unique,
        };
        if (existing) {
          savedId = existing.id;
          return updateTimetableInCollection(col, existing.id, () => copy);
        }
        const newId = crypto.randomUUID();
        savedId = newId;
        const added = addTimetableToCollection(col, newId, copy);
        return selectTimetableInCollection(added, col.activeId);
      });
      const confirmed = savedId ? committed.timetables.find((entry) => entry.id === savedId) : null;
      if (confirmed) {
        await ShareStore.follow(confirmed.id, parsed, 0);
      }
      await refreshFromDb();
      setLinkModalOpen(false);
      setLinkInput("");
      info(t("wh_added_person_timetable", { name: personName }));
    } catch (e) {
      showError(e instanceof Error ? e.message : t("wh_open_link_error"));
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <>
      <ModalSheet
        open={open}
        onClose={() => { setConfirmDeleteId(null); onClose(); }}
        title={t("wh_your_timetables")}
        subtitle={t("wh_your_timetables_subtitle")}
        footer={
          <>
            <button
              type="button"
              className="tempo-pill-btn tonal"
              onClick={() => {
                onClose();
                navigate("/friends");
              }}
            >
              {t("wh_share_with_friends")}
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setLinkModalOpen(true)}>
              <LinkIcon size={15} />
              <span>{t("wh_add_from_link")}</span>
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => fileRef.current?.click()}>
              {t("wh_import_file")}
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={handleExport}>
              {t("wh_export_file")}
            </button>
            {plusPlugin.isPluginInstalled && (
              <>
                <button
                  type="button"
                  className="tempo-pill-btn outlined"
                  onClick={() => (entitled ? icsFileRef.current?.click() : setPlusModalOpen(true))}
                >
                  <span>Import .ics</span>
                  {!entitled && <span className="tempo-plus-inline-pip" aria-hidden="true">+</span>}
                </button>
                <button
                  type="button"
                  className="tempo-pill-btn outlined"
                  onClick={handleExportIcs}
                >
                  <span>Export .ics</span>
                  {!entitled && <span className="tempo-plus-inline-pip" aria-hidden="true">+</span>}
                </button>
              </>
            )}
            {collection.timetables.length >= 2 && (
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  onClose();
                  navigate("/compare");
                }}
              >
                {t("wh_compare")}
              </button>
            )}
          </>
        }
      >
        <input
          ref={fileRef}
          type="file"
          accept=".json,.tempo.json,application/json"
          hidden
          onChange={(e) => {
            void handleFile(e.target.files?.[0]);
            e.currentTarget.value = "";
          }}
        />
        <input
          ref={icsFileRef}
          type="file"
          accept=".ics,text/calendar"
          hidden
          onChange={(e) => {
            void handleIcsFile(e.target.files?.[0]);
            e.currentTarget.value = "";
          }}
        />

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="tempo-input"
            aria-label={t("timetable_new")}
            placeholder={t("wh_new_timetable_placeholder")}
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Enter" && newName.trim()) {
                void create(newName);
                setNewName("");
              }
            }}
          />
          <button
            type="button"
            className="tempo-pill-btn"
            disabled={!newName.trim()}
            onClick={() => {
              void create(newName);
              setNewName("");
            }}
          >
            {t("wh_new")}
          </button>
        </div>

        <div className="tempo-settings-list">
          {ownTables.map((entry) => {
            const isActive = entry.id === collection.activeId;
            return (
              <div
                key={entry.id}
                className="tempo-settings-row"
                style={{
                  cursor: "default",
                  background: isActive ? "var(--md-sys-color-secondary-container)" : undefined,
                  color: isActive ? "var(--md-sys-color-on-secondary-container)" : undefined,
                  borderColor: isActive ? "var(--md-sys-color-primary)" : undefined,
                  flexDirection: "column",
                  alignItems: "stretch",
                  gap: 8,
                }}
              >
                <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8 }}>
                  {renamingId === entry.id ? (
                    <div style={{ display: "flex", gap: 6, flex: 1 }}>
                      <input className="tempo-input" aria-label={t("timetable_rename_prompt")} value={renameText} onChange={(e) => setRenameText(e.target.value)} />
                      <button
                        type="button"
                        className="tempo-pill-btn"
                        onClick={() => {
                          if (renameText.trim()) void rename(entry.id, renameText);
                          setRenamingId(null);
                        }}
                      >
                        {t("action_save")}
                      </button>
                    </div>
                  ) : personEditId === entry.id ? (
                    <div style={{ display: "flex", gap: 6, flex: 1 }}>
                      <input className="tempo-input" aria-label={t("settings_timetable_for")} placeholder={t("wh_person_name_placeholder")} value={personName} onChange={(e) => setPersonName(e.target.value)} />
                      <button
                        type="button"
                        className="tempo-pill-btn"
                        onClick={() => {
                          void setTimetablePerson(entry.id, personName);
                          setPersonEditId(null);
                        }}
                      >
                        {t("action_save")}
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        font: "inherit",
                        textAlign: "left",
                        cursor: "pointer",
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                      }}
                      onClick={() => {
                        void select(entry.id);
                        onClose();
                      }}
                    >
                      {isActive && <CheckIcon size={17} />}
                      <div>
                        <div style={{ fontWeight: 700 }}>{entry.timetable.name}</div>
                        <div style={{ fontSize: 12, opacity: 0.78 }}>
                          {t("wh_subjects_sessions_count", {
                            subjects: entry.timetable.subjects.length,
                            sessions: entry.timetable.sessions.length,
                          })}
                        </div>
                      </div>
                    </button>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <button type="button" className="tempo-choice-chip" onClick={() => setShareTarget({ id: entry.id, timetable: entry.timetable })}>
                      {t("wh_share_link_ellipsis")}
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => { setRenamingId(entry.id); setRenameText(entry.timetable.name); }}>
                      {t("action_rename")}
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => { setPersonEditId(entry.id); setPersonName(""); }}>
                      {t("wh_someone_elses")}
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => void duplicate(entry.id)}>
                      {t("action_duplicate")}
                    </button>
                    {ownTables.length > 1 && (
                      confirmDeleteId === entry.id ? (
                        <button
                          type="button"
                          className="tempo-pill-btn danger"
                          style={{ height: 30, fontSize: 12, padding: "0 10px" }}
                          onClick={() => {
                            void remove(entry.id);
                            setConfirmDeleteId(null);
                          }}
                        >
                          {t("library_confirm_delete")}
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tempo-choice-chip"
                          style={{ color: "var(--md-sys-color-error)" }}
                          onClick={() => setConfirmDeleteId(entry.id)}
                        >
                          {t("action_delete")}
                        </button>
                      )
                    )}
                  </div>
                </div>
              </div>
            );
          })}
        </div>

        {peopleTables.length > 0 && (
          <>
            <div className="tempo-field-label" style={{ marginTop: 4 }}>{t("wh_friends_timetables")}</div>
            <div className="tempo-settings-list">
              {peopleTables.map((entry) => {
                const name = entry.timetable.person || entry.timetable.name;
                const ov = overview(entry.timetable, todayIso, minute);
                const liveText =
                  ov.current?.kind === "lesson"
                    ? t("wh_in_subject", { name: ov.current.subject.name })
                    : ov.current?.kind === "break"
                      ? t("wh_on_break", { name: ov.current.scheduled.name })
                      : ov.current?.kind === "free"
                        ? t("wh_free_right_now")
                        : t("wh_view_only");

                return (
                  <div key={entry.id} className="tempo-settings-row" style={{ cursor: "default" }}>
                    <button
                      type="button"
                      style={{
                        border: "none",
                        background: "transparent",
                        color: "inherit",
                        font: "inherit",
                        textAlign: "left",
                        cursor: "pointer",
                        flex: 1,
                        display: "flex",
                        alignItems: "center",
                        gap: 10,
                      }}
                      onClick={() => {
                        void select(entry.id);
                        onClose();
                      }}
                    >
                      <span
                        className="tempo-avatar-circle"
                        style={{ width: 34, height: 34, fontSize: 13, marginLeft: 0, border: "none", background: avatarPastelColour(name) }}
                      >
                        {(name[0] ?? "?").toUpperCase()}
                      </span>
                      <div>
                        <div style={{ fontWeight: 700 }}>{entry.timetable.name}</div>
                        <div className="tempo-muted" style={{ fontSize: 12 }}>{name} · {liveText}</div>
                      </div>
                    </button>
                    <button
                      type="button"
                      className="tempo-choice-chip"
                      onClick={() => void setTimetablePerson(entry.id, null)}
                    >
                      {t("wh_mark_as_mine")}
                    </button>
                    <button
                      type="button"
                      className="tempo-choice-chip"
                      style={{ color: "var(--md-sys-color-error)" }}
                      onClick={() => void remove(entry.id)}
                    >
                      {t("wh_remove")}
                    </button>
                  </div>
                );
              })}
            </div>
          </>
        )}
      </ModalSheet>

      <ModalSheet
        open={linkModalOpen}
        onClose={() => setLinkModalOpen(false)}
        title={t("wh_add_from_link")}
        subtitle={t("wh_add_from_link_subtitle")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setLinkModalOpen(false)}>{t("action_cancel")}</button>
            <button type="button" className="tempo-pill-btn" disabled={linkBusy || !linkInput.trim()} onClick={() => void handleAddFromLink()}>
              {linkBusy ? t("wh_adding") : t("wh_add_timetable")}
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="add-link-input">{t("wh_share_link_label")}</label>
          <input
            id="add-link-input"
            className="tempo-input"
            placeholder="https://tempo.xdan.cc/t/…"
            value={linkInput}
            onChange={(e) => setLinkInput(e.target.value)}
          />
        </div>
      </ModalSheet>

      <ModalSheet
        open={importPreview !== null}
        onClose={() => setImportPreview(null)}
        title={t("wh_import_preview")}
        subtitle={
          importPreview
            ? t("wh_import_preview_subtitle", {
                name: importPreview.name,
                subjects: importPreview.subjects.length,
                sessions: importPreview.sessions.length,
              })
            : undefined
        }
        footer={
          importPreview && (
            <>
              <button
                type="button"
                className="tempo-pill-btn outlined"
                onClick={() => {
                  const tt = importPreview;
                  setImportPreview(null);
                  void importTimetable(tt, collection.activeId);
                  onClose();
                }}
              >
                {t("wh_replace_active")}
              </button>
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  const tt = importPreview;
                  setImportPreview(null);
                  void importTimetable(tt, null);
                  onClose();
                }}
              >
                {t("wh_import_as_new")}
              </button>
            </>
          )
        }
      >
        <p style={{ margin: 0 }}>
          {t("wh_import_preview_body_1")} <strong>{importPreview?.name}</strong>.{" "}
          {t("wh_import_preview_body_2")} <strong>{active.name}</strong>.
        </p>
      </ModalSheet>

      <ShareSheet
        open={shareTarget !== null}
        timetableId={shareTarget?.id ?? null}
        timetable={shareTarget?.timetable ?? null}
        onClose={() => setShareTarget(null)}
      />
      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} />
    </>
  );
  void PersonIcon;
}
