package cc.xdan.tempo.ui

import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextAlign
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.design.subjectColours
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.design.subjectOutline
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.removeSubject
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.delay
import kotlinx.coroutines.withContext
import java.util.UUID

private object Step { const val WELCOME = 0; const val PURPOSE = 1; const val DAYS = 2; const val HOURS = 3; const val PERIODS = 4
    const val PERIOD_TIMES = 5; const val SUBJECTS = 6; const val WEEK = 7; const val THEME = 8; const val PROGRESS = 9; const val DONE = 10 }

private fun icon(p: TimetablePurpose): ImageVector = when (p) {
    TimetablePurpose.SCHOOL -> Icons.Outlined.Backpack; TimetablePurpose.COLLEGE -> Icons.Outlined.School
    TimetablePurpose.WORK -> Icons.Outlined.Work; TimetablePurpose.PERSONAL -> Icons.Outlined.SelfImprovement
}

private fun defaultHours(p: TimetablePurpose?) = when (p) {
    TimetablePurpose.SCHOOL -> TimeSpan(525, 915); TimetablePurpose.COLLEGE -> TimeSpan(540, 990)
    TimetablePurpose.WORK -> TimeSpan(540, 1050); TimetablePurpose.PERSONAL -> TimeSpan(480, 1320); null -> TimeSpan(540, 990)
}

private fun suggestions(p: TimetablePurpose?) = when (p) {
    TimetablePurpose.SCHOOL -> listOf(
        R.string.ap_sug_maths, R.string.ap_sug_english, R.string.ap_sug_science, R.string.ap_sug_history,
        R.string.ap_sug_geography, R.string.ap_sug_art, R.string.ap_sug_music, R.string.ap_sug_pe,
        R.string.ap_sug_computing, R.string.ap_sug_french, R.string.ap_sug_spanish, R.string.ap_sug_drama,
    )
    TimetablePurpose.COLLEGE -> listOf(
        R.string.ap_sug_lecture, R.string.ap_sug_seminar, R.string.ap_sug_lab, R.string.ap_sug_tutorial,
        R.string.ap_sug_cs, R.string.ap_sug_physics, R.string.ap_sug_psychology, R.string.ap_sug_business,
        R.string.ap_sug_media, R.string.ap_sug_study,
    )
    TimetablePurpose.WORK -> listOf(
        R.string.ap_sug_shift, R.string.ap_sug_meeting, R.string.ap_sug_focus_time, R.string.ap_sug_training,
        R.string.ap_sug_commute, R.string.ap_sug_lunch_team, R.string.ap_sug_admin, R.string.ap_sug_calls,
    )
    TimetablePurpose.PERSONAL, null -> listOf(
        R.string.ap_sug_gym, R.string.ap_sug_run, R.string.ap_sug_reading, R.string.ap_sug_music_practice,
        R.string.ap_sug_cooking, R.string.ap_sug_study, R.string.ap_sug_family, R.string.ap_sug_walk,
    )
}

/** Steps shown for this purpose: work and personal timetables skip periods. */
private fun stepsFor(p: TimetablePurpose?) = (0 until SETUP_STEPS).filter {
    (it != Step.PERIODS && it != Step.PERIOD_TIMES) || p == TimetablePurpose.SCHOOL || p == TimetablePurpose.COLLEGE || p == null }

/**
 * First-run setup: one question per screen, smart defaults from the timetable's purpose, a live
 * preview of the person's own week and a short celebration at the end.
 */
@Composable
fun Onboarding(timetable: Timetable, update: ((Timetable) -> Timetable) -> Unit, importTimetable: () -> Unit, manageTimetables: (() -> Unit)? = null,
    progress: ProgressMode = timetable.progress, setProgress: (ProgressMode) -> Unit = { mode -> update { it.copy(progress = mode) } },
    achievements: Boolean = true, setAchievements: (Boolean) -> Unit = {}) {
    val step = timetable.currentSetupStep
    val steps = stepsFor(timetable.purpose)
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    val haptics = rememberTempoHaptics()
    var name by rememberSaveable { mutableStateOf(timetable.name) }
    var days by rememberSaveable { mutableStateOf(timetable.days.map { it.day }.joinToString(",")) }
    var start by rememberSaveable { mutableStateOf(minuteLabel(timetable.days.firstOrNull()?.time?.start ?: 540)) }
    var end by rememberSaveable { mutableStateOf(minuteLabel(timetable.days.firstOrNull()?.time?.end ?: 990)) }
    var alternate by rememberSaveable { mutableStateOf(timetable.cycle.weeks > 1) }
    var weeks by rememberSaveable { mutableStateOf(timetable.cycle.weeks.coerceAtLeast(2).toString()) }
    var anchor by rememberSaveable { mutableStateOf(timetable.cycle.anchorDate) }
    var subjectEditor by remember { mutableStateOf(false) }
    var periodCount by rememberSaveable { mutableIntStateOf(4) }
    var breakLength by rememberSaveable { mutableStateOf<Int?>(20) }
    var lunchLength by rememberSaveable { mutableStateOf<Int?>(50) }
    var changeoverLength by rememberSaveable { mutableStateOf<Int?>(10) }
    val plan = remember(periodCount, breakLength, lunchLength, changeoverLength, timetable.days) {
        timetable.days.firstOrNull()?.time?.let { day ->
            cc.xdan.tempo.schedule.PeriodPlanner.plan(day, periodCount, cc.xdan.tempo.schedule.BreakLengths(breakLength, lunchLength, changeoverLength), timetable.days.map { it.day })
        }
    }
    var selectedSubject by remember { mutableStateOf<Subject?>(null) }
    val selectedDays = days.split(",").mapNotNull { it.toIntOrNull() }
    val highestWeek = (timetable.sessions.mapNotNull { it.cycleWeek } + timetable.breaks.mapNotNull { it.cycleWeek }).maxOrNull() ?: 1
    val cycleValid = !alternate || (weeks.toIntOrNull()?.let { it in maxOf(2, highestWeek)..52 } == true && validDate(anchor) != null)

    fun goTo(target: Int) { focus.clearFocus(); keyboard?.hide(); update { it.copy(setupStep = target) } }
    fun next() {
        val index = steps.indexOf(step)
        when (step) {
            Step.DAYS -> update { it.copy(name = name.trim(), days = selectedDays.map { d -> DayHours(d, it.days.firstOrNull()?.time ?: defaultHours(it.purpose)) }) }
            Step.HOURS -> update { t -> t.copy(days = selectedDays.map { d -> DayHours(d, validSpan(start, end)!!) },
                cycle = if (alternate) WeekCycle(weeks.toInt(), anchor) else WeekCycle(1, anchor)) }
            // The suggested plan becomes real periods and breaks, editable on the next screen.
            Step.PERIODS -> plan?.let { p -> update { it.copy(periods = p.periods, breaks = p.breaks) } }
        }
        val following = steps.getOrElse(index + 1) { Step.DONE }
        // Nothing to place yet: skip filling in the week (Home offers it later).
        goTo(if (following == Step.WEEK && timetable.subjects.isEmpty()) steps.getOrElse(index + 2) { Step.DONE } else following)
    }
    fun back() { steps.getOrNull(steps.indexOf(step) - 1)?.let { goTo(it) } }

    val backProgress = remember { Animatable(0f) }
    val latestStep by rememberUpdatedState(step)
    PredictiveBackHandler(enabled = step > Step.WELCOME && !subjectEditor) { events ->
        try {
            events.collect { event -> backProgress.snapTo(event.progress) }
            if (latestStep == step) back()
            backProgress.snapTo(0f)
        } catch (cancelled: CancellationException) {
            withContext(NonCancellable) { backProgress.animateTo(0f, TempoMotion.spatial()) }
        }
    }

    val canContinue = when (step) {
        Step.PURPOSE -> timetable.purpose != null
        Step.DAYS -> name.isNotBlank() && selectedDays.isNotEmpty()
        Step.HOURS -> validSpan(start, end) != null && cycleValid
        Step.PERIODS -> plan != null
        else -> true
    }
    Column(Modifier.fillMaxSize().safeDrawingPadding().imePadding()) {
        if (step != Step.WELCOME && step != Step.DONE) SetupTopBar(steps.indexOf(step), steps.size, ::back)
        AnimatedContent(step, Modifier.weight(1f).graphicsLayer {
            scaleX = 1f - .05f * backProgress.value; scaleY = scaleX; alpha = 1f - .15f * backProgress.value
        }, label = "setup step", transitionSpec = {
            val direction = if (targetState > initialState) 1 else -1
            (slideInHorizontally(TempoMotion.slide) { it * direction / 4 } + fadeIn(TempoMotion.effects())) togetherWith
                (slideOutHorizontally(TempoMotion.slide) { -it * direction / 5 } + fadeOut(TempoMotion.exit()))
        }) { shown ->
            Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(horizontal = 24.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp)) {
                when (shown) {
                    Step.WELCOME -> Welcome(importTimetable, manageTimetables, ::next)
                    Step.PURPOSE -> {
                        Question(stringResource(R.string.ap_onb_purpose_title), stringResource(R.string.ap_onb_purpose_desc))
                        val context = LocalContext.current
                        TimetablePurpose.entries.forEach { purpose ->
                            OptionCard(icon(purpose), stringResource(purpose.labelRes()), when (purpose) {
                                TimetablePurpose.SCHOOL -> stringResource(R.string.ap_onb_purpose_school_desc)
                                TimetablePurpose.COLLEGE -> stringResource(R.string.ap_onb_purpose_college_desc)
                                TimetablePurpose.WORK -> stringResource(R.string.ap_onb_purpose_work_desc)
                                TimetablePurpose.PERSONAL -> stringResource(R.string.ap_onb_purpose_personal_desc)
                            }, timetable.purpose == purpose) {
                                val hours = defaultHours(purpose)
                                val sameName = name == timetable.name && (name == "My timetable" || TimetablePurpose.entries.any { it.label == name || it.name.lowercase().replaceFirstChar(Char::titlecase) == name })
                                if (sameName) name = when (purpose) { TimetablePurpose.COLLEGE -> context.getString(R.string.ap_onb_default_college); else -> purpose.name.lowercase().replaceFirstChar(Char::titlecase) }
                                days = (if (purpose == TimetablePurpose.PERSONAL) 1..7 else 1..5).joinToString(",")
                                start = minuteLabel(hours.start); end = minuteLabel(hours.end)
                                update { it.copy(purpose = purpose, periods = if (purpose == TimetablePurpose.WORK || purpose == TimetablePurpose.PERSONAL) emptyList() else it.periods) }
                            }
                        }
                        // Importing lives here rather than on the first screen, so the account choice comes first.
                        TextButton(onClick = importTimetable) { Icon(Icons.Outlined.FileOpen, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ap_onb_import_instead)) }
                    }
                    Step.DAYS -> {
                        Question(stringResource(R.string.ap_onb_days_title), stringResource(R.string.ap_onb_days_desc))
                        OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.ap_onb_timetable_name)) }, modifier = Modifier.fillMaxWidth(), singleLine = true)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                            (1..7).forEach { d ->
                                val dayName = stringResource(weekdayNameRes(d))
                                val on = d in selectedDays
                                DayToggle(dayName.take(1), dayName, on, Modifier.weight(1f)) {
                                    days = (if (on) selectedDays - d else selectedDays + d).sorted().joinToString(",")
                                }
                            }
                        }
                        if (selectedDays.isEmpty()) Text(stringResource(R.string.ap_onb_choose_one_day), color = MaterialTheme.colorScheme.error)
                    }
                    Step.HOURS -> {
                        Question(stringResource(R.string.ap_onb_hours_title), stringResource(R.string.ap_onb_hours_desc))
                        TimeFields(start, end, { start = it }, { end = it })
                        Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).hapticToggleable(alternate, role = Role.Switch) { alternate = it }
                            .background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f)) {
                                Text(stringResource(R.string.ap_onb_weeks_alternate), style = MaterialTheme.typography.titleMedium)
                                Text(stringResource(R.string.ap_onb_weeks_alternate_desc), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            Switch(alternate, null)
                        }
                        AnimatedVisibility(alternate, enter = expandVertically(TempoMotion.spatial()) + fadeIn(), exit = shrinkVertically(TempoMotion.spatial()) + fadeOut()) {
                            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                CycleWeekFields(weeks, { weeks = it })
                                DateField(stringResource(R.string.ap_onb_date_in_week_1), anchor) { anchor = it }
                                if (!cycleValid) Text(stringResource(R.string.ap_onb_cycle_invalid, maxOf(2, highestWeek)), color = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                    Step.PERIODS -> {
                        Question(stringResource(R.string.ap_onb_periods_title), stringResource(R.string.ap_onb_periods_desc))
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            (3..8).forEach { count ->
                                NumberToggle(count.toString(), count == periodCount, if (count == 4) stringResource(R.string.ap_onb_suggested) else null, Modifier.weight(1f)) { periodCount = count }
                            }
                        }
                        Text(stringResource(R.string.ap_onb_breaks_between), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(top = 8.dp))
                        BreakLengthRow(stringResource(R.string.ap_break_kind_break), Icons.Outlined.Coffee, breakLength, listOf(15, 20, 30), 20) { breakLength = it }
                        BreakLengthRow(stringResource(R.string.ap_break_kind_lunch), Icons.Outlined.Restaurant, lunchLength, listOf(30, 45, 50, 60), 50) { lunchLength = it }
                        BreakLengthRow(stringResource(R.string.ap_break_kind_changeover), Icons.Outlined.SwapHoriz, changeoverLength, listOf(5, 10, 15), 10) { changeoverLength = it }
                        if (plan == null) Text(stringResource(R.string.ap_onb_plan_no_fit), color = MaterialTheme.colorScheme.error)
                        else PlanPreview(plan)
                    }
                    Step.PERIOD_TIMES -> {
                        Question(stringResource(R.string.ap_onb_period_times_title), stringResource(R.string.ap_onb_period_times_desc))
                        PeriodSetup(timetable, update)
                    }
                    Step.SUBJECTS -> SubjectStep(timetable, update, { selectedSubject = it; subjectEditor = true })
                    Step.WEEK -> {
                        Question(stringResource(R.string.ap_onb_week_title), if (timetable.periods.isNotEmpty()) stringResource(R.string.ap_onb_week_desc_periods)
                            else stringResource(R.string.ap_onb_week_desc_open))
                        WeekBuilder(timetable, update)
                    }
                    Step.THEME -> {
                        Question(stringResource(R.string.ap_onb_theme_title), stringResource(R.string.ap_onb_theme_desc))
                        WeekPreview(timetable)
                        AppearanceControls(timetable.appearance) { appearance -> update { it.copy(appearance = appearance) } }
                    }
                    Step.PROGRESS -> {
                        Question(stringResource(R.string.ap_onb_progress_title), stringResource(R.string.ap_onb_progress_desc))
                        OptionCard(Icons.Outlined.DoNotDisturbOn, stringResource(R.string.ap_onb_progress_simple), stringResource(R.string.ap_onb_progress_simple_desc), progress == ProgressMode.OFF) {
                            setProgress(ProgressMode.OFF) }
                        OptionCard(Icons.Outlined.Celebration, stringResource(R.string.progress_celebrations), stringResource(R.string.ap_onb_progress_celebrations_desc), progress == ProgressMode.CELEBRATIONS) {
                            setProgress(ProgressMode.CELEBRATIONS) }
                        OptionCard(Icons.Outlined.LocalFireDepartment, stringResource(R.string.ap_onb_progress_streaks),
                            stringResource(R.string.ap_onb_progress_streaks_desc, timetable.sessionWord), progress == ProgressMode.STREAKS) {
                            setProgress(ProgressMode.STREAKS) }
                        AnimatedVisibility(progress != ProgressMode.OFF) {
                            Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(20.dp)).hapticToggleable(achievements, role = Role.Switch, onValueChange = setAchievements)
                                .background(MaterialTheme.colorScheme.surfaceContainerHigh).padding(16.dp), verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Outlined.EmojiEvents, null); Spacer(Modifier.width(12.dp))
                                Column(Modifier.weight(1f)) {
                                    Text(stringResource(R.string.profile_achievements), style = MaterialTheme.typography.titleMedium)
                                    Text(stringResource(R.string.ap_onb_achievements_desc), style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                                Switch(achievements, null)
                            }
                        }
                    }
                    Step.DONE -> Finished(timetable)
                }
            }
        }
        val label = when (step) {
            Step.WELCOME -> stringResource(R.string.ap_onb_cta_get_started)
            Step.SUBJECTS -> if (timetable.subjects.isEmpty()) stringResource(R.string.ap_onb_cta_skip) else stringResource(R.string.ap_onb_cta_continue)
            Step.WEEK -> if (timetable.sessions.isEmpty()) stringResource(R.string.ap_onb_cta_later) else stringResource(R.string.ap_onb_cta_continue)
            Step.DONE -> stringResource(R.string.ap_onb_cta_open)
            else -> stringResource(R.string.ap_onb_cta_continue)
        }
        // The welcome screen has its own three choices instead of one button.
        if (step != Step.WELCOME) Button(enabled = canContinue, onClick = {
            if (step == Step.DONE) { haptics.confirm(); update { it.copy(onboarded = true) } } else next()
        }, modifier = Modifier.fillMaxWidth().padding(horizontal = 24.dp, vertical = 16.dp).height(56.dp)) {
            Text(label, style = MaterialTheme.typography.titleMedium)
        }
    }
    if (subjectEditor) SubjectEditor(selectedSubject, (timetable.sessions + timetable.exceptions.flatMap { it.sessions }).count { it.subjectId == selectedSubject?.id }, { subjectEditor = false },
        { subject -> update { it.copy(subjects = it.subjects.filterNot { old -> old.id == subject.id } + subject) }; subjectEditor = false },
        { id -> update { it.removeSubject(id) }; subjectEditor = false })
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun SetupTopBar(index: Int, count: Int, back: () -> Unit) {
    val progress by animateFloatAsState((index + 1f) / count, TempoMotion.spatial(), label = "setup progress")
    Row(Modifier.fillMaxWidth().padding(start = 4.dp, end = 24.dp, top = 4.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = back) { Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back)) }
        LinearWavyProgressIndicator(progress = { progress }, modifier = Modifier.weight(1f), waveSpeed = 0.dp)
    }
}

@Composable
private fun Question(title: String, detail: String) {
    Column(Modifier.padding(top = 8.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Text(title, style = MaterialTheme.typography.headlineMedium)
        Text(detail, style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun OptionCard(icon: ImageVector, title: String, detail: String, selected: Boolean, choose: () -> Unit) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val container by animateColorAsState(if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "option")
    val scale by animateFloatAsState(if (selected) 1f else .98f, TempoMotion.fastSpatial(), label = "option scale")
    Surface(onClick = choose, shape = RoundedCornerShape(if (expressive) 28.dp else 20.dp), color = container,
        border = if (selected) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
        modifier = Modifier.fillMaxWidth().graphicsLayer { scaleX = scale; scaleY = scale }.semantics { this.selected = selected; role = Role.RadioButton }) {
        Row(Modifier.padding(18.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            ExpressiveShapeMedallion(
                shape = if (selected && expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape,
                containerColor = if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                contentColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                size = 48.dp,
            ) {
                Icon(icon, null)
            }
            Column(Modifier.weight(1f)) {
                Text(title, style = TempoEmphasizedType.titleEmphasized)
                Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            AnimatedVisibility(selected, enter = scaleIn(TempoMotion.fastSpatial()) + fadeIn(), exit = scaleOut() + fadeOut()) {
                Icon(Icons.Outlined.CheckCircle, null, tint = MaterialTheme.colorScheme.primary)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DayToggle(letter: String, name: String, on: Boolean, modifier: Modifier, toggle: () -> Unit) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val container by animateColorAsState(if (on) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "day")
    val shape = when {
        on && expressive -> CachedExpressiveShapes.Cookie7Sided
        on -> CircleShape
        else -> RoundedCornerShape(14.dp)
    }
    Surface(onClick = toggle, shape = shape, color = container,
        contentColor = if (on) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
        modifier = modifier.aspectRatio(1f).semantics { selected = on; role = Role.Checkbox; this.contentDescription = name }) {
        Box(contentAlignment = Alignment.Center) { Text(letter, style = TempoEmphasizedType.titleEmphasized) }
    }
}

@Composable
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun Welcome(importTimetable: () -> Unit, manageTimetables: (() -> Unit)?, next: () -> Unit) {
    Spacer(Modifier.height(20.dp))
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    // A small stack of sample blocks springs into place, framed by soft Material 3 Expressive shapes.
    val sample = listOf(
        Triple(stringResource(R.string.ap_sug_maths), 0xFFA2DFFF, Icons.Outlined.Calculate),
        Triple(stringResource(R.string.ap_break_kind_break), 0xFFFFB6C6, Icons.Outlined.Coffee),
        Triple(stringResource(R.string.ap_sug_art), 0xFFFFD59B, Icons.Outlined.Palette),
        Triple(stringResource(R.string.ap_sug_music), 0xFFD3BCFF, Icons.Outlined.MusicNote),
    )
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(120); shown = true }
    Box(Modifier.fillMaxWidth()) {
        ExpressiveWatermarkShape(
            shape = CachedExpressiveShapes.SoftBurst,
            tint = MaterialTheme.colorScheme.primary.copy(alpha = 0.08f),
            size = 180.dp,
            rotationDegrees = 18f,
            modifier = Modifier.align(Alignment.TopEnd).offset(x = 30.dp, y = (-24).dp),
        )
        ExpressiveWatermarkShape(
            shape = CachedExpressiveShapes.Clover4Leaf,
            tint = MaterialTheme.colorScheme.tertiary.copy(alpha = 0.08f),
            size = 140.dp,
            rotationDegrees = -14f,
            modifier = Modifier.align(Alignment.BottomStart).offset(x = (-24).dp, y = 16.dp),
        )
        Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            sample.forEachIndexed { index, (label, colour, icon) ->
                val offset by animateFloatAsState(if (shown) 0f else 1f, spring(dampingRatio = .6f, stiffness = 260f - index * 30f), label = "sample $index")
                val fill = Color(colour)
                val fg = subjectForeground(fill)
                val isBreak = index == 1
                Surface(
                    shape = if (isBreak) CircleShape else RoundedCornerShape(26.dp),
                    color = fill,
                    contentColor = fg,
                    modifier = Modifier.fillMaxWidth(if (isBreak) .76f else 1f).height(if (isBreak) 48.dp else 66.dp)
                        .graphicsLayer { translationY = offset * 220f * (index + 1); alpha = 1f - offset; rotationZ = offset * (if (index % 2 == 0) -6f else 6f) },
                ) {
                    Row(Modifier.padding(horizontal = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        ExpressiveShapeMedallion(
                            shape = if (isBreak) breakExpressiveShape(BreakKind.BREAK) else subjectExpressiveShape(label),
                            containerColor = fg.copy(alpha = 0.14f),
                            contentColor = fg,
                            size = if (isBreak) 30.dp else 38.dp,
                        ) {
                            Icon(icon, null, Modifier.size(if (isBreak) 16.dp else 20.dp))
                        }
                        Text(label, style = TempoEmphasizedType.titleEmphasized)
                    }
                }
            }
        }
    }
    Spacer(Modifier.height(16.dp))
    Text(stringResource(R.string.ap_onb_welcome_title), style = MaterialTheme.typography.displaySmall)
    Text(stringResource(R.string.ap_onb_welcome_desc),
        style = MaterialTheme.typography.bodyLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
    // Three ways in: sign in (brings saved timetables back and skips setup), create an account, or carry on without one.
    val account = rememberAccountFlow("") { next() }
    account.error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
    if (account.busy) Box(Modifier.fillMaxWidth(), contentAlignment = Alignment.Center) { LoadingIndicator(Modifier.size(48.dp)) }
    else Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Button(onClick = account::signInAccount, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(56.dp)) {
            Icon(Icons.Outlined.Key, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ap_account_sign_in), style = TempoEmphasizedType.titleEmphasized)
        }
        FilledTonalButton(onClick = account::createAccount, shape = if (expressive) RoundedCornerShape(18.dp) else CircleShape, modifier = Modifier.fillMaxWidth().height(56.dp)) {
            Text(stringResource(R.string.ap_account_create), style = TempoEmphasizedType.titleEmphasized)
        }
        OutlinedButton(onClick = next, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(56.dp)) {
            Text(stringResource(R.string.ap_onb_continue_no_account), style = TempoEmphasizedType.titleEmphasized)
        }
        Row(Modifier.padding(horizontal = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            Icon(Icons.Outlined.Fingerprint, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(stringResource(R.string.ap_onb_no_password_hint),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
    manageTimetables?.let { TextButton(onClick = it) { Text(stringResource(R.string.ap_onb_choose_other)) } }
}

@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SubjectStep(timetable: Timetable, update: ((Timetable) -> Timetable) -> Unit, edit: (Subject?) -> Unit) {
    val word = timetable.subjectWord
    Question(stringResource(R.string.ap_onb_subjects_title), stringResource(R.string.ap_onb_subjects_desc, word))
    val taken = timetable.subjects.map { it.name.lowercase() }.toSet()
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        suggestions(timetable.purpose).map { stringResource(it) }.filter { it.lowercase() !in taken }.forEach { suggestion ->
            AssistChipWithHaptic(suggestion) {
                update { t ->
                    val colour = subjectColours[t.subjects.size % subjectColours.size].argb
                    t.copy(subjects = t.subjects + Subject(UUID.randomUUID().toString(), suggestion, colour, suggestedSubjectIcon(suggestion)))
                }
            }
        }
        AssistChipWithHaptic(stringResource(R.string.ap_onb_your_own), Icons.Outlined.Add) { edit(null) }
    }
    timetable.subjects.forEach { subject ->
        val fill = Color(subject.colour).compositeOver(MaterialTheme.colorScheme.surface)
        Surface(onClick = { edit(subject) }, shape = RoundedCornerShape(20.dp), color = fill, contentColor = subjectForeground(fill),
            modifier = Modifier.fillMaxWidth().animateContentSize()) {
            Row(Modifier.padding(horizontal = 16.dp, vertical = 14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(subject.icon.vector() ?: Icons.Outlined.GridView, null)
                Column(Modifier.weight(1f)) {
                    Text(subject.name, style = MaterialTheme.typography.titleMedium)
                    if (subject.location.isNotBlank()) Text(subject.location, style = MaterialTheme.typography.bodySmall)
                }
                Icon(Icons.Outlined.Edit, stringResource(R.string.library_edit_item, subject.name), Modifier.size(20.dp))
            }
        }
    }
}

@Composable
private fun AssistChipWithHaptic(label: String, icon: ImageVector? = null, onClick: () -> Unit) {
    FilterChip(false, onClick, label = { Text(label) }, leadingIcon = icon?.let { { Icon(it, null, Modifier.size(18.dp)) } })
}

/** The person's own subjects laid out as a mini week, recoloured live as they pick a theme. */
@Composable
private fun WeekPreview(timetable: Timetable) {
    val firstLabel = stringResource(R.string.ap_onb_preview_first)
    val anotherLabel = stringResource(R.string.ap_onb_preview_another)
    val subjects = timetable.subjects.ifEmpty { listOf(Subject("a", firstLabel, 0xFFA2DFFF), Subject("b", anotherLabel, 0xFFFFD59B)) }
    val days = timetable.days.map { it.day }.ifEmpty { (1..5).toList() }.take(5)
    Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Row(Modifier.fillMaxWidth().padding(12.dp), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            days.forEachIndexed { column, day ->
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp), horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(weekdayNameRes(day)).take(1), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    (0 until 3).forEach { row ->
                        val subject = subjects[(column + row * 2) % subjects.size]
                        Box(Modifier.fillMaxWidth().height(if ((column + row) % 3 == 0) 34.dp else 24.dp).clip(RoundedCornerShape(8.dp))
                            .background(Color(subject.colour).compositeOver(MaterialTheme.colorScheme.surface)))
                    }
                }
            }
        }
    }
}

@Composable
private fun Finished(timetable: Timetable) {
    val haptics = rememberTempoHaptics()
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { delay(150); shown = true; haptics.celebrate() }
    val scale by animateFloatAsState(if (shown) 1f else .3f, spring(dampingRatio = .45f, stiffness = 300f), label = "done")
    val rotation by animateFloatAsState(if (shown) 0f else -90f, TempoMotion.spatial(), label = "done rotation")
    Column(Modifier.fillMaxWidth().padding(top = 64.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(16.dp)) {
        SetupDoneBadge(Modifier.size(120.dp).graphicsLayer { scaleX = scale; scaleY = scale; rotationZ = rotation })
        Text(stringResource(R.string.ap_onb_done_title), style = MaterialTheme.typography.displaySmall, textAlign = TextAlign.Center)
        val dayText = timetable.days.map { it.day }.sorted().let { list ->
            if (list == (1..5).toList()) stringResource(R.string.ap_onb_mon_fri)
            else if (list == (1..7).toList()) stringResource(R.string.ap_onb_every_day)
            else list.map { stringResource(weekdayShortRes(it)) }.joinToString(", ")
        }
        val hours = timetable.days.firstOrNull()?.time?.let { "${minuteLabel(it.start)}–${minuteLabel(it.end)}" } ?: ""
        Text(listOfNotNull(timetable.subjects.takeIf { it.isNotEmpty() }?.let { countLabel(it.size, timetable.subjectWord) }, dayText, hours).joinToString(" · "),
            style = MaterialTheme.typography.titleMedium, color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
        Text(stringResource(R.string.ap_onb_done_desc, timetable.sessionWord), style = MaterialTheme.typography.bodyLarge,
            color = MaterialTheme.colorScheme.onSurfaceVariant, textAlign = TextAlign.Center)
    }
}

@Composable
private fun SetupDoneBadge(modifier: Modifier) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Box(
        modifier
            .clip(if (expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape)
            .background(MaterialTheme.colorScheme.primaryContainer),
        contentAlignment = Alignment.Center,
    ) {
        Icon(Icons.Outlined.Check, null, Modifier.size(56.dp), tint = MaterialTheme.colorScheme.onPrimaryContainer)
    }
}

@Composable
private fun NumberToggle(label: String, selected: Boolean, hint: String?, modifier: Modifier, choose: () -> Unit) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val container by animateColorAsState(if (selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "number")
    val shape = when {
        selected && expressive -> CachedExpressiveShapes.Cookie7Sided
        selected -> CircleShape
        else -> RoundedCornerShape(16.dp)
    }
    Column(modifier, horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(4.dp)) {
        Surface(onClick = choose, shape = shape, color = container,
            contentColor = if (selected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
            modifier = Modifier.fillMaxWidth().aspectRatio(1f).semantics { this.selected = selected; role = Role.RadioButton; if (hint != null) contentDescription = "$label, $hint" }) {
            Box(contentAlignment = Alignment.Center) { Text(label, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold) }
        }
        if (hint != null) {
            Box(Modifier.wrapContentWidth(unbounded = true)) {
                Text(hint, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.primary, maxLines = 1)
            }
        } else {
            Spacer(Modifier.height(16.dp))
        }
    }
}

/** A break type that can be switched off, with suggested lengths. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun BreakLengthRow(label: String, icon: ImageVector, value: Int?, options: List<Int>, suggested: Int, change: (Int?) -> Unit) {
    Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.fillMaxWidth().hapticToggleable(value != null, role = Role.Switch) { change(if (it) suggested else null) },
                verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                Icon(icon, null)
                Text(label, Modifier.weight(1f), style = MaterialTheme.typography.titleMedium)
                Switch(value != null, null)
            }
            AnimatedVisibility(value != null, enter = expandVertically(TempoMotion.spatial()) + fadeIn(), exit = shrinkVertically(TempoMotion.spatial()) + fadeOut()) {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    var custom by rememberSaveable { mutableStateOf(value != null && value !in options) }
                    var text by rememberSaveable { mutableStateOf(value?.toString() ?: "") }
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        options.forEach { minutes ->
                            FilterChip(!custom && value == minutes, { custom = false; change(minutes) }, label = { Text(stringResource(R.string.ap_onb_minutes_short, minutes)) })
                        }
                        FilterChip(custom, { custom = true; text = value?.toString() ?: ""; text.toIntOrNull()?.let(change) }, label = { Text(stringResource(R.string.library_colour_custom)) })
                    }
                    AnimatedVisibility(custom, enter = expandVertically(TempoMotion.spatial()) + fadeIn(), exit = shrinkVertically(TempoMotion.spatial()) + fadeOut()) {
                        OutlinedTextField(text, { input -> text = input.filter(Char::isDigit).take(3); text.toIntOrNull()?.takeIf { it in 1..240 }?.let(change) },
                            label = { Text(stringResource(R.string.ap_onb_minutes_label)) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
                            keyboardOptions = androidx.compose.foundation.text.KeyboardOptions(keyboardType = androidx.compose.ui.text.input.KeyboardType.Number, imeAction = androidx.compose.ui.text.input.ImeAction.Done),
                            isError = text.toIntOrNull()?.let { it !in 1..240 } ?: true,
                            supportingText = { if (text.toIntOrNull()?.let { it in 1..240 } != true) Text(stringResource(R.string.ap_onb_minutes_range)) })
                    }
                }
            }
        }
    }
}

@Composable
private fun PlanPreview(plan: cc.xdan.tempo.schedule.PeriodPlanner.Plan) {
    val rows = (plan.periods.map { Triple(it.name, it.time, null as BreakKind?) } + plan.breaks.map { Triple(it.name, it.time, it.kind) }).sortedBy { it.second.start }
    Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.fillMaxWidth().padding(16.dp).animateContentSize(TempoMotion.spatial()), verticalArrangement = Arrangement.spacedBy(6.dp)) {
            Text(stringResource(R.string.ap_onb_suggested_day), style = MaterialTheme.typography.titleMedium)
            rows.forEach { (name, time, kind) ->
                val colour = kind?.let(::breakColour)
                Row(Modifier.fillMaxWidth().clip(RoundedCornerShape(12.dp))
                    .background(colour?.compositeOver(MaterialTheme.colorScheme.surface)?.copy(alpha = .9f) ?: MaterialTheme.colorScheme.primaryContainer)
                    .padding(horizontal = 12.dp, vertical = if (kind == null) 10.dp else 5.dp), verticalAlignment = Alignment.CenterVertically) {
                    Text(name, Modifier.weight(1f), style = if (kind == null) MaterialTheme.typography.titleSmall else MaterialTheme.typography.labelMedium,
                        color = if (colour != null) subjectForeground(colour) else MaterialTheme.colorScheme.onPrimaryContainer)
                    Text("${minuteLabel(time.start)}–${minuteLabel(time.end)}", style = MaterialTheme.typography.labelMedium,
                        color = if (colour != null) subjectForeground(colour) else MaterialTheme.colorScheme.onPrimaryContainer)
                }
            }
        }
    }
}
