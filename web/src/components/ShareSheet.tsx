import { useEffect, useState } from "react";
import { recordAchievementEvent } from "../core/achievements";
import { formatShareUrl } from "../core/crypto";
import { Timetable } from "../core/model";
import {
  createShareForTimetable,
  OwnedShare,
  ShareStore,
  stopSharingTimetable,
  updateShareOptions,
} from "../services/shareSync";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { PersonIcon } from "./Icons";
import { ModalSheet } from "./ModalSheet";

interface ShareSheetProps {
  open: boolean;
  timetableId: string | null;
  timetable: Timetable | null;
  onClose: () => void;
}

export function ShareSheet({ open, timetableId, timetable, onClose }: ShareSheetProps) {
  const { collection, setProfileName, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();

  const [share, setShare] = useState<OwnedShare | null>(null);
  const [sharerName, setSharerName] = useState(collection?.profileName ?? "");
  const [rooms, setRooms] = useState(false);
  const [notes, setNotes] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!open || !timetableId) return;
    let cancelled = false;
    setError(null);
    setSharerName(collection?.profileName ?? "");
    void (async () => {
      try {
        const existing = await ShareStore.getOwned(timetableId);
        if (cancelled) return;
        setShare(existing);
        setRooms(existing?.rooms ?? false);
        setNotes(existing?.notes ?? false);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : "Couldn't load share settings.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [open, timetableId, collection?.profileName]);

  if (!timetableId || !timetable) return null;

  const url = share ? formatShareUrl({ id: share.id, key: share.key }) : null;

  const handleCreateOrUpdate = async (nextRooms: boolean, nextNotes: boolean) => {
    const cleanName = sharerName.trim();
    if (!cleanName) {
      setError("Enter your name before creating a share link.");
      return;
    }
    setBusy(true);
    setError(null);
    try {
      if (cleanName !== collection?.profileName) {
        await setProfileName(cleanName);
      }
      const nextShare = share
        ? await updateShareOptions(timetableId, cleanName, timetable, share, { rooms: nextRooms, notes: nextNotes })
        : await createShareForTimetable(timetableId, cleanName, timetable, { rooms: nextRooms, notes: nextNotes });
      recordAchievementEvent("SHARE_THE_LOVE");
      setShare(nextShare);
      setRooms(nextRooms);
      setNotes(nextNotes);
      if (accountId && vaultKey) void syncNow(true);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not share timetable.");
    } finally {
      setBusy(false);
    }
  };

  const handleStop = async () => {
    if (!share) return;
    setBusy(true);
    setError(null);
    try {
      await stopSharingTimetable(timetableId, share);
      setShare(null);
      info("Stopped sharing link");
      if (accountId && vaultKey) void syncNow(true);
      onClose();
    } catch (e) {
      setError(e instanceof Error ? e.message : "Could not stop sharing.");
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async () => {
    if (!url) return;
    try {
      await navigator.clipboard.writeText(url);
      info("Copied share link");
    } catch {
      info("Copy failed — copy the link manually.");
    }
  };

  const nativeShare = async () => {
    if (!url || !navigator.share) {
      await copyLink();
      return;
    }
    try {
      await navigator.share({ title: `${timetable.name} · Tempo`, url });
    } catch {
      // user cancelled
    }
  };

  return (
    <ModalSheet
      open={open}
      onClose={onClose}
      title={`Share ${timetable.name}`}
      subtitle="End-to-end encrypted — the decryption key stays in the #fragment"
      footer={
        share ? (
          <>
            <button type="button" className="tempo-pill-btn danger" disabled={busy} onClick={() => void handleStop()} style={{ marginRight: "auto" }}>
              Stop sharing
            </button>
            <button type="button" className="tempo-pill-btn outlined" disabled={busy || !sharerName.trim()} onClick={() => void handleCreateOrUpdate(rooms, notes)}>
              Update now
            </button>
            <button type="button" className="tempo-pill-btn tonal" onClick={() => void copyLink()}>
              Copy link
            </button>
            {typeof navigator !== "undefined" && "share" in navigator && (
              <button type="button" className="tempo-pill-btn" onClick={() => void nativeShare()}>
                Share
              </button>
            )}
          </>
        ) : (
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={onClose}>Cancel</button>
            <button type="button" className="tempo-pill-btn" disabled={busy || !sharerName.trim()} onClick={() => void handleCreateOrUpdate(rooms, notes)}>
              {busy ? "Encrypting…" : "Create link"}
            </button>
          </>
        )
      }
    >
      {error && (
        <div style={{ padding: "8px 12px", borderRadius: 12, background: "var(--md-sys-color-error-container)", color: "var(--md-sys-color-on-error-container)", fontSize: 13 }}>
          {error}
        </div>
      )}

      <div className="tempo-field">
        <label className="tempo-field-label" htmlFor="share-your-name" style={{ display: "inline-flex", alignItems: "center", gap: 6 }}>
          <PersonIcon size={15} />
          <span>Your name</span>
        </label>
        <input
          id="share-your-name"
          className="tempo-input"
          placeholder="Your name…"
          maxLength={40}
          value={sharerName}
          onChange={(e) => setSharerName(e.target.value)}
        />
        <span className="tempo-muted" style={{ fontSize: 12 }}>
          Shown to people you share with, e.g. &ldquo;Alex also has a free&rdquo;.
        </span>
      </div>

      <button
        type="button"
        className="tempo-settings-row"
        disabled={busy}
        onClick={() => {
          const next = !rooms;
          if (share) void handleCreateOrUpdate(next, notes);
          else setRooms(next);
        }}
      >
        <div>
          <div style={{ fontWeight: 600 }}>Include rooms</div>
          <div className="tempo-muted" style={{ fontSize: 12 }}>Subject and session locations</div>
        </div>
        <span className={`tempo-switch ${rooms ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
      </button>

      <button
        type="button"
        className="tempo-settings-row"
        disabled={busy}
        onClick={() => {
          const next = !notes;
          if (share) void handleCreateOrUpdate(rooms, next);
          else setNotes(next);
        }}
      >
        <div>
          <div style={{ fontWeight: 600 }}>Include notes</div>
          <div className="tempo-muted" style={{ fontSize: 12 }}>Private notes on sessions</div>
        </div>
        <span className={`tempo-switch ${notes ? "is-on" : ""}`}><span className="tempo-switch-thumb" /></span>
      </button>

      {url && (
        <div
          style={{
            padding: "12px 14px",
            borderRadius: 20,
            background: "var(--md-sys-color-secondary-container)",
            color: "var(--md-sys-color-on-secondary-container)",
            fontFamily: "ui-monospace, SFMono-Regular, Menlo, monospace",
            fontSize: 12,
            wordBreak: "break-all",
            userSelect: "all",
          }}
        >
          {url}
        </div>
      )}

      <p className="tempo-muted" style={{ margin: 0, fontSize: 12, lineHeight: 1.45 }}>
        Personal check-ins and streaks are never included. Shared snapshots stay encrypted on the server and expire 180 days after the last update.
      </p>
    </ModalSheet>
  );
}
