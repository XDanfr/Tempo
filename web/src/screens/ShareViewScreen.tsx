import { useEffect, useState } from "react";
import { decryptShare, SharedTimetable, ShareLink } from "../core/crypto";
import { addTimetableToCollection, minuteLabel, selectTimetableInCollection } from "../core/model";
import { argbToHex, subjectForeground } from "../design/theme";
import { TranslationKey, useI18n } from "../i18n";
import { fetchShareCiphertext, ShareStore } from "../services/shareSync";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";
import { updateCollectionAtomic } from "../storage/db";

const DAY_KEYS: TranslationKey[] = [
  "weekday_mon",
  "weekday_tue",
  "weekday_wed",
  "weekday_thu",
  "weekday_fri",
  "weekday_sat",
  "weekday_sun",
];

interface ShareViewScreenProps {
  shareId: string;
  navigate: (to: string) => void;
}

export function isAndroidDevice(userAgent?: string): boolean {
  const ua = userAgent ?? (typeof navigator !== "undefined" ? navigator.userAgent : "");
  return /Android/i.test(ua);
}

export function ShareViewScreen({ shareId, navigate }: ShareViewScreenProps) {
  const { t } = useI18n();
  const { refreshFromDb, info } = useTempoStore();
  const { accountId, vaultKey, syncNow } = useAccountStore();
  const isAndroid = isAndroidDevice();

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [shared, setShared] = useState<SharedTimetable | null>(null);
  const [linkKey, setLinkKey] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    const hashParams = new URLSearchParams(window.location.hash.replace(/^#/, ""));
    const k = hashParams.get("k");
    setLinkKey(k);

    if (!k) {
      setLoading(false);
      setError(t("ws_shareview_missing_key"));
      return;
    }

    setLoading(true);
    setError(null);

    void (async () => {
      try {
        const ciphertext = await fetchShareCiphertext(shareId);
        const decoded = await decryptShare(ciphertext, k);
        if (!cancelled) setShared(decoded);
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error ? e.message : t("ws_shareview_open_error"));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();

    return () => {
      cancelled = true;
    };
  }, [shareId]);

  const accept = async (asPerson: boolean) => {
    if (!shared || !linkKey) return;
    setError(null);
    try {
      const newId = crypto.randomUUID();
      const sharerName = shared.sharer.trim() || t("ws_friend_fallback");
      const link: ShareLink = { id: shareId, key: linkKey };

      await updateCollectionAtomic((col) => {
        const existingNames = new Set(col.timetables.map((t) => t.timetable.name));
        const baseName = asPerson ? `${sharerName} · ${shared.timetable.name}` : shared.timetable.name;
        let unique = baseName;
        let i = 2;
        while (existingNames.has(unique)) {
          unique = `${baseName} (${i++})`;
        }
        const copy = {
          ...shared.timetable,
          onboarded: true,
          onboardingStep: 3,
          person: asPerson ? sharerName : null,
          name: unique,
        };
        const added = addTimetableToCollection(col, newId, copy);
        return asPerson ? selectTimetableInCollection(added, col.activeId) : added;
      });

      if (asPerson) {
        await ShareStore.follow(newId, link, 0);
      }
      await refreshFromDb();
      if (accountId && vaultKey) void syncNow(true);
      info(asPerson ? t("ws_shareview_added_toast", { name: sharerName }) : t("ws_shareview_imported_toast", { name: shared.timetable.name }));
      navigate(asPerson ? "/" : "/timetable");
    } catch (e) {
      setError(e instanceof Error ? e.message : t("ws_shareview_save_error"));
    }
  };

  return (
    <div className="tempo-narrow-centered">
      <section className="tempo-bento-card">
        {loading ? (
          <>
            <h1 className="tempo-hero-title">{t("ws_shareview_decrypting_title")}</h1>
            <p className="tempo-muted" style={{ margin: 0 }}>
              {t("ws_shareview_decrypting_desc")}
            </p>
          </>
        ) : error ? (
          <>
            <h1 className="tempo-hero-title">{t("ws_shareview_error_title")}</h1>
            <p className="tempo-muted" style={{ margin: "0 0 14px" }}>{error}</p>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => navigate("/")}>
              {t("ws_shareview_go_to_tempo")}
            </button>
          </>
        ) : shared ? (
          <>
            <h1 className="tempo-hero-title">
              {shared.sharer ? t("ws_shareview_owned_title", { sharer: shared.sharer, name: shared.timetable.name }) : shared.timetable.name}
            </h1>
            <p className="tempo-muted" style={{ margin: "0 0 16px" }}>
              {t("ws_shareview_desc")}
            </p>
            <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
              <button type="button" className="tempo-pill-btn" onClick={() => void accept(true)}>
                {t("ws_shareview_add_people")}
              </button>
              <button type="button" className="tempo-pill-btn tonal" onClick={() => void accept(false)}>
                {t("ws_shareview_import_own")}
              </button>
              {isAndroid && (
                <a
                  className="tempo-pill-btn outlined"
                  style={{ textDecoration: "none" }}
                  href={`tempo://t/${shareId}${window.location.hash}`}
                >
                  {t("ws_shareview_open_android")}
                </a>
              )}
            </div>
            {!isAndroid && (
              <p className="tempo-muted" style={{ margin: "12px 0 0", fontSize: 13 }}>
                {t("ws_shareview_cross_platform_note")}
              </p>
            )}
          </>
        ) : null}
      </section>

      {shared && (
        <section className="tempo-bento-card" style={{ display: "flex", flexDirection: "column", gap: 14 }}>
          {DAY_KEYS.map((dayKey, idx) => {
            const dayName = t(dayKey);
            const dayNum = idx + 1;
            const list = shared.timetable.sessions
              .filter((s) => s.day === dayNum)
              .slice()
              .sort((a, b) => a.time.start - b.time.start);
            if (list.length === 0) return null;
            return (
              <div key={dayKey} style={{ display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="tempo-field-label" style={{ textTransform: "uppercase", letterSpacing: "0.04em" }}>
                  {dayName}
                </div>
                {list.map((s) => {
                  const subj = shared.timetable.subjects.find((x) => x.id === s.subjectId);
                  const colour = subj?.colour ?? 0xffb7f397;
                  return (
                    <div
                      key={s.id}
                      style={{
                        display: "flex",
                        justifyContent: "space-between",
                        alignItems: "center",
                        padding: "12px 14px",
                        borderRadius: 16,
                        background: argbToHex(colour),
                        color: subjectForeground(colour),
                      }}
                    >
                      <strong>{subj?.name ?? t("ws_shareview_session_fallback")}</strong>
                      <span style={{ fontSize: 13, opacity: 0.85 }}>
                        {minuteLabel(s.time.start)}–{minuteLabel(s.time.end)}
                        {s.cycleWeek ? ` · W${s.cycleWeek}` : ""}
                      </span>
                    </div>
                  );
                })}
              </div>
            );
          })}
        </section>
      )}
    </div>
  );
}
