import React, { useEffect, useMemo, useRef, useState } from "react";
import { useLocation } from "wouter";
import { M3eTheme, M3eThemeElement } from "@m3e/react/theme";
import { M3eNavRail, M3eNavRailToggle } from "@m3e/react/nav-rail";
import { M3eNavItem } from "@m3e/react/nav-bar";
import { M3eIconButton } from "@m3e/react/icon-button";
import { M3eMenu, M3eMenuItem, M3eMenuTrigger } from "@m3e/react/menu";
import { M3eDivider } from "@m3e/react/divider";
import {
  activeTimetable,
  collectionOwnAppearance,
  collectionProgressMode,
  defaultAppearance,
  getNow,
  isReadOnlyTimetable,
  sessionWord,
  todayIsoLocal,
} from "../core/model";
import { achievementBonusXp } from "../core/achievements";
import { Progress } from "../core/schedule";
import { applyTempoTheme, activeCalendarSeason, resolveActiveSeason, resolveDarkMode, SEASON_METADATA, seasonDisplayName } from "../design/theme";
import { localizedSessionWord, t, useI18n } from "../i18n";
import { publishDisplayName } from "../services/profilePublish";
import { isPlusEntitled, useAccountStore } from "../state/accountStore";
import { dismissInstallBanner, isInstallBannerDismissed, useInstallPrompt } from "../state/installPrompt";
import { useTempoStore } from "../state/store";
import {
  AddIcon,
  AddLocationIcon,
  ArrowBackIcon,
  avatarPastelColour,
  BookmarksIcon,
  CalendarIcon,
  effectiveSeasonalAvatarShape,
  AvatarShapeBadge,
  ExpandMoreIcon,
  ExploreIcon,
  FlameIcon,
  GroupIcon,
  LocationPinIcon,
  MenuIcon,
  MoreVertIcon,
  PersonAddIcon,
  PersonIcon,
  SettingsIcon,
} from "./Icons";
import { plusPlugin } from "../plus";
import { SeasonalSnowOverlay, useSeasonalTouches } from "./SeasonalSnow";

export type TopTab = "now" | "timetable" | "meetups" | "friends";
export type RouteKind = TopTab | "you" | "library" | "settings" | "compare" | "admin" | "share" | "friend-invite" | "group-invite" | "handle";

interface AppShellProps {
  routeKind: RouteKind;
  navigate: (to: string) => void;
  hideChrome?: boolean;
  onAddSession?: () => void;
  updateAvailable: boolean;
  onApplyUpdate: () => void;
  overlay?: React.ReactNode;
  children: React.ReactNode;
}

function useSystemDark(): boolean {
  const [dark, setDark] = useState(() =>
    typeof window !== "undefined" ? window.matchMedia("(prefers-color-scheme: dark)").matches : true,
  );
  useEffect(() => {
    const mq = window.matchMedia("(prefers-color-scheme: dark)");
    const onChange = (e: MediaQueryListEvent) => setDark(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return dark;
}

function useIsDesktop(): boolean {
  const [desktop, setDesktop] = useState(() =>
    typeof window !== "undefined"
      ? window.matchMedia("(min-width: 840px) and (min-height: 500px)").matches
      : false,
  );
  useEffect(() => {
    const mq = window.matchMedia("(min-width: 840px) and (min-height: 500px)");
    const onChange = (e: MediaQueryListEvent) => setDesktop(e.matches);
    mq.addEventListener("change", onChange);
    return () => mq.removeEventListener("change", onChange);
  }, []);
  return desktop;
}

function shouldShowIosInstallHint(): boolean {
  if (typeof window === "undefined") return false;
  const ua = navigator.userAgent;
  const isIos = /iPhone|iPad|iPod/i.test(ua) || (navigator.platform === "MacIntel" && navigator.maxTouchPoints > 1);
  const standalone =
    (navigator as Navigator & { standalone?: boolean }).standalone === true ||
    window.matchMedia("(display-mode: standalone)").matches;
  return isIos && !standalone;
}

function greetingWord(): string {
  const hour = getNow().getHours();
  if (hour >= 5 && hour <= 11) return t("greeting_morning");
  if (hour >= 12 && hour <= 17) return t("greeting_afternoon");
  return t("greeting_evening");
}

export function AppShell({
  routeKind,
  navigate,
  hideChrome = false,
  onAddSession,
  updateAvailable,
  onApplyUpdate,
  overlay,
  children,
}: AppShellProps) {
  const { t: tr } = useI18n();
  const [location] = useLocation();
  const {
    demoMode,
    collection,
    feedback,
    canUndo,
    canRedo,
    undoLabel,
    redoLabel,
    timetableIsWeek,
    immersiveThread,
    previewAppearance,
    clearPreviewAppearance,
    undo,
    redo,
    dismissFeedback,
    setShowTimetables,
    setShowProgress,
    setShowImageExport,
  } = useTempoStore();

  const { accountId, vaultKey, accountStatus, showPlusOnboarding, dismissPlusOnboarding } = useAccountStore();
  const isSignedInUnlocked = Boolean(accountId && vaultKey);
  const plusEntitled = isPlusEntitled(accountStatus);
  const allowCustomTheme = plusEntitled || previewAppearance != null;
  const [seasonalTouches] = useSeasonalTouches();

  const systemDark = useSystemDark();
  const isDesktop = useIsDesktop();
  const [fabExtended, setFabExtended] = useState(true);
  const themeRef = useRef<M3eThemeElement | null>(null);
  const { canInstall, isInstalled, promptInstall } = useInstallPrompt();
  const [iosHintDismissed, setIosHintDismissed] = useState(() => {
    try {
      return localStorage.getItem("tempo-ios-hint-dismissed") === "1";
    } catch {
      return false;
    }
  });
  const [installBannerDismissed, setInstallBannerDismissed] = useState(() => isInstallBannerDismissed());

  const ownAppearance = useMemo(
    () => (collection ? collectionOwnAppearance(collection) : defaultAppearance()),
    [collection],
  );
  const appearance = previewAppearance ?? ownAppearance;
  const isDark = resolveDarkMode(appearance, systemDark);
  const activeSeason = useMemo(
    () => resolveActiveSeason(appearance, allowCustomTheme, seasonalTouches),
    [appearance, allowCustomTheme, seasonalTouches],
  );
  const active = useMemo(() => (collection ? activeTimetable(collection) : null), [collection]);
  const readOnly = active ? isReadOnlyTimetable(active) : false;
  const progressMode = useMemo(() => (collection ? collectionProgressMode(collection) : "CELEBRATIONS"), [collection]);
  const progressSummary = useMemo(
    () => (active && !readOnly && progressMode === "STREAKS" ? Progress.summary(active, todayIsoLocal(), achievementBonusXp()) : null),
    [active, readOnly, progressMode],
  );

  // Seasonal arrival & departure notices persisted via tempo_last_calendar_season
  const [seasonNotice, setSeasonNotice] = useState<{ kind: "arrived" | "ended"; season: string } | null>(null);
  useEffect(() => {
    if (typeof window === "undefined") return;
    const current = activeCalendarSeason(getNow());
    const currentKey = current ?? "";
    let last: string | null = null;
    try {
      last = window.localStorage.getItem("tempo_last_calendar_season");
    } catch {
      return;
    }
    if (last === null) {
      if (current) {
        setSeasonNotice({ kind: "arrived", season: current });
      } else {
        try {
          window.localStorage.setItem("tempo_last_calendar_season", "");
        } catch {
          // ignore
        }
      }
      return;
    }
    if (last === currentKey) {
      setSeasonNotice(null);
      return;
    }
    if (current) {
      setSeasonNotice({ kind: "arrived", season: current });
    } else if (last && !plusEntitled) {
      setSeasonNotice({ kind: "ended", season: last });
    } else {
      setSeasonNotice(null);
      try {
        window.localStorage.setItem("tempo_last_calendar_season", "");
      } catch {
        // ignore
      }
    }
  }, [plusEntitled]);

  const dismissSeasonNotice = () => {
    setSeasonNotice(null);
    try {
      const current = activeCalendarSeason(getNow()) ?? "";
      window.localStorage.setItem("tempo_last_calendar_season", current);
    } catch {
      // ignore
    }
  };

  useEffect(() => {
    applyTempoTheme(appearance, systemDark, themeRef.current, allowCustomTheme, seasonalTouches);
  }, [appearance, systemDark, allowCustomTheme, seasonalTouches]);

  // Keep the published display name current (encrypted profile + handle
  // display_name), mirroring Android. Runs on sign-in/unlock too, so
  // stale "Tempo user" rows self-heal. Debounced like Android's 1s delay.
  const profileName = collection?.profileName ?? "";
  const collectionRef = useRef(collection);
  collectionRef.current = collection;
  useEffect(() => {
    if (demoMode || !accountId || !vaultKey || !profileName.trim()) return;
    const timer = window.setTimeout(() => {
      const latest = collectionRef.current;
      if (latest) void publishDisplayName(vaultKey, latest).catch(() => {});
    }, 1000);
    return () => window.clearTimeout(timer);
  }, [demoMode, accountId, vaultKey, profileName]);

  // Global keyboard shortcuts for desktop (Cmd/Ctrl+Z, Shift+Cmd/Ctrl+Z)
  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (!(e.metaKey || e.ctrlKey) || e.key.toLowerCase() !== "z") return;
      const tag = (e.target as HTMLElement | null)?.tagName;
      if (tag === "INPUT" || tag === "TEXTAREA") return;
      e.preventDefault();
      if (e.shiftKey) void redo();
      else void undo();
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [undo, redo]);

  // Auto-dismiss transient snackbar feedback after 5s
  useEffect(() => {
    if (!feedback) return;
    const timer = window.setTimeout(() => dismissFeedback(feedback.id), 5000);
    return () => window.clearTimeout(timer);
  }, [feedback, dismissFeedback]);

  const isImmersiveMeetups = routeKind === "meetups" && immersiveThread && !isDesktop;
  const effectiveHideChrome = hideChrome || isImmersiveMeetups;
  const inTopBar = !effectiveHideChrome && (routeKind === "now" || routeKind === "timetable" || routeKind === "meetups" || routeKind === "friends");
  const showFab = !effectiveHideChrome && routeKind === "timetable" && !timetableIsWeek && active !== null && !readOnly;
  const showIosHint = shouldShowIosInstallHint() && !iosHintDismissed;
  const showInstallBanner = canInstall && !isInstalled && !installBannerDismissed && !showIosHint;
  const trimmedName = collection?.profileName?.trim() || "";
  const firstName = trimmedName.split(/\s+/)[0] || "";
  const profileInitial = (trimmedName[0] ?? "T").toUpperCase();
  const nowHeading = firstName ? `${greetingWord()}, ${firstName}` : greetingWord();

  useEffect(() => {
    const onScroll = () => setFabExtended(window.scrollY <= 40);
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => window.removeEventListener("scroll", onScroll);
  }, []);

  const handleBack = () => {
    if (routeKind === "settings" || routeKind === "admin") navigate("/you");
    else if (routeKind === "library" || routeKind === "compare") navigate("/timetable");
    else navigate("/");
  };

  return (
    <M3eTheme
      ref={themeRef}
      className="tempo-theme-root"
      scheme={isDark ? "dark" : "light"}
      motion={appearance.feel === "EXPRESSIVE" ? "expressive" : "standard"}
      strongFocus
    >
      <div className={`tempo-shell${showFab ? " has-fab" : ""}`}>
        {!effectiveHideChrome && (
        <M3eNavRail className="tempo-rail" id="tempo-rail" mode="compact" aria-label="Primary navigation">
          <M3eIconButton toggle aria-label="Expand navigation" slot="header">
            <MenuIcon />
            <M3eNavRailToggle htmlFor="tempo-rail" />
          </M3eIconButton>

          <M3eNavItem selected={routeKind === "now"} onClick={() => navigate("/")}>
            <span slot="icon"><ExploreIcon filled={routeKind === "now"} /></span>
            {tr("nav_now")}
          </M3eNavItem>
          <M3eNavItem selected={routeKind === "timetable" || routeKind === "library"} onClick={() => navigate("/timetable")}>
            <span slot="icon"><CalendarIcon filled={routeKind === "timetable" || routeKind === "library"} /></span>
            {tr("nav_timetable")}
          </M3eNavItem>
          <M3eNavItem selected={routeKind === "meetups"} onClick={() => navigate("/meetups")}>
            <span slot="icon"><LocationPinIcon filled={routeKind === "meetups"} /></span>
            {tr("nav_meetups")}
          </M3eNavItem>
          <M3eNavItem selected={routeKind === "friends"} onClick={() => navigate("/friends")}>
            <span slot="icon"><GroupIcon filled={routeKind === "friends"} /></span>
            {tr("nav_friends")}
          </M3eNavItem>

          <div className="tempo-rail-end">
            <M3eNavItem selected={routeKind === "library"} onClick={() => navigate("/library")}>
              <span slot="icon"><BookmarksIcon /></span>
              {tr("library_subjects")}
            </M3eNavItem>
            <M3eNavItem selected={routeKind === "you"} onClick={() => navigate("/you")}>
              <span slot="icon"><PersonIcon /></span>
              {tr("nav_you")}
            </M3eNavItem>
            <M3eNavItem selected={routeKind === "settings"} onClick={() => navigate("/settings")}>
              <span slot="icon"><SettingsIcon /></span>
              {tr("nav_settings")}
            </M3eNavItem>
          </div>
        </M3eNavRail>
        )}

        <div className="tempo-main-column">
          {!effectiveHideChrome && routeKind !== "admin" && (
          <header className="tempo-topbar">
            <div className="tempo-topbar-left">
              {routeKind === "you" || routeKind === "library" || routeKind === "settings" || routeKind === "compare" ? (
                <>
                  <M3eIconButton aria-label={tr("action_back")} onClick={handleBack}>
                    <ArrowBackIcon />
                  </M3eIconButton>
                  <strong style={{ fontSize: "20px", fontWeight: 600 }}>
                    {routeKind === "you" ? tr("profile_title") : routeKind === "library" ? tr("library_subjects") : routeKind === "compare" ? "Compare" : tr("nav_settings")}
                  </strong>
                </>
              ) : routeKind === "now" ? (
                <h1 className="tempo-topbar-heading">{nowHeading}</h1>
              ) : routeKind === "meetups" ? (
                <h1 className="tempo-topbar-heading">{tr("meetups_title")}</h1>
              ) : routeKind === "friends" ? (
                <h1 className="tempo-topbar-heading">{tr("friends_title")}</h1>
              ) : (
                <button
                  type="button"
                  className="tempo-timetable-chip"
                  onClick={() => setShowTimetables(true)}
                  aria-label={`Timetable: ${active?.name ?? "My timetable"}. Switch or manage timetables`}
                >
                  <span>{active?.name ?? "My timetable"}</span>
                  <ExpandMoreIcon />
                </button>
              )}
            </div>

            <div className="tempo-topbar-actions">
              {!readOnly && progressSummary && (routeKind === "now" || routeKind === "timetable") && (
                <button
                  type="button"
                  className="tempo-streak-chip tempo-pressable"
                  onClick={() => setShowProgress(true)}
                  aria-label={`${progressSummary.streak} day streak`}
                >
                  <FlameIcon size={18} />
                  <span>{progressSummary.streak}</span>
                </button>
              )}

              {routeKind === "meetups" && isSignedInUnlocked && (
                <button
                  type="button"
                  className="tempo-icon-pill tempo-pressable"
                  onClick={() => window.dispatchEvent(new CustomEvent("tempo:open-drop-pin"))}
                  aria-label="Drop a pin"
                  title="Drop pin"
                >
                  <AddLocationIcon size={19} />
                </button>
              )}

              {routeKind === "friends" && isSignedInUnlocked && (
                <button
                  type="button"
                  className="tempo-icon-pill tempo-pressable"
                  onClick={() => window.dispatchEvent(new CustomEvent("tempo:open-add-friend"))}
                  aria-label="Add friend"
                  title="Add friend"
                >
                  <PersonAddIcon size={19} />
                </button>
              )}

              {routeKind === "timetable" && (
                <>
                  <M3eIconButton aria-label={tr("action_more_options")}>
                    <MoreVertIcon />
                    <M3eMenuTrigger htmlFor="tempo-overflow-menu" />
                  </M3eIconButton>
                  <M3eMenu id="tempo-overflow-menu">
                    <M3eMenuItem disabled={!canUndo} onClick={() => void undo()}>
                      {tr("action_undo")}{undoLabel ? ` · ${undoLabel}` : ""}
                    </M3eMenuItem>
                    <M3eMenuItem disabled={!canRedo} onClick={() => void redo()}>
                      {tr("action_redo")}{redoLabel ? ` · ${redoLabel}` : ""}
                    </M3eMenuItem>
                    <M3eDivider />
                    <M3eMenuItem onClick={() => navigate("/library")}>{tr("library_subjects")}</M3eMenuItem>
                    <M3eMenuItem onClick={() => setShowImageExport(true)}>
                      {tr("export_title")}
                    </M3eMenuItem>
                  </M3eMenu>
                </>
              )}

              {inTopBar && (
                <button
                  type="button"
                  className="tempo-scallop-avatar-btn tempo-pressable"
                  onClick={() => navigate("/you")}
                  aria-label="Open profile and settings"
                >
                  <AvatarShapeBadge
                    shape={effectiveSeasonalAvatarShape(appearance.profileAvatarShape, allowCustomTheme, activeSeason)}
                    size={38}
                    fill={avatarPastelColour(trimmedName || "T")}
                    color="var(--md-sys-color-on-primary-fixed)"
                  >
                    {profileInitial}
                  </AvatarShapeBadge>
                </button>
              )}
            </div>
          </header>
          )}

          <main className={`tempo-content${isImmersiveMeetups ? " is-immersive-meetups" : ""}`}>
            {showIosHint && !isImmersiveMeetups && (
              <aside className="tempo-ios-banner" role="region" aria-label="Install Tempo on iOS">
                <div style={{ fontSize: "13px", lineHeight: 1.4 }}>
                  <strong>Install Tempo on your Home Screen</strong>
                  <div>Tap Share → Add to Home Screen for full-screen mode and protected offline storage.</div>
                </div>
                <button
                  type="button"
                  className="tempo-pill-btn"
                  onClick={() => {
                    setIosHintDismissed(true);
                    try {
                      localStorage.setItem("tempo-ios-hint-dismissed", "1");
                    } catch {
                      // ignore storage restriction
                    }
                  }}
                >
                  Got it
                </button>
              </aside>
            )}

            {showInstallBanner && !isImmersiveMeetups && (
              <aside className="tempo-ios-banner tempo-install-banner" role="region" aria-label={tr("install_banner_title")}>
                <div style={{ fontSize: "13px", lineHeight: 1.4 }}>
                  <strong>{tr("install_banner_title")}</strong>
                  <div>{tr("install_banner_body")}</div>
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0 }}>
                  <button
                    type="button"
                    className="tempo-pill-btn outlined"
                    onClick={() => {
                      setInstallBannerDismissed(true);
                      dismissInstallBanner();
                    }}
                  >
                    {tr("install_banner_dismiss")}
                  </button>
                  <button
                    type="button"
                    className="tempo-pill-btn"
                    onClick={() => void promptInstall()}
                  >
                    {tr("install_banner_action")}
                  </button>
                </div>
              </aside>
            )}

            {seasonNotice && !isImmersiveMeetups && (
              <aside
                className="tempo-season-banner"
                data-kind={seasonNotice.kind}
                role="status"
                aria-live="polite"
              >
                <div style={{ fontSize: "13px", lineHeight: 1.4, minWidth: 0, flex: 1 }}>
                  {(() => {
                    const meta = SEASON_METADATA[seasonNotice.season as keyof typeof SEASON_METADATA];
                    const name = meta ? meta.label : seasonDisplayName(seasonNotice.season as never);
                    const emoji = meta?.emoji ?? "✨";
                    if (seasonNotice.kind === "arrived") {
                      return (
                        <>
                          <strong>{emoji} {name} is here!</strong>{" "}
                          <span>Seasonal theme and touches are active automatically — toggle anytime in Settings.</span>
                        </>
                      );
                    }
                    return (
                      <>
                        <strong>{name} has wrapped up</strong>{" "}
                        <span>— get Tempo Plus to keep holiday themes anytime.</span>
                      </>
                    );
                  })()}
                </div>
                <div style={{ display: "flex", alignItems: "center", gap: 6, flexShrink: 0 }}>
                  {seasonNotice.kind === "ended" && (
                    <button
                      type="button"
                      className="tempo-pill-btn tempo-plus-cta-btn"
                      style={{ height: 32, padding: "0 12px", fontSize: 12 }}
                      onClick={() => {
                        dismissSeasonNotice();
                        window.dispatchEvent(new CustomEvent("tempo:open-plus"));
                      }}
                    >
                      Get Plus
                    </button>
                  )}
                  <button
                    type="button"
                    className="tempo-pill-btn outlined"
                    style={{ height: 32, padding: "0 12px", fontSize: 12 }}
                    aria-label="Dismiss seasonal notice"
                    onClick={dismissSeasonNotice}
                  >
                    Okay
                  </button>
                </div>
              </aside>
            )}

            <div key={routeKind} className="tempo-route-view">
              {children}
            </div>
          </main>
        </div>

        {showFab && active && (
          <div className="tempo-fab-slot">
            <button
              type="button"
              className={`tempo-ext-fab${fabExtended ? "" : " is-collapsed"}`}
              onClick={() => onAddSession?.()}
              aria-label={tr("fab_add_word", { word: localizedSessionWord(sessionWord(active)) })}
            >
              <AddIcon size={24} />
              <span className="label">{tr("fab_add_word", { word: localizedSessionWord(sessionWord(active)) })}</span>
            </button>
          </div>
        )}

        {inTopBar && (
          <div className="tempo-floating-nav-wrap">
            <nav className="tempo-floating-nav" aria-label="Tempo sections">
              <button
                type="button"
                className="tempo-nav-tab"
                aria-current={routeKind === "now" ? "page" : undefined}
                onClick={() => navigate("/")}
              >
                <span className="tempo-nav-tab-pill"><ExploreIcon filled={routeKind === "now"} /></span>
                <span>{tr("nav_now")}</span>
              </button>
              <button
                type="button"
                className="tempo-nav-tab"
                aria-current={routeKind === "timetable" ? "page" : undefined}
                onClick={() => navigate("/timetable")}
              >
                <span className="tempo-nav-tab-pill"><CalendarIcon filled={routeKind === "timetable"} /></span>
                <span>{tr("nav_timetable")}</span>
              </button>
              <button
                type="button"
                className="tempo-nav-tab"
                aria-current={routeKind === "meetups" ? "page" : undefined}
                onClick={() => navigate("/meetups")}
              >
                <span className="tempo-nav-tab-pill"><LocationPinIcon filled={routeKind === "meetups"} /></span>
                <span>{tr("nav_meetups")}</span>
              </button>
              <button
                type="button"
                className="tempo-nav-tab"
                aria-current={routeKind === "friends" ? "page" : undefined}
                onClick={() => navigate("/friends")}
              >
                <span className="tempo-nav-tab-pill"><GroupIcon filled={routeKind === "friends"} /></span>
                <span>{tr("nav_friends")}</span>
              </button>
            </nav>
          </div>
        )}

        {previewAppearance && (
          <div className="tempo-preview-bar" data-testid="plus-preview-bar" role="region" aria-label="Tempo Plus live preview">
            <span className="tempo-preview-bar-label">Preview — Get Tempo Plus to keep</span>
            <div className="tempo-preview-bar-actions">
              <button
                type="button"
                className="tempo-pill-btn tempo-plus-cta-btn"
                style={{ height: 32, padding: "0 14px", fontSize: 12 }}
                onClick={() => window.dispatchEvent(new CustomEvent("tempo:open-plus"))}
              >
                Get Plus
              </button>
              <button
                type="button"
                className="tempo-snackbar-btn"
                onClick={() => clearPreviewAppearance()}
              >
                Dismiss
              </button>
            </div>
          </div>
        )}

        {(feedback || updateAvailable) && (
          <div className="tempo-snackbar-host" role="status" aria-live="polite">
            <div className="tempo-snackbar">
              <span>
                {updateAvailable
                  ? tr("feedback_update_available")
                  : feedback?.kind === "changed"
                    ? feedback.label
                    : feedback?.kind === "undone"
                      ? tr("feedback_undone", { label: feedback.label })
                      : feedback?.text}
              </span>
              <div className="tempo-snackbar-actions">
                {updateAvailable ? (
                  <button type="button" className="tempo-snackbar-btn" onClick={onApplyUpdate}>
                    {tr("feedback_reload")}
                  </button>
                ) : feedback?.kind === "changed" ? (
                  <button type="button" className="tempo-snackbar-btn" onClick={() => void undo(feedback.revision)}>
                    {tr("action_undo")}
                  </button>
                ) : feedback?.kind === "undone" ? (
                  <button type="button" className="tempo-snackbar-btn" onClick={() => void redo(feedback.revision)}>
                    {tr("action_redo")}
                  </button>
                ) : null}
                {feedback && !updateAvailable && (
                  <button
                    type="button"
                    className="tempo-snackbar-btn"
                    onClick={() => dismissFeedback(feedback.id)}
                  >
                    Dismiss
                  </button>
                )}
              </div>
            </div>
          </div>
        )}

        <SeasonalSnowOverlay
          routeKey={`${routeKind}:${location}`}
          immersive={isImmersiveMeetups}
          forcedSeason={allowCustomTheme && appearance.seasonalTheme && appearance.seasonalTheme !== "AUTO" ? activeSeason : null}
        />
        {plusPlugin.PlusOnboardingModal && (
          <plusPlugin.PlusOnboardingModal
            open={showPlusOnboarding}
            onClose={dismissPlusOnboarding}
          />
        )}
        {overlay}
      </div>
    </M3eTheme>
  );
}
