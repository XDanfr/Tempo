import { useEffect, useMemo, useState } from "react";
import { AchievementDef, evaluateAchievements } from "../core/achievements";
import { activeTimetable, collectionOwnAppearance, collectionProgressMode, displayDate, isReadOnlyTimetable, selectedPreset, todayIsoLocal } from "../core/model";
import { Progress } from "../core/schedule";
import { buildProfileThemeVars, hexToArgb, presetColorScheme, resolveActiveSeason, resolveDarkMode, seedColorScheme, subjectForeground } from "../design/theme";
import { renderAchievementStoryCard } from "../export/socialCards";
import { ShareCardModal } from "../components/ShareCardModal";
import { AccountFlowModal } from "../components/AccountFlowModal";
import { BanBanner } from "../components/BanBanner";
import { PlusNameBadge, TempoBadges } from "../components/TempoBadges";
import {
  avatarPastelColour,
  AvatarShapeBadge,
  effectiveSeasonalAvatarShape,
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
  ShareIcon,
  ShieldIcon,
  TempoPlusEmblem,
  TrophyIcon,
} from "../components/Icons";
import { ModalSheet } from "../components/ModalSheet";
import { plusPlugin } from "../plus";
import { ShareStore } from "../services/shareSync";
import { getMyHandle } from "../services/social";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { useSeasonalTouches } from "../components/SeasonalSnow";
import { useTempoStore } from "../state/store";
import { localizedAchievementDetail, localizedAchievementTitle, useI18n } from "../i18n";

export function YouScreen({ navigate }: { navigate: (to: string) => void }) {
  const { t, tp } = useI18n();
  const { collection, previewAppearance, setProfileName, info } = useTempoStore();
  const [seasonalTouches] = useSeasonalTouches();
  const {
    accountId,
    vaultKey,
    accountStatus,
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
  const [plusModalOpen, setPlusModalOpen] = useState(false);
  const [profileThemeModalOpen, setProfileThemeModalOpen] = useState(false);
  const [allAchievementsOpen, setAllAchievementsOpen] = useState(false);
  const [selectedAch, setSelectedAch] = useState<(AchievementDef & { unlocked: boolean; unlockedAt?: number; currentProgress?: number }) | null>(null);
  const [shareCard, setShareCard] = useState<{ title: string; filenameBase: string; renderCanvas: () => HTMLCanvasElement } | null>(null);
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
  const readOnly = isReadOnlyTimetable(active);
  const progressMode = collectionProgressMode(collection);
  const ownAppearance = collectionOwnAppearance(collection);
  const appearance = previewAppearance ?? ownAppearance;
  const entitled = isPlusEntitled(accountStatus);
  const effectiveAllowCustom = entitled || previewAppearance != null;
  const systemDark =
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-color-scheme: dark)").matches;
  const isDarkTheme = resolveDarkMode(appearance, systemDark);
  const activeSeason = resolveActiveSeason(appearance, effectiveAllowCustom, seasonalTouches);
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
    ? t("wy_you_synced_at", { time: new Date(lastSyncedAt).toLocaleTimeString([], { hour: "2-digit", minute: "2-digit" }) })
    : t("wy_you_not_synced");

  const presetLabel =
    appearance.preset === "FOREST" ? t("theme_preset_forest") :
    appearance.preset === "OCEAN" ? t("theme_preset_ocean") :
    appearance.preset === "AMBER" ? t("theme_preset_amber") :
    appearance.preset === "RED" ? t("theme_preset_red") :
    appearance.preset === "VIOLET" ? t("theme_preset_violet") :
    appearance.preset === "ROSE" ? t("theme_preset_rose") :
    t("theme_preset_material_you");
  const modeLabel =
    appearance.mode === "SYSTEM" ? t("theme_mode_system") :
    appearance.mode === "LIGHT" ? t("theme_mode_light") :
    t("theme_mode_dark");
  const progressLabel =
    progressMode === "OFF" ? t("progress_off") : progressMode === "CELEBRATIONS" ? t("progress_celebrations") : t("progress_streaks");

  const openSettingsSection = (section: string) => {
    try {
      sessionStorage.setItem("tempo-settings-section", section);
    } catch {
      // ignore
    }
    navigate("/settings");
  };

  const profileThemeVars = buildProfileThemeVars(appearance, effectiveAllowCustom, isDarkTheme);
  const showOwnFilledPlus = entitled && (accountStatus?.plus.showBadge !== false);
  const showOwnOutlinedPlus = !entitled && plusPlugin.isPluginInstalled;
  const nonPlusBadges = (accountStatus?.badges ?? []).filter((b) => b !== "plus");

  return (
    <div
      className={`tempo-page-stack${profileThemeVars ? " tempo-profile-themed" : ""}`}
      style={profileThemeVars as React.CSSProperties | undefined}
    >
      {/* Frameless Profile Header matching ProfileScreen.kt */}
      <div className="tempo-stagger tempo-profile-header-card" style={{ ["--i" as string]: 0, display: "flex", alignItems: "center", gap: 14, padding: "12px 14px", borderRadius: "var(--tempo-shape-lg)" }}>
        {(() => {
          const fill =
            effectiveAllowCustom && appearance.profileThemeSeed != null
              ? seedColorScheme(appearance.profileThemeSeed, isDarkTheme).primaryContainer
              : effectiveAllowCustom && appearance.profileThemePreset != null
                ? presetColorScheme(appearance.profileThemePreset, isDarkTheme).primaryContainer
                : avatarPastelColour(trimmedName || "T");
          return (
            <AvatarShapeBadge
              shape={effectiveSeasonalAvatarShape(appearance.profileAvatarShape, effectiveAllowCustom, activeSeason)}
              size={60}
              fill={fill}
              color={subjectForeground(hexToArgb(fill))}
              spin
            >
              <strong style={{ fontSize: 22 }}>{initial}</strong>
            </AvatarShapeBadge>
          );
        })()}

        <div style={{ minWidth: 0, flex: 1 }}>
          <div style={{ display: "inline-flex", alignItems: "center", gap: 6, flexWrap: "wrap" }}>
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
              <span>{trimmedName || t("wy_you_your_name")}</span>
              <span className="tempo-muted" style={{ fontSize: 14 }}>✎</span>
            </button>
            {(showOwnFilledPlus || showOwnOutlinedPlus) && (
              <PlusNameBadge
                active={showOwnFilledPlus}
                size={24}
                onClick={() => setPlusModalOpen(true)}
              />
            )}
          </div>
          <div style={{ fontSize: 13, fontWeight: 600, color: "var(--md-sys-color-primary)", marginTop: 2 }}>
            {myHandle
              ? tp("wy_you_meta_handle_one", "wy_you_meta_handle_other", unlockedList.length, { handle: myHandle, level: summary.level })
              : tp("wy_you_meta_one", "wy_you_meta_other", unlockedList.length, { level: summary.level })}
          </div>
          {nonPlusBadges.length > 0 && (
            <div style={{ marginTop: 8 }}>
              <TempoBadges badges={nonPlusBadges} dark={isDarkTheme} />
            </div>
          )}
        </div>

        <button
          type="button"
          className="tempo-pill-btn tonal tempo-pressable"
          style={{ height: 38, padding: "0 14px" }}
          onClick={() => openSettingsSection("appearance")}
        >
          <PaletteIcon size={16} />
          <span>{t("wy_you_themes")}</span>
        </button>
      </div>

      {/* Entitled quick chips / Non-entitled vibrant Plus card */}
      {entitled && plusPlugin.isPluginInstalled ? (
        <div className="tempo-you-plus-chips tempo-stagger" style={{ ["--i" as string]: 1 }}>
          {plusPlugin.ProfileThemeModal && (
            <button
              type="button"
              className="tempo-choice-chip tempo-pressable"
              onClick={() => setProfileThemeModalOpen(true)}
            >
              <PaletteIcon size={15} />
              <span>Profile theme</span>
            </button>
          )}
          <button
            type="button"
            className="tempo-choice-chip tempo-plus-quick-chip tempo-pressable"
            onClick={() => setPlusModalOpen(true)}
          >
            <span className="tempo-plus-quick-dot" aria-hidden="true">+</span>
            <span>Tempo Plus</span>
          </button>
        </div>
      ) : !entitled && plusPlugin.isPluginInstalled ? (
        <section className="tempo-plus-vibrant-card tempo-stagger" style={{ ["--i" as string]: 1 }}>
          <div className="tempo-plus-vibrant-card-row">
            <button
              type="button"
              onClick={() => setPlusModalOpen(true)}
              aria-label="Explore Tempo Plus"
              style={{ border: 0, background: "transparent", padding: 0, cursor: "pointer", display: "inline-flex" }}
            >
              <TempoPlusEmblem size={46} variant="gold" />
            </button>
            <div style={{ minWidth: 0, flex: 1 }}>
              <strong style={{ fontSize: 16, display: "block" }}>Tempo Plus</strong>
              <span className="tempo-plus-vibrant-sub">
                Custom HEX themes, profile palettes &amp; shapes, holiday themes, assignments, .ics sync &amp; extra exports.
              </span>
            </div>
            <button
              type="button"
              className="tempo-pill-btn tempo-plus-cta-btn tempo-pressable"
              onClick={() => setPlusModalOpen(true)}
            >
              Explore
            </button>
          </div>
        </section>
      ) : null}

      {accountStatus?.ban?.active && (
        <BanBanner ban={accountStatus.ban} />
      )}

      {/* XP Progress Card */}
      {progressMode === "STREAKS" && (
        <section className="tempo-bento-card tempo-stagger" style={{ ["--i" as string]: 1, display: "flex", flexDirection: "column", gap: 8 }}>
          <div style={{ display: "flex", justifyContent: "space-between", alignItems: "baseline" }}>
            <strong style={{ fontSize: 22, color: "var(--md-sys-color-primary)" }}>{t("wy_you_xp_today", { xp: xpToday })}</strong>
            <span style={{ fontSize: 13, fontWeight: 700 }}>{t("profile_level", { level: summary.level })}</span>
          </div>
          <div className="tempo-progress-track">
            <div
              className="tempo-progress-fill"
              style={{ width: `${Math.min(100, (summary.levelXp / summary.levelGoal) * 100)}%` }}
            />
          </div>
          <div className="tempo-muted" style={{ fontSize: 12 }}>
            {t("wy_you_xp_to_next", {
              xp: Math.max(0, summary.levelGoal - summary.levelXp),
              level: summary.level + 1,
              best: summary.bestStreak,
            })}
          </div>
        </section>
      )}

      {/* 2x2 Bento Stats Grid */}
      <div className="tempo-stat-grid tempo-stagger" style={{ ["--i" as string]: 2 }}>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-primary)", fontSize: 12, fontWeight: 700 }}>
            <FlameIcon size={15} />
            <span>{t("wy_you_current_streak")}</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{t("wy_you_days_value", { count: summary.streak })}</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--tempo-meetup-teal, #7DD3DB)", fontSize: 12, fontWeight: 700 }}>
            <TrophyIcon size={15} />
            <span>{t("profile_achievements")}</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{t("wy_you_ratio", { count: unlockedList.length, total: achResult.items.length })}</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-on-surface-variant)", fontSize: 12, fontWeight: 700 }}>
            <CalendarIcon size={15} />
            <span>{t("wy_you_scheduled")}</span>
          </div>
          <div className="tempo-stat-val" style={{ marginTop: 4 }}>{t("wy_you_per_week", { count: scheduledThisWeek })}</div>
        </div>
        <div className="tempo-stat-card">
          <div style={{ display: "flex", alignItems: "center", gap: 6, color: "var(--md-sys-color-on-surface-variant)", fontSize: 12, fontWeight: 700 }}>
            <SendNavIcon size={14} />
            <span>{t("wy_you_total_checkins")}</span>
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
                <h2>{t("wy_you_achievements_ratio", { count: unlockedList.length, total: achResult.items.length })}</h2>
                <button type="button" className="tempo-text-action" onClick={() => setAllAchievementsOpen(true)}>
                  {t("wy_you_view_all", { count: achResult.items.length })}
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
              {(() => {
                const fill = avatarPastelColour(latestUnlocked?.title ?? "Tempo");
                return (
                  <ScallopedBadge size={44} fill={fill} color={subjectForeground(hexToArgb(fill))}>
                    <TrophyIcon size={20} />
                  </ScallopedBadge>
                );
              })()}
              <div>
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>{t("wy_you_latest")}</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {latestUnlocked ? localizedAchievementTitle(latestUnlocked.id) : t("wy_you_none_yet")}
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
                <div className="tempo-muted" style={{ fontSize: 12, fontWeight: 600 }}>{t("wy_you_up_next")}</div>
                <div style={{ fontWeight: 700, fontSize: 15, marginTop: 2 }}>
                  {nextLocked ? localizedAchievementTitle(nextLocked.id) : t("wy_you_all_unlocked")}
                </div>
                {nextLocked && <div className="tempo-muted" style={{ fontSize: 12, marginTop: 2 }}>{localizedAchievementDetail(nextLocked.id)}</div>}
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
              {!accountId ? t("wy_you_account_signed_out") : vaultKey ? t("wy_you_account_saved") : t("wy_you_account_off")}
            </h2>
            <p className="tempo-muted" style={{ margin: "4px 0 0", fontSize: 13 }}>
              {!accountId
                ? t("wy_you_account_desc_signed_out")
                : vaultKey
                  ? lastSyncedLabel
                  : t("wy_you_account_desc_locked")}
            </p>
          </div>
        </div>

        {!accountId ? (
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: 8 }}>
            <button type="button" className="tempo-pill-btn" style={{ justifyContent: "center" }} onClick={() => setAccountModalOpen(true)}>
              {t("wy_you_create_account")}
            </button>
            <button type="button" className="tempo-pill-btn outlined" style={{ justifyContent: "center" }} onClick={() => setAccountModalOpen(true)}>
              {t("wy_you_sign_in")}
            </button>
          </div>
        ) : (
          <div style={{ display: "flex", flexDirection: "column", gap: 8 }}>
            {!vaultKey && pendingRecoveryVault ? (
              <button type="button" className="tempo-pill-btn" onClick={() => setAccountModalOpen(true)}>
                {t("wy_you_unlock_cloud")}
              </button>
            ) : (
              <button type="button" className="tempo-pill-btn" disabled={syncing} onClick={() => void syncNow(false)}>
                {syncing ? t("wy_you_syncing") : t("wy_you_save_now")}
              </button>
            )}

            <button type="button" className="tempo-settings-row" onClick={() => navigate("/friends")}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{t("wy_you_handle")}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>
                  {myHandle ? t("wy_you_handle_set", { handle: myHandle }) : t("wy_you_handle_unset")}
                </div>
              </div>
              <span>→</span>
            </button>

            <button type="button" className="tempo-settings-row" onClick={() => setAccountModalOpen(true)}>
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{t("wy_you_passkeys_devices")}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{t("wy_you_passkeys_devices_desc")}</div>
              </div>
              <span>→</span>
            </button>

            {accountStatus?.isAdmin === true && (
              <button
                type="button"
                className="tempo-settings-row tempo-admin-entry-row"
                onClick={() => navigate("/admin")}
              >
                <div style={{ display: "flex", alignItems: "center", gap: 10 }}>
                  <ShieldIcon size={18} />
                  <div>
                    <div style={{ fontWeight: 700, fontSize: 14 }}>Admin</div>
                    <div className="tempo-muted" style={{ fontSize: 12 }}>Stats, badges, Plus grants &amp; safety</div>
                  </div>
                </div>
                <span>→</span>
              </button>
            )}

            <div style={{ display: "flex", justifyContent: "space-between", alignItems: "center", gap: 8, paddingTop: 4 }}>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => void signOut()}>
                {t("wy_acc_sign_out")}
              </button>
              {!confirmDelete ? (
                <button
                  type="button"
                  className="tempo-text-action"
                  style={{ color: "var(--md-sys-color-error)" }}
                  onClick={() => setConfirmDelete(true)}
                >
                  {t("wy_acc_delete_account")}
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
                  {t("library_confirm_delete")}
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
        <strong style={{ fontSize: 16, padding: "2px 4px" }}>{t("nav_settings")}</strong>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("appearance")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <PaletteIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>{t("settings_appearance")}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>{presetLabel} · {modeLabel}</div>
            </div>
          </div>
          <span>→</span>
        </button>
        {!readOnly && (
          <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("dates")}>
            <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
              <CalendarIcon size={18} />
              <div>
                <div style={{ fontWeight: 700 }}>{t("wy_you_dates_hours")}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>
                  {t("wy_you_dates_hours_sub", {
                    cycle: active.cycle.weeks > 1 ? t("settings_cycle_weeks", { count: active.cycle.weeks }) : t("wy_you_single_week"),
                    count: active.days.length,
                  })}
                </div>
              </div>
            </div>
            <span>→</span>
          </button>
        )}
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("progress")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <FlameIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>{t("wy_you_progress_celebrations")}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>{progressLabel}</div>
            </div>
          </div>
          <span>→</span>
        </button>
        <button type="button" className="tempo-settings-row" onClick={() => openSettingsSection("root")}>
          <div style={{ display: "flex", alignItems: "center", gap: 12 }}>
            <SettingsIcon size={18} />
            <div>
              <div style={{ fontWeight: 700 }}>{t("wy_you_all_settings")}</div>
              <div className="tempo-muted" style={{ fontSize: 12 }}>{t("wy_you_all_settings_desc")}</div>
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
        title={t("wy_you_your_name")}
        subtitle={t("wy_you_name_subtitle")}
        footer={
          <>
            <button type="button" className="tempo-pill-btn outlined" onClick={() => setNameSheetOpen(false)}>{t("action_cancel")}</button>
            <button
              type="button"
              className="tempo-pill-btn"
              onClick={() => {
                void setProfileName(nameInput);
                setNameSheetOpen(false);
                info(t("wy_you_saved_name"));
              }}
            >
              {t("action_save")}
            </button>
          </>
        }
      >
        <div className="tempo-field">
          <label className="tempo-field-label" htmlFor="you-name-input">{t("library_name")}</label>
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
        title={t("wy_you_achievements_ratio", { count: unlockedList.length, total: achResult.items.length })}
        subtitle={t("wy_you_achievements_sub", { level: summary.level })}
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
              {(() => {
                const fill = item.unlocked ? avatarPastelColour(item.title) : "var(--md-sys-color-surface-container-highest)";
                const ink = item.unlocked ? subjectForeground(hexToArgb(fill)) : "var(--md-sys-color-on-surface-variant)";
                return (
                  <ScallopedBadge
                    size={42}
                    lobes={item.unlocked ? 9 : 6}
                    fill={fill}
                    color={ink}
                  >
                    {item.unlocked ? <TrophyIcon size={18} /> : <LockIcon size={16} />}
                  </ScallopedBadge>
                );
              })()}
              <div>
                <div style={{ fontWeight: 700, fontSize: 14 }}>{localizedAchievementTitle(item.id)}</div>
                <div className="tempo-muted" style={{ fontSize: 12 }}>{localizedAchievementDetail(item.id)}</div>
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
        title={selectedAch ? localizedAchievementTitle(selectedAch.id) : ""}
        subtitle={selectedAch?.unlocked ? t("wy_you_ach_unlocked_xp") : t("wy_you_ach_locked_xp")}
        footer={
          selectedAch?.unlocked ? (
            <>
              <button type="button" className="tempo-pill-btn outlined" onClick={() => setSelectedAch(null)}>
                {t("action_close")}
              </button>
              <button
                type="button"
                className="tempo-pill-btn"
                onClick={() => {
                  const title = localizedAchievementTitle(selectedAch.id);
                  const detail = localizedAchievementDetail(selectedAch.id);
                  const badgeColorHex = avatarPastelColour(selectedAch.title);
                  const unlockedDateLabel = selectedAch.unlockedAt
                    ? t("wy_you_unlocked_date", {
                        date: displayDate(new Date(selectedAch.unlockedAt).toISOString().slice(0, 10)),
                      })
                    : undefined;
                  const systemDark =
                    typeof window !== "undefined" &&
                    typeof window.matchMedia === "function" &&
                    window.matchMedia("(prefers-color-scheme: dark)").matches;
                  const dark = resolveDarkMode(appearance, systemDark);
                  const preset = selectedPreset(appearance);
                  setShareCard({
                    title,
                    filenameBase: `Tempo-${title}`,
                    renderCanvas: () =>
                      renderAchievementStoryCard({
                        title,
                        detail,
                        unlockedDateLabel,
                        badgeColorHex,
                        preset,
                        dark,
                        eyebrow: t("social_achievement_eyebrow"),
                        xpBonusLabel: t("wy_you_ach_unlocked_xp"),
                      }).canvas,
                  });
                }}
              >
                <ShareIcon size={16} />
                <span>{t("action_share")}</span>
              </button>
            </>
          ) : undefined
        }
      >
        {selectedAch && (
          <div style={{ display: "flex", flexDirection: "column", alignItems: "center", textAlign: "center", gap: 12 }}>
            {(() => {
              const fill = selectedAch.unlocked ? avatarPastelColour(selectedAch.title) : "var(--md-sys-color-surface-container-highest)";
              const ink = selectedAch.unlocked ? subjectForeground(hexToArgb(fill)) : "var(--md-sys-color-on-surface-variant)";
              return (
                <ScallopedBadge
                  size={68}
                  lobes={selectedAch.unlocked ? 9 : 6}
                  fill={fill}
                  color={ink}
                >
                  {selectedAch.unlocked ? <TrophyIcon size={28} /> : <LockIcon size={24} />}
                </ScallopedBadge>
              );
            })()}
            <p style={{ margin: 0, fontSize: 15 }}>{localizedAchievementDetail(selectedAch.id)}</p>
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
                {t("wy_you_unlocked_date", { date: displayDate(new Date(selectedAch.unlockedAt).toISOString().slice(0, 10)) })}
              </span>
            )}
          </div>
        )}
      </ModalSheet>

      <AccountFlowModal open={accountModalOpen} onClose={() => setAccountModalOpen(false)} />
      <plusPlugin.PlusModal open={plusModalOpen} onClose={() => setPlusModalOpen(false)} onNavigate={navigate} />
      {plusPlugin.ProfileThemeModal && (
        <plusPlugin.ProfileThemeModal
          open={profileThemeModalOpen}
          previewMode={!entitled}
          onClose={() => setProfileThemeModalOpen(false)}
        />
      )}
      <ShareCardModal
        open={shareCard !== null}
        title={shareCard?.title ?? ""}
        filenameBase={shareCard?.filenameBase ?? "Tempo"}
        renderCanvas={shareCard?.renderCanvas ?? null}
        onClose={() => setShareCard(null)}
      />
    </div>
  );
  void PersonIcon;
}
