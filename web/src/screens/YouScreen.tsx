import { useEffect, useMemo, useState } from "react";
import { AchievementDef, evaluateAchievements } from "../core/achievements";
import { activeTimetable, collectionOwnAppearance, collectionProgressMode, displayDate, todayIsoLocal } from "../core/model";
import { Progress } from "../core/schedule";
import { AccountFlowModal } from "../components/AccountFlowModal";
import {
  avatarPastelColour,
  CalendarIcon,
  CloudDoneIcon,
  CloudOffIcon,
  FlameIcon,
  KeyIcon,
  LockIcon,
  PaletteIcon,
  PersonIcon,
  ScallopedBadge,
  SendNavIcon,
  SettingsIcon,
  SpinningShapeBadge,
  TrophyIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { ShareStore } from "../services/shareSync";
import { getMyHandle } from "../services/social";
import { useAccountStore } from "../state/accountStore";
import { useTempoStore } from "../state/store";

export function YouScreen({ navigate }: { navigate: (to: string) => void }) {
  const { collection, setProfileName, info } = useTempoStore();
  const {
    accountId,
    vaultKey,
    syncing,
    lastSyncedAt,
    pendingRecoveryVault,
    syncNow,
    signOut,
    deleteAccount,
  } = useAccountStore();

  const [nameSheetOpen, setNameSheetOpen] = useState(false);
  const [nameInput, setNameInput] = useState(collection?.profileName ?? "");
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [allAchievementsOpen, setAllAchievementsOpen] = useState(false);
  const [selectedAch, setSelectedAch] = useState<(AchievementDef & { unlocked: boolean; unlockedAt?: number; currentProgress?: number }) | null>(null);
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [myHandle, setMyHandle] = useState<string | null>(null);
  const [hasOwnedShare, setHasOwnedShare] = useState(false);

  const todayIso = todayIsoLocal();

  useEffect(() => {
    let cancelled = false;
    void ShareStore.allOwned()
      .then((owned) => {
        if (!cancelled) setHasOwnedShare(Object.keys(owned).length > 0);
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [collection]);

  useEffect(() => {
    if (!accountId) {
      setMyHandle(null);
      return;
    }
    let cancelled = false;
    void getMyHandle()
      .then((h) => {
        if (!cancelled) setMyHandle(h.handle);
      })
      .catch(() => {
        if (!cancelled) setMyHandle(null);
      });
    return () => {
      cancelled = true;
    };
  }, [accountId]);

  const people = useMemo(
    () =>
      (collection?.timetables ?? [])
        .filter((t) => t.id !== collection?.activeId && t.timetable.onboarded && t.timetable.person)
        .map((t) => ({ name: t.timetable.person!, timetable: t.timetable })),
    [collection],
  );

  const active = useMemo(() => (collection ? activeTimetable(collection) : null), [collection]);

  const achResult = useMemo(
    () => (collection && active ? evaluateAchievements(collection, active, todayIso, people, hasOwnedShare) : null),
    [collection, active, todayIso, people, hasOwnedShare],
  );

  if (!collection || !active || !achResult) return null;
  const progressMode = collectionProgressMode(collection);
  const appearance = collectionOwnAppearance(collection);
  const summary = Progress.summary(active, todayIso, achResult.bonusXp);
  const unlockedList = achResult.items.filter((a) => a.unlocked);
  const latestUnlocked = unlockedList[unlockedList.length - 1] ?? null;
  const nextLocked = achResult.items.find((a) => !a.unlocked) ?? null;

  const trimmedName = collection.profileName.trim();
  const initial = (trimmedName[0] ?? "T").toUpperCase();
  const xpToday = active.checkIns.filter((c) => c.date === todayIso).length * 10;
  const scheduledThisWeek = active.sessions.length;
  const totalCheckIns = active.checkIns.length;

  const lastSyncedLabel = lastSyncedAt
    ? `Encrypted on this device · last saved ${new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" })}`
    : "Encrypted on this device · not synced yet";

  const presetLabel = appearance.preset[0] + appearance.preset.slice(1).toLowerCase();
  const modeLabel = appearance.mode[0] + appearance.mode.slice(1).toLowerCase();
  const progressLabel =
    progressMode === "OFF" ? "Off" : progressMode === "CELEBRATIONS" ? "Celebrations" : "Streaks and XP";

  const openSettingsSection = (section: string) => {
    try {
      sessionStorage.setItem("tempo-settings-section", section);
    } catch {
      // ignore
    }
    navigate("/settings");
  };

  return (
    <div className="tempo-page-stack">
      {/* Frameless Profile Header matching ProfileScreen.kt */}
      <div className="tempo-stagger" style={{ ["--i" as string]: 0, display: "flex", alignItems: "center", gap: 14, padding: "4px 0" }}>
        <SpinningShapeBadge size={60} fill={avatarPastelColour(trimmedName || "T")} color="#10140e">
          <strong style={{ fontSize: 22 }}>{initial}</strong>
        </SpinningShapeBadge>

        <div style={{ minWidth: 0, flex: 1 }}>
          <button
            type="button"
            onClick={() => {
              setNameInput(collection.profileName);
              setNameSheetOpen(true);
            }}
            style={{
              border: "none",
              background: "transparent",
              color: "var(--md-sys-color-on-surface)",
              fontFamily: "var(--tempo-font)",
              fontSize: 22,
              fontWeight: 700,
              padding: 0,
              cursor: "pointer",
              display: "inline-flex",
              alignItems: "center",
              gap: 6,
            }}
          >
            <span>{trimmedName || "Your name"}</span>
            <span className="tempo-muted" style={{ fontSize: 14 }}>✎</span>
          </button>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--md-sys-color-primary)", marginTop: 2 }}>
            {myHandle ? `@${myHandle} · ` : ""}Level {summary.level} · {unlockedList.length} badges
          </div>
        </div>

        <button
          type="button"
          className="tempo-pill-btn tonal tempo-pressable"
          style={{ height: 38, padding: "0 14px" }}
          onClick={() => openSettingsSection("appearance")}
        >
          <PaletteIcon size={16} />
          <span>Themes</span>
        </button>
      </div>

      {/* XP Progress Card */}
      {progressMode === "STREAKS" && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <strong style={{ fontSize: 22, color: "var(--md-sys-color-primary)" }}>+{xpToday} XP today</strong>
            <span style={{ fontSize: 13, fontWeight: 700 }}>Level {summary.level}</span>
          </div>
          <div className="tempo-progress-track">
            <div
              className="tempo-progress-fill"
              style={{ width: `${Math.min(100, (summary.levelXp / summary.levelGoal) * 100)}%` }}
            />
          </div>
          <div className="tempo-muted" style={{ fontSize: 12 }}>
            {Math.max(0, summary.levelGoal - summary.levelXp)} XP to level {summary.level + 1} · Best streak {summary.bestStreak} days
          </div>
        </section>
      )}

      {/* 2x2 Bento Stats Grid */}
      <div className="tempo-stat-grid tempo-stagger" style={{ ["--i" as string]: 2 }}>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-primary)", fontSize: 12, fontWeight: 700 }}>
            <FlameIcon size={15} />
            <span>Current streak</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{summary.streak} days</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--tempo-meetup-teal, #7DD3DB)", fontSize: 12, fontWeight: 700 }}>
            <TrophyIcon size={15} />
            <span>Achievements</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{unlockedList.length} of {achResult.items.length}</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-on-surface-variant)", fontSize: 12, fontWeight: 700 }}>
            <CalendarIcon size={15} />
            <span>Scheduled</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{scheduledThisWeek} / week</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-on-surface-variant)", fontSize: 12, fontWeight: 700 }}>
            <SendNavIcon size={14} />
            <span>Total check-ins</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{totalCheckIns}</div>
        </div>
      </div>

      {/* Balanced two-column desktop bento below stats */}
      <div className="tempo-bento-grid">
        <div className="tempo-bento-col">
          {/* Achievements Preview Card (Android places this on ProfileScreen) */}
          {collection.achievements && (
            <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 3 }}>
              <div className="tempo-section-head" style={{ marginTop: 0 }}>
                <h2>Achievements · {unlockedList.length} of {achResult.items.length}</h2>
                <button type="button" className="tempo-text-action" onClick={() => setAllAchievementsOpen(true)}>
                  View all {achResult.items.length} →
                </button>
              </div>
              <div className="tempo-achievement-preview-grid">
            <button
              type="button"
              onClick={() => latestUnlocked && setSelectedAch(latestUnlocked)}
              style={{
                textAlign: "left",
                border: "none",
                borderRadius: 20,
                padding: 14,
                background: "var(--md-sys-color-surface-container-high)",
                color: "var(--md-sys-color-on-surface)",
                fontFamily: "var(--tempo-font)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <ScallopedBadge size={44} fill={avatarPastelColour(latestUnlocked?.title ?? "Tempo")} color="#10140e">
                <TrophyIcon size={20} />
              </ScallopedBadge>
              <div>
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>Latest</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {latestUnlocked?.title ?? "None yet"}
                </div>
              </div>
            </button>

            <button
              type="button"
              onClick={() => nextLocked && setSelectedAch(nextLocked)}
              style={{
                textAlign: "left",
                border: "none",
                borderRadius: 20,
                padding: 14,
                background: "var(--md-sys-color-surface-container-high)",
                color: "var(--md-sys-color-on-surface)",
                fontFamily: "var(--tempo-font)",
                cursor: "pointer",
                display: "flex",
                flexDirection: "column",
                gap: 8,
              }}
            >
              <ScallopedBadge size={44} lobes={6} fill="var(--md-sys-color-surface-container-highest)" color="var(--md-sys-color-on-surface-variant)">
                <LockIcon size={18} />
              </ScallopedBadge>
              <div>
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>Up next</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {nextLocked?.title ?? "All unlocked"}
                </div>
                {nextLocked && <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{nextLocked.detail}</div>}
              </div>
            </button>
          </div>
        </section>
      )}

      {/* Account Card (Signed-Out / Locked / Signed-In 1:1 with ProfileScreen.kt) */}
      <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 4, display: "flex", flexDirection: "column", gap: 12 }}>
        <div style={{ display: "flex", alignItems: "flex-start", gap: 12 }}>
          <span style={{ color: !accountId || !vaultKey ? "var(--md-sys-color-primary)" : "var(--md-sys-color-primary)", marginTop: 2 }}>
            {!accountId ? <KeyIcon size={20} /> : vaultKey ? <CloudDoneIcon size={20} /> : <CloudOffIcon size={20} />}
          </span>
          <div>
            <h2 style={{ margin: 0, fontSize: 17 }}>
              {!accountId ? "Tempo account" : vaultKey ? "Saved to your account" : "Cloud saving is off"}
            </h2>
            <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
              {!accountId
                ? "Optional. Sign in with a passkey to save your timetables and use Meet-ups."
                : vaultKey
                  ? lastSyncedLabel
                  : "Sign in again or enter your recovery code to unlock your saved timetables."}
            </p>
          </div>
        </div>

        {!accountId ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" className="tempo-pill-btn" style={{ justifyContent: "center" }} onClick={() => setAccountModalOpen(true)}>
              Create account
            </button>
            <button type="button" className="tempo-pill-btn outlined" style={{ justifyContent: "center" }} onClick={() => setAccountModalOpen(true)}>
              Sign in
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {!vaultKey && pendingRecoveryVault ? (
              <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
                Unlock cloud saving
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn" disabled={syncing} onClick={() => void syncNow(false)}>
                {syncing ? "Syncing…" : "Save now"}
              </button>
            )}

            <button type="button" className="tempo-settings-row" onClick={() => navigate("/friends")}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Handle</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>
                  {myHandle ? `@${myHandle} · Visible to friends` : "Not set · Claim on Friends"}
                </div>
              </div>
              <span>→</span>
            </button>

            <button type="button" className="tempo-settings-row" onClick={() => setAccountModalOpen(true)}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>Passkeys &amp; devices</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>Manage passkeys, active browsers &amp; recovery code</div>
              </div>
              <span>→</span>
            </button>

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 4 }}>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
                Sign out
              </button>
              {!confirmDelete ? (
                <button
                  type="button"
                  className="tempo-text-action"
                  style={{ color: "var(--md-sys-color-error)" }}
                  onClick={() => setConfirmDelete(true)}
                >
                  Delete account
                </button>
              ) : (
                <button
                  type="button"
                  className="tempo-pill-btn danger"
                  onClick={() => {
                    setConfirmDelete(false);
                    void deleteAccount();
                  }}
                >
                  Confirm delete
                </button>
              )}
            </div>
          </div>
        )}
      </section>

        </div>

        <div className="tempo-bento-col">
          {/* 4 Direct Settings Shortcuts matching ProfileScreen.kt */}
          <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 5, padding: 14, display: "flex", flexDirection: "column", gap: 8 }}>
        <strong style={{ fontSize: 16, padding: "2px 4px" }}>Settings</strong>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("appearance")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <PaletteIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>Appearance</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>{presetLabel} · {modeLabel}</div>
            </div>
          </div>
          <span>→</span>
        </button>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("dates")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <CalendarIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>Dates, weeks &amp; day hours</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>
                {active.cycle.weeks > 1 ? `${active.cycle.weeks}-week cycle` : "Single week"} · {active.days.length} active days
              </div>
            </div>
          </div>
          <span>→</span>
        </button>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("progress")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <FlameIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>Progress &amp; celebrations</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>{progressLabel}</div>
            </div>
          </div>
          <span>→</span>
        </button>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("root")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <SettingsIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>All settings &amp; updates</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>Backups, periods, About Tempo</div>
            </div>
          </div>
          <span>→</span>
        </button>
          </section>
        </div>
      </div>

      {/* Edit Name Drawer */}
      <ModalSheet
        open={nameSheetOpen}
        onClose={() => setNameSheetOpen(false)}
        title="Your name"
        subtitle="Shown to friends and on encrypted share links"
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setNameSheetOpen(false)}>Cancel</button>
            <button
              type="button"
              className="tempo-pill-btn"
              onClick={() => {
                void setProfileName(nameInput);
                setNameSheetOpen(false);
                info("Saved display name");
              }}
            >
              Save
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="you-name-input">Name</label>
          <input
            id="you-name-input"
            className="tempo-input"
            maxLength={40}
            value={nameInput}
            onChange={(e) => setNameInput(e.target.value)}
          />
        </div>
      </ModalSheet>

      {/* 2-Column All Achievements Drawer */}
      <ModalSheet
        open={allAchievementsOpen}
        onClose={() => setAllAchievementsOpen(false)}
        title={`Achievements · ${unlockedList.length} of ${achResult.items.length}`}
        subtitle={`Level ${summary.level} · +25 XP per badge`}
        maxWidth={620}
      >
        <div style={{ display: "grid", gridTemplateColumns: "repeat(2, minmax(0, 1fr))", gap: 10 }}>
          {achResult.items.map((item) => (
            <button
              key={item.id}
              type="button"
              className="tempo-settings-row"
              style={{ flexDirection: "column", alignItems: "flex-start", gap: 8, padding: 14, opacity: item.unlocked ? 1 : 0.65 }}
              onClick={() => setSelectedAch(item)}
            >
              <ScallopedBadge
                size={42}
                lobes={item.unlocked ? 9 : 6}
                fill={item.unlocked ? avatarPastelColour(item.title) : "var(--md-sys-color-surface-container-highest)"}
                color={item.unlocked ? "#10140e" : "var(--md-sys-color-on-surface-variant)"}
              >
                {item.unlocked ? <TrophyIcon size={18} /> : <LockIcon size={16} />}
              </ScallopedBadge>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{item.title}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{item.detail}</div>
              </div>
              {item.target && item.currentProgress !== undefined && !item.unlocked && (
                <div className="tempo-progress-track" style={{ height: 5 }}>
                  <div className="tempo-progress-fill" style={{ width: `${(item.currentProgress / item.target) * 100}%` }} />
                </div>
              )}
            </button>
          ))}
        </div>
      </ModalSheet>

      {/* Single Achievement Detail Sheet */}
      <ModalSheet
        open={selectedAch !== null}
        onClose={() => setSelectedAch(null)}
        title={selectedAch?.title ?? ""}
        subtitle={selectedAch?.unlocked ? "Unlocked · +25 XP" : "Locked · +25 XP"}
      >
        {selectedAch && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12 }}>
            <ScallopedBadge
              size={68}
              lobes={selectedAch.unlocked ? 9 : 6}
              fill={selectedAch.unlocked ? avatarPastelColour(selectedAch.title) : "var(--md-sys-color-surface-container-highest)"}
              color={selectedAch.unlocked ? "#10140e" : "var(--md-sys-color-on-surface-variant)"}
            >
              {selectedAch.unlocked ? <TrophyIcon size={28} /> : <LockIcon size={24} />}
            </ScallopedBadge>
            <p style={{ margin: 0, fontSize: 15 }}>{selectedAch.detail}</p>
            {selectedAch.target && selectedAch.currentProgress !== undefined && (
              <div style={{ width: "100%", display: "flex", flexDirection: "column", gap: 6 }}>
                <div className="tempo-progress-track">
                  <div className="tempo-progress-fill" style={{ width: `${Math.min(100, (selectedAch.currentProgress / selectedAch.target) * 100)}%` }} />
                </div>
                <span className="tempo-muted" style={{ fontSize: 12 }}>
                  {selectedAch.currentProgress} / {selectedAch.target}
                </span>
              </div>
            )}
            {selectedAch.unlockedAt && (
              <span className="tempo-muted" style={{ fontSize: 12 }}>
                Unlocked {displayDate(new Date(selectedAch.unlockedAt).toISOString().slice(0, 10))}
              </span>
            )}
          </div>
        )}
      </ModalSheet>

      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
    </div>
  );
  void PersonIcon;
}
