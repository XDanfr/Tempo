import { useEffect, useMemo, useState } from "react";
import { Route, Switch, useLocation } from "wouter";
import { registerSW } from "virtual:pwa-register";
import {
  activeTimetable,
  collectionOwnAppearance,
  collectionProgressMode,
  isReadOnlyTimetable,
  ScheduledBreak,
  Session,
  TimeSpan,
  todayIsoLocal,
} from "./core/model";
import { hexToArgb, presetColorScheme, resolveDarkMode } from "./design/theme";
import { achievementBonusXp, evaluateAchievements } from "./core/achievements";
import { AssignmentsModal } from "./components/AssignmentsModal";
import { CelebrationHost } from "./components/CelebrationHost";
import { ErrorBoundary } from "./components/ErrorBoundary";
import { useI18n } from "./i18n";
import { Progress } from "./core/schedule";
import { AppShell, RouteKind } from "./components/AppShell";
import {
  BreakEditor,
  FreeSlotSheet,
  resolveEditableTable,
  SessionEditor,
} from "./components/Editors";
import { ModalSheet } from "./components/ModalSheet";
import { PngExportModal } from "./components/PngExportModal";
import { TimetableManager } from "./components/TimetableManager";
import { WhatsNewModal } from "./components/WhatsNewModal";
import { LATEST_VERSION, markWhatsNewSeen, shouldAutoShowWhatsNew } from "./core/releases";
import { AdminScreen } from "./screens/AdminScreen";
import { ComparisonScreen } from "./screens/ComparisonScreen";
import { FriendInviteScreen, GroupJoinScreen, HandleScreen } from "./screens/DeepLinkScreens";
import { FriendsScreen } from "./screens/FriendsScreen";
import { HomeScreen } from "./screens/HomeScreen";
import { LibraryScreen } from "./screens/LibraryScreen";
import { MeetupsScreen } from "./screens/MeetupsScreen";
import { OnboardingScreen } from "./screens/OnboardingScreen";
import { SettingsScreen } from "./screens/SettingsScreen";
import { ShareViewScreen } from "./screens/ShareViewScreen";
import { TimetableScreen } from "./screens/TimetableScreen";
import { YouScreen } from "./screens/YouScreen";
import { parseDemoQuery } from "./demo/demoMode";
import { plusPlugin } from "./plus";
import { isPlusEntitled, useAccountStore } from "./state/accountStore";
import { useTempoStore } from "./state/store";

function routeKindFromPath(path: string): RouteKind {
  if (path === "/" || path === "") return "now";
  if (path.startsWith("/timetable")) return "timetable";
  if (path.startsWith("/meetups")) return "meetups";
  if (path.startsWith("/friends")) return "friends";
  if (path.startsWith("/you")) return "you";
  if (path.startsWith("/library")) return "library";
  if (path.startsWith("/settings")) return "settings";
  if (path.startsWith("/admin")) return "admin";
  if (path.startsWith("/compare")) return "compare";
  if (path.startsWith("/t/")) return "share";
  if (path.startsWith("/f/")) return "friend-invite";
  if (path.startsWith("/g/")) return "group-invite";
  if (path.startsWith("/@")) return "handle";
  return "now";
}

export function App() {
  const { t } = useI18n();
  const [location, setLocation] = useLocation();
  const {
    ready,
    demoMode,
    collection,
    localEditRevision,
    error,
    dismissError,
    init,
    update,
    selectedDate,
    showTimetables,
    setShowTimetables,
    showProgress,
    setShowProgress,
    showImageExport,
    setShowImageExport,
    setOwnAppearance,
    setPreviewAppearance,
    clearPreviewAppearance,
  } = useTempoStore();

  const { accountReady, accountStatus, restore, syncNow } = useAccountStore();
  const plusEntitled = isPlusEntitled(accountStatus);

  const [updateAvailable, setUpdateAvailable] = useState(false);
  const [applySw, setApplySw] = useState<(() => Promise<void>) | null>(null);
  const [showWhatsNew, setShowWhatsNew] = useState(false);
  const [showAssignments, setShowAssignments] = useState(false);
  const [showGlobalPlus, setShowGlobalPlus] = useState(false);
  const [showGlobalHex, setShowGlobalHex] = useState(false);
  const [showGlobalProfileTheme, setShowGlobalProfileTheme] = useState(false);
  const [exportLandscapePreview, setExportLandscapePreview] = useState(false);

  // Editor modal states
  const [sessionModal, setSessionModal] = useState<{
    open: boolean;
    session: Session | null;
    dateIso: string;
    span: TimeSpan | null;
  }>({ open: false, session: null, dateIso: todayIsoLocal(), span: null });

  const [breakModal, setBreakModal] = useState<{
    open: boolean;
    brk: ScheduledBreak | null;
    dateIso: string;
    span: TimeSpan | null;
  }>({ open: false, brk: null, dateIso: todayIsoLocal(), span: null });

  const [freeModal, setFreeModal] = useState<{
    open: boolean;
    dateIso: string;
    span: TimeSpan | null;
  }>({ open: false, dateIso: todayIsoLocal(), span: null });

  useEffect(() => {
    void init();
    const search = typeof window !== "undefined" ? window.location.search : "";
    if (!parseDemoQuery(search)) {
      void restore();
    }
  }, [init, restore]);

  // Initial sync once local store & account session are restored
  useEffect(() => {
    if (demoMode || !ready || !accountReady) return;
    void syncNow(true);
  }, [demoMode, ready, accountReady, syncNow]);

  // 15-second debounced cloud & owned-share sync after local collection edits
  useEffect(() => {
    if (demoMode || !ready || !accountReady || localEditRevision === 0) return;
    const timer = window.setTimeout(() => {
      void syncNow(true);
    }, 15_000);
    return () => window.clearTimeout(timer);
  }, [demoMode, localEditRevision, ready, accountReady, syncNow]);

  // Sync on tab foreground and network reconnect
  useEffect(() => {
    if (demoMode || !ready || !accountReady) return;
    const onForeground = () => {
      if (document.visibilityState === "visible") void syncNow(true);
    };
    const onOnline = () => void syncNow(true);
    document.addEventListener("visibilitychange", onForeground);
    window.addEventListener("online", onOnline);
    return () => {
      document.removeEventListener("visibilitychange", onForeground);
      window.removeEventListener("online", onOnline);
    };
  }, [demoMode, ready, accountReady, syncNow]);

  useEffect(() => {
    const updateSW = registerSW({
      onNeedRefresh() {
        setApplySw(() => () => updateSW(true));
        setUpdateAvailable(true);
      },
    });
  }, []);

  useEffect(() => {
    const onOpenAssignments = () => {
      if (isPlusEntitled(useAccountStore.getState().accountStatus)) {
        setShowAssignments(true);
      } else {
        setShowGlobalPlus(true);
      }
    };
    const onOpenTimetables = () => setShowTimetables(true);
    const onOpenExport = (e: Event) => {
      const detail = (e as CustomEvent<{ presetLandscape?: boolean }>).detail;
      setExportLandscapePreview(Boolean(detail?.presetLandscape));
      setShowImageExport(true);
    };
    const onOpenPlus = () => setShowGlobalPlus(true);
    const onOpenHex = () => setShowGlobalHex(true);
    const onOpenProfileTheme = () => setShowGlobalProfileTheme(true);
    const onNavigate = (e: Event) => {
      const to = (e as CustomEvent<{ to?: string }>).detail?.to;
      if (to) setLocation(to);
    };
    window.addEventListener("tempo:open-assignments", onOpenAssignments);
    window.addEventListener("tempo:open-timetables", onOpenTimetables);
    window.addEventListener("tempo:open-image-export", onOpenExport);
    window.addEventListener("tempo:open-plus", onOpenPlus);
    window.addEventListener("tempo:open-custom-hex", onOpenHex);
    window.addEventListener("tempo:open-profile-theme", onOpenProfileTheme);
    window.addEventListener("tempo:navigate", onNavigate);
    return () => {
      window.removeEventListener("tempo:open-assignments", onOpenAssignments);
      window.removeEventListener("tempo:open-timetables", onOpenTimetables);
      window.removeEventListener("tempo:open-image-export", onOpenExport);
      window.removeEventListener("tempo:open-plus", onOpenPlus);
      window.removeEventListener("tempo:open-custom-hex", onOpenHex);
      window.removeEventListener("tempo:open-profile-theme", onOpenProfileTheme);
      window.removeEventListener("tempo:navigate", onNavigate);
    };
  }, [setShowTimetables, setShowImageExport, setLocation]);

  const routeKind = routeKindFromPath(location);
  const active = useMemo(() => (collection ? activeTimetable(collection) : null), [collection]);
  const readOnly = active ? isReadOnlyTimetable(active) : false;

  useEffect(() => {
    if (readOnly && showProgress) {
      setShowProgress(false);
    }
  }, [readOnly, showProgress, setShowProgress]);

  const people = useMemo(
    () =>
      (collection?.timetables ?? [])
        .filter((t) => t.id !== collection?.activeId && t.timetable.onboarded && t.timetable.person)
        .map((t) => ({ name: t.timetable.person!, timetable: t.timetable })),
    [collection],
  );

  // Evaluate achievements app-wide so unlocks (e.g. a first check-in) announce on any screen.
  useEffect(() => {
    if (!ready || !active || !active.onboarded) return;
    const t = window.setTimeout(() => evaluateAchievements(collection, active, todayIsoLocal(), people, false), 250);
    return () => window.clearTimeout(t);
  }, [ready, collection, active, people]);

  const isDeepLink =
    routeKind === "share" ||
    routeKind === "friend-invite" ||
    routeKind === "group-invite" ||
    routeKind === "handle";

  // Show "What's new" once per release for returning onboarded users; new installs stay quiet.
  useEffect(() => {
    if (demoMode || !ready || !active || isDeepLink) return;
    if (shouldAutoShowWhatsNew(active.onboarded, LATEST_VERSION)) {
      setShowWhatsNew(true);
    }
  }, [demoMode, ready, active?.onboarded, isDeepLink]);

  if (!ready || !active) {
    return (
      <div style={{ display: "grid", placeItems: "center", minHeight: "100dvh", fontFamily: "var(--tempo-font)" }}>
        <p>{t("wy_loading_tempo")}</p>
      </div>
    );
  }

  const hideChrome = !active.onboarded && !isDeepLink;
  const todayIso = todayIsoLocal();
  const progressMode = collection ? collectionProgressMode(collection) : active.progress;
  const progressSummary = progressMode === "STREAKS" ? Progress.summary(active, todayIso, achievementBonusXp()) : null;
  const isFrozenToday = active.frozenDays.includes(todayIso);

  const openAddSession = (span?: TimeSpan, dateIso = selectedDate) => {
    if (readOnly) return;
    setSessionModal({ open: true, session: null, dateIso, span: span ?? null });
  };

  return (
    <AppShell
      routeKind={routeKind}
      navigate={setLocation}
      hideChrome={hideChrome}
      onAddSession={() => openAddSession()}
      updateAvailable={updateAvailable}
      onApplyUpdate={() => void applySw?.()}
      overlay={
        <CelebrationHost
          celebrate={!demoMode && progressMode !== "OFF" && (collection?.achievements ?? true) && !readOnly}
          checkInXp={progressSummary ? progressSummary.xp - achievementBonusXp() : null}
          level={progressSummary?.level ?? null}
          scope={collection?.activeId ?? ""}
        />
      }
    >
      {error && (
        <div className="tempo-bento-card" style={{ marginBottom: "12px", borderColor: "var(--md-sys-color-error)" }}>
          <strong>{t("wy_error_banner_title")}</strong>
          <p style={{ margin: "6px 0 12px" }}>{error}</p>
          <button type="button" className="tempo-pill-btn" onClick={dismissError}>
            {t("action_close")}
          </button>
        </div>
      )}

      {!active.onboarded && !isDeepLink ? (
        <OnboardingScreen timetable={active} />
      ) : (
        <ErrorBoundary
          resetKeys={[location]}
          title={t("wy_screen_error_title")}
          showReload
        >
          <Switch>
          <Route path="/">
            {() => (
              <HomeScreen
                timetable={active}
                readOnly={readOnly}
                navigate={setLocation}
                onAddSession={(span) => openAddSession(span, todayIso)}
                onEditBlock={(block) => {
                  if (readOnly) return;
                  if (block.kind === "lesson") {
                    setSessionModal({ open: true, session: block.session, dateIso: todayIso, span: null });
                  } else if (block.kind === "break") {
                    setBreakModal({ open: true, brk: block.scheduled, dateIso: todayIso, span: null });
                  } else {
                    setFreeModal({ open: true, dateIso: todayIso, span: block.time });
                  }
                }}
              />
            )}
          </Route>
          <Route path="/timetable">
            {() => (
              <TimetableScreen
                timetable={active}
                readOnly={readOnly}
                navigate={setLocation}
                onEditSession={(session, dateIso) => setSessionModal({ open: true, session, dateIso, span: null })}
                onEditBreak={(brk, dateIso) => setBreakModal({ open: true, brk, dateIso, span: null })}
                onTapFree={(dateIso, span) => setFreeModal({ open: true, dateIso, span })}
              />
            )}
          </Route>
          <Route path="/library">
            {() => <LibraryScreen timetable={active} readOnly={readOnly} />}
          </Route>
          <Route path="/compare">
            {() => <ComparisonScreen navigate={setLocation} />}
          </Route>
          <Route path="/you">
            {() => <YouScreen navigate={setLocation} />}
          </Route>
          <Route path="/settings">
            {() => (
              <SettingsScreen
                timetable={active}
                readOnly={readOnly}
                onOpenWhatsNew={() => setShowWhatsNew(true)}
              />
            )}
          </Route>
          <Route path="/admin">
            {() => <AdminScreen navigate={setLocation} />}
          </Route>
          <Route path="/meetups">
            {() => <MeetupsScreen threadId={null} navigate={setLocation} />}
          </Route>
          <Route path="/meetups/:threadId">
            {(params) => <MeetupsScreen threadId={params.threadId} navigate={setLocation} />}
          </Route>
          <Route path="/friends">
            {() => <FriendsScreen navigate={setLocation} />}
          </Route>
          <Route path="/t/:id">
            {(params) => <ShareViewScreen shareId={params.id} navigate={setLocation} />}
          </Route>
          <Route path="/f/:id">
            {(params) => <FriendInviteScreen key={params.id} inviteId={params.id} navigate={setLocation} />}
          </Route>
          <Route path="/g/:id">
            {(params) => <GroupJoinScreen key={params.id} groupId={params.id} navigate={setLocation} />}
          </Route>
          <Route>
            {() => {
              if (location.startsWith("/@")) {
                const handle = location.slice(2).replace(/[^a-zA-Z0-9_]/g, "");
                if (handle.length >= 3) {
                  return <HandleScreen handle={handle} navigate={setLocation} />;
                }
              }
              return (
                <HomeScreen
                  timetable={active}
                  readOnly={readOnly}
                  navigate={setLocation}
                  onAddSession={(span) => openAddSession(span, todayIso)}
                  onEditBlock={() => undefined}
                />
              );
            }}
          </Route>
          </Switch>
        </ErrorBoundary>
      )}

      {/* Modals & Sheets */}
      <TimetableManager
        open={showTimetables}
        onClose={() => setShowTimetables(false)}
        navigate={setLocation}
      />

      <SessionEditor
        open={!readOnly && sessionModal.open}
        timetable={resolveEditableTable(active, sessionModal.dateIso)}
        session={sessionModal.session}
        targetDateIso={sessionModal.dateIso}
        initialSpan={sessionModal.span}
        onClose={() => setSessionModal((s) => ({ ...s, open: false }))}
        onUpdate={(label, transform) => void update(label, transform)}
      />

      <BreakEditor
        open={!readOnly && breakModal.open}
        timetable={resolveEditableTable(active, breakModal.dateIso)}
        brk={breakModal.brk}
        targetDateIso={breakModal.dateIso}
        initialSpan={breakModal.span}
        onClose={() => setBreakModal((b) => ({ ...b, open: false }))}
        onUpdate={(label, transform) => void update(label, transform)}
      />

      <FreeSlotSheet
        open={freeModal.open}
        timetable={active}
        people={people}
        dateIso={freeModal.dateIso}
        span={freeModal.span}
        readOnly={readOnly}
        onClose={() => setFreeModal((f) => ({ ...f, open: false }))}
        onAddSession={(span) => setSessionModal({ open: true, session: null, dateIso: freeModal.dateIso, span })}
        onAddBreak={(span) => setBreakModal({ open: true, brk: null, dateIso: freeModal.dateIso, span })}
      />

      <PngExportModal
        open={showImageExport}
        timetable={active}
        dateIso={selectedDate}
        initialLandscapePreview={exportLandscapePreview}
        onClose={() => {
          setShowImageExport(false);
          setExportLandscapePreview(false);
        }}
      />

      <AssignmentsModal
        open={showAssignments && plusEntitled}
        timetable={active}
        readOnly={readOnly}
        onClose={() => setShowAssignments(false)}
      />

      <plusPlugin.PlusModal
        open={showGlobalPlus}
        onClose={() => setShowGlobalPlus(false)}
        onNavigate={setLocation}
      />

      {collection && plusPlugin.isPluginInstalled && (
        <plusPlugin.CustomHexPicker
          open={showGlobalHex}
          title={plusEntitled ? "Custom theme colour" : "Preview custom theme colour"}
          previewMode={!plusEntitled}
          initialArgb={(() => {
            const own = collectionOwnAppearance(collection);
            const systemDark =
              typeof window !== "undefined" &&
              typeof window.matchMedia === "function" &&
              window.matchMedia("(prefers-color-scheme: dark)").matches;
            return own.customThemeSeed ?? hexToArgb(presetColorScheme(own.preset, resolveDarkMode(own, systemDark)).primary);
          })()}
          onPreview={(argb) => {
            if (!plusEntitled) {
              const own = collectionOwnAppearance(collection);
              setPreviewAppearance({ ...own, customThemeSeed: argb, dynamicColour: false });
            }
          }}
          onPick={(argb) => {
            const own = collectionOwnAppearance(collection);
            if (plusEntitled) {
              void setOwnAppearance({ ...own, customThemeSeed: argb, dynamicColour: false });
            } else {
              setPreviewAppearance({ ...own, customThemeSeed: argb, dynamicColour: false });
            }
          }}
          onClose={() => {
            setShowGlobalHex(false);
            if (!plusEntitled) clearPreviewAppearance();
          }}
        />
      )}

      {plusPlugin.ProfileThemeModal && (
        <plusPlugin.ProfileThemeModal
          open={showGlobalProfileTheme}
          previewMode={!plusEntitled}
          onClose={() => setShowGlobalProfileTheme(false)}
        />
      )}

      <WhatsNewModal
        open={showWhatsNew}
        onClose={() => {
          markWhatsNewSeen(LATEST_VERSION);
          setShowWhatsNew(false);
        }}
      />

      <ModalSheet
        open={!readOnly && showProgress && progressSummary !== null}
        onClose={() => setShowProgress(false)}
        title={t("wy_progress_title", { level: progressSummary?.level ?? 1, streak: progressSummary?.streak ?? 0 })}
        subtitle={t("wy_progress_subtitle", { best: progressSummary?.bestStreak ?? 0, xp: progressSummary?.xp ?? 0 })}
        footer={
          <button
            type="button"
            className="tempo-pill-btn"
            onClick={() => {
              if (readOnly) return;
              void update(isFrozenToday ? t("wy_unfroze_today") : t("wy_froze_today"), (table) => {
                const alreadyFrozen = table.frozenDays.includes(todayIso);
                return {
                  ...table,
                  frozenDays: alreadyFrozen
                    ? table.frozenDays.filter((d) => d !== todayIso)
                    : [...table.frozenDays, todayIso],
                };
              });
              setShowProgress(false);
            }}
          >
            {isFrozenToday ? t("wy_unfreeze_today") : t("wy_freeze_today")}
          </button>
        }
      >
        <p style={{ margin: 0 }}>
          {progressSummary?.paused
            ? t("wy_streak_paused_desc")
            : t("wy_streak_active_desc")}
        </p>
      </ModalSheet>
    </AppShell>
  );
}
