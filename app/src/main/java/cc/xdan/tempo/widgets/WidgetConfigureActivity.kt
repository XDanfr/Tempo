package cc.xdan.tempo.widgets

import android.appwidget.AppWidgetManager
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.os.Bundle
import android.provider.Settings
import android.widget.FrameLayout
import android.widget.RemoteViews
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxWithConstraints
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ColumnScope
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.Colorize
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.SideEffect
import androidx.compose.runtime.collectAsState
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.platform.LocalConfiguration
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalView
import androidx.compose.ui.unit.dp
import androidx.compose.ui.viewinterop.AndroidView
import androidx.core.view.WindowCompat
import androidx.lifecycle.compose.LifecycleResumeEffect
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import cc.xdan.tempo.ui.PlusNameBadge
import cc.xdan.tempo.ui.TempoPlusUpgradeSheet
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.ownAppearance
import cc.xdan.tempo.model.progressMode
import cc.xdan.tempo.ui.Button
import cc.xdan.tempo.ui.EditorSheet
import cc.xdan.tempo.ui.ExpressiveConnectedGroup
import cc.xdan.tempo.ui.ExpressiveSurface
import cc.xdan.tempo.ui.FilledTonalButton
import cc.xdan.tempo.ui.IconButton
import cc.xdan.tempo.ui.Switch
import cc.xdan.tempo.ui.TextButton
import cc.xdan.tempo.ui.ThemeSelector
import cc.xdan.tempo.ui.label
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.isActive
import kotlinx.coroutines.withContext
import java.time.ZonedDateTime

private enum class PreviewSize(val label: String, val heightDp: Int) {
    COMPACT("Small", 84),
    SQUARE("Square", 210),
    WIDE("Wide", 184),
    EXPANDED("Tall", 336),
}

private enum class ThemeChoice(val label: String) {
    FOLLOW_APP("Follow app"),
    DYNAMIC("Dynamic"),
    CUSTOM("Custom"),
}

/** Minimal Material 3 Expressive configuration screen shared by all Tempo widget providers. */
class WidgetConfigureActivity : ComponentActivity() {

    @OptIn(ExperimentalMaterial3Api::class)
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        setResult(RESULT_CANCELED)
        val appWidgetId = intent.getIntExtra(
            AppWidgetManager.EXTRA_APPWIDGET_ID,
            AppWidgetManager.INVALID_APPWIDGET_ID,
        )
        if (appWidgetId == AppWidgetManager.INVALID_APPWIDGET_ID) {
            finish()
            return
        }
        enableEdgeToEdge()

        setContent {
            val context = LocalContext.current
            val repository = remember { TimetableRepository(applicationContext) }
            val persistedCollection by repository.collection.collectAsState(initial = null)
            val collection = cc.xdan.tempo.showcase.ShowcaseHooks.session?.collection ?: persistedCollection
            var config by remember { mutableStateOf(WidgetConfigStore.read(applicationContext, appWidgetId)) }
            var choosingCustomTheme by rememberSaveable { mutableStateOf(false) }
            var showWidgetHexPicker by rememberSaveable { mutableStateOf(false) }
            var showPlusSheet by rememberSaveable { mutableStateOf(false) }
            val plusEntitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
            val plugin = PlusRegistry.plugin

            val isFriendsWidget = remember(appWidgetId) {
                AppWidgetManager.getInstance(applicationContext)
                    .getAppWidgetInfo(appWidgetId)?.provider?.className == FriendsWidget::class.java.name
            }
            val selectedTimetable = collection?.let { col ->
                if (config.timetableId == null) {
                    col.active
                } else {
                    col.timetables.firstOrNull { it.id == config.timetableId }?.timetable
                }
            }
            val resolvedTimetableId = config.timetableId ?: collection?.activeId
            val appAppearance = selectedTimetable?.appearance ?: collection?.ownAppearance ?: Appearance()
            val valid = if (isFriendsWidget) {
                collection != null
            } else {
                collection != null && (config.timetableId == null || selectedTimetable != null)
            }

            val themeAppearance = if (config.preset == null) {
                appAppearance
            } else {
                Appearance(
                    preset = config.preset!!,
                    mode = config.mode,
                    dynamicColour = config.preset == ThemePreset.MATERIAL_YOU,
                )
            }

            fun saveAndFinish() {
                if (!valid) return
                WidgetConfigStore.save(applicationContext, appWidgetId, config)
                WidgetRefresh.refreshNow(applicationContext)
                WidgetRefresh.start(applicationContext)
                setResult(RESULT_OK, Intent().putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, appWidgetId))
                finish()
            }

            TempoTheme(themeAppearance) {
                val view = LocalView.current
                val lightBars = MaterialTheme.colorScheme.background.luminance() > .5f
                SideEffect {
                    WindowCompat.getInsetsController(window, view).apply {
                        isAppearanceLightStatusBars = lightBars
                        isAppearanceLightNavigationBars = lightBars
                    }
                }

                Scaffold(
                    topBar = {
                        TopAppBar(
                            title = { Text("Configure widget", style = TempoEmphasizedType.headlineEmphasized) },
                            navigationIcon = {
                                IconButton(onClick = { finish() }) {
                                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Cancel")
                                }
                            },
                        )
                    },
                    bottomBar = {
                        Surface(
                            color = MaterialTheme.colorScheme.surface.copy(alpha = 0.96f),
                            tonalElevation = 2.dp,
                        ) {
                            androidx.compose.material3.Button(
                                onClick = ::saveAndFinish,
                                enabled = valid,
                                shape = CircleShape,
                                modifier = Modifier
                                    .navigationBarsPadding()
                                    .fillMaxWidth()
                                    .padding(horizontal = 20.dp, vertical = 12.dp)
                                    .heightIn(min = 52.dp),
                            ) {
                                Text("Done", style = TempoEmphasizedType.labelEmphasized)
                            }
                        }
                    },
                ) { padding ->
                    Column(
                        modifier = Modifier
                            .fillMaxSize()
                            .padding(padding)
                            .verticalScroll(rememberScrollState())
                            .padding(horizontal = 20.dp, vertical = 12.dp),
                        verticalArrangement = Arrangement.spacedBy(20.dp),
                    ) {
                        if (isFriendsWidget) {
                            FriendsWidgetLivePreviewCard(
                                collection = collection,
                                config = config,
                                appearance = appAppearance,
                            )
                        } else {
                            WidgetLivePreviewCard(
                                timetable = selectedTimetable,
                                timetableId = resolvedTimetableId,
                                appWidgetId = appWidgetId,
                                config = config,
                                appearance = appAppearance,
                                streaksEnabled = collection?.progressMode == ProgressMode.STREAKS,
                            )

                            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Text("Timetable", style = TempoEmphasizedType.titleEmphasized)
                                val activeCollection = collection
                                if (activeCollection == null) {
                                    Text(
                                        "Loading timetables…",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                } else {
                                    val haptics = rememberTempoHaptics()
                                    LazyRow(
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                        contentPadding = PaddingValues(vertical = 2.dp),
                                    ) {
                                        item {
                                            TimetablePillChoice(
                                                label = "Follow active",
                                                selected = config.timetableId == null,
                                                onClick = { haptics.tick(); config = config.copy(timetableId = null) },
                                            )
                                        }
                                        items(activeCollection.timetables, key = { it.id }) { saved ->
                                            TimetablePillChoice(
                                                label = saved.timetable.name,
                                                selected = config.timetableId == saved.id,
                                                onClick = { haptics.tick(); config = config.copy(timetableId = saved.id) },
                                            )
                                        }
                                    }
                                    if (!valid) {
                                        Text(
                                            "The previously selected timetable was deleted. Choose another to continue.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.error,
                                        )
                                    }
                                }
                            }
                        }

                        ConfigGroupCard(title = "Appearance") {
                            val supportsDynamic = Build.VERSION.SDK_INT >= 31
                            val currentChoice = when {
                                config.preset == null -> ThemeChoice.FOLLOW_APP
                                config.preset == ThemePreset.MATERIAL_YOU && supportsDynamic -> ThemeChoice.DYNAMIC
                                else -> ThemeChoice.CUSTOM
                            }
                            val choices = remember(supportsDynamic) {
                                ThemeChoice.entries.filter { it != ThemeChoice.DYNAMIC || supportsDynamic }
                            }
                            ExpressiveConnectedGroup(
                                options = choices,
                                selectedOption = currentChoice,
                                onSelect = { choice ->
                                    when (choice) {
                                        ThemeChoice.FOLLOW_APP -> {
                                            config = config.copy(preset = null)
                                        }
                                        ThemeChoice.DYNAMIC -> {
                                            config = config.copy(
                                                preset = ThemePreset.MATERIAL_YOU,
                                                mode = ThemeMode.SYSTEM,
                                            )
                                        }
                                        ThemeChoice.CUSTOM -> {
                                            if (config.preset == null || config.preset == ThemePreset.MATERIAL_YOU) {
                                                val fallbackPreset = appAppearance.preset
                                                    .takeIf { it != ThemePreset.MATERIAL_YOU }
                                                    ?: ThemePreset.FOREST
                                                config = config.copy(
                                                    preset = fallbackPreset,
                                                    mode = appAppearance.mode,
                                                )
                                            }
                                            choosingCustomTheme = true
                                        }
                                    }
                                },
                                label = { it.label },
                                minHeight = 42.dp,
                            )
                            if (currentChoice == ThemeChoice.CUSTOM && config.preset != null) {
                                Row(
                                    modifier = Modifier.fillMaxWidth(),
                                    verticalAlignment = Alignment.CenterVertically,
                                ) {
                                    val modeText = config.mode.name.lowercase().replaceFirstChar { it.titlecase() }
                                    Text(
                                        "${config.preset!!.label()} · $modeText",
                                        style = MaterialTheme.typography.bodyMedium,
                                        modifier = Modifier.weight(1f),
                                    )
                                    TextButton(onClick = { choosingCustomTheme = true }) {
                                        Text("Change")
                                    }
                                }
                            }
                            if (!isFriendsWidget) {
                                ConfigToggleRow(
                                    title = "Subject colour accents",
                                    description = "Tint countdowns and agenda rows by subject",
                                    checked = config.useSubjectAccents,
                                    onCheckedChange = { config = config.copy(useSubjectAccents = it) },
                                )
                            }
                        }

                        ConfigGroupCard(title = "Display") {
                            if (isFriendsWidget) {
                                ConfigToggleRow(
                                    title = "Show free friends",
                                    description = "Highlight friends who are free now or share a free slot",
                                    checked = config.showFreePeriods,
                                    onCheckedChange = { config = config.copy(showFreePeriods = it) },
                                )
                                ConfigToggleRow(
                                    title = "Hide friends who are done",
                                    description = "Only show friends who still have classes or frees today",
                                    checked = config.pauseAfterLastLesson,
                                    onCheckedChange = { config = config.copy(pauseAfterLastLesson = it) },
                                )
                            } else {
                                ConfigToggleRow(
                                    title = "Show rooms",
                                    description = "Display room or location on the widget",
                                    checked = config.showLocation,
                                    onCheckedChange = { config = config.copy(showLocation = it) },
                                )
                                ConfigToggleRow(
                                    title = "Show free periods",
                                    description = "Treat free windows between lessons as active states",
                                    checked = config.showFreePeriods,
                                    onCheckedChange = { config = config.copy(showFreePeriods = it) },
                                )
                                ConfigToggleRow(
                                    title = "Rest when day ends",
                                    description = "Show Done for today instead of tomorrow's countdown",
                                    checked = config.pauseAfterLastLesson,
                                    onCheckedChange = { config = config.copy(pauseAfterLastLesson = it) },
                                )
                            }
                        }

                        if (plugin.isPluginInstalled) {
                            ConfigGroupCard(title = "Tempo Plus") {
                                if (isFriendsWidget) {
                                    ConfigToggleRow(
                                        title = "Only free friends",
                                        description = "Hide friends who are currently in a session",
                                        checked = plusEntitled && config.friendsOnlyFree,
                                        onCheckedChange = { checked ->
                                            if (plusEntitled) config = config.copy(friendsOnlyFree = checked)
                                            else showPlusSheet = true
                                        },
                                    )
                                }
                                Row(
                                    modifier = Modifier.fillMaxWidth().heightIn(min = 52.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    if (!plusEntitled) {
                                        PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 22.dp)
                                    }
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text("Custom HEX widget accent", style = MaterialTheme.typography.titleSmall)
                                        Text(
                                            when {
                                                plusEntitled && config.customSeedArgb != null -> "#%06X · Active".format(config.customSeedArgb!! and 0xFFFFFFL)
                                                plusEntitled -> "Override this widget with any exact HEX colour"
                                                else -> "Unlock custom widget colours & filters with Tempo Plus"
                                            },
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    if (plusEntitled && config.customSeedArgb != null) {
                                        IconButton(onClick = { config = config.copy(customSeedArgb = null) }) {
                                            Icon(Icons.Outlined.Close, "Clear custom HEX")
                                        }
                                    } else {
                                        FilledTonalButton(
                                            onClick = { if (plusEntitled) showWidgetHexPicker = true else showPlusSheet = true },
                                        ) {
                                            Icon(Icons.Outlined.Colorize, null, Modifier.padding(end = 4.dp))
                                            Text(if (plusEntitled) "Pick" else "Plus")
                                        }
                                    }
                                }
                            }
                        }

                        if (Build.VERSION.SDK_INT >= 31) {
                            var accurateTiming by remember {
                                mutableStateOf(WidgetAlarmScheduler.hasAccurateTiming(applicationContext))
                            }
                            LifecycleResumeEffect(Unit) {
                                accurateTiming = WidgetAlarmScheduler.hasAccurateTiming(applicationContext)
                                onPauseOrDispose { }
                            }
                            if (!accurateTiming) {
                                Row(
                                    modifier = Modifier
                                        .fillMaxWidth()
                                        .background(
                                            MaterialTheme.colorScheme.secondaryContainer,
                                            RoundedCornerShape(24.dp),
                                        )
                                        .padding(16.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                        Text(
                                            "Accurate countdown timing",
                                            style = MaterialTheme.typography.titleSmall,
                                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                                        )
                                        Text(
                                            "Allow Alarms & reminders so minute updates arrive on time.",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSecondaryContainer,
                                        )
                                    }
                                    FilledTonalButton(
                                        onClick = {
                                            startActivity(
                                                Intent(
                                                    Settings.ACTION_REQUEST_SCHEDULE_EXACT_ALARM,
                                                    Uri.parse("package:$packageName"),
                                                ),
                                            )
                                        },
                                    ) {
                                        Text("Allow")
                                    }
                                }
                            }
                        }

                        Spacer(Modifier.height(4.dp))
                    }
                }

                if (choosingCustomTheme) {
                    EditorSheet("Widget theme", dismiss = { choosingCustomTheme = false }) {
                        ThemeSelector(themeAppearance) { updated ->
                            config = config.copy(
                                preset = updated.selectedPreset,
                                mode = updated.mode,
                                customSeedArgb = null,
                            )
                        }
                    }
                }
                if (showWidgetHexPicker && plugin.isPluginInstalled) {
                    plugin.CustomHexPickerSheet(
                        initialArgb = config.customSeedArgb ?: 0xFF2E6F40L,
                        title = "Widget HEX colour",
                        onPick = { picked ->
                            config = config.copy(customSeedArgb = picked)
                            showWidgetHexPicker = false
                        },
                        onDismiss = { showWidgetHexPicker = false },
                    )
                }
                if (showPlusSheet) {
                    TempoPlusUpgradeSheet(onDismiss = { showPlusSheet = false })
                }
            }
        }
    }
}

@Composable
private fun WidgetLivePreviewCard(
    timetable: Timetable?,
    timetableId: String?,
    appWidgetId: Int,
    config: WidgetConfig,
    appearance: Appearance,
    streaksEnabled: Boolean,
) {
    var selectedSize by remember { mutableStateOf(PreviewSize.COMPACT) }
    val haptics = rememberTempoHaptics()
    val context = LocalContext.current
    val fontScale = LocalConfiguration.current.fontScale
    val (scheme, dark) = resolveColorScheme(context, config, appearance)

    val clockRevision = cc.xdan.tempo.model.TempoClock.revision
    var now by remember(timetable, config, clockRevision) { mutableStateOf(cc.xdan.tempo.model.TempoClock.zonedDateTime()) }
    LifecycleResumeEffect(timetable, config) {
        onPauseOrDispose { }
    }
    LaunchedEffect(timetable, config, cc.xdan.tempo.model.TempoClock.isFrozen, clockRevision) {
        if (cc.xdan.tempo.model.TempoClock.isFrozen) {
            now = cc.xdan.tempo.model.TempoClock.zonedDateTime()
            return@LaunchedEffect
        }
        while (isActive) {
            val current = cc.xdan.tempo.model.TempoClock.zonedDateTime()
            now = current
            val snap = buildWidgetSnapshot(
                timetable = timetable,
                config = config,
                now = current,
                appWidgetId = appWidgetId,
                timetableId = timetableId,
                streaksEnabled = streaksEnabled,
                showIcons = appearance.showIcons,
            )
            val waitMillis = snap.nextRefreshEpochMillis
                ?.minus(System.currentTimeMillis())
                ?.coerceIn(1_000L, 60_000L)
                ?: 60_000L
            delay(waitMillis)
        }
    }

    val snapshot = remember(timetable, timetableId, appWidgetId, config, now, streaksEnabled, appearance.showIcons) {
        buildWidgetSnapshot(
            timetable = timetable,
            config = config,
            now = now,
            appWidgetId = appWidgetId,
            timetableId = timetableId,
            streaksEnabled = streaksEnabled,
            showIcons = appearance.showIcons,
        )
    }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(30.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.28f)),
    ) {
    Column(
        modifier = Modifier
            .fillMaxWidth()
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        ExpressiveConnectedGroup(
            options = PreviewSize.entries,
            selectedOption = selectedSize,
            onSelect = { selectedSize = it },
            label = { it.label },
            minHeight = 40.dp,
        )

        BoxWithConstraints(
            modifier = Modifier
                .fillMaxWidth()
                .height(selectedSize.heightDp.dp),
            contentAlignment = Alignment.Center,
        ) {
            val previewWidth = if (selectedSize == PreviewSize.SQUARE) {
                minOf(maxWidth.value, 210f)
            } else {
                maxWidth.value
            }
            var remoteViews by remember { mutableStateOf<RemoteViews?>(null) }

            LaunchedEffect(snapshot, selectedSize, previewWidth, scheme, dark, config.useSubjectAccents, fontScale) {
                val rendered = withContext(Dispatchers.Default) {
                    val palette = resolveWidgetPalette(
                        scheme = scheme,
                        dark = dark,
                        accentArgb = snapshot.accent.subjectArgb,
                        useSubjectAccents = config.useSubjectAccents,
                        isTerminal = snapshot.isTerminal,
                    )
                    val renderModel = mapToRenderModel(
                        snapshot = snapshot,
                        sizeSpec = WidgetSizeSpec(
                            widthDp = previewWidth,
                            heightDp = selectedSize.heightDp.toFloat(),
                            fontScale = fontScale,
                        ),
                    )
                    renderWidgetRemoteViews(
                        context = context,
                        model = renderModel,
                        palette = palette,
                        scheme = scheme,
                        dark = dark,
                        useSubjectAccents = config.useSubjectAccents,
                        interactive = false,
                    )
                }
                remoteViews = rendered
            }

            AndroidView(
                modifier = Modifier
                    .width(previewWidth.dp)
                    .fillMaxHeight(),
                factory = { ctx -> FrameLayout(ctx) },
                update = { container ->
                    remoteViews?.let { views ->
                        container.removeAllViews()
                        container.addView(views.apply(container.context, container))
                    }
                },
            )
        }
        Text(
            text = "Preview sizes · Resize on home screen to adapt",
            style = MaterialTheme.typography.labelSmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
    }
}

@Composable
private fun FriendsWidgetLivePreviewCard(
    collection: cc.xdan.tempo.model.TimetableCollection?,
    config: WidgetConfig,
    appearance: Appearance,
) {
    var selectedSize by remember { mutableStateOf(PreviewSize.WIDE) }
    val context = LocalContext.current
    val fontScale = LocalConfiguration.current.fontScale
    val (scheme, dark) = resolveColorScheme(context, config, appearance)
    val clockRevision = cc.xdan.tempo.model.TempoClock.revision
    val now = remember(collection, config, clockRevision) { cc.xdan.tempo.model.TempoClock.zonedDateTime() }
    val snapshot = remember(collection, config, now) { buildFriendsWidgetSnapshot(collection, now, config) }

    Surface(
        modifier = Modifier.fillMaxWidth(),
        shape = RoundedCornerShape(30.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.28f)),
    ) {
        Column(
            modifier = Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            ExpressiveConnectedGroup(
                options = PreviewSize.entries,
                selectedOption = selectedSize,
                onSelect = { selectedSize = it },
                label = { it.label },
                minHeight = 40.dp,
            )
            BoxWithConstraints(
                modifier = Modifier.fillMaxWidth().height(selectedSize.heightDp.dp),
                contentAlignment = Alignment.Center,
            ) {
                val previewWidth = if (selectedSize == PreviewSize.SQUARE) minOf(maxWidth.value, 210f) else maxWidth.value
                var remoteViews by remember { mutableStateOf<RemoteViews?>(null) }
                LaunchedEffect(snapshot, selectedSize, previewWidth, scheme, dark, fontScale) {
                    remoteViews = withContext(Dispatchers.Default) {
                        renderFriendsWidgetRemoteViews(
                            context = context,
                            snapshot = snapshot,
                            sizeSpec = WidgetSizeSpec(previewWidth, selectedSize.heightDp.toFloat(), fontScale),
                            scheme = scheme,
                            dark = dark,
                        )
                    }
                }
                AndroidView(
                    modifier = Modifier.width(previewWidth.dp).fillMaxHeight(),
                    factory = { ctx -> FrameLayout(ctx) },
                    update = { container ->
                        remoteViews?.let { views ->
                            container.removeAllViews()
                            container.addView(views.apply(container.context, container))
                        }
                    },
                )
            }
            Text(
                text = "Preview sizes · Resize on home screen to adapt",
                style = MaterialTheme.typography.labelSmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun TimetablePillChoice(
    label: String,
    selected: Boolean,
    onClick: () -> Unit,
) {
    val corner by animateDpAsState(if (selected) 12.dp else 22.dp, TempoMotion.fastSpatial(), label = "wtCorner")
    val bg by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
        TempoMotion.effects(),
        label = "wtBg",
    )
    val fg by animateColorAsState(
        if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
        TempoMotion.effects(),
        label = "wtFg",
    )
    ExpressiveSurface(
        onClick = onClick,
        shape = RoundedCornerShape(corner),
        color = bg,
        contentColor = fg,
        modifier = Modifier.heightIn(min = 42.dp),
    ) {
        Box(Modifier.padding(horizontal = 16.dp, vertical = 10.dp), contentAlignment = Alignment.Center) {
            Text(label, style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
        }
    }
}

@Composable
private fun ConfigGroupCard(
    title: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Text(title, style = TempoEmphasizedType.titleEmphasized)
        Surface(
            modifier = Modifier.fillMaxWidth(),
            shape = RoundedCornerShape(28.dp),
            color = MaterialTheme.colorScheme.surfaceContainerLow,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.25f)),
        ) {
            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
                content = content,
            )
        }
    }
}

@Composable
private fun ConfigToggleRow(
    title: String,
    description: String,
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
) {
    Row(
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 52.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Column(
            modifier = Modifier
                .weight(1f)
                .padding(end = 12.dp),
            verticalArrangement = Arrangement.spacedBy(2.dp),
        ) {
            Text(title, style = MaterialTheme.typography.titleSmall)
            Text(
                description,
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        Switch(checked = checked, onCheckedChange = onCheckedChange)
    }
}
