package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.BuildConfig
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.i18n.LocaleStore
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.i18n.languageOptionLabel
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import kotlinx.coroutines.launch

enum class SettingsPage(val label: String) {
    APPEARANCE("Appearance"), CELEBRATIONS("Progress"), LANGUAGE("Language"), UPDATES("Updates"),
    SCHEDULE("Dates and weeks"), HOURS("Day hours"), PERIODS("Periods")
}

/**
 * Settings arranged into expressive segmented card groups with sculpted icon medallions.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SettingsScreen(
    timetable: Timetable,
    update: ((Timetable) -> Timetable) -> Unit,
    profileName: String = "",
    setProfileName: (String) -> Unit = {},
    openUpdate: () -> Unit = {},
    openWhatsNew: () -> Unit = {},
    progress: ProgressMode = ProgressMode.CELEBRATIONS,
    setProgress: (ProgressMode) -> Unit = {},
    achievements: Boolean = true,
    setAchievements: (Boolean) -> Unit = {},
    appearance: Appearance = timetable.appearance,
    setAppearance: (Appearance) -> Unit = { a -> update { it.copy(appearance = a) } },
    previewAppearance: Appearance? = null,
    onPreviewAppearance: ((Appearance?) -> Unit)? = null,
    editable: Boolean = true,
    initialPage: SettingsPage? = null,
    onPageChange: (SettingsPage?) -> Unit = {},
    openAssignments: (() -> Unit)? = null,
    onImportIcs: (() -> Unit)? = null,
    onExportIcs: (() -> Unit)? = null,
) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val scope = rememberCoroutineScope()
    val selectedLanguageTag = remember { LocaleStore.getSelectedTag(context) }
    val plugin = PlusRegistry.plugin
    val accountStatus by AccountStatusStore.status.collectAsStateWithLifecycle()
    val plusEntitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val qaMode = remember(plusEntitled, accountStatus) { plugin.qaOverrideMode(context) }
    var showPlusSheet by rememberSaveable { mutableStateOf(false) }
    var showAppIconSheet by rememberSaveable { mutableStateOf(false) }
    var editingDay by remember { mutableStateOf<DayHours?>(null) }
    var page by rememberSaveable { mutableStateOf<SettingsPage?>(initialPage?.takeUnless { it == SettingsPage.UPDATES && !BuildConfig.SIDELOAD_UPDATES_ENABLED }) }
    LaunchedEffect(page) {
        if (page == SettingsPage.UPDATES && !BuildConfig.SIDELOAD_UPDATES_ENABLED) {
            page = null
        } else {
            onPageChange(page)
        }
    }
    PredictiveSettingsHost(page?.name, { page = null }) { shownPage ->
        val currentPage = shownPage?.let(SettingsPage::valueOf)
        key(currentPage) {
            LazyColumn(
                Modifier.fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 12.dp),
                verticalArrangement = Arrangement.spacedBy(3.dp),
            ) {
                if (currentPage == null) {
                    item(key = "appHeader") {
                        SettingsHeader(stringResource(R.string.settings_section_app))
                    }
                    item(key = "tempoPlusCard") {
                        TempoPlusCard(
                            entitled = plusEntitled,
                            status = accountStatus,
                            pluginInstalled = plugin.isPluginInstalled,
                            qaMode = qaMode,
                            onOpenUpgrade = { showPlusSheet = true },
                            onOpenAppIcon = if (plusEntitled && plugin.isPluginInstalled) ({ showAppIconSheet = true }) else null,
                            onReplayWelcome = if (plusEntitled && plugin.isPluginInstalled) ({ AccountStatusStore.openPlusOnboarding() }) else null,
                            onToggleBadge = if (plusEntitled) ({ show ->
                                scope.launch { AccountStatusStore.setShowPlusBadge(context, show) }
                            }) else null,
                            modifier = Modifier.padding(bottom = 8.dp),
                        )
                        plugin.QaEntitlementControls(
                            onRefresh = { AccountStatusStore.recomputeEntitled(context) },
                            onPreviewOnboarding = { AccountStatusStore.openPlusOnboarding() },
                        )
                    }
                    item(key = "appRows") {
                        val rowCount = if (BuildConfig.SIDELOAD_UPDATES_ENABLED) 5 else 4
                        var rowIndex = 0
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            SettingsSegmentedRow(rowIndex++, rowCount, Icons.Outlined.Palette, stringResource(R.string.settings_appearance), stringResource(appearance.selectedPreset.labelRes())) { page = SettingsPage.APPEARANCE }
                            SettingsSegmentedRow(rowIndex++, rowCount, Icons.Outlined.Celebration, stringResource(R.string.settings_progress), stringResource(progress.labelRes())) { page = SettingsPage.CELEBRATIONS }
                            SettingsSegmentedRow(rowIndex++, rowCount, Icons.Outlined.Translate, stringResource(R.string.settings_language), languageOptionLabel(selectedLanguageTag)) { page = SettingsPage.LANGUAGE }
                            if (BuildConfig.SIDELOAD_UPDATES_ENABLED) {
                                SettingsSegmentedRow(rowIndex++, rowCount, Icons.Outlined.SystemUpdate, stringResource(R.string.settings_updates)) { page = SettingsPage.UPDATES }
                            }
                            SettingsSegmentedRow(rowIndex, rowCount, Icons.Outlined.NewReleases, stringResource(R.string.settings_whats_new), stringResource(R.string.settings_version_label, BuildConfig.VERSION_NAME)) { openWhatsNew() }
                        }
                    }
                    if (editable) {
                        item(key = "tableHeader") {
                            Spacer(Modifier.height(10.dp))
                            SettingsHeader(timetable.name)
                        }
                        item(key = "purpose") {
                            Surface(
                                shape = RoundedCornerShape(24.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                                modifier = Modifier.fillMaxWidth().padding(bottom = 8.dp),
                            ) {
                                Column(Modifier.padding(vertical = 12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Row(
                                        Modifier.padding(horizontal = 16.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                                    ) {
                                        ExpressiveShapeMedallion(
                                            shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) CachedExpressiveShapes.Cookie6Sided else CircleShape,
                                            containerColor = MaterialTheme.colorScheme.secondaryContainer,
                                            contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                            size = 38.dp,
                                        ) { Icon(Icons.Outlined.Category, null, Modifier.size(19.dp)) }
                                        Text(stringResource(R.string.settings_timetable_for), style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp)
                                    }
                                    FlowChoice(timetable.purpose) { purpose -> update { it.copy(purpose = purpose) } }
                                }
                            }
                        }
                        item(key = "tableRows") {
                            val hoursSummary = timetable.days.sortedBy { it.day }.let { days ->
                                if (days.isEmpty()) stringResource(R.string.action_off) else days.joinToString(" ") { context.getString(weekdayShortRes(it.day)) }
                            }
                            val showPlusTools = plugin.isPluginInstalled && (openAssignments != null || onImportIcs != null || onExportIcs != null)
                            val tableRowCount = 3 + (if (showPlusTools && openAssignments != null) 1 else 0) + (if (showPlusTools && onImportIcs != null) 1 else 0) + (if (showPlusTools && onExportIcs != null) 1 else 0)
                            var rIdx = 0
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                SettingsSegmentedRow(rIdx++, tableRowCount, Icons.Outlined.CalendarMonth, stringResource(R.string.settings_schedule), if (timetable.cycle.weeks > 1) stringResource(R.string.settings_cycle_weeks, timetable.cycle.weeks) else null) { page = SettingsPage.SCHEDULE }
                                SettingsSegmentedRow(rIdx++, tableRowCount, Icons.Outlined.Schedule, stringResource(R.string.settings_hours), hoursSummary) { page = SettingsPage.HOURS }
                                SettingsSegmentedRow(rIdx++, tableRowCount, Icons.Outlined.ViewAgenda, stringResource(R.string.settings_periods), if (timetable.periods.isEmpty()) stringResource(R.string.action_off) else pluralStringResource(R.plurals.count_periods, timetable.periods.size, timetable.periods.size)) { page = SettingsPage.PERIODS }
                                if (showPlusTools && openAssignments != null) {
                                    SettingsSegmentedRow(
                                        index = rIdx++,
                                        count = tableRowCount,
                                        icon = Icons.Outlined.Assignment,
                                        title = "Assignments",
                                        value = if (plusEntitled) "${timetable.assignments.count { !it.completed }} open" else "Tempo Plus",
                                        trailing = if (!plusEntitled) ({ PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 20.dp) }) else null,
                                    ) {
                                        if (plusEntitled) openAssignments() else showPlusSheet = true
                                    }
                                }
                                if (showPlusTools && onImportIcs != null) {
                                    SettingsSegmentedRow(
                                        index = rIdx++,
                                        count = tableRowCount,
                                        icon = Icons.Outlined.FileOpen,
                                        title = "Import .ics calendar",
                                        value = if (plusEntitled) "From Google, Apple or Outlook" else "Tempo Plus",
                                        trailing = if (!plusEntitled) ({ PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 20.dp) }) else null,
                                    ) {
                                        if (plusEntitled) onImportIcs() else showPlusSheet = true
                                    }
                                }
                                if (showPlusTools && onExportIcs != null) {
                                    SettingsSegmentedRow(
                                        index = rIdx,
                                        count = tableRowCount,
                                        icon = Icons.Outlined.FileDownload,
                                        title = "Export .ics calendar",
                                        value = if (plusEntitled) "Sync sessions & open assignments" else "Tempo Plus",
                                        trailing = if (!plusEntitled) ({ PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 20.dp) }) else null,
                                    ) {
                                        if (plusEntitled) onExportIcs() else showPlusSheet = true
                                    }
                                }
                            }
                        }
                    }
                    item(key = "about") {
                        Spacer(Modifier.height(14.dp))
                        Box(Modifier.padding(horizontal = 4.dp)) { AboutTempo() }
                        Spacer(Modifier.height(96.dp))
                    }
                }
                when (currentPage) {
                    SettingsPage.APPEARANCE -> item {
                        Box(Modifier.padding(horizontal = 4.dp, vertical = 8.dp)) {
                            AppearanceControls(
                                appearance = appearance,
                                change = setAppearance,
                                previewAppearance = previewAppearance,
                                onPreviewAppearance = onPreviewAppearance,
                            )
                        }
                        Spacer(Modifier.height(96.dp))
                    }
                    SettingsPage.CELEBRATIONS -> item {
                        val modes = ProgressMode.entries
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            modes.forEachIndexed { idx, mode ->
                                SettingsSegmentedRow(
                                    index = idx,
                                    count = modes.size,
                                    icon = when (mode) {
                                        ProgressMode.OFF -> Icons.Outlined.DoNotDisturbOn
                                        ProgressMode.CELEBRATIONS -> Icons.Outlined.Celebration
                                        ProgressMode.STREAKS -> Icons.Outlined.LocalFireDepartment
                                    },
                                    title = stringResource(mode.labelRes()),
                                    chevron = false,
                                    trailing = { RadioButton(progress == mode, null) },
                                ) { setProgress(mode) }
                            }
                        }
                        Spacer(Modifier.height(12.dp))
                        SettingsSegmentedRow(
                            index = 0,
                            count = 1,
                            icon = Icons.Outlined.EmojiEvents,
                            title = stringResource(R.string.settings_achievement_notices),
                            chevron = false,
                            enabled = progress != ProgressMode.OFF,
                            trailing = { Switch(achievements && progress != ProgressMode.OFF, null, enabled = progress != ProgressMode.OFF) },
                        ) { setAchievements(!achievements) }
                    }
                    SettingsPage.LANGUAGE -> item {
                        Text(
                            stringResource(R.string.language_description),
                            Modifier.padding(horizontal = 4.dp, vertical = 8.dp),
                            style = MaterialTheme.typography.bodyMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        val options = LocaleStore.supportedOptions
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            options.forEachIndexed { idx, option ->
                                val label = languageOptionLabel(option.tag)
                                SettingsSegmentedRow(
                                    index = idx,
                                    count = options.size,
                                    icon = if (option.tag.isEmpty()) Icons.Outlined.Language else Icons.Outlined.Translate,
                                    title = label,
                                    chevron = false,
                                    trailing = { RadioButton(selectedLanguageTag == option.tag, null) },
                                ) {
                                    if (selectedLanguageTag != option.tag) {
                                        LocaleStore.setSelectedTag(context, option.tag)
                                    }
                                }
                            }
                        }
                    }
                    SettingsPage.UPDATES -> if (BuildConfig.SIDELOAD_UPDATES_ENABLED) {
                        item { Box(Modifier.padding(horizontal = 4.dp, vertical = 8.dp)) { UpdateControls(openUpdate) } }
                    }
                    SettingsPage.SCHEDULE -> item { DatedScheduleSettings(timetable, update) }
                    SettingsPage.HOURS -> item {
                        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            (1..7).forEachIndexed { idx, day ->
                                val hours = timetable.days.firstOrNull { it.day == day }
                                SettingsSegmentedRow(
                                    index = idx,
                                    count = 7,
                                    icon = null,
                                    title = stringResource(weekdayNameRes(day)),
                                    value = hours?.let { "${minuteLabel(it.time.start)}–${minuteLabel(it.time.end)}" } ?: stringResource(R.string.action_off),
                                    chevron = false,
                                    trailing = {
                                        Row(Modifier.height(32.dp), verticalAlignment = Alignment.CenterVertically) {
                                            VerticalDivider(Modifier.padding(end = 14.dp))
                                            Switch(hours != null, { enabled ->
                                                update { t -> t.copy(days = t.days.filterNot { it.day == day } + if (enabled) listOf(DayHours(day, TimeSpan(540, 990))) else emptyList()) }
                                            })
                                        }
                                    },
                                ) { hours?.let { editingDay = it } }
                            }
                        }
                    }
                    SettingsPage.PERIODS -> item { Box(Modifier.padding(horizontal = 4.dp, vertical = 8.dp)) { PeriodSetup(timetable, update) } }
                    null -> Unit
                }
            }
        }
    }
    editingDay?.let { hours ->
        HoursEditor(hours, { editingDay = null }) { new -> update { t -> t.copy(days = t.days.filterNot { it.day == new.day } + new) }; editingDay = null }
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(
            onDismiss = { showPlusSheet = false },
            hubActions = PlusHubActions(
                onOpenHolidayThemes = { page = SettingsPage.APPEARANCE },
                onOpenAppIcons = if (plusEntitled && plugin.isPluginInstalled) ({ showAppIconSheet = true }) else null,
                onOpenAssignments = if (plusEntitled && openAssignments != null) openAssignments else null,
                onOpenIcsSync = if (plusEntitled && onImportIcs != null) onImportIcs else null,
                onOpenWelcomeTour = if (plugin.isPluginInstalled) ({ AccountStatusStore.openPlusOnboarding() }) else null,
            ),
        )
    }
    if (showAppIconSheet && plugin.isPluginInstalled) {
        plugin.AppIconPickerSheet(onDismiss = { showAppIconSheet = false })
    }
}

/** Small primary-coloured emphasized label above a group of rows. */
@Composable
fun SettingsHeader(text: String) {
    Text(
        text,
        Modifier.padding(start = 8.dp, end = 8.dp, top = 10.dp, bottom = 6.dp),
        style = TempoEmphasizedType.labelEmphasized,
        color = MaterialTheme.colorScheme.primary,
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun SettingsSegmentedRow(
    index: Int,
    count: Int,
    icon: ImageVector?,
    title: String,
    value: String? = null,
    enabled: Boolean = true,
    chevron: Boolean = true,
    trailing: (@Composable () -> Unit)? = null,
    onClick: () -> Unit,
) {
    val shapes = listOf(
        CachedExpressiveShapes.Cookie6Sided,
        CachedExpressiveShapes.Clover4Leaf,
        CachedExpressiveShapes.Sunny,
        CachedExpressiveShapes.Arch,
        CachedExpressiveShapes.SoftBurst,
    )
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    ExpressiveSegmentedRow(
        index = index,
        count = count,
        onClick = if (enabled) onClick else null,
        containerColor = MaterialTheme.colorScheme.surfaceContainerLow,
        modifier = Modifier.alpha(if (enabled) 1f else .5f),
    ) {
        if (icon != null) {
            ExpressiveShapeMedallion(
                shape = if (expressive) shapes[index % shapes.size] else CircleShape,
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                size = 40.dp,
            ) {
                Icon(icon, null, Modifier.size(20.dp))
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
            Text(title, style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp)
            if (value != null) {
                Text(value, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        if (trailing != null) trailing()
        else if (chevron) Icon(Icons.Outlined.ChevronRight, null, tint = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

/** One tappable settings row kept public for reuse across settings sub-screens. */
@Composable
fun SettingsRow(
    icon: ImageVector?,
    title: String,
    value: String? = null,
    enabled: Boolean = true,
    chevron: Boolean = true,
    trailing: (@Composable () -> Unit)? = null,
    onClick: () -> Unit,
) {
    var shed by remember { mutableIntStateOf(0) }
    ListItem(
        headlineContent = { Text(title) },
        supportingContent = value?.let { { Text(it) } },
        leadingContent = icon?.let { { Icon(it, null) } },
        trailingContent = trailing ?: if (chevron) ({ Icon(Icons.Outlined.ChevronRight, null) }) else null,
        colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent),
        modifier = Modifier
            .alpha(if (enabled) 1f else .5f)
            .seasonalSnowCap(cornerInset = 18.dp, maxHeight = 4.6.dp, shedVersion = shed, seedBias = title.hashCode(), catchChance = 0.45f)
            .hapticClickable(enabled, Role.Button) { shed++; onClick() }
            .padding(horizontal = 4.dp),
    )
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FlowChoice(selected: TimetablePurpose?, choose: (TimetablePurpose) -> Unit) {
    FlowRow(Modifier.padding(start = 16.dp, end = 16.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
        TimetablePurpose.entries.forEach { purpose ->
            FilterChip(selected == purpose, { choose(purpose) }, label = { Text(stringResource(purpose.labelRes())) })
        }
    }
}

@Composable
private fun HoursEditor(hours: DayHours, dismiss: () -> Unit, save: (DayHours) -> Unit) {
    var start by rememberSaveable { mutableStateOf(minuteLabel(hours.time.start)) }
    var end by rememberSaveable { mutableStateOf(minuteLabel(hours.time.end)) }
    val time = validSpan(start, end)
    EditorSheet(stringResource(R.string.settings_day_hours_title, stringResource(weekdayNameRes(hours.day))), dismiss, confirm = { time?.let { save(hours.copy(time = it)) } }, enabled = time != null, compact = true) {
        TimeFields(start, end, { start = it }, { end = it })
    }
}
