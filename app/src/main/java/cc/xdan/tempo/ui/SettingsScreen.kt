package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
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
import cc.xdan.tempo.BuildConfig
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.LocaleStore
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.i18n.languageOptionLabel
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*

enum class SettingsPage(val label: String) {
    APPEARANCE("Appearance"), CELEBRATIONS("Progress"), LANGUAGE("Language"), UPDATES("Updates"),
    SCHEDULE("Dates and weeks"), HOURS("Day hours"), PERIODS("Periods")
}

/**
 * Settings as a list of pages: app-wide settings first, then the open timetable's own. Timetables
 * that follow someone else's link have no timetable section, since they can't be edited.
 */
@Composable
fun SettingsScreen(timetable: Timetable, update: ((Timetable) -> Timetable) -> Unit, profileName: String = "", setProfileName: (String) -> Unit = {}, openUpdate: () -> Unit = {}, openWhatsNew: () -> Unit = {},
    progress: ProgressMode = ProgressMode.CELEBRATIONS, setProgress: (ProgressMode) -> Unit = {}, achievements: Boolean = true, setAchievements: (Boolean) -> Unit = {},
    appearance: Appearance = timetable.appearance, setAppearance: (Appearance) -> Unit = { a -> update { it.copy(appearance = a) } }, editable: Boolean = true,
    initialPage: SettingsPage? = null,
    onPageChange: (SettingsPage?) -> Unit = {}) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val selectedLanguageTag = remember { LocaleStore.getSelectedTag(context) }
    var editingDay by remember { mutableStateOf<DayHours?>(null) }
    var page by rememberSaveable { mutableStateOf<SettingsPage?>(initialPage) }
    LaunchedEffect(page) { onPageChange(page) }
    PredictiveSettingsHost(page?.name, { page = null }) { shownPage ->
    val currentPage = shownPage?.let(SettingsPage::valueOf)
    key(currentPage) {
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(vertical = 12.dp)) {
        if (currentPage == null) {
            item {
                SettingsHeader(stringResource(R.string.settings_section_app))
                SettingsRow(Icons.Outlined.Palette, stringResource(R.string.settings_appearance), stringResource(appearance.selectedPreset.labelRes())) { page = SettingsPage.APPEARANCE }
                SettingsRow(Icons.Outlined.Celebration, stringResource(R.string.settings_progress), stringResource(progress.labelRes())) { page = SettingsPage.CELEBRATIONS }
                SettingsRow(Icons.Outlined.Translate, stringResource(R.string.settings_language), languageOptionLabel(selectedLanguageTag)) { page = SettingsPage.LANGUAGE }
                SettingsRow(Icons.Outlined.SystemUpdate, stringResource(R.string.settings_updates)) { page = SettingsPage.UPDATES }
                SettingsRow(Icons.Outlined.NewReleases, stringResource(R.string.settings_whats_new), stringResource(R.string.settings_version_label, BuildConfig.VERSION_NAME), onClick = openWhatsNew)
            }
            if (editable) item {
                HorizontalDivider(Modifier.padding(vertical = 8.dp))
                SettingsHeader(timetable.name)
                ListItem(headlineContent = { Text(stringResource(R.string.settings_timetable_for)) }, leadingContent = { Icon(Icons.Outlined.Category, null) },
                    colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent), modifier = Modifier.padding(horizontal = 4.dp))
                FlowChoice(timetable.purpose) { purpose -> update { it.copy(purpose = purpose) } }
                SettingsRow(Icons.Outlined.CalendarMonth, stringResource(R.string.settings_schedule), if (timetable.cycle.weeks > 1) stringResource(R.string.settings_cycle_weeks, timetable.cycle.weeks) else null) { page = SettingsPage.SCHEDULE }
                val hoursSummary = timetable.days.sortedBy { it.day }.let { days ->
                    if (days.isEmpty()) stringResource(R.string.action_off) else days.joinToString(" ") { context.getString(weekdayShortRes(it.day)) }
                }
                SettingsRow(Icons.Outlined.Schedule, stringResource(R.string.settings_hours), hoursSummary) { page = SettingsPage.HOURS }
                SettingsRow(Icons.Outlined.ViewAgenda, stringResource(R.string.settings_periods), if (timetable.periods.isEmpty()) stringResource(R.string.action_off) else pluralStringResource(R.plurals.count_periods, timetable.periods.size, timetable.periods.size)) { page = SettingsPage.PERIODS }
            }
            item { HorizontalDivider(Modifier.padding(vertical = 8.dp)); Box(Modifier.padding(horizontal = 20.dp)) { AboutTempo() } }
        }
        val padded = Modifier.padding(horizontal = 20.dp, vertical = 8.dp)
        when (currentPage) {
            SettingsPage.APPEARANCE -> item { Box(padded) { AppearanceControls(appearance, setAppearance) } }
            SettingsPage.CELEBRATIONS -> item {
                ProgressMode.entries.forEach { mode ->
                    SettingsRow(when (mode) { ProgressMode.OFF -> Icons.Outlined.DoNotDisturbOn; ProgressMode.CELEBRATIONS -> Icons.Outlined.Celebration; ProgressMode.STREAKS -> Icons.Outlined.LocalFireDepartment },
                        stringResource(mode.labelRes()), chevron = false, trailing = { RadioButton(progress == mode, null) }) { setProgress(mode) }
                }
                HorizontalDivider(Modifier.padding(vertical = 8.dp))
                SettingsRow(Icons.Outlined.EmojiEvents, stringResource(R.string.settings_achievement_notices), chevron = false, enabled = progress != ProgressMode.OFF,
                    trailing = { Switch(achievements && progress != ProgressMode.OFF, null, enabled = progress != ProgressMode.OFF) }) { setAchievements(!achievements) }
            }
            SettingsPage.LANGUAGE -> item {
                Text(
                    stringResource(R.string.language_description),
                    Modifier.padding(horizontal = 20.dp, vertical = 8.dp),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
                LocaleStore.supportedOptions.forEach { option ->
                    val label = languageOptionLabel(option.tag)
                    SettingsRow(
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
            SettingsPage.UPDATES -> item { Box(padded) { UpdateControls(openUpdate) } }
            SettingsPage.SCHEDULE -> item { DatedScheduleSettings(timetable, update) }
            SettingsPage.HOURS -> item {
                (1..7).forEach { day ->
                    val hours = timetable.days.firstOrNull { it.day == day }
                    SettingsRow(null, stringResource(weekdayNameRes(day)), hours?.let { "${minuteLabel(it.time.start)}–${minuteLabel(it.time.end)}" } ?: stringResource(R.string.action_off), chevron = false,
                        trailing = { Row(Modifier.height(32.dp), verticalAlignment = Alignment.CenterVertically) {
                            // The divider separates the tappable hours from the on/off switch.
                            VerticalDivider(Modifier.padding(end = 16.dp))
                            Switch(hours != null, { enabled ->
                            update { t -> t.copy(days = t.days.filterNot { it.day == day } + if (enabled) listOf(DayHours(day, TimeSpan(540, 990))) else emptyList()) }
                        }) } }) { hours?.let { editingDay = it } }
                }
            }
            SettingsPage.PERIODS -> item { Box(padded) { PeriodSetup(timetable, update) } }
            null -> Unit
        }
    }
    }
    }
    editingDay?.let { hours ->
        HoursEditor(hours, { editingDay = null }) { new -> update { t -> t.copy(days = t.days.filterNot { it.day == new.day } + new) }; editingDay = null }
    }
}

/** Small primary-coloured label above a group of rows. */
@Composable
fun SettingsHeader(text: String) {
    Text(text, Modifier.padding(start = 20.dp, end = 20.dp, top = 12.dp, bottom = 4.dp), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
}

/** One tappable settings row: icon, title, current value, and a chevron or a control. */
@Composable
fun SettingsRow(icon: ImageVector?, title: String, value: String? = null, enabled: Boolean = true, chevron: Boolean = true,
    trailing: (@Composable () -> Unit)? = null, onClick: () -> Unit) {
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
            .padding(horizontal = 4.dp))
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun FlowChoice(selected: TimetablePurpose?, choose: (TimetablePurpose) -> Unit) {
    FlowRow(Modifier.padding(start = 60.dp, end = 20.dp, bottom = 8.dp), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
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
