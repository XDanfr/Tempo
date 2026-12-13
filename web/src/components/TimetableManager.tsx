import { useRef, useState } from "react";
import { recordAchievementEvent } from "../core/achievements";
import { decodeTransferBytes, encodeTransfer } from "../core/codec";
import { decryptShare, parseShareLink } from "../core/crypto";
import { activeTimetable, currentMinuteLocal, Timetable, todayIsoLocal } from "../core/model";
import { overview } from "../core/schedule";
import { fetchShareCiphertext, ShareStore } from "../services/shareSync";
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
  const {
    collection,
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
  const fileRef = useRef<HTMLInputElement | null>(null);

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
      info(`Exported ${active.name}`);
    } catch (e) {
      showError(e instanceof Error ? e.message : "Could not export timetable.");
    }
  };

  const handleFile = async (file: File | undefined) => {
    if (!file) return;
    try {
      const bytes = new Uint8Array(await file.arrayBuffer());
      setImportPreview(decodeTransferBytes(bytes));
    } catch (e) {
      showError(e instanceof Error ? e.message : "Could not import this .tempo.json file.");
    }
  };

  const handleAddFromLink = async () => {
    const parsed = parseShareLink(linkInput.trim());
    if (!parsed) {
      showError("Paste a complete Tempo share link including #k=…");
      return;
    }
    setLinkBusy(true);
    try {
      const bytes = await fetchShareCiphertext(parsed.id);
      const snapshot = await decryptShare(bytes, parsed.key);
      const label = snapshot.sharer ? `${snapshot.sharer} · ${snapshot.timetable.name}` : snapshot.timetable.name;
      const table: Timetable = {
        ...snapshot.timetable,
        name: label,
        person: snapshot.sharer?.trim() || snapshot.timetable.name,
      };
      const existingId = collection.timetables.find((t) => t.timetable.person === table.person)?.id ?? null;
      await importTimetable(table, existingId);
      const updatedCol = useTempoStore.getState().collection;
      const saved = updatedCol?.timetables.find((t) => t.timetable.person === table.person);
      if (saved) await ShareStore.follow(saved.id, parsed, 0);
      setLinkModalOpen(false);
      setLinkInput("");
      info(`Added ${table.person}'s timetable`);
    } catch (e) {
      showError(e instanceof Error ? e.message : "Could not open share link.");
    } finally {
      setLinkBusy(false);
    }
  };

  return (
    <>
      <ModalSheet
        open={open}
        onClose={() => { setConfirmDeleteId(null); onClose(); }}
        title="Your timetables"
        subtitle="Switch, create, share, or import schedules"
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
              Share with friends &amp; groups
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setLinkModalOpen(true)}>
              <LinkIcon size={15} />
              <span>Add from link</span>
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => fileRef.current?.click()}>
              Import file
            </button>
            <button type="button" className="tempo-pill-btn outlined" onClick={handleExport}>
              Export file
            </button>
            {collection.timetables.length >= 2 && (
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  onClose();
                  navigate("/compare");
                }}
              >
                Compare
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

        <div style={{ display: "flex", gap: 8 }}>
          <input
            className="tempo-input"
            placeholder="New timetable name…"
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
            New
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
                      <input className="tempo-input" value={renameText} onChange={(e) => setRenameText(e.target.value)} />
                      <button
                        type="button"
                        className="tempo-pill-btn"
                        onClick={() => {
                          if (renameText.trim()) void rename(entry.id, renameText);
                          setRenamingId(null);
                        }}
                      >
                        Save
                      </button>
                    </div>
                  ) : personEditId === entry.id ? (
                    <div style={{ display: "flex", gap: 6, flex: 1 }}>
                      <input className="tempo-input" placeholder="Person's name…" value={personName} onChange={(e) => setPersonName(e.target.value)} />
                      <button
                        type="button"
                        className="tempo-pill-btn"
                        onClick={() => {
                          void setTimetablePerson(entry.id, personName);
                          setPersonEditId(null);
                        }}
                      >
                        Save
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
                          {entry.timetable.subjects.length} subjects · {entry.timetable.sessions.length} sessions
                        </div>
                      </div>
                    </button>
                  )}

                  <div style={{ display: "flex", flexWrap: "wrap", gap: 6 }}>
                    <button type="button" className="tempo-choice-chip" onClick={() => setShareTarget({ id: entry.id, timetable: entry.timetable })}>
                      Share link…
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => { setRenamingId(entry.id); setRenameText(entry.timetable.name); }}>
                      Rename
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => { setPersonEditId(entry.id); setPersonName(""); }}>
                      Someone else&apos;s…
                    </button>
                    <button type="button" className="tempo-choice-chip" onClick={() => void duplicate(entry.id)}>
                      Duplicate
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
                          Confirm delete
                        </button>
                      ) : (
                        <button
                          type="button"
                          className="tempo-choice-chip"
                          style={{ color: "var(--md-sys-color-error)" }}
                          onClick={() => setConfirmDeleteId(entry.id)}
                        >
                          Delete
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
            <div className="tempo-field-label" style={{ marginTop: 4 }}>Friends&apos; timetables</div>
            <div className="tempo-settings-list">
              {peopleTables.map((entry) => {
                const name = entry.timetable.person || entry.timetable.name;
                const ov = overview(entry.timetable, todayIso, minute);
                const liveText =
                  ov.current?.kind === "lesson"
                    ? `In ${ov.current.subject.name}`
                    : ov.current?.kind === "break"
                      ? `On ${ov.current.scheduled.name}`
                      : ov.current?.kind === "free"
                        ? "Free right now"
                        : "View-only";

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
                      Mark as mine
                    </button>
                    <button
                      type="button"
                      className="tempo-choice-chip"
                      style={{ color: "var(--md-sys-color-error)" }}
                      onClick={() => void remove(entry.id)}
                    >
                      Remove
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
        title="Add from link"
        subtitle="Paste a Tempo share URL (including #k=…)"
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setLinkModalOpen(false)}>Cancel</button>
            <button type="button" className="tempo-pill-btn" disabled={linkBusy || !linkInput.trim()} onClick={() => void handleAddFromLink()}>
              {linkBusy ? "Adding…" : "Add timetable"}
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="add-link-input">Share link</label>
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
        title="Import preview"
        subtitle={importPreview ? `${importPreview.name} · ${importPreview.subjects.length} subjects · ${importPreview.sessions.length} sessions` : undefined}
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
                Replace active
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
                Import as new
              </button>
            </>
          )
        }
      >
        <p style={{ margin: 0 }}>
          Validated <strong>{importPreview?.name}</strong>. Choose whether to add it as a separate timetable or replace{" "}
          <strong>{active.name}</strong>.
        </p>
      </ModalSheet>

      <ShareSheet
        open={shareTarget !== null}
        timetableId={shareTarget?.id ?? null}
        timetable={shareTarget?.timetable ?? null}
        onClose={() => setShareTarget(null)}
      />
    </>
  );
  void PersonIcon;
}
