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
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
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
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.SegmentedButton
import androidx.compose.material3.SegmentedButtonDefaults
import androidx.compose.material3.SingleChoiceSegmentedButtonRow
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
import cc.xdan.tempo.data.TimetableRepository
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
import cc.xdan.tempo.ui.FilledTonalButton
import cc.xdan.tempo.ui.FilterChip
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
    COMPACT("Compact", 84),
    SQUARE("Square", 210),
    WIDE("Wide", 184),
    EXPANDED("Expanded", 336),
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

            val selectedTimetable = collection?.let { col ->
                if (config.timetableId == null) {
                    col.active
                } else {
                    col.timetables.firstOrNull { it.id == config.timetableId }?.timetable
                }
            }
            val resolvedTimetableId = config.timetableId ?: collection?.activeId
            val appAppearance = selectedTimetable?.appearance ?: collection?.ownAppearance ?: Appearance()
            val valid = collection != null && (config.timetableId == null || selectedTimetable != null)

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
                            title = { Text("Configure widget") },
                            navigationIcon = {
                                IconButton(onClick = { finish() }) {
                                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Cancel")
                                }
                            },
                        )
                    },
                    bottomBar = {
                        Surface(tonalElevation = 3.dp) {
                            Button(
                                onClick = ::saveAndFinish,
                                enabled = valid,
                                modifier = Modifier
                                    .navigationBarsPadding()
                                    .fillMaxWidth()
                                    .padding(horizontal = 20.dp, vertical = 12.dp)
                                    .heightIn(min = 52.dp),
                            ) {
                                Text("Done")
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
                        WidgetLivePreviewCard(
                            timetable = selectedTimetable,
                            timetableId = resolvedTimetableId,
                            appWidgetId = appWidgetId,
                            config = config,
                            appearance = appAppearance,
                            streaksEnabled = collection?.progressMode == ProgressMode.STREAKS,
                        )

                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text("Timetable", style = MaterialTheme.typography.titleMedium)
                            val activeCollection = collection
                            if (activeCollection == null) {
                                Text(
                                    "Loading timetables…",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                LazyRow(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    contentPadding = PaddingValues(vertical = 2.dp),
                                ) {
                                    item {
                                        FilterChip(
                                            selected = config.timetableId == null,
                                            onClick = { config = config.copy(timetableId = null) },
                                            label = { Text("Follow active") },
                                        )
                                    }
                                    items(activeCollection.timetables, key = { it.id }) { saved ->
                                        FilterChip(
                                            selected = config.timetableId == saved.id,
                                            onClick = { config = config.copy(timetableId = saved.id) },
                                            label = { Text(saved.timetable.name) },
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

                        ConfigGroupCard(title = "Appearance") {
                            val haptics = rememberTempoHaptics()
                            val supportsDynamic = Build.VERSION.SDK_INT >= 31
                            val currentChoice = when {
                                config.preset == null -> ThemeChoice.FOLLOW_APP
                                config.preset == ThemePreset.MATERIAL_YOU && supportsDynamic -> ThemeChoice.DYNAMIC
                                else -> ThemeChoice.CUSTOM
                            }
                            SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
                                ThemeChoice.entries.forEachIndexed { index, choice ->
                                    val enabled = choice != ThemeChoice.DYNAMIC || supportsDynamic
                                    SegmentedButton(
                                        selected = currentChoice == choice,
                                        onClick = {
                                            haptics.tick()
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
                                        shape = SegmentedButtonDefaults.itemShape(index, ThemeChoice.entries.size),
                                        enabled = enabled,
                                        icon = {},
                                    ) {
                                        Text(choice.label, style = MaterialTheme.typography.labelMedium, maxLines = 1, softWrap = false)
                                    }
                                }
                            }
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
                            ConfigToggleRow(
                                title = "Subject colour accents",
                                description = "Tint countdowns and agenda rows by subject",
                                checked = config.useSubjectAccents,
                                onCheckedChange = { config = config.copy(useSubjectAccents = it) },
                            )
                        }

                        ConfigGroupCard(title = "Display") {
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
                            )
                        }
                    }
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

    Column(
        modifier = Modifier
            .fillMaxWidth()
            .background(MaterialTheme.colorScheme.surfaceContainerLow, RoundedCornerShape(28.dp))
            .padding(16.dp),
        verticalArrangement = Arrangement.spacedBy(14.dp),
    ) {
        SingleChoiceSegmentedButtonRow(Modifier.fillMaxWidth()) {
            PreviewSize.entries.forEachIndexed { index, size ->
                SegmentedButton(
                    selected = selectedSize == size,
                    onClick = {
                        haptics.tick()
                        selectedSize = size
                    },
                    shape = SegmentedButtonDefaults.itemShape(index, PreviewSize.entries.size),
                    contentPadding = PaddingValues(horizontal = 4.dp),
                    icon = {},
                ) {
                    Text(size.label, style = MaterialTheme.typography.labelSmall, maxLines = 1, softWrap = false)
                }
            }
        }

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

@Composable
private fun ConfigGroupCard(
    title: String,
    content: @Composable ColumnScope.() -> Unit,
) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(title, style = MaterialTheme.typography.titleMedium)
        Column(
            modifier = Modifier
                .fillMaxWidth()
                .background(MaterialTheme.colorScheme.surfaceContainer, RoundedCornerShape(28.dp))
                .padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
            content = content,
        )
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
