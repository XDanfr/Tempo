package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.clickable
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.filled.CalendarToday
import androidx.compose.material.icons.filled.Explore
import androidx.compose.material.icons.filled.Group
import androidx.compose.material.icons.filled.LocationOn
import androidx.compose.material.icons.filled.Person
import androidx.compose.material.icons.filled.Settings
import androidx.compose.material3.*
import androidx.compose.material3.pulltorefresh.PullToRefreshBox
import androidx.compose.material3.pulltorefresh.PullToRefreshDefaults
import androidx.compose.material3.pulltorefresh.rememberPullToRefreshState
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.Alignment
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawBehind
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalHapticFeedback
import androidx.compose.ui.platform.LocalLayoutDirection
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.platform.LocalViewConfiguration
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.hapticfeedback.HapticFeedbackType
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.LayoutDirection
import androidx.core.view.WindowCompat
import android.app.Activity
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.TempoViewModel
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.design.pressScale
import cc.xdan.tempo.design.rememberTempoHaptics
import androidx.compose.material.icons.automirrored.outlined.Redo
import androidx.compose.material.icons.automirrored.outlined.Undo
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.model.*
import java.time.LocalDateTime
import java.time.LocalDate
import cc.xdan.tempo.schedule.*
import kotlin.math.abs
import kotlin.math.roundToInt
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch

/** Bottom-bar destinations: Now · Timetable · Meet-ups · Friends; You is opened via the profile avatar. */
enum class Destination(val label: String, val inBar: Boolean = true) {
    NOW("Now"),
    TIMETABLE("Timetable"),
    MEETUPS("Meet-ups"),
    FRIENDS("Friends"),
    YOU("You", false),
    LIBRARY("Library", false),
    SETTINGS("Settings", false);
    /** Where Back goes: Settings returns to You, Library to Timetable, everything else to Now. */
    val parent: Destination? get() = when (this) {
        NOW -> null
        SETTINGS -> YOU
        LIBRARY -> TIMETABLE
        else -> NOW
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun TempoApp(
    model: TempoViewModel,
    openFriends: Boolean = false,
    onOpenedFriends: () -> Unit = {},
    openThreadId: String? = null,
    onOpenedThread: () -> Unit = {},
    openDestination: String? = null,
    onOpenedDestination: () -> Unit = {},
    openScheduleDate: String? = null,
    onOpenedScheduleDate: () -> Unit = {},
    openWeekView: Boolean? = null,
    onOpenedWeekView: () -> Unit = {},
    pendingTimetableId: String? = null,
) {
    val state by model.state.collectAsStateWithLifecycle()
    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    val showcaseActive = showcaseSession != null
    // Celebrations and streaks are app-wide, and never apply to someone else's timetable.
    // Achievements add XP app-wide on top of check-ins.
    val achievementXp = showcaseSession?.let { it.unlockedAchievements.size * Achievements.XP } ?: rememberAchievementXp()
    val timetable = state.timetable?.let { t ->
        // Someone else's timetable keeps their content but shows with your own appearance (theme, block style, icons).
        t.copy(progress = if (t.person != null) ProgressMode.OFF else state.collection?.progressMode ?: t.progress, bonusXp = achievementXp,
            appearance = if (t.person != null) state.collection?.ownAppearance ?: t.appearance else t.appearance)
    }
    val isPlusEntitled by cc.xdan.tempo.plus.AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val showPlusOnboarding by cc.xdan.tempo.plus.AccountStatusStore.showPlusOnboarding.collectAsStateWithLifecycle()
    val accountStatus by cc.xdan.tempo.plus.AccountStatusStore.status.collectAsStateWithLifecycle()
    val ownAppearance = state.collection?.ownAppearance ?: timetable?.appearance ?: Appearance()
    // Ephemeral in-memory live preview state for non-Plus users (NEVER persisted to DataStore!).
    var previewAppearance by remember { mutableStateOf<Appearance?>(null) }
    LaunchedEffect(isPlusEntitled) {
        if (isPlusEntitled) previewAppearance = null
    }
    val effectiveAppearance = previewAppearance ?: ownAppearance
    val effectiveAllowCustom = isPlusEntitled || previewAppearance != null
    val seasonalTouchesPref = rememberSeasonalTouchesEnabled() && !showcaseActive
    val todayForSeason = remember(TempoClock.revision) { TempoClock.localDate() }
    val activeSeason = cc.xdan.tempo.design.activeSeasonalTheme(
        appearance = effectiveAppearance,
        allowCustomTheme = effectiveAllowCustom,
        seasonalTouchesEnabled = seasonalTouchesPref,
        today = todayForSeason,
    )
    val snowActive = seasonalTouchesPref && activeSeason?.normalized() == SeasonalTheme.CHRISTMAS
    TempoTheme(
        appearance = effectiveAppearance,
        allowCustomTheme = effectiveAllowCustom,
        seasonalTouchesEnabled = seasonalTouchesPref,
    ) {
        val view = LocalView.current
        val lightBars = MaterialTheme.colorScheme.background.luminance() > .5f
        SideEffect {
            (view.context as? Activity)?.let { activity ->
                WindowCompat.getInsetsController(activity.window, view).apply {
                    isAppearanceLightStatusBars = lightBars
                    isAppearanceLightNavigationBars = lightBars
                }
            }
        }
        val files = timetableFileActions(model, state)
        var showComparison by rememberSaveable { mutableStateOf(false) }
        var showTimetables by rememberSaveable { mutableStateOf(false) }
        var showImageExport by rememberSaveable { mutableStateOf(false) }
        var showAssignments by rememberSaveable { mutableStateOf(false) }
        var showPlusUpgradeFromHub by rememberSaveable { mutableStateOf(false) }
        var showHubAppIcon by rememberSaveable { mutableStateOf(false) }
        var showHubProfileTheme by rememberSaveable { mutableStateOf(false) }
        var showProgress by rememberSaveable { mutableStateOf(false) }
        var forceUpdatePrompt by rememberSaveable { mutableStateOf(false) }
        var forceWhatsNew by rememberSaveable { mutableStateOf(false) }
        var viewingFriendTimetableId by rememberSaveable { mutableStateOf<String?>(null) }
        var timetableIsWeek by rememberSaveable { mutableStateOf(false) }
        var pendingThreadId by rememberSaveable { mutableStateOf<String?>(null) }
        var pendingDropPin by rememberSaveable { mutableStateOf(false) }
        var pendingSettingsPage by rememberSaveable { mutableStateOf<SettingsPage?>(null) }
        var destination by rememberSaveable { mutableStateOf(Destination.NOW) }
        var lastMainTab by rememberSaveable { mutableStateOf(Destination.NOW) }
        var childOverlayOpen by remember { mutableStateOf(false) }
        LaunchedEffect(destination) {
            if (destination.inBar) lastMainTab = destination
            if (destination != Destination.MEETUPS && destination != Destination.FRIENDS) {
                childOverlayOpen = false
            }
            if (destination != Destination.SETTINGS && destination != Destination.YOU) {
                previewAppearance = null
            }
        }
        LaunchedEffect(openFriends) {
            if (openFriends) {
                destination = Destination.FRIENDS
                onOpenedFriends()
            }
        }
        LaunchedEffect(openThreadId) {
            if (openThreadId != null) {
                pendingThreadId = openThreadId
                destination = Destination.MEETUPS
                onOpenedThread()
            }
        }
        LaunchedEffect(openDestination) {
            when (openDestination) {
                "NOW" -> {
                    destination = Destination.NOW
                    onOpenedDestination()
                }
                "TIMETABLE" -> {
                    destination = Destination.TIMETABLE
                    if (openWeekView == null) timetableIsWeek = false
                    onOpenedDestination()
                }
                "MEETUPS" -> {
                    destination = Destination.MEETUPS
                    onOpenedDestination()
                }
                "FRIENDS" -> {
                    destination = Destination.FRIENDS
                    onOpenedDestination()
                }
                "YOU" -> {
                    destination = Destination.YOU
                    onOpenedDestination()
                }
                "LIBRARY" -> {
                    destination = Destination.LIBRARY
                    onOpenedDestination()
                }
                "SETTINGS" -> {
                    destination = Destination.SETTINGS
                    onOpenedDestination()
                }
            }
        }
        LaunchedEffect(openWeekView) {
            val requestedWeek = openWeekView ?: return@LaunchedEffect
            timetableIsWeek = requestedWeek
            if (requestedWeek) destination = Destination.TIMETABLE
            onOpenedWeekView()
        }
        val feedbackHost: @Composable (Modifier) -> Unit = { modifier ->
            FeedbackHost(state.feedback, { model.undo(it) }, { model.redo(it) }, model::dismissFeedback, modifier)
        }
        val seasonalContext = androidx.compose.ui.platform.LocalContext.current
        var showSeasonalEndedNotice by remember { mutableStateOf(false) }
        var seasonalBannerNotice by remember { mutableStateOf<SeasonalBannerNotice?>(null) }
        LaunchedEffect(showcaseActive, timetable?.onboarded, TempoClock.revision, isPlusEntitled) {
            if (!showcaseActive && timetable?.onboarded == true) {
                val today = TempoClock.localDate()
                SeasonalPrefs.syncForLaunch(seasonalContext, today)
                showSeasonalEndedNotice = SeasonalPrefs.shouldShowPostDecemberNotice(seasonalContext, today)
                seasonalBannerNotice = SeasonalPrefs.checkCalendarSeasonNotice(
                    context = seasonalContext,
                    today = today,
                    isPlus = isPlusEntitled,
                )
            }
        }
        var fabMenuOpen by remember { mutableStateOf(false) }
        LaunchedEffect(destination, timetableIsWeek) {
            if (destination != Destination.TIMETABLE || timetableIsWeek) fabMenuOpen = false
        }
        val seasonalTouches = snowActive
        CompositionLocalProvider(cc.xdan.tempo.design.LocalActiveSeason provides activeSeason) {
        ProvideSeasonalSnow(enabled = seasonalTouches) {
        val snowState = LocalSeasonalSnowState.current
        LaunchedEffect(snowState, destination) {
            snowState.setActiveTab("tab:${destination.name}")
        }
        Surface(Modifier.fillMaxSize(), color = MaterialTheme.colorScheme.background) {
            Box(Modifier.fillMaxSize()) {
            key(state.collection?.activeId, state.contentEpoch) {
            if (timetable == null) {
                Box(Modifier.fillMaxSize().safeDrawingPadding(), contentAlignment = Alignment.Center) {
                    if (state.error != null) Text(state.error!!, Modifier.padding(24.dp))
                    else LoadingIndicator()
                }
            } else if (!timetable.onboarded) {
                Onboarding(timetable, model::update, files.import, if ((state.collection?.timetables?.size ?: 0) > 1) ({ showTimetables = true }) else null, progress = state.collection?.progressMode ?: ProgressMode.CELEBRATIONS, setProgress = model::setProgress, achievements = state.collection?.achievements != false, setAchievements = model::setAchievements)
            } else {
                var fabExpanded by remember { mutableStateOf(true) }
                val navHaptics = rememberTempoHaptics()
                // Other people's timetables saved on this device, for shared frees.
                val people = remember(state.collection) {
                    state.collection?.timetables.orEmpty().filter { it.id != state.collection?.activeId && it.timetable.onboarded }
                        .mapNotNull { saved -> saved.timetable.person?.let { it to saved.timetable } }
                }
                var selectedDate by rememberSaveable { mutableStateOf(TempoClock.localDate().toString()) }
                LaunchedEffect(openScheduleDate, pendingTimetableId, state.collection?.activeId) {
                    val requested = openScheduleDate ?: return@LaunchedEffect
                    val pendingId = pendingTimetableId
                    if (pendingId != null && state.collection?.activeId != pendingId) return@LaunchedEffect
                    if (runCatching { LocalDate.parse(requested) }.isSuccess) {
                        selectedDate = requested
                    }
                    onOpenedScheduleDate()
                }
                var editingBaseDate by rememberSaveable { mutableStateOf(TempoClock.localDate().toString()) }
                var editorDate by rememberSaveable { mutableStateOf<String?>(null) }
                val datedTarget = (editorDate ?: editingBaseDate.takeIf { date -> timetable.exceptions.any { it.date == date } })?.let(LocalDate::parse)
                val editorTable = datedTarget?.let { date ->
                    timetable.replacementDay(date).let { replacement -> timetable.copy(sessions = replacement.sessions, breaks = replacement.breaks) }
                } ?: timetable
                var editingSessionId by rememberSaveable { mutableStateOf<String?>(null) }
                val editingSession = editorTable.sessions.firstOrNull { it.id == editingSessionId }
                var showEditor by rememberSaveable { mutableStateOf(false) }
                var initialStart by rememberSaveable { mutableStateOf<Int?>(null) }
                var initialEnd by rememberSaveable { mutableStateOf<Int?>(null) }
                var slotDay by rememberSaveable { mutableIntStateOf(TempoClock.localDate().dayOfWeek.value) }
                var showFree by rememberSaveable { mutableStateOf(false) }
                var showBreak by rememberSaveable { mutableStateOf(false) }
                var breakId by rememberSaveable { mutableStateOf<String?>(null) }
                var now by remember { mutableStateOf(TempoClock.localDateTime()) }
                val visibleDate = LocalDate.parse(selectedDate)
                val scopeDate = LocalDate.parse(editingBaseDate)
                val scopeLocked = timetable.exceptions.any { it.date == editingBaseDate }
                val scopeControls: @Composable () -> Unit = {
                    EditScopeControl(scopeDate, datedTarget != null, scopeLocked) { editorDate = if (it) editingBaseDate else null }
                }
                val achievementContext = androidx.compose.ui.platform.LocalContext.current
                val groups = remember(state.collection, showcaseSession) {
                    showcaseSession?.groupSnapshots ?: localGroupSnapshots(achievementContext, state.collection)
                }
                val signedInAccount = remember(state.collection, destination, showcaseSession) {
                    showcaseSession?.account ?: cc.xdan.tempo.account.AccountStore.current(achievementContext)?.takeIf { it.vaultKey != null }
                }
                val hasFollowed = remember(state.collection, destination, showcaseActive) {
                    if (showcaseActive) false else cc.xdan.tempo.share.ShareStore.followed(achievementContext).isNotEmpty()
                }
                val canRefresh = if (showcaseActive) false else when (destination) {
                    Destination.NOW, Destination.TIMETABLE, Destination.MEETUPS, Destination.FRIENDS -> signedInAccount != null || hasFollowed
                    Destination.YOU -> signedInAccount != null
                    Destination.LIBRARY, Destination.SETTINGS -> false
                }
                var refreshing by remember { mutableStateOf(false) }
                val refreshScope = rememberCoroutineScope()
                fun triggerRefresh() {
                    if (refreshing || !canRefresh) return
                    refreshing = true
                    refreshScope.launch {
                        try {
                            val repo = cc.xdan.tempo.data.TimetableRepository(achievementContext)
                            val signed = cc.xdan.tempo.account.AccountStore.current(achievementContext)?.takeIf { it.vaultKey != null }
                            if (signed != null) {
                                runCatching { cc.xdan.tempo.account.CloudSync.sync(achievementContext) }
                                runCatching { cc.xdan.tempo.share.ShareSync.pushOwned(achievementContext, repo) }
                            }
                            val removed = runCatching { cc.xdan.tempo.share.ShareSync.pullFollowed(achievementContext, repo) }.getOrDefault(emptyList())
                            if (removed.isNotEmpty()) {
                                model.info("${removed.joinToString(", ")} stopped sharing, so their timetable was removed")
                            }
                            if (signed != null) {
                                runCatching {
                                    val snap = cc.xdan.tempo.account.SocialCache.refresh(
                                        achievementContext,
                                        signed,
                                        state.collection?.profileName,
                                        forceKeyExchange = true,
                                    )
                                    cc.xdan.tempo.account.ChatClient.refreshAll(achievementContext, signed, snap, hydrate = true)
                                    cc.xdan.tempo.account.ThreadNotifications.notifyForSnapshot(achievementContext, signed, snap)
                                }
                            }
                        } finally {
                            refreshing = false
                        }
                    }
                }
                // Timetables added from a link follow their owner, so they're view-only here.
                val readOnly = remember(state.collection) { state.collection?.activeId?.let { cc.xdan.tempo.share.ShareStore.followed(achievementContext).containsKey(it) } == true }
                fun beginEdit() {
                    editingBaseDate = visibleDate.toString()
                    editorDate = if (timetable.exceptions.any { it.date == editingBaseDate }) editingBaseDate else null
                }
                var freeDate by remember { mutableStateOf(TempoClock.localDate()) }
                val editFree: (LocalDate, TimeSpan) -> Unit = { d, time -> beginEdit(); freeDate = d; slotDay = d.dayOfWeek.value; initialStart = time.start; initialEnd = time.end; showFree = true }
                val editPause: (ScheduledBreak) -> Unit = { pause -> if (!readOnly) { beginEdit(); breakId = pause.id; initialStart = null; initialEnd = null; showBreak = true } }
                val editSession: (Session) -> Unit = { session -> if (!readOnly) { beginEdit(); editingSessionId = session.id; initialStart = null; initialEnd = null; showEditor = true } }
                LaunchedEffect(destination, timetableIsWeek, showcaseActive) {
                    if (!showcaseActive && destination == Destination.TIMETABLE && timetableIsWeek) Achievements.mark(achievementContext, Achievement.WEEK_AT_A_GLANCE)
                }
                LaunchedEffect(state.feedback, showcaseActive) {
                    if (showcaseActive) return@LaunchedEffect
                    when (val f = state.feedback) {
                        is cc.xdan.tempo.Feedback.Undone -> Achievements.mark(achievementContext, Achievement.SECOND_THOUGHTS)
                        is cc.xdan.tempo.Feedback.Info -> if (f.text.startsWith("Exported")) Achievements.mark(achievementContext, Achievement.SAFE_KEEPING)
                        else -> Unit
                    }
                }
                // Minute-aligned clock: past blocks dim and the now-line moves exactly on the minute.
                val clockRevision = TempoClock.revision
                LaunchedEffect(TempoClock.isFrozen, clockRevision) {
                    now = TempoClock.localDateTime()
                    if (TempoClock.isFrozen) return@LaunchedEffect
                    while (true) { now = TempoClock.localDateTime(); delay(60_000L - System.currentTimeMillis() % 60_000L) }
                }
                Scaffold(
                    contentWindowInsets = ScaffoldDefaults.contentWindowInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top),
                    topBar = {
                        when (destination) {
                            Destination.TIMETABLE -> TopAppBar(
                                title = { TimetableChip(timetable.name) { showTimetables = true } },
                                actions = {
                                    AppOverflowMenu(
                                        state.undoLabel, state.redoLabel, state.canUndo, state.canRedo,
                                        undo = { model.undo() }, redo = { model.redo() },
                                        openSubjects = { destination = Destination.LIBRARY }, shareImage = { showImageExport = true },
                                    )
                                    ExpressiveSurface(
                                        onClick = { destination = Destination.YOU },
                                        shape = CircleShape,
                                        color = Color.Transparent,
                                        modifier = Modifier.padding(end = 10.dp),
                                    ) {
                                        ProfileAvatar(state.collection?.profileName ?: "", 36.dp)
                                    }
                                },
                            )
                            Destination.YOU -> TopAppBar(
                                title = { Text(stringResource(R.string.profile_title)) },
                                navigationIcon = {
                                    IconButton(onClick = { destination = lastMainTab }) {
                                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                                    }
                                },
                            )
                            Destination.LIBRARY -> TopAppBar(
                                title = { Text(stringResource(R.string.library_subjects)) },
                                navigationIcon = {
                                    IconButton(onClick = { destination = Destination.TIMETABLE }) {
                                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                                    }
                                },
                            )
                            Destination.SETTINGS -> TopAppBar(
                                title = { Text(stringResource(pendingSettingsPage?.labelRes() ?: R.string.nav_settings)) },
                                navigationIcon = {
                                    IconButton(onClick = { pendingSettingsPage = null; destination = Destination.YOU }) {
                                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                                    }
                                },
                            )
                            else -> Unit
                        }
                    },
                    floatingActionButton = {
                        // Shrinks to an icon while scrolling so it never hides the timeline,
                        // and yields smoothly while a floating snackbar pill is showing above the nav bar.
                        val plusPluginInstalled = cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled
                        val fabVisible = destination == Destination.TIMETABLE && !timetableIsWeek && !readOnly && state.feedback == null
                        AnimatedVisibility(
                            visible = fabVisible,
                            enter = scaleIn(TempoMotion.fastSpatial(), initialScale = 0.72f) + fadeIn(TempoMotion.effects()),
                            exit = scaleOut(tween(140), targetScale = 0.72f) + fadeOut(tween(120)),
                        ) {
                            var fabShed by remember { mutableIntStateOf(0) }
                            val expressive = cc.xdan.tempo.design.LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
                            val fabRotation by animateFloatAsState(
                                targetValue = if (fabMenuOpen) 45f else 0f,
                                animationSpec = TempoMotion.fastSpatial(),
                                label = "fabMenuRot",
                            )
                            Column(
                                modifier = Modifier
                                    .navigationBarsPadding()
                                    .padding(bottom = 86.dp),
                                horizontalAlignment = Alignment.End,
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (plusPluginInstalled) {
                                    AnimatedVisibility(
                                        visible = fabMenuOpen,
                                        enter = slideInVertically(TempoMotion.fastSpatial()) { it / 2 } + fadeIn(TempoMotion.effects()) + scaleIn(TempoMotion.fastSpatial(), initialScale = 0.85f),
                                        exit = slideOutVertically(tween(120)) { it / 2 } + fadeOut(tween(100)) + scaleOut(tween(100), targetScale = 0.85f),
                                    ) {
                                        Column(
                                            horizontalAlignment = Alignment.End,
                                            verticalArrangement = Arrangement.spacedBy(10.dp),
                                        ) {
                                            Surface(
                                                onClick = {
                                                    navHaptics.press()
                                                    fabMenuOpen = false
                                                    if (isPlusEntitled) showAssignments = true
                                                    else showPlusUpgradeFromHub = true
                                                },
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.secondaryContainer,
                                                contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                                shadowElevation = 6.dp,
                                            ) {
                                                Row(
                                                    Modifier.padding(horizontal = 18.dp, vertical = 12.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    Icon(Icons.Outlined.Assignment, null, Modifier.size(20.dp))
                                                    Text("Add assignment", style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized)
                                                    if (!isPlusEntitled) {
                                                        PlusNameBadge(active = true, onClick = { fabMenuOpen = false; showPlusUpgradeFromHub = true }, size = 20.dp)
                                                    }
                                                }
                                            }
                                            Surface(
                                                onClick = {
                                                    navHaptics.press()
                                                    fabMenuOpen = false
                                                    beginEdit()
                                                    editingSessionId = null
                                                    initialStart = null
                                                    initialEnd = null
                                                    showEditor = true
                                                },
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.primaryContainer,
                                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                                shadowElevation = 6.dp,
                                            ) {
                                                Row(
                                                    Modifier.padding(horizontal = 18.dp, vertical = 12.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                                ) {
                                                    Icon(Icons.Outlined.Event, null, Modifier.size(20.dp))
                                                    Text("Add ${timetable.sessionWord}", style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized)
                                                }
                                            }
                                        }
                                    }
                                }
                                ExtendedFloatingActionButton(
                                    onClick = {
                                        fabShed++
                                        navHaptics.press()
                                        if (plusPluginInstalled) {
                                            fabMenuOpen = !fabMenuOpen
                                        } else {
                                            beginEdit()
                                            editingSessionId = null
                                            initialStart = null
                                            initialEnd = null
                                            showEditor = true
                                        }
                                    },
                                    expanded = fabExpanded && !fabMenuOpen,
                                    shape = if (fabMenuOpen) CircleShape else if (expressive) RoundedCornerShape(22.dp) else FloatingActionButtonDefaults.extendedFabShape,
                                    containerColor = if (fabMenuOpen) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.primary,
                                    contentColor = if (fabMenuOpen) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onPrimary,
                                    elevation = FloatingActionButtonDefaults.elevation(defaultElevation = 4.dp),
                                    modifier = Modifier.seasonalSnowCap(cornerInset = 16.dp, maxHeight = 5.dp, shedVersion = fabShed, seedBias = 11),
                                    icon = {
                                        Icon(
                                            Icons.Outlined.Add,
                                            if (fabMenuOpen) "Close menu" else "Add",
                                            modifier = Modifier.graphicsLayer { rotationZ = fabRotation },
                                        )
                                    },
                                    text = { Text("Add ${timetable.sessionWord}", style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized) },
                                )
                            }
                        }
                    },
                ) { padding ->
                    val showNavBar = destination.inBar && !childOverlayOpen && viewingFriendTimetableId == null && !showComparison
                    Box(Modifier.padding(padding).fillMaxSize()) {
                        Box(Modifier.fillMaxSize().expressiveBottomProgressiveBlur(enabled = showNavBar)) {
                        TempoRefreshBox(enabled = canRefresh, refreshing = refreshing, onRefresh = ::triggerRefresh) {
                            PredictiveRouteHost(
                                route = destination,
                                enabled = !childOverlayOpen && !showEditor && !showFree && !showBreak && !showTimetables && !showComparison && viewingFriendTimetableId == null && state.importPreview == null,
                                navigate = { destination = it },
                                parentOverride = if (destination == Destination.YOU) lastMainTab else null,
                            ) { shown ->
                            SeasonalSnowLayerScope(layerId = "tab:${shown.name}") {
                            when (shown) {
                                Destination.TIMETABLE -> TimetableHubScreen(
                                    timetable = timetable,
                                    now = now,
                                    selectedDate = LocalDate.parse(selectedDate),
                                    selectDate = { selectedDate = it.toString() },
                                    isWeekView = timetableIsWeek,
                                    setIsWeekView = { timetableIsWeek = it },
                                    people = people,
                                    groups = groups,
                                    editSession = editSession,
                                    editFree = editFree,
                                    editBreak = editPause,
                                    checkIn = { day, session, on ->
                                        val subject = timetable.subjects.firstOrNull { it.id == session.subjectId }?.name ?: timetable.sessionWord
                                        model.update(if (on) "Checked in to $subject" else "Removed check-in") { t ->
                                            val others = t.checkIns.filterNot { it.date == day.toString() && it.sessionId == session.id }
                                            t.copy(checkIns = if (on) others + CheckIn(day.toString(), session.id) else others)
                                        }
                                    },
                                    onTopChanged = { fabExpanded = it },
                                    openSubjects = { destination = Destination.LIBRARY },
                                    openAssignments = if (cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) {
                                        {
                                            if (isPlusEntitled) showAssignments = true
                                            else showPlusUpgradeFromHub = true
                                        }
                                    } else null,
                                )
                                Destination.MEETUPS -> {
                                    val socialContext = androidx.compose.ui.platform.LocalContext.current
                                    FriendsScreen(
                                        timetable = timetable,
                                        collection = state.collection,
                                        profileName = state.collection?.profileName ?: "",
                                        openTimetable = { id -> viewingFriendTimetableId = id },
                                        openProfile = { destination = Destination.YOU },
                                        onDeleteTimetable = { id -> model.delete(id); cc.xdan.tempo.share.ShareStore.unfollow(socialContext, id) },
                                        mode = SocialTabMode.MEETUPS,
                                        onOpenPeopleTab = { destination = Destination.FRIENDS },
                                        onOverlayOpenChanged = { childOverlayOpen = it },
                                        parentOverlayOpen = viewingFriendTimetableId != null || showComparison,
                                        openThreadIdRequest = pendingThreadId,
                                        onOpenedThreadRequest = { pendingThreadId = null },
                                        openDropPinRequest = pendingDropPin,
                                        onOpenedDropPinRequest = { pendingDropPin = false },
                                        previewAccount = showcaseSession?.account,
                                        previewSnapshot = showcaseSession?.socialSnapshot,
                                        previewShared = showcaseActive,
                                    )
                                }
                                Destination.FRIENDS -> {
                                    val socialContext = androidx.compose.ui.platform.LocalContext.current
                                    FriendsScreen(
                                        timetable = timetable,
                                        collection = state.collection,
                                        profileName = state.collection?.profileName ?: "",
                                        openTimetable = { id -> viewingFriendTimetableId = id },
                                        openProfile = { destination = Destination.YOU },
                                        onDeleteTimetable = { id -> model.delete(id); cc.xdan.tempo.share.ShareStore.unfollow(socialContext, id) },
                                        mode = SocialTabMode.FRIENDS,
                                        onOpenPeopleTab = { destination = Destination.FRIENDS },
                                        onOverlayOpenChanged = { childOverlayOpen = it },
                                        parentOverlayOpen = viewingFriendTimetableId != null || showComparison,
                                        openThreadIdRequest = pendingThreadId,
                                        onOpenedThreadRequest = { pendingThreadId = null },
                                        openDropPinRequest = pendingDropPin,
                                        onOpenedDropPinRequest = { pendingDropPin = false },
                                        previewAccount = showcaseSession?.account,
                                        previewSnapshot = showcaseSession?.socialSnapshot,
                                        previewShared = showcaseActive,
                                    )
                                }
                                Destination.LIBRARY -> LibraryScreen(timetable, readOnly) { label, change -> if (!readOnly) model.update(label, change) }
                                Destination.NOW -> HomeScreen(
                                    timetable = timetable,
                                    now = now,
                                    profileName = state.collection?.profileName ?: "",
                                    people = people,
                                    openSchedule = { day -> day?.let { selectedDate = it.toString() }; timetableIsWeek = false; destination = Destination.TIMETABLE },
                                    openWeek = { timetableIsWeek = true; destination = Destination.TIMETABLE },
                                    openProfile = { destination = Destination.YOU },
                                    openFriends = { destination = Destination.MEETUPS },
                                    edit = editSession,
                                    editFree = { time -> editFree(now.toLocalDate(), time) },
                                    editBreak = editPause,
                                    update = model::update,
                                    groups = groups,
                                    collection = state.collection,
                                    openTimetableSwitcher = { showTimetables = true },
                                    openDropPin = { _ -> pendingDropPin = true; destination = Destination.MEETUPS },
                                    openThread = { threadId -> pendingThreadId = threadId; destination = Destination.MEETUPS },
                                    openPeopleTab = { destination = Destination.FRIENDS },
                                    achievementsEnabled = state.collection?.achievements != false,
                                )
                                Destination.YOU -> ProfileScreen(
                                    timetable = timetable,
                                    profileName = state.collection?.profileName ?: "",
                                    setProfileName = model::setProfileName,
                                    collection = state.collection,
                                    setAppearance = model::setOwnAppearance,
                                    previewAppearance = previewAppearance,
                                    onPreviewAppearance = { previewAppearance = it },
                                ) { page ->
                                    pendingSettingsPage = page
                                    destination = Destination.SETTINGS
                                }
                                Destination.SETTINGS -> SettingsScreen(
                                    timetable, model::update, state.collection?.profileName ?: "", model::setProfileName,
                                    progress = state.collection?.progressMode ?: ProgressMode.CELEBRATIONS, setProgress = model::setProgress,
                                    achievements = state.collection?.achievements != false, setAchievements = model::setAchievements, openUpdate = { forceUpdatePrompt = true },
                                    openWhatsNew = { forceWhatsNew = true },
                                    appearance = state.collection?.ownAppearance ?: timetable.appearance, setAppearance = model::setOwnAppearance,
                                    previewAppearance = previewAppearance,
                                    onPreviewAppearance = { previewAppearance = it },
                                    editable = !readOnly,
                                    initialPage = pendingSettingsPage,
                                    onPageChange = { nextPage ->
                                        pendingSettingsPage = nextPage
                                        if (nextPage != SettingsPage.APPEARANCE) previewAppearance = null
                                    },
                                    openAssignments = if (!readOnly) ({ showAssignments = true }) else null,
                                    onImportIcs = files.importIcs,
                                    onExportIcs = files.exportIcs,
                                )
                            }
                            }
                            }
                        }
                        }
                        AnimatedVisibility(
                            visible = showNavBar,
                            modifier = Modifier.align(Alignment.BottomCenter),
                            enter = fadeIn(TempoMotion.effects()),
                            exit = fadeOut(tween(120)),
                        ) {
                            BottomChromeScrim()
                        }
                        AnimatedVisibility(
                            visible = showNavBar,
                            modifier = Modifier.align(Alignment.BottomCenter),
                            enter = slideInVertically(TempoMotion.fastSpatial()) { it } + fadeIn(TempoMotion.effects()),
                            exit = slideOutVertically(tween(160)) { it } + fadeOut(tween(120)),
                        ) {
                            FloatingNavBar(
                                destination = destination,
                                onSelect = { item -> if (destination != item) destination = item },
                            )
                        }
                        AnimatedVisibility(
                            visible = fabMenuOpen && destination == Destination.TIMETABLE && !timetableIsWeek && !readOnly,
                            enter = fadeIn(tween(150)),
                            exit = fadeOut(tween(120)),
                        ) {
                            Box(
                                Modifier
                                    .fillMaxSize()
                                    .background(Color.Black.copy(alpha = 0.28f))
                                    .clickable(
                                        interactionSource = remember { MutableInteractionSource() },
                                        indication = null,
                                        onClick = { fabMenuOpen = false },
                                    ),
                            )
                        }
                        val banner = seasonalBannerNotice
                        AnimatedVisibility(
                            visible = banner != null && !showcaseActive && (destination == Destination.NOW || destination == Destination.TIMETABLE),
                            modifier = Modifier.align(Alignment.TopCenter).padding(horizontal = 16.dp, vertical = 8.dp),
                            enter = slideInVertically(TempoMotion.fastSpatial()) { -it } + fadeIn(TempoMotion.effects()),
                            exit = slideOutVertically(tween(160)) { -it } + fadeOut(tween(120)),
                        ) {
                            banner?.let { notice ->
                                Surface(
                                    shape = RoundedCornerShape(22.dp),
                                    color = if (notice.isArrival) MaterialTheme.colorScheme.primaryContainer else PlusColors.goldContainer(cc.xdan.tempo.design.LocalIsDarkTheme.current),
                                    contentColor = if (notice.isArrival) MaterialTheme.colorScheme.onPrimaryContainer else PlusColors.onGoldContainer(cc.xdan.tempo.design.LocalIsDarkTheme.current),
                                    shadowElevation = 4.dp,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Icon(
                                            if (notice.isArrival) Icons.Outlined.AutoAwesome else Icons.Outlined.WbSunny,
                                            contentDescription = null,
                                            modifier = Modifier.size(18.dp),
                                        )
                                        Text(
                                            text = if (notice.isArrival) {
                                                "Happy ${notice.season.displayName()}! Seasonal theme is active."
                                            } else {
                                                "${notice.season.displayName()} has ended — get Tempo Plus to keep holiday themes year-round."
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            modifier = Modifier.weight(1f),
                                        )
                                        if (!notice.isArrival && !isPlusEntitled) {
                                            TextButton(
                                                onClick = {
                                                    SeasonalPrefs.dismissCalendarSeasonNotice(seasonalContext, notice)
                                                    seasonalBannerNotice = null
                                                    showPlusUpgradeFromHub = true
                                                },
                                                contentPadding = PaddingValues(horizontal = 8.dp, vertical = 2.dp),
                                            ) {
                                                Text("Get Plus", fontWeight = FontWeight.SemiBold)
                                            }
                                        }
                                        IconButton(
                                            onClick = {
                                                SeasonalPrefs.dismissCalendarSeasonNotice(seasonalContext, notice)
                                                seasonalBannerNotice = null
                                            },
                                            modifier = Modifier.size(32.dp),
                                        ) {
                                            Icon(Icons.Outlined.Close, contentDescription = "Dismiss", modifier = Modifier.size(16.dp))
                                        }
                                    }
                                }
                            }
                        }
                        AnimatedVisibility(
                            visible = previewAppearance != null && !isPlusEntitled,
                            modifier = Modifier
                                .align(Alignment.BottomCenter)
                                .navigationBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 10.dp)
                                .padding(bottom = if (showNavBar) 78.dp else 4.dp),
                            enter = slideInVertically(TempoMotion.fastSpatial()) { it } + fadeIn(TempoMotion.effects()),
                            exit = slideOutVertically(tween(160)) { it } + fadeOut(tween(120)),
                        ) {
                            PlusPreviewBar(
                                message = "Preview — Get Tempo Plus to keep",
                                onGetPlus = { showPlusUpgradeFromHub = true },
                                onClose = { previewAppearance = null },
                            )
                        }
                        feedbackHost(
                            Modifier
                                .align(Alignment.BottomCenter)
                                .navigationBarsPadding()
                                .padding(horizontal = 16.dp, vertical = 10.dp)
                                .padding(bottom = (if (showNavBar) 78.dp else 4.dp) + (if (previewAppearance != null && !isPlusEntitled) 58.dp else 0.dp)),
                        )
                    }
                }
                if (showEditor) SessionEditor(editorTable, editingSession, datedTarget?.dayOfWeek?.value ?: if (initialStart != null) slotDay else visibleDate.dayOfWeek.value,
                    initialTime = initialStart?.let { a -> initialEnd?.let { b -> TimeSpan(a, b) } },
                    onDismiss = { showEditor = false },
                    onSave = { session ->
                        model.update(sessionLabel(if (editingSession == null) "Added" else "Updated", session.subjectId, editorTable)) { table ->
                            table.editSessions(datedTarget) { sessions -> sessions.filterNot { s -> s.id == session.id } + session }
                                .let { if (datedTarget == null) it.ensureDayEnabled(session.day, session.time) else it }
                        }
                        showEditor = false
                    },
                    onDelete = { id -> model.update(sessionLabel("Deleted", editorTable.sessions.firstOrNull { s -> s.id == id }?.subjectId, editorTable)) { it.editSessions(datedTarget) { sessions -> sessions.filterNot { s -> s.id == id } } }; showEditor = false },
                    onAddSubject = { subject -> model.update("Added ${subject.name}") { it.copy(subjects = it.subjects + subject) } },
                    initialCycleWeek = ScheduleResolver.cycleWeek(timetable, visibleDate), dated = datedTarget != null,
                    onSplit = { split -> model.update(sessionLabel("Split", split.first().subjectId, editorTable)) { it.editSessions(datedTarget) { sessions -> sessions.filterNot { s -> s.id == split.first().id } + split } }; showEditor = false }, scopeControls = scopeControls)
                if (showFree) FreeSlotEditor(slotDay, TimeSpan(initialStart!!, initialEnd!!), { showFree = false },
                    { showFree = false; editingSessionId = null; showEditor = true }, { showFree = false; breakId = null; showBreak = true },
                    people = remember(timetable, people, freeDate, initialStart, initialEnd) {
                        val gap = TimeSpan(initialStart!!, initialEnd!!)
                        cc.xdan.tempo.schedule.sharedFrees(timetable, people, freeDate).filter { it.time.start < gap.end && gap.start < it.time.end }
                            .flatMap { free -> free.people.map { it to TimeSpan(maxOf(free.time.start, gap.start), minOf(free.time.end, gap.end)) } }
                    }, readOnly = readOnly)
                if (showBreak) BreakEditor(editorTable, editorTable.breaks.firstOrNull { it.id == breakId },
                    initialDay = datedTarget?.dayOfWeek?.value ?: if (initialStart != null) slotDay else null,
                    initialTime = initialStart?.let { a -> initialEnd?.let { b -> TimeSpan(a, b) } },
                    dismiss = { showBreak = false }, save = { pause -> model.update("${if (editorTable.breaks.any { b -> b.id == pause.id }) "Updated" else "Added"} ${pause.name.ifBlank { "break" }}") { it.editBreaks(datedTarget) { breaks -> breaks.filterNot { b -> b.id == pause.id } + pause } }; showBreak = false },
                    delete = { id -> model.update("Deleted ${editorTable.breaks.firstOrNull { b -> b.id == id }?.name?.ifBlank { null } ?: "break"}") { it.editBreaks(datedTarget) { breaks -> breaks.filterNot { b -> b.id == id } } }; showBreak = false },
                    initialCycleWeek = ScheduleResolver.cycleWeek(timetable, visibleDate), dated = datedTarget != null, scopeControls = scopeControls)
            }
            }
            PredictiveOverlayHost(
                targetState = if (showComparison) state.collection else null,
                onDismiss = { showComparison = false },
            ) { col ->
                ComparisonScreen(col, asDialog = false) { showComparison = false }
            }
            if (showSeasonalEndedNotice && !showcaseActive) {
                SeasonalTouchesEndedDialog(
                    onOpenSettings = {
                        SeasonalPrefs.dismissPostDecemberNotice(seasonalContext)
                        showSeasonalEndedNotice = false
                        destination = Destination.SETTINGS
                    },
                    onDismiss = {
                        SeasonalPrefs.dismissPostDecemberNotice(seasonalContext)
                        showSeasonalEndedNotice = false
                    },
                )
            }
            if (showAssignments && timetable != null) {
                AssignmentsSheet(
                    timetable = timetable,
                    onUpdate = { transform -> model.update("Updated assignments", transform) },
                    onDismiss = { showAssignments = false },
                )
            }
            if (showPlusUpgradeFromHub) {
                TempoPlusUpgradeSheet(
                    onDismiss = { showPlusUpgradeFromHub = false },
                    hubActions = PlusHubActions(
                        onOpenProfileTheme = if (cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) ({ showHubProfileTheme = true }) else null,
                        onOpenHolidayThemes = {
                            pendingSettingsPage = SettingsPage.APPEARANCE
                            destination = Destination.SETTINGS
                        },
                        onOpenAppIcons = if (isPlusEntitled && cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) ({ showHubAppIcon = true }) else null,
                        onOpenAssignments = if (isPlusEntitled) ({ showAssignments = true }) else null,
                        onOpenIcsSync = if (isPlusEntitled) ({ showTimetables = true }) else null,
                        onOpenPngExport = { showImageExport = true },
                        onOpenWelcomeTour = if (cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) ({ cc.xdan.tempo.plus.AccountStatusStore.openPlusOnboarding() }) else null,
                    ),
                )
            }
            if (showHubAppIcon && cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) {
                cc.xdan.tempo.plus.PlusRegistry.plugin.AppIconPickerSheet(onDismiss = { showHubAppIcon = false })
            }
            if (showHubProfileTheme && cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) {
                val profileSummary = timetable?.let { t ->
                    remember(t, TempoClock.revision) { cc.xdan.tempo.schedule.Progress.summary(t, TempoClock.localDate()) }
                }
                cc.xdan.tempo.plus.PlusRegistry.plugin.ProfileThemeSheet(
                    cc.xdan.tempo.plus.ProfileThemeSheetConfig(
                        appearance = if (isPlusEntitled) ownAppearance else effectiveAppearance,
                        onUpdateAppearance = { next ->
                            if (isPlusEntitled) model.setOwnAppearance(next)
                            else previewAppearance = next
                        },
                        onDismiss = {
                            if (!isPlusEntitled) previewAppearance = null
                            showHubProfileTheme = false
                        },
                        profileName = state.collection?.profileName ?: "",
                        handle = accountStatus.handle,
                        level = profileSummary?.level ?: 1,
                        xpLabel = profileSummary?.let { "${it.xpToday} XP today" } ?: "",
                        showBadge = accountStatus.plus.showBadge,
                        isPreview = !isPlusEntitled,
                        onGetPlus = { showPlusUpgradeFromHub = true },
                    ),
                )
            }
            if (showPlusOnboarding && cc.xdan.tempo.plus.PlusRegistry.plugin.isPluginInstalled) {
                val onboardingScope = rememberCoroutineScope()
                val onboardingSummary = timetable?.let { t ->
                    remember(t, TempoClock.revision) { cc.xdan.tempo.schedule.Progress.summary(t, TempoClock.localDate()) }
                }
                cc.xdan.tempo.plus.PlusRegistry.plugin.PlusOnboardingSheet(
                    cc.xdan.tempo.plus.PlusOnboardingSheetConfig(
                        appearance = if (isPlusEntitled) ownAppearance else effectiveAppearance,
                        onUpdateAppearance = { next ->
                            if (isPlusEntitled) model.setOwnAppearance(next)
                            else previewAppearance = next
                        },
                        onToggleBadge = { show ->
                            if (isPlusEntitled) {
                                onboardingScope.launch { cc.xdan.tempo.plus.AccountStatusStore.setShowPlusBadge(seasonalContext, show) }
                            }
                        },
                        showBadge = accountStatus.plus.showBadge,
                        onDismiss = {
                            if (!isPlusEntitled) previewAppearance = null
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                        },
                        profileName = state.collection?.profileName ?: "",
                        handle = accountStatus.handle,
                        level = onboardingSummary?.level ?: 1,
                        xpLabel = onboardingSummary?.let { "${it.xpToday} XP today" } ?: "",
                        onOpenAssignments = {
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                            if (isPlusEntitled) showAssignments = true else showPlusUpgradeFromHub = true
                        },
                        onOpenIcsSync = {
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                            if (isPlusEntitled) showTimetables = true else showPlusUpgradeFromHub = true
                        },
                        onOpenPngExport = {
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                            showImageExport = true
                        },
                        onOpenProfileTheme = {
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                            showHubProfileTheme = true
                        },
                        onOpenAppIcon = if (isPlusEntitled) ({
                            cc.xdan.tempo.plus.AccountStatusStore.dismissPlusOnboarding(seasonalContext)
                            showHubAppIcon = true
                        }) else null,
                    ),
                )
            }
            if (!showcaseActive || forceWhatsNew) {
                WhatsNewOnUpdate(
                    collection = state.collection,
                    forceOpen = forceWhatsNew,
                    onDismiss = { forceWhatsNew = false },
                    onOpenAccount = { destination = Destination.YOU },
                )
            }
            val progressSummary = timetable?.takeIf { it.onboarded && it.progress == ProgressMode.STREAKS }?.let { t ->
                remember(t, TempoClock.revision) { cc.xdan.tempo.schedule.Progress.summary(t, TempoClock.localDate()) } }
            val (achievementQueue, consumeAchievement) = rememberAchievementQueue(state.collection.takeIf { !showcaseActive && timetable?.onboarded == true },
                celebrate = !showcaseActive && state.collection?.achievements != false && state.collection?.progressMode != ProgressMode.OFF,
                level = progressSummary?.level, checkInXp = progressSummary?.let { it.xp - achievementXp }, scope = state.collection?.activeId)
            AchievementNotices(achievementQueue, consumeAchievement, Modifier.align(Alignment.TopCenter).statusBarsPadding().padding(top = 8.dp))
            val shareContext = androidx.compose.ui.platform.LocalContext.current
            state.sharePreview?.let { SharePreviewDialog(it, {
                model.acceptShare(true) { id, link -> cc.xdan.tempo.share.ShareStore.follow(shareContext, id, link); cc.xdan.tempo.share.ShareSync.ensureScheduled(shareContext) }
            }, { model.acceptShare(false) }, model::dismissSharePreview) }
            // Cloud saving: on open, and shortly after edits settle. Quiet when signed out or in showcase mode.
            LaunchedEffect(showcaseActive) {
                if (showcaseActive) return@LaunchedEffect
                // Start with an unlocked account: publish the identity key
                // (fire-and-forget, never when the vault is locked) alongside
                // the first cloud sync.
                cc.xdan.tempo.account.AccountStore.current(shareContext)
                    ?.takeIf { it.vaultKey != null }
                    ?.let { cc.xdan.tempo.account.Accounts.publishIdentity(it, shareContext) }
                runCatching { cc.xdan.tempo.account.CloudSync.sync(shareContext) }
            }
            val cloudSyncKey = state.collection?.let { it.copy(activeId = it.timetables.first().id) }
            LaunchedEffect(cloudSyncKey, showcaseActive) {
                if (showcaseActive || cloudSyncKey == null) return@LaunchedEffect
                delay(15_000); runCatching { cc.xdan.tempo.account.CloudSync.sync(shareContext) }
            }
            // Sync shared timetables: on open, and shortly after your edits settle.
            LaunchedEffect(showcaseActive) {
                if (showcaseActive) return@LaunchedEffect
                cc.xdan.tempo.share.ShareSync.ensureScheduled(shareContext); cc.xdan.tempo.share.ShareSync.soon(shareContext, 0)
            }
            LaunchedEffect(state.collection, showcaseActive) {
                if (!showcaseActive && state.collection != null && cc.xdan.tempo.share.ShareStore.allOwned(shareContext).isNotEmpty()) cc.xdan.tempo.share.ShareSync.soon(shareContext)
            }
            // Tell people once when someone stopped sharing and their copy was removed.
            LaunchedEffect(state.collection, showcaseActive) {
                if (showcaseActive) return@LaunchedEffect
                val prefs = shareContext.getSharedPreferences("shares", android.content.Context.MODE_PRIVATE)
                prefs.getString("removedNotice", null)?.let { names -> model.info("$names stopped sharing, so their timetable was removed"); prefs.edit().remove("removedNotice").apply() }
            }
            if (state.openingShare) Surface(Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(20.dp), shape = MaterialTheme.shapes.medium) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    LoadingIndicator(Modifier.size(32.dp)); Text("Opening shared timetable…")
                }
            }
            // The updater waits until setup is finished, and never shows over the What's new sheet's first launch.
            if ((!showcaseActive || forceUpdatePrompt) && timetable?.onboarded == true) UpdatePrompt(forceUpdatePrompt) { forceUpdatePrompt = false }
            if (showProgress && timetable != null) ProgressSheet(timetable, TempoClock.localDate(), { showProgress = false }) { freeze ->
                val today = TempoClock.localDate().toString()
                model.update(if (freeze) "Froze today's streak" else "Unfroze today") { t ->
                    t.copy(frozenDays = if (freeze) (t.frozenDays + today).distinct() else t.frozenDays - today)
                }
            }
            if (showImageExport && timetable != null) PngExportSheet(timetable, { showImageExport = false }, model::info)
            if (showTimetables) state.collection?.let {
                TimetableManager(
                    collection = it,
                    model = model,
                    files = files,
                    compare = { showComparison = true },
                    openFriends = { destination = Destination.FRIENDS },
                    openFriendTimetable = { id -> viewingFriendTimetableId = id },
                ) { showTimetables = false }
            }
            PredictiveOverlayHost(
                targetState = viewingFriendTimetableId?.let { id ->
                    state.collection?.timetables?.firstOrNull { it.id == id }
                },
                onDismiss = { viewingFriendTimetableId = null },
            ) { friendSaved ->
                var friendDate by rememberSaveable(friendSaved.id) { mutableStateOf(TempoClock.localDate().toString()) }
                val friendTimetable = remember(friendSaved, state.collection?.ownAppearance) {
                    friendSaved.timetable.copy(
                        progress = ProgressMode.OFF,
                        appearance = state.collection?.ownAppearance ?: friendSaved.timetable.appearance,
                    )
                }
                Scaffold(
                    topBar = {
                        TopAppBar(
                            title = {
                                Text(friendSaved.timetable.person?.ifBlank { null } ?: friendSaved.timetable.name)
                            },
                            navigationIcon = {
                                IconButton(onClick = { viewingFriendTimetableId = null }) {
                                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                                }
                            },
                        )
                    },
                ) { innerPadding ->
                    Box(Modifier.padding(innerPadding).fillMaxSize()) {
                        ScheduleScreen(
                            timetable = friendTimetable,
                            now = TempoClock.localDateTime(),
                            date = LocalDate.parse(friendDate),
                            selectDate = { friendDate = it.toString() },
                            edit = {},
                            editFree = { _, _ -> },
                            editBreak = {},
                        )
                    }
                }
            }
            if (state.fileBusy) Surface(Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(20.dp), shape = MaterialTheme.shapes.medium) {
                Row(Modifier.padding(16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    LoadingIndicator(Modifier.size(32.dp)); Text("Working with your timetable file…")
                }
            }
            // Outside the main Scaffold (onboarding, loading) feedback sits above the system bars.
            if (timetable?.onboarded != true) feedbackHost(Modifier.align(Alignment.BottomCenter).safeDrawingPadding().padding(16.dp))
            val errorHaptics = rememberTempoHaptics()
            LaunchedEffect(state.error) { if (state.error != null) errorHaptics.reject() }
            if (state.error != null && timetable != null) AlertDialog(onDismissRequest = model::dismissError,
                title = { Text("Something needs attention") }, text = { Text(state.error!!) },
                confirmButton = { TextButton(onClick = model::dismissError) { Text("Close") } })
            if (snowActive) SeasonalSnowOverlay()
            else if (seasonalTouchesPref) SeasonalAmbientOverlay(activeSeason)
            TempoLaunchOverlay(
                enabled = !showcaseActive,
                isPlus = isPlusEntitled,
                iconPalette = cc.xdan.tempo.plus.PlusRegistry.plugin.activeLauncherIconPalette(seasonalContext),
            )
            }
        }
        }
        }
    }
}

/** "Added Physics session", falling back to "session" when the subject is unknown. */
private fun sessionLabel(verb: String, subjectId: String?, table: Timetable): String =
    "$verb ${table.subjects.firstOrNull { it.id == subjectId }?.name?.let { "$it session" } ?: "session"}"

/** The single entry point to switching and managing timetables. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun TimetableChip(name: String, open: () -> Unit) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    val expressive = cc.xdan.tempo.design.LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    var shed by remember { mutableIntStateOf(0) }
    Surface(
        onClick = { shed++; open() },
        shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
        interactionSource = interaction,
        modifier = Modifier
            .pressScale(interaction)
            .seasonalSnowCap(cornerInset = 18.dp, maxHeight = 4.2.dp, shedVersion = shed, seedBias = 19)
            .semantics { contentDescription = "Timetable: $name. Switch or manage timetables" },
    ) {
        Row(
            Modifier.padding(start = 5.dp, end = 8.dp, top = 5.dp, bottom = 5.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Box(
                Modifier
                    .size(26.dp)
                    .clip(if (expressive) CachedExpressiveShapes.Cookie6Sided else CircleShape)
                    .background(MaterialTheme.colorScheme.primaryContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(Icons.Outlined.CalendarToday, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer)
            }
            Text(
                name,
                style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized,
                maxLines = 1,
                overflow = TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 200.dp),
            )
            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}

/** History and sharing, kept out of the way. Undo/Redo stay here after a snackbar has gone. */
@Composable
private fun AppOverflowMenu(undoLabel: String?, redoLabel: String?, canUndo: Boolean, canRedo: Boolean,
    undo: () -> Unit, redo: () -> Unit, openSubjects: () -> Unit, shareImage: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    val expressive = cc.xdan.tempo.design.LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Box(Modifier.padding(end = 6.dp)) {
        ExpressiveSurface(
            onClick = { open = true },
            shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
            modifier = Modifier.size(38.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(Icons.Outlined.MoreVert, stringResource(R.string.action_more_options), Modifier.size(20.dp))
            }
        }
        DropdownMenu(
            expanded = open,
            onDismissRequest = { open = false },
            shape = RoundedCornerShape(if (expressive) 24.dp else 16.dp),
            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
            shadowElevation = 6.dp,
        ) {
            DropdownMenuItem(text = { MenuLabel(stringResource(R.string.action_undo), undoLabel) }, enabled = canUndo, onClick = { open = false; undo() },
                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Undo, null) })
            DropdownMenuItem(text = { MenuLabel(stringResource(R.string.action_redo), redoLabel) }, enabled = canRedo, onClick = { open = false; redo() },
                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Redo, null) })
            HorizontalDivider(Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
            DropdownMenuItem(text = { Text(stringResource(R.string.library_subjects), style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized) }, onClick = { open = false; openSubjects() },
                leadingIcon = { Icon(Icons.Outlined.CollectionsBookmark, null) })
            DropdownMenuItem(text = { Text(stringResource(R.string.export_title), style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized) }, onClick = { open = false; shareImage() },
                leadingIcon = { Icon(Icons.Outlined.Image, null) })
        }
    }
}

@Composable
private fun MenuLabel(action: String, detail: String?) {
    Column {
        Text(action, style = cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized)
        if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 200.dp))
    }
}

/**
 * Floating pill navigation bar matching Aperture Companion: scrubbable, magnetically snapping
 * active indicator with squash-and-stretch + corner-radius morph and haptic feedback.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun FloatingNavBar(destination: Destination, onSelect: (Destination) -> Unit, modifier: Modifier = Modifier) {
    val tabs = remember { Destination.entries.filter { it.inBar } }
    val feel = cc.xdan.tempo.design.LocalExpressiveFeel.current
    val expressive = feel == ExpressiveFeel.EXPRESSIVE
    val haptics = LocalHapticFeedback.current
    val scope = rememberCoroutineScope()
    val touchSlop = LocalViewConfiguration.current.touchSlop
    val density = LocalDensity.current
    val isRtl = LocalLayoutDirection.current == LayoutDirection.Rtl

    var isScrubbing by remember { mutableStateOf(false) }
    var fingerLeanPx by remember { mutableFloatStateOf(0f) }

    val selectedIndex = tabs.indexOfFirst { item ->
        destination == item ||
            (item == Destination.TIMETABLE && destination == Destination.LIBRARY) ||
            (item == Destination.YOU && destination == Destination.SETTINGS)
    }.coerceAtLeast(0)
    val currentTabs by rememberUpdatedState(tabs)
    val currentSelectedIndex by rememberUpdatedState(selectedIndex)
    val currentDestination by rememberUpdatedState(destination)
    val currentOnSelect by rememberUpdatedState(onSelect)
    val currentIsRtl by rememberUpdatedState(isRtl)

    // Expressive squash-and-stretch + corner-radius morph pulse on every tab snap.
    val snapPulse = remember { Animatable(0f) }
    val firstSelection = remember { booleanArrayOf(true) }
    LaunchedEffect(selectedIndex) {
        if (firstSelection[0]) {
            firstSelection[0] = false
        } else {
            snapPulse.snapTo(1f)
            snapPulse.animateTo(
                targetValue = 0f,
                animationSpec = spring(dampingRatio = 0.65f, stiffness = 440f),
            )
        }
    }

    val pillColorState = animateColorAsState(
        targetValue = if (isScrubbing) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer,
        animationSpec = TempoMotion.effects(),
        label = "pillColor",
    )
    val baseScaleXState = animateFloatAsState(
        targetValue = if (isScrubbing) 1.03f else 1f,
        animationSpec = TempoMotion.fastSpatial(feel),
        label = "pillBaseScaleX",
    )
    val baseScaleYState = animateFloatAsState(
        targetValue = if (isScrubbing) 1.10f else 1f,
        animationSpec = TempoMotion.fastSpatial(feel),
        label = "pillBaseScaleY",
    )
    val pillElevationState = animateDpAsState(
        targetValue = if (isScrubbing) 8.dp else 0.dp,
        animationSpec = TempoMotion.fastSpatial(feel),
        label = "pillElevation",
    )
    val currentIsScrubbing = rememberUpdatedState(isScrubbing)

    Box(
        modifier
            .fillMaxWidth()
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = CircleShape,
            color = MaterialTheme.colorScheme.surfaceContainerHighest,
            shadowElevation = 8.dp,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.48f)),
            modifier = Modifier
                .widthIn(max = 520.dp)
                .fillMaxWidth()
                .seasonalSnowCap(cornerInset = 28.dp, maxHeight = 4.6.dp, shedVersion = selectedIndex, seedBias = 17, catchChance = 0.56f),
        ) {
            BoxWithConstraints(
                Modifier
                    .padding(horizontal = 6.dp, vertical = 6.dp)
                    .fillMaxWidth(),
            ) {
                val count = tabs.size.coerceAtLeast(1)
                val slotWidth = maxWidth / count
                val totalWidthPx = with(density) { maxWidth.toPx() }
                val slotWidthPx = totalWidthPx / count
                val currentTotalWidthPx by rememberUpdatedState(totalWidthPx)
                val currentSlotWidthPx by rememberUpdatedState(slotWidthPx)

                val maxOffPx = (totalWidthPx - slotWidthPx).coerceAtLeast(0f)
                val targetOffsetPx = (slotWidthPx * selectedIndex + if (isScrubbing) fingerLeanPx else 0f)
                    .coerceIn(0f, maxOffPx)
                val animatedOffsetPxState = animateFloatAsState(
                    targetValue = targetOffsetPx,
                    animationSpec = spring(dampingRatio = 0.78f, stiffness = 480f),
                    label = "pillOffsetPx",
                )

                fun toLogicalX(rawX: Float, tW: Float): Float =
                    if (currentIsRtl) (tW - rawX) else rawX

                fun computeLean(pointerX: Float, slotIdx: Int, sW: Float, tW: Float): Float {
                    val slotCenter = slotIdx * sW + sW / 2f
                    val rawPull = (pointerX - slotCenter) * 0.22f
                    val maxLean = (sW * 0.16f).coerceAtMost(tW * 0.08f)
                    val clamped = rawPull.coerceIn(-maxLean, maxLean)
                    return when {
                        slotIdx == 0 && clamped < 0f -> 0f
                        slotIdx >= currentTabs.lastIndex && clamped > 0f -> 0f
                        else -> clamped
                    }
                }

                // Opaque M3 Expressive pill: magnetically snaps to each tab with squash-and-stretch + corner morph.
                // State reads are deferred into offset/graphicsLayer/drawBehind so tab labels and icons do not recompose.
                Box(
                    modifier = Modifier
                        .offset { IntOffset(x = animatedOffsetPxState.value.roundToInt(), y = 0) }
                        .width(slotWidth)
                        .height(58.dp)
                        .graphicsLayer {
                            val pulse = snapPulse.value
                            val morph = (abs(pulse) + if (currentIsScrubbing.value) 0.4f else 0f).coerceIn(0f, 1f)
                            shape = RoundedCornerShape((29f - 9f * morph).dp)
                            clip = true
                            shadowElevation = pillElevationState.value.toPx()
                            scaleX = (baseScaleXState.value + 0.08f * pulse).coerceIn(0.92f, 1.14f)
                            scaleY = (baseScaleYState.value - 0.09f * pulse).coerceIn(0.88f, 1.16f)
                        }
                        .drawBehind {
                            drawRect(color = pillColorState.value)
                        },
                )

                Row(
                    Modifier
                        .fillMaxWidth()
                        .height(58.dp)
                        .pointerInput(count) {
                            awaitEachGesture {
                                val down = awaitFirstDown(requireUnconsumed = false)
                                val downX = down.position.x
                                var activeScrub = false

                                val holdJob = scope.launch {
                                    delay(150L)
                                    if (!activeScrub) {
                                        activeScrub = true
                                        isScrubbing = true
                                        val sW = currentSlotWidthPx
                                        val tW = currentTotalWidthPx
                                        fingerLeanPx = computeLean(toLogicalX(downX, tW), currentSelectedIndex, sW, tW)
                                        haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                    }
                                }

                                try {
                                    while (true) {
                                        val event = awaitPointerEvent()
                                        val change = event.changes.firstOrNull { it.id == down.id } ?: break
                                        val sW = currentSlotWidthPx
                                        val tW = currentTotalWidthPx
                                        if (!change.pressed) {
                                            holdJob.cancel()
                                            if (!activeScrub) {
                                                val tappedIdx = (toLogicalX(change.position.x, tW) / sW).toInt().coerceIn(0, currentTabs.lastIndex)
                                                val tappedTab = currentTabs[tappedIdx]
                                                if (tappedIdx != currentSelectedIndex || currentDestination != tappedTab) {
                                                    haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                    currentOnSelect(tappedTab)
                                                }
                                            }
                                            break
                                        }
                                        val dx = abs(change.position.x - downX)
                                        if (!activeScrub && dx > touchSlop) {
                                            holdJob.cancel()
                                            activeScrub = true
                                            isScrubbing = true
                                            haptics.performHapticFeedback(HapticFeedbackType.LongPress)
                                        }
                                        if (activeScrub) {
                                            change.consume()
                                            val logicalX = toLogicalX(change.position.x, tW)
                                            val idx = (logicalX / sW).toInt().coerceIn(0, currentTabs.lastIndex)
                                            fingerLeanPx = computeLean(logicalX, idx, sW, tW)
                                            val targetTab = currentTabs[idx]
                                            if (idx != currentSelectedIndex || currentDestination != targetTab) {
                                                haptics.performHapticFeedback(HapticFeedbackType.TextHandleMove)
                                                currentOnSelect(targetTab)
                                            }
                                        }
                                    }
                                } finally {
                                    holdJob.cancel()
                                    if (activeScrub) {
                                        isScrubbing = false
                                        fingerLeanPx = 0f
                                    }
                                }
                            }
                        },
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    tabs.forEachIndexed { index, item ->
                        val isSelected = index == selectedIndex
                        val activeContent = if (isScrubbing) {
                            MaterialTheme.colorScheme.onPrimary
                        } else {
                            MaterialTheme.colorScheme.onPrimaryContainer
                        }
                        val contentColor by animateColorAsState(
                            targetValue = if (isSelected) activeContent else MaterialTheme.colorScheme.onSurfaceVariant,
                            animationSpec = TempoMotion.effects(),
                            label = "navContent",
                        )
                        val iconScaleState = animateFloatAsState(
                            targetValue = when {
                                isSelected && isScrubbing -> 1.15f
                                isSelected -> 1.06f
                                else -> 1f
                            },
                            animationSpec = TempoMotion.fastSpatial(feel),
                            label = "navIconScale",
                        )
                        val bloomScaleState = animateFloatAsState(
                            targetValue = if (isSelected) 1f else 0.4f,
                            animationSpec = TempoMotion.fastSpatial(feel),
                            label = "navBloom",
                        )
                        val bloomShape = when (item) {
                            Destination.NOW -> CachedExpressiveShapes.Sunny
                            Destination.TIMETABLE -> CachedExpressiveShapes.Cookie7Sided
                            Destination.MEETUPS -> CachedExpressiveShapes.SoftBurst
                            Destination.FRIENDS -> CachedExpressiveShapes.Clover4Leaf
                            else -> CircleShape
                        }
                        val bloomColor = if (isScrubbing) {
                            MaterialTheme.colorScheme.onPrimary.copy(alpha = 0.22f)
                        } else {
                            MaterialTheme.colorScheme.primary.copy(alpha = 0.22f)
                        }
                        CompositionLocalProvider(LocalContentColor provides contentColor) {
                            Column(
                                horizontalAlignment = Alignment.CenterHorizontally,
                                verticalArrangement = Arrangement.Center,
                                modifier = Modifier
                                    .weight(1f)
                                    .height(58.dp)
                                    .padding(horizontal = 4.dp)
                                    .semantics(mergeDescendants = true) {
                                        selected = isSelected
                                        role = Role.Tab
                                        onClick {
                                            if (!isSelected || destination != item) currentOnSelect(item)
                                            true
                                        }
                                    },
                            ) {
                                Box(Modifier.size(30.dp), contentAlignment = Alignment.Center) {
                                    if (isSelected && expressive) {
                                        Box(
                                            Modifier
                                                .size(30.dp)
                                                .graphicsLayer {
                                                    val s = bloomScaleState.value
                                                    scaleX = s
                                                    scaleY = s
                                                    rotationZ = snapPulse.value * 24f
                                                }
                                                .clip(bloomShape)
                                                .background(bloomColor),
                                        )
                                    }
                                    Icon(
                                        imageVector = when (item) {
                                            Destination.NOW -> if (isSelected) Icons.Filled.Explore else Icons.Outlined.Explore
                                            Destination.TIMETABLE -> if (isSelected) Icons.Filled.CalendarToday else Icons.Outlined.CalendarToday
                                            Destination.MEETUPS -> if (isSelected) Icons.Filled.LocationOn else Icons.Outlined.LocationOn
                                            Destination.FRIENDS -> if (isSelected) Icons.Filled.Group else Icons.Outlined.Group
                                            Destination.YOU -> if (isSelected) Icons.Filled.Person else Icons.Outlined.Person
                                            else -> Icons.Outlined.Settings
                                        },
                                        contentDescription = null,
                                        modifier = Modifier
                                            .size(20.dp)
                                            .graphicsLayer {
                                                val s = iconScaleState.value
                                                scaleX = s
                                                scaleY = s
                                            },
                                    )
                                }
                                Text(
                                    stringResource(item.labelRes()),
                                    style = if (isSelected) cc.xdan.tempo.design.TempoEmphasizedType.labelEmphasized.copy(fontSize = androidx.compose.ui.unit.TextUnit(11f, androidx.compose.ui.unit.TextUnitType.Sp), lineHeight = androidx.compose.ui.unit.TextUnit(14f, androidx.compose.ui.unit.TextUnitType.Sp)) else MaterialTheme.typography.labelSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                        }
                    }
                }
            }
        }
    }
}

/**
 * Contained Material 3 Expressive pull-to-refresh wrapper. Disabled completely on screens where
 * nothing can update from the server (e.g. purely local timetables or offline-only pages).
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun TempoRefreshBox(
    enabled: Boolean,
    refreshing: Boolean,
    onRefresh: () -> Unit,
    content: @Composable () -> Unit,
) {
    if (!enabled) {
        Box(Modifier.fillMaxSize()) { content() }
        return
    }
    val pullState = rememberPullToRefreshState()
    PullToRefreshBox(
        isRefreshing = refreshing,
        onRefresh = onRefresh,
        state = pullState,
        modifier = Modifier.fillMaxSize(),
        indicator = {
            PullToRefreshDefaults.LoadingIndicator(
                state = pullState,
                isRefreshing = refreshing,
                modifier = Modifier.align(Alignment.TopCenter),
            )
        },
    ) {
        content()
    }
}
