package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.interaction.collectIsFocusedAsState
import androidx.compose.foundation.interaction.collectIsPressedAsState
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
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.graphics.luminance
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
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.model.*
import java.time.LocalDateTime
import java.time.LocalDate
import cc.xdan.tempo.schedule.*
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
    TempoTheme(state.collection?.ownAppearance ?: timetable?.appearance ?: Appearance()) {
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
        val seasonalTouches = rememberSeasonalTouchesEnabled() && !showcaseActive
        ProvideSeasonalSnow(enabled = seasonalTouches) {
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
                                    val snap = cc.xdan.tempo.account.SocialCache.refresh(achievementContext, signed, state.collection?.profileName)
                                    cc.xdan.tempo.account.ChatClient.refreshAll(achievementContext, signed, snap)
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
                                    if (timetable.progress == ProgressMode.STREAKS) {
                                        val summary = remember(timetable, now.toLocalDate()) { cc.xdan.tempo.schedule.Progress.summary(timetable, now.toLocalDate()) }
                                        StreakChip(summary) { showProgress = true }
                                    }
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
                    snackbarHost = { feedbackHost(Modifier.navigationBarsPadding().padding(bottom = 86.dp)) },
                    floatingActionButton = {
                        // Shrinks to an icon while scrolling so it never hides the timeline.
                        if (destination == Destination.TIMETABLE && !timetableIsWeek && !readOnly) {
                            var fabShed by remember { mutableIntStateOf(0) }
                            ExtendedFloatingActionButton(
                                onClick = { fabShed++; navHaptics.press(); beginEdit(); editingSessionId = null; initialStart = null; initialEnd = null; showEditor = true },
                                expanded = fabExpanded,
                                modifier = Modifier
                                    .navigationBarsPadding()
                                    .padding(bottom = 86.dp)
                                    .seasonalSnowCap(cornerInset = 16.dp, maxHeight = 5.dp, shedVersion = fabShed, seedBias = 11),
                                icon = { Icon(Icons.Outlined.Add, "Add ${timetable.sessionWord}") },
                                text = { Text("Add ${timetable.sessionWord}") },
                            )
                        }
                    },
                ) { padding ->
                    Box(Modifier.padding(padding).fillMaxSize()) {
                        TempoRefreshBox(enabled = canRefresh, refreshing = refreshing, onRefresh = ::triggerRefresh) {
                            PredictiveRouteHost(
                                route = destination,
                                enabled = !childOverlayOpen && !showEditor && !showFree && !showBreak && !showTimetables && !showComparison && viewingFriendTimetableId == null && state.importPreview == null,
                                navigate = { destination = it },
                                parentOverride = if (destination == Destination.YOU) lastMainTab else null,
                            ) { shown ->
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
                                    openTimetableSwitcher = { showTimetables = true },
                                    openDropPin = { _ -> pendingDropPin = true; destination = Destination.MEETUPS },
                                    openThread = { threadId -> pendingThreadId = threadId; destination = Destination.MEETUPS },
                                    openPeopleTab = { destination = Destination.FRIENDS },
                                    achievementsEnabled = state.collection?.achievements != false,
                                )
                                Destination.YOU -> ProfileScreen(timetable, state.collection?.profileName ?: "", model::setProfileName, state.collection) { page ->
                                    pendingSettingsPage = page
                                    destination = Destination.SETTINGS
                                }
                                Destination.SETTINGS -> SettingsScreen(
                                    timetable, model::update, state.collection?.profileName ?: "", model::setProfileName,
                                    progress = state.collection?.progressMode ?: ProgressMode.CELEBRATIONS, setProgress = model::setProgress,
                                    achievements = state.collection?.achievements != false, setAchievements = model::setAchievements, openUpdate = { forceUpdatePrompt = true },
                                    openWhatsNew = { forceWhatsNew = true },
                                    appearance = state.collection?.ownAppearance ?: timetable.appearance, setAppearance = model::setOwnAppearance, editable = !readOnly,
                                    initialPage = pendingSettingsPage,
                                    onPageChange = { pendingSettingsPage = it },
                                )
                            }
                            }
                        }
                        AnimatedVisibility(
                            visible = destination.inBar && !childOverlayOpen && viewingFriendTimetableId == null && !showComparison,
                            modifier = Modifier.align(Alignment.BottomCenter),
                            enter = slideInVertically(TempoMotion.fastSpatial()) { it } + fadeIn(TempoMotion.effects()),
                            exit = slideOutVertically(tween(160)) { it } + fadeOut(tween(120)),
                        ) {
                            FloatingNavBar(
                                destination = destination,
                                onSelect = { item -> if (destination != item) { navHaptics.tick(); destination = item } },
                            )
                        }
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
                    ?.let { cc.xdan.tempo.account.Accounts.publishIdentity(it) }
                runCatching { cc.xdan.tempo.account.CloudSync.sync(shareContext) }
            }
            LaunchedEffect(state.collection, showcaseActive) {
                if (showcaseActive || state.collection == null) return@LaunchedEffect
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
            SeasonalSnowOverlay()
            }
        }
        }
    }
}

/** "Added Physics session", falling back to "session" when the subject is unknown. */
private fun sessionLabel(verb: String, subjectId: String?, table: Timetable): String =
    "$verb ${table.subjects.firstOrNull { it.id == subjectId }?.name?.let { "$it session" } ?: "session"}"

/** The single entry point to switching and managing timetables. */
@Composable
internal fun TimetableChip(name: String, open: () -> Unit) {
    val interaction = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
    var shed by remember { mutableIntStateOf(0) }
    Surface(onClick = { shed++; open() }, shape = androidx.compose.foundation.shape.CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerHigh, interactionSource = interaction,
        modifier = Modifier.pressScale(interaction).seasonalSnowCap(cornerInset = 18.dp, maxHeight = 4.2.dp, shedVersion = shed, seedBias = 19).semantics { contentDescription = "Timetable: $name. Switch or manage timetables" }) {
        Row(Modifier.padding(start = 16.dp, end = 10.dp, top = 8.dp, bottom = 8.dp), verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(4.dp)) {
            Text(name, style = MaterialTheme.typography.titleMedium, maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis,
                modifier = Modifier.widthIn(max = 220.dp))
            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(20.dp))
        }
    }
}

/** History and sharing, kept out of the way. Undo/Redo stay here after a snackbar has gone. */
@Composable
private fun AppOverflowMenu(undoLabel: String?, redoLabel: String?, canUndo: Boolean, canRedo: Boolean,
    undo: () -> Unit, redo: () -> Unit, openSubjects: () -> Unit, shareImage: () -> Unit) {
    var open by remember { mutableStateOf(false) }
    Box {
        IconButton(onClick = { open = true }) { Icon(Icons.Outlined.MoreVert, stringResource(R.string.action_more_options)) }
        DropdownMenu(open, { open = false }, shape = MaterialTheme.shapes.medium) {
            DropdownMenuItem(text = { MenuLabel(stringResource(R.string.action_undo), undoLabel) }, enabled = canUndo, onClick = { open = false; undo() },
                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Undo, null) })
            DropdownMenuItem(text = { MenuLabel(stringResource(R.string.action_redo), redoLabel) }, enabled = canRedo, onClick = { open = false; redo() },
                leadingIcon = { Icon(Icons.AutoMirrored.Outlined.Redo, null) })
            HorizontalDivider()
            DropdownMenuItem(text = { Text(stringResource(R.string.library_subjects)) }, onClick = { open = false; openSubjects() },
                leadingIcon = { Icon(Icons.Outlined.CollectionsBookmark, null) })
            DropdownMenuItem(text = { Text(stringResource(R.string.export_title)) }, onClick = { open = false; shareImage() },
                leadingIcon = { Icon(Icons.Outlined.Image, null) })
        }
    }
}

@Composable
private fun MenuLabel(action: String, detail: String?) {
    Column {
        Text(action)
        if (detail != null) Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant,
            maxLines = 1, overflow = androidx.compose.ui.text.style.TextOverflow.Ellipsis, modifier = Modifier.widthIn(max = 200.dp))
    }
}

/**
 * Lifted, rounded Material 3 Expressive floating navigation bar with an expanding pill fill
 * and a tab-specific spring micro-interaction on selection/focus.
 */
@Composable
internal fun FloatingNavBar(destination: Destination, onSelect: (Destination) -> Unit, modifier: Modifier = Modifier) {
    val bg = MaterialTheme.colorScheme.background
    Box(
        modifier
            .fillMaxWidth()
            .background(Brush.verticalGradient(listOf(Color.Transparent, bg.copy(alpha = 0.85f), bg)))
            .navigationBarsPadding()
            .padding(horizontal = 16.dp, vertical = 10.dp),
        contentAlignment = Alignment.Center,
    ) {
        Surface(
            shape = RoundedCornerShape(32.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            shadowElevation = 6.dp,
            tonalElevation = 2.dp,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f)),
            modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth().seasonalSnowCap(cornerInset = 28.dp, maxHeight = 4.8.dp, seedBias = 23),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 8.dp, vertical = 6.dp),
                horizontalArrangement = Arrangement.spacedBy(4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Destination.entries.filter { it.inBar }.forEach { item ->
                    val isSelected = destination == item ||
                        (item == Destination.TIMETABLE && destination == Destination.LIBRARY) ||
                        (item == Destination.YOU && destination == Destination.SETTINGS)
                    FloatingNavItem(item, isSelected, Modifier.weight(1f)) { onSelect(item) }
                }
            }
        }
    }
}

@Composable
private fun FloatingNavItem(item: Destination, isSelected: Boolean, modifier: Modifier = Modifier, onClick: () -> Unit) {
    val interaction = remember { MutableInteractionSource() }
    val pressed by interaction.collectIsPressedAsState()
    val focused by interaction.collectIsFocusedAsState()

    val pillFill by animateFloatAsState(
        targetValue = when {
            isSelected -> 1f
            pressed || focused -> 0.55f
            else -> 0f
        },
        animationSpec = TempoMotion.fastSpatial(),
        label = "pillFill",
    )
    val pillAlpha by animateFloatAsState(
        targetValue = when {
            isSelected -> 1f
            pressed || focused -> 0.45f
            else -> 0f
        },
        animationSpec = TempoMotion.effects(),
        label = "pillAlpha",
    )
    val tint by animateColorAsState(
        targetValue = if (isSelected) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
        animationSpec = TempoMotion.effects(),
        label = "tint",
    )

    // Tab-specific spring micro-interaction when selected.
    val iconScaleX = remember { Animatable(1f) }
    val iconScaleY = remember { Animatable(1f) }
    val iconTilt = remember { Animatable(0f) }
    val iconHop = remember { Animatable(0f) }
    var wasSelected by remember { mutableStateOf(isSelected) }
    LaunchedEffect(isSelected) {
        kotlinx.coroutines.coroutineScope {
            if (isSelected && !wasSelected) {
                when (item) {
                    Destination.NOW -> {
                        launch { iconHop.animateTo(-7f, TempoMotion.fastSpatial()); iconHop.animateTo(0f, TempoMotion.spatial()) }
                        launch { iconScaleX.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleX.animateTo(1f, TempoMotion.spatial()) }
                        launch { iconScaleY.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleY.animateTo(1f, TempoMotion.spatial()) }
                    }
                    Destination.TIMETABLE -> {
                        iconTilt.animateTo(-14f, TempoMotion.fastSpatial())
                        iconTilt.animateTo(8f, TempoMotion.fastSpatial())
                        iconTilt.animateTo(0f, TempoMotion.spatial())
                    }
                    Destination.MEETUPS -> {
                        launch { iconScaleX.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleX.animateTo(1f, TempoMotion.spatial()) }
                        launch { iconScaleY.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleY.animateTo(1f, TempoMotion.spatial()) }
                        launch { iconHop.animateTo(-6f, TempoMotion.fastSpatial()); iconHop.animateTo(0f, TempoMotion.spatial()) }
                    }
                    Destination.FRIENDS -> {
                        launch { iconScaleX.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleX.animateTo(1f, TempoMotion.spatial()) }
                        launch { iconScaleY.animateTo(1.18f, TempoMotion.fastSpatial()); iconScaleY.animateTo(1f, TempoMotion.spatial()) }
                        iconTilt.animateTo(-10f, TempoMotion.fastSpatial())
                        iconTilt.animateTo(0f, TempoMotion.spatial())
                    }
                    Destination.YOU -> {
                        launch { iconScaleX.animateTo(1.20f, TempoMotion.fastSpatial()); iconScaleX.animateTo(1f, TempoMotion.spatial()) }
                        launch { iconScaleY.animateTo(1.20f, TempoMotion.fastSpatial()); iconScaleY.animateTo(1f, TempoMotion.spatial()) }
                    }
                    else -> Unit
                }
            } else if (!isSelected) {
                launch { iconHop.animateTo(0f, TempoMotion.fastSpatial()) }
                launch { iconScaleX.animateTo(1f, TempoMotion.fastSpatial()) }
                launch { iconScaleY.animateTo(1f, TempoMotion.fastSpatial()) }
                launch { iconTilt.animateTo(0f, TempoMotion.fastSpatial()) }
            }
        }
        wasSelected = isSelected
    }

    Column(
        modifier
            .clip(RoundedCornerShape(24.dp))
            .pressScale(interaction)
            .clickable(interactionSource = interaction, indication = ripple(), onClick = onClick)
            .semantics {
                selected = isSelected
                role = Role.Tab
            }
            .padding(vertical = 6.dp),
        horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(3.dp),
    ) {
        Box(Modifier.height(34.dp).width(62.dp), contentAlignment = Alignment.Center) {
            if (pillAlpha > 0.01f) {
                Box(
                    Modifier
                        .fillMaxHeight()
                        .fillMaxWidth(pillFill.coerceIn(0.3f, 1f))
                        .graphicsLayer {
                            alpha = pillAlpha
                            scaleY = 0.72f + 0.28f * pillFill
                        }
                        .clip(CircleShape)
                        .background(MaterialTheme.colorScheme.secondaryContainer),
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
                tint = tint,
                modifier = Modifier.graphicsLayer {
                    scaleX = iconScaleX.value
                    scaleY = iconScaleY.value
                    rotationZ = iconTilt.value
                    translationY = iconHop.value
                },
            )
        }
        Text(
            stringResource(item.labelRes()),
            style = MaterialTheme.typography.labelMedium,
            fontWeight = if (isSelected) FontWeight.Bold else FontWeight.Medium,
            color = tint,
            maxLines = 1,
        )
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
