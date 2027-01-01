package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.togetherWith
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.slideOutVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.pager.HorizontalPager
import androidx.compose.foundation.pager.rememberPagerState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.takeOrElse
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawOutline
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.design.subjectOutline
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.*
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import androidx.compose.ui.draw.clipToBounds
import androidx.compose.ui.input.nestedscroll.NestedScrollConnection
import androidx.compose.ui.input.nestedscroll.NestedScrollSource
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.layout.Layout
import kotlin.math.roundToInt
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.temporal.ChronoUnit

private const val DayPages = 20_001
private const val CentrePage = DayPages / 2
private const val WeekPages = 2_001
private const val CentreWeek = WeekPages / 2

/**
 * The single day-first Schedule destination. It opens on today, pages between real dates and
 * keeps the week strip, header and editors pointed at the same selected date.
 */
@Composable
fun ScheduleScreen(timetable: Timetable, now: LocalDateTime, date: LocalDate, selectDate: (LocalDate) -> Unit,
    edit: (Session) -> Unit, editFree: (LocalDate, TimeSpan) -> Unit, editBreak: (ScheduledBreak) -> Unit,
    onTopChanged: (Boolean) -> Unit = {}, checkIn: (LocalDate, Session, Boolean) -> Unit = { _, _, _ -> },
    people: List<Pair<String, Timetable>> = emptyList()) {
    val today = now.toLocalDate()
    // Pages are counted from the day the screen opened, so page numbers stay stable while it is shown.
    val anchor = remember { today }
    fun pageOf(day: LocalDate) = (CentrePage + ChronoUnit.DAYS.between(anchor, day)).toInt().coerceIn(0, DayPages - 1)
    fun dateOf(page: Int): LocalDate = anchor.plusDays((page - CentrePage).toLong())
    // Not saved across visits: a restored page would override the date you just opened (e.g. from a shared free).
    val pager = remember { androidx.compose.foundation.pager.PagerState(currentPage = pageOf(date)) { DayPages } }
    val haptics = rememberTempoHaptics()
    val latestSelect by rememberUpdatedState(selectDate)
    val latestDate by rememberUpdatedState(date)
    LaunchedEffect(pager) {
        snapshotFlow { pager.settledPage }.collect { page ->
            val settled = dateOf(page)
            if (settled != latestDate) { haptics.tick(); latestSelect(settled) }
        }
    }
    LaunchedEffect(date) {
        val target = pageOf(date)
        if (pager.currentPage != target && !pager.isScrollInProgress) {
            if (kotlin.math.abs(pager.currentPage - target) <= 7) pager.animateScrollToPage(target, animationSpec = TempoMotion.slowSpatial())
            else pager.scrollToPage(target)
        }
    }
    val header = rememberCollapsingHeader()
    // A new day always starts with the header in view.
    LaunchedEffect(pager.settledPage) { header.reveal() }
    Layout(content = {
        Box(Modifier.graphicsLayer {
            val hidden = header.fraction
            alpha = 1f - hidden
            translationY = header.offset * .15f
            scaleX = 1f - .04f * hidden; scaleY = scaleX
        }) { ScheduleHeader(timetable, date, today, selectDate) }
        HorizontalPager(pager, Modifier.fillMaxSize(), beyondViewportPageCount = 1, key = { it }) { page ->
            val pageDate = remember(anchor, page) { dateOf(page) }
            DayTimeline(timetable, pageDate, now, today, edit, { editFree(pageDate, it) }, editBreak, selectDate, { session, on -> checkIn(pageDate, session, on) }, people,
                onTopChanged = { if (page == pager.settledPage) onTopChanged(it) })
        }
    }, modifier = Modifier.fillMaxSize().clipToBounds().nestedScroll(header.connection)) { measurables, constraints ->
        val headerPlaceable = measurables[0].measure(constraints.copy(minHeight = 0))
        header.height = headerPlaceable.height.toFloat()
        val top = (headerPlaceable.height + header.offset).roundToInt().coerceIn(0, constraints.maxHeight)
        val body = measurables[1].measure(constraints.copy(minHeight = 0, maxHeight = (constraints.maxHeight - top).coerceAtLeast(0)))
        layout(constraints.maxWidth, constraints.maxHeight) {
            headerPlaceable.place(0, header.offset.roundToInt())
            body.place(0, top)
        }
    }
}

/**
 * Date header that slides away while scrolling down through the day and springs back as soon as
 * you scroll up, settling fully open or closed with a little bounce.
 */
@Stable
private class CollapsingHeader(private val scope: kotlinx.coroutines.CoroutineScope) {
    var height = 0f
    var offset by mutableFloatStateOf(0f)
        private set
    val fraction get() = if (height <= 0f) 0f else (-offset / height).coerceIn(0f, 1f)
    private var settling: kotlinx.coroutines.Job? = null

    val connection = object : NestedScrollConnection {
        override fun onPreScroll(available: Offset, source: NestedScrollSource): Offset {
            if (height <= 0f || available.y == 0f) return Offset.Zero
            settling?.cancel()
            val old = offset
            offset = (old + available.y).coerceIn(-height, 0f)
            return Offset(0f, offset - old)
        }
        override suspend fun onPostFling(consumed: androidx.compose.ui.unit.Velocity, available: androidx.compose.ui.unit.Velocity): androidx.compose.ui.unit.Velocity {
            settle(if (offset < -height / 2) -height else 0f)
            return androidx.compose.ui.unit.Velocity.Zero
        }
    }

    fun reveal() { settle(0f) }

    private fun settle(target: Float) {
        if (offset == target) return
        settling?.cancel()
        settling = scope.launch {
            androidx.compose.animation.core.animate(offset, target, animationSpec = androidx.compose.animation.core.spring(dampingRatio = .72f, stiffness = 420f)) { value, _ ->
                offset = value.coerceIn(-height, 0f)
            }
        }
    }
}

@Composable
private fun rememberCollapsingHeader(): CollapsingHeader {
    val scope = rememberCoroutineScope()
    return remember { CollapsingHeader(scope) }
}

@Composable
private fun ScheduleHeader(timetable: Timetable, date: LocalDate, today: LocalDate, select: (LocalDate) -> Unit) {
    var choosing by remember { mutableStateOf(false) }
    val haptics = rememberTempoHaptics()
    val spokenDate = stringResource(R.string.ah_choose_date_a11y, stringResource(weekdayNameRes(date.dayOfWeek.value)), friendlyDate(date))
    Column(Modifier.fillMaxWidth().padding(top = 4.dp)) {
        Row(Modifier.fillMaxWidth().padding(start = 16.dp, end = 16.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            // The date is the jump-to-date control: one obvious place, no separate calendar button.
            Surface(
                onClick = { choosing = true },
                shape = RoundedCornerShape(18.dp),
                color = Color.Transparent,
                modifier = Modifier.weight(1f).semantics { contentDescription = spokenDate },
            ) {
                Column(Modifier.padding(vertical = 2.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                    AnimatedContent(date, label = "weekday", transitionSpec = { fadeIn(TempoMotion.effects()) togetherWith fadeOut(TempoMotion.exit()) }) {
                        Text(relativeDayName(it, today), style = MaterialTheme.typography.headlineLarge, maxLines = 1, softWrap = false, modifier = Modifier.semantics { heading() })
                    }
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                    ) {
                        Row(
                            Modifier.padding(start = 10.dp, end = 6.dp, top = 3.dp, bottom = 3.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(2.dp),
                        ) {
                            Text(friendlyDate(date), style = TempoEmphasizedType.tabularLabel, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(16.dp))
                        }
                    }
                }
            }
            // "Today" only exists while you are somewhere else.
            AnimatedVisibility(date != today, enter = fadeIn(TempoMotion.effects()) + scaleIn(TempoMotion.fastSpatial()),
                exit = fadeOut(TempoMotion.exit()) + scaleOut(TempoMotion.exit())) {
                FilledTonalButton(
                    onClick = { select(today) },
                    colors = ButtonDefaults.filledTonalButtonColors(
                        containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    ),
                ) {
                    Icon(Icons.Outlined.Today, null, Modifier.size(18.dp)); Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.action_today), style = TempoEmphasizedType.labelEmphasized, maxLines = 1, softWrap = false)
                }
            }
        }
        WeekStrip(timetable, date, today, select)
    }
    if (choosing) DateSelectionDialog(date, { choosing = false }) { haptics.tick(); select(it) }
}

@Composable
private fun relativeDayName(date: LocalDate, today: LocalDate): String = when (date) {
    today -> stringResource(R.string.action_today)
    today.plusDays(1) -> stringResource(R.string.ah_tomorrow)
    today.minusDays(1) -> stringResource(R.string.ah_yesterday)
    else -> stringResource(weekdayNameRes(date.dayOfWeek.value))
}

/** Monday-first week strip. Swipe it to change week; tap a day to open it. */
@Composable
private fun WeekStrip(timetable: Timetable, date: LocalDate, today: LocalDate, select: (LocalDate) -> Unit) {
    val anchorMonday = remember { today.with(DayOfWeek.MONDAY) }
    fun weekOf(day: LocalDate) = (CentreWeek + ChronoUnit.WEEKS.between(anchorMonday, day.with(DayOfWeek.MONDAY))).toInt().coerceIn(0, WeekPages - 1)
    val weeks = rememberPagerState(initialPage = weekOf(date)) { WeekPages }
    val haptics = rememberTempoHaptics()
    val latestDate by rememberUpdatedState(date)
    val latestSelect by rememberUpdatedState(select)
    LaunchedEffect(date) {
        val target = weekOf(date)
        if (weeks.currentPage != target && !weeks.isScrollInProgress) weeks.animateScrollToPage(target, animationSpec = TempoMotion.spatial())
    }
    // Swiping the strip moves to the same weekday in the new week.
    LaunchedEffect(weeks) {
        snapshotFlow { weeks.settledPage }.collect { page ->
            val shown = weekOf(latestDate)
            if (page != shown) { haptics.tick(); latestSelect(latestDate.plusWeeks((page - shown).toLong())) }
        }
    }
    HorizontalPager(weeks, Modifier.fillMaxWidth().padding(vertical = 8.dp), key = { it }) { page ->
        val monday = anchorMonday.plusWeeks((page - CentreWeek).toLong())
        Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), horizontalArrangement = Arrangement.SpaceBetween) {
            (0 until 7).forEach { offset ->
                val day = monday.plusDays(offset.toLong())
                DayCell(day, day == date, day == today, remember(timetable, day) { dayDots(timetable, day) }, Modifier.weight(1f)) {
                    if (day != date) select(day)
                }
            }
        }
    }
}

/** Up to three subject colours for the day, so the strip previews the week at a glance. */
private fun dayDots(timetable: Timetable, day: LocalDate): List<Long> =
    ScheduleResolver.resolve(timetable, day).filterIsInstance<ScheduleBlock.Lesson>().map { it.subject.colour }.distinct().take(3)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun DayCell(day: LocalDate, selected: Boolean, today: Boolean, dots: List<Long>, modifier: Modifier, onClick: () -> Unit) {
    val feel = LocalExpressiveFeel.current
    val expressive = feel == ExpressiveFeel.EXPRESSIVE
    val container by androidx.compose.animation.animateColorAsState(
        when {
            selected -> MaterialTheme.colorScheme.primary
            today -> MaterialTheme.colorScheme.primaryContainer.copy(alpha = 0.45f)
            else -> Color.Transparent
        },
        TempoMotion.effects(),
        label = "day container",
    )
    val content = if (selected) MaterialTheme.colorScheme.onPrimary else if (today) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurface
    val scale by animateFloatAsState(if (selected) 1.06f else .94f, TempoMotion.fastSpatial(feel), label = "day scale")
    val dayShape = if (selected && expressive) CachedExpressiveShapes.Cookie7Sided else CircleShape
    val dayName = stringResource(weekdayNameRes(day.dayOfWeek.value))
    val dayDesc = if (today) stringResource(R.string.ah_day_cell_today_a11y, dayName, day.dayOfMonth) else stringResource(R.string.ah_day_cell_a11y, dayName, day.dayOfMonth)
    val stateDesc = if (selected) stringResource(R.string.appearance_selected) else ""
    Column(modifier.clip(RoundedCornerShape(20.dp)).semantics {
        contentDescription = dayDesc
        stateDescription = stateDesc
    }, horizontalAlignment = Alignment.CenterHorizontally) {
        Text(
            dayName.take(1),
            style = if (selected || today) TempoEmphasizedType.eyebrow else MaterialTheme.typography.labelMedium,
            color = if (today || selected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
        )
        Spacer(Modifier.height(4.dp))
        Surface(
            onClick = onClick,
            shape = dayShape,
            color = container,
            contentColor = content,
            border = if (today && !selected) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
            modifier = Modifier.size(42.dp).graphicsScale(scale),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Text(
                    day.dayOfMonth.toString(),
                    style = TempoEmphasizedType.tabularLabel.copy(fontSize = 15.sp, fontWeight = if (selected || today) FontWeight.Bold else FontWeight.Medium),
                )
            }
        }
        Spacer(Modifier.height(5.dp))
        Row(Modifier.height(6.dp), horizontalArrangement = Arrangement.spacedBy(3.dp), verticalAlignment = Alignment.CenterVertically) {
            dots.forEach { dotColor ->
                Box(
                    Modifier
                        .size(5.dp)
                        .clip(CircleShape)
                        .background(Color(dotColor)),
                )
            }
        }
    }
}

private fun Modifier.graphicsScale(scale: Float) = graphicsLayer { scaleX = scale; scaleY = scale }

@Composable
private fun DayTimeline(timetable: Timetable, date: LocalDate, now: LocalDateTime, today: LocalDate,
    edit: (Session) -> Unit, editFree: (TimeSpan) -> Unit, editBreak: (ScheduledBreak) -> Unit, selectDate: (LocalDate) -> Unit,
    checkIn: (Session, Boolean) -> Unit, people: List<Pair<String, Timetable>>,
    onTopChanged: (Boolean) -> Unit) {
    val blocks = remember(timetable, date) { ScheduleResolver.resolve(timetable, date) }
    val lessons = remember(blocks) { blocks.filterIsInstance<ScheduleBlock.Lesson>() }
    val dateStr = remember(date) { date.toString() }
    val checkedSessionIds = remember(timetable.checkIns, dateStr) {
        if (timetable.checkIns.isEmpty()) emptySet()
        else timetable.checkIns.filter { it.date == dateStr }.mapTo(HashSet()) { it.sessionId }
    }
    val isToday = date == today
    val isPastDay = date < today
    val isCheckableDate = remember(date, today) { !date.isAfter(today) && date.isAfter(today.minusDays(3)) }
    val checkInEnabled = timetable.progress == ProgressMode.STREAKS && isCheckableDate
    val minute = now.hour * 60 + now.minute
    val conflicts = remember(timetable, date) { ScheduleResolver.blockConflicts(ScheduleResolver.resolvedTemplate(timetable, date), date.dayOfWeek.value).isNotEmpty() }
    val shared = remember(timetable, people, date) { if (people.isEmpty()) emptyList() else sharedFrees(timetable, people, date) }
    val together = remember(timetable, people, date) { if (people.isEmpty()) emptyMap() else cc.xdan.tempo.schedule.sharedLessons(timetable, people, date) }
    val alsoFreeByKey: Map<String, List<String>> = remember(blocks, shared, together) {
        if (shared.isEmpty() && together.isEmpty()) emptyMap()
        else blocks.associate { block ->
            blockKey(block) to when (block) {
                is ScheduleBlock.Lesson -> together[block.session.id].orEmpty()
                else -> if (shared.isEmpty()) emptyList() else shared.filter { it.time.start < block.time.end && it.time.end > block.time.start }.flatMap { it.people }.distinct()
            }
        }
    }
    val list = rememberLazyListState()
    val streakBonus = remember(timetable, today) { if (timetable.progress == ProgressMode.STREAKS) Progress.summary(timetable, today).multiplier else 1f }
    val latestTop by rememberUpdatedState(onTopChanged)
    LaunchedEffect(list) { snapshotFlow { list.firstVisibleItemIndex == 0 && list.firstVisibleItemScrollOffset < 24 }.collect { latestTop(it) } }
    CompositionLocalProvider(LocalStreakBonus provides streakBonus) {
    LazyColumn(Modifier.fillMaxSize(), state = list,
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 120.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
        item(key = "summary") { DaySummary(timetable, date, lessons, shared.size) }
        if (isToday) item(key = "now") { NowCard(timetable, blocks, date, edit, editFree, editBreak, selectDate, shared) }
        if (conflicts) item(key = "conflicts") {
            Surface(color = MaterialTheme.colorScheme.errorContainer, shape = MaterialTheme.shapes.medium) {
                Row(Modifier.fillMaxWidth().padding(14.dp), horizontalArrangement = Arrangement.spacedBy(10.dp), verticalAlignment = Alignment.CenterVertically) {
                    Icon(Icons.Outlined.WarningAmber, null, tint = MaterialTheme.colorScheme.onErrorContainer)
                    Text(stringResource(R.string.ah_overlap_warning), color = MaterialTheme.colorScheme.onErrorContainer, style = MaterialTheme.typography.bodyMedium)
                }
            }
        }
        if (blocks.isEmpty()) item(key = "empty") { EmptyDay(timetable, date) }
        val beforeDay = isToday && blocks.isNotEmpty() && minute < blocks.first().time.start
        val afterDay = isToday && blocks.isNotEmpty() && minute >= blocks.last().time.end
        if (beforeDay) item(key = "now-line-start") { NowLine(minute) }
        items(blocks, key = { blockKey(it) }) { block ->
            val key = blockKey(block)
            val past = isPastDay || (isToday && block.time.end <= minute)
            val current = isToday && minute >= block.time.start && minute < block.time.end
            val progress = if (current) (minute - block.time.start).toFloat() / block.time.minutes else 0f
            // Check-ins: only with streaks on, for lessons that have started, today or in the last two days.
            val checkable = checkInEnabled && block is ScheduleBlock.Lesson && (isPastDay || block.time.start <= minute)
            val checked = block is ScheduleBlock.Lesson && block.session.id in checkedSessionIds
            TimelineRow(block, timetable.appearance, past, current, progress, Modifier.animateItem(
                fadeInSpec = TempoMotion.effects(), placementSpec = TempoMotion.spatial(), fadeOutSpec = TempoMotion.exit()),
                edit, editFree, editBreak, if (checkable) checked else null, alsoFree = alsoFreeByKey[key].orEmpty(), toggleCheckIn = { on -> (block as? ScheduleBlock.Lesson)?.let { checkIn(it.session, on) } })
        }
        if (afterDay) item(key = "now-line-end") { NowLine(minute) }
    }
    }
}

/** Today's streak bonus, so a check-in shows the XP it really earns. */
val LocalStreakBonus = staticCompositionLocalOf { 1f }

private fun blockKey(block: ScheduleBlock) = when (block) {
    is ScheduleBlock.Lesson -> "session-${block.session.id}"
    is ScheduleBlock.Break -> "break-${block.scheduled.id}"
    is ScheduleBlock.Free -> "free-${block.time.start}"
}

@Composable
private fun DaySummary(timetable: Timetable, date: LocalDate, lessons: List<ScheduleBlock.Lesson>, sharedCount: Int = 0) {
    val minutes = remember(lessons) { lessons.sumOf { it.time.minutes } }
    val exception = remember(timetable.exceptions, date) {
        val dateStr = date.toString()
        timetable.exceptions.firstOrNull { it.date == dateStr }
    }
    val holiday = remember(timetable.holidays, date, exception) {
        if (exception == null) timetable.holidays.firstOrNull {
            !date.isBefore(LocalDate.parse(it.startDate)) && !date.isAfter(LocalDate.parse(it.endDate))
        } else null
    }
    if (lessons.isEmpty() && timetable.cycle.weeks <= 1 && exception == null && holiday == null && sharedCount == 0) return
    FlowRow(
        Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 2.dp),
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(6.dp),
        itemVerticalAlignment = Alignment.CenterVertically,
    ) {
        // Empty days say so once, in the empty state below; the summary only counts real sessions.
        if (lessons.isNotEmpty()) {
            Text(
                stringResource(R.string.ah_sessions_scheduled, countLabel(lessons.size, timetable.sessionWord), durationLabel(minutes)),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        if (sharedCount > 0) InfoPill(if (sharedCount == 1) stringResource(R.string.ah_one_shared_free) else stringResource(R.string.ah_many_shared_frees, sharedCount), meetupTeal().copy(alpha = 0.18f), meetupTeal())
        // Cycle weeks only matter when the timetable actually alternates.
        if (timetable.cycle.weeks > 1) InfoPill(stringResource(R.string.ah_cycle_week_of, ScheduleResolver.cycleWeek(timetable, date), timetable.cycle.weeks))
        when {
            exception != null -> InfoPill(if (exception.closed) exception.name.ifBlank { stringResource(R.string.dates_day_off) } else exception.name.ifBlank { stringResource(R.string.ah_changed_day) }, MaterialTheme.colorScheme.tertiaryContainer)
            holiday != null -> InfoPill(holiday.name.ifBlank { stringResource(R.string.ah_holiday) }, MaterialTheme.colorScheme.tertiaryContainer)
        }
    }
}

@Composable
private fun InfoPill(text: String, color: Color = MaterialTheme.colorScheme.surfaceContainerHigh, ink: Color = MaterialTheme.colorScheme.onSurface) {
    Surface(shape = RoundedCornerShape(12.dp), color = color, contentColor = ink) {
        Text(text, Modifier.padding(horizontal = 10.dp, vertical = 5.dp), style = MaterialTheme.typography.labelMedium, maxLines = 1, overflow = TextOverflow.Ellipsis)
    }
}

/** "1h 30m", "45m" or "2h". */
fun durationLabel(minutes: Int): String = when {
    minutes >= 60 && minutes % 60 == 0 -> "${minutes / 60}h"
    minutes >= 60 -> "${minutes / 60}h ${minutes % 60}m"
    else -> "${minutes}m"
}

@Composable
private fun EmptyDay(timetable: Timetable, date: LocalDate) {
    val closed = remember(timetable.exceptions, date) {
        val dateStr = date.toString()
        timetable.exceptions.firstOrNull { it.date == dateStr }?.closed == true
    }
    val owner = timetable.person?.ifBlank { null }
    val title = when {
        owner != null && closed -> stringResource(R.string.ah_person_is_off, owner)
        owner != null -> stringResource(R.string.ah_nothing_scheduled)
        closed -> stringResource(R.string.ah_a_day_off)
        else -> stringResource(R.string.ah_breathing_room)
    }
    val subtitle = when {
        owner != null && closed -> stringResource(R.string.ah_nothing_for_day)
        owner != null -> stringResource(R.string.ah_person_nothing_for_day, owner)
        closed -> stringResource(R.string.ah_enjoy_time_off)
        else -> stringResource(R.string.ah_tap_add_session)
    }
    Column(Modifier.fillMaxWidth().padding(vertical = 48.dp, horizontal = 24.dp), horizontalAlignment = Alignment.CenterHorizontally,
        verticalArrangement = Arrangement.spacedBy(8.dp)) {
        SpinningShapeBadge(Icons.Outlined.EventAvailable)
        Text(title, style = MaterialTheme.typography.titleLarge)
        Text(subtitle,
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant,
            textAlign = androidx.compose.ui.text.style.TextAlign.Center)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun NowLine(minute: Int) {
    val colour = MaterialTheme.colorScheme.primary
    val onColour = MaterialTheme.colorScheme.onPrimary
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val nowDesc = stringResource(R.string.ah_now_a11y, minuteLabel(minute))
    Row(
        Modifier.fillMaxWidth().padding(vertical = 4.dp).semantics { contentDescription = nowDesc },
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Surface(
            shape = CircleShape,
            color = colour,
            contentColor = onColour,
            modifier = Modifier.widthIn(min = RailWidth - 4.dp).padding(end = 4.dp),
        ) {
            Text(
                minuteLabel(minute),
                style = TempoEmphasizedType.tabularLabel,
                fontSize = 11.sp,
                fontWeight = FontWeight.Bold,
                modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                maxLines = 1,
            )
        }
        Box(
            Modifier
                .size(11.dp)
                .clip(if (expressive) CachedExpressiveShapes.Sunny else CircleShape)
                .background(colour),
        )
        Box(Modifier.weight(1f).height(2.5.dp).clip(CircleShape).background(colour))
    }
}

private val RailWidth = 56.dp

/** One block with its start time on the rail. The current block carries the moving now-line. */
@Composable
private fun TimelineRow(block: ScheduleBlock, appearance: Appearance, past: Boolean, current: Boolean, progress: Float, modifier: Modifier,
    edit: (Session) -> Unit, editFree: (TimeSpan) -> Unit, editBreak: (ScheduledBreak) -> Unit,
    checkedIn: Boolean? = null, alsoFree: List<String> = emptyList(), toggleCheckIn: (Boolean) -> Unit = {}) {
    val lineColour = MaterialTheme.colorScheme.primary
    val fade by animateFloatAsState(if (past) .5f else 1f, TempoMotion.effects(), label = "past fade")
    val animatedProgress by animateFloatAsState(progress, TempoMotion.spatial(), label = "now line")
    Row(modifier.fillMaxWidth().drawWithContent {
        drawContent()
        if (current) {
            // The marker stays on the rail; inside the block, the elapsed fill meets it at the same height.
            val y = size.height * animatedProgress
            val railEnd = RailWidth.toPx() - 6.dp.toPx()
            drawLine(lineColour, Offset(railEnd, y), Offset(RailWidth.toPx() + 2.dp.toPx(), y), 2.5.dp.toPx())
            drawCircle(lineColour, 5.dp.toPx(), Offset(railEnd, y))
        }
    }, verticalAlignment = Alignment.Top) {
        Text(
            minuteLabel(block.time.start),
            Modifier.width(RailWidth).padding(top = if (block is ScheduleBlock.Free) 14.dp else 14.dp).alpha(fade),
            style = TempoEmphasizedType.tabularLabel,
            fontSize = 12.sp,
            color = if (current) lineColour else MaterialTheme.colorScheme.onSurfaceVariant,
            fontWeight = if (current) FontWeight.Bold else FontWeight.Medium,
        )
        Box(Modifier.weight(1f).alpha(fade)) {
            when (block) {
                is ScheduleBlock.Free -> FreeGap(block, appearance, alsoFree) { editFree(block.time) }
                else -> BlockCard(block, appearance, current, animatedProgress, checkedIn, toggleCheckIn, together = alsoFree) {
                    when (block) { is ScheduleBlock.Lesson -> edit(block.session); is ScheduleBlock.Break -> editBreak(block.scheduled); else -> Unit }
                }
            }
        }
    }
}

/** Compact, tappable gap: it says how long it is and offers to fill it, without eating the screen. */
@Composable
private fun FreeGap(block: ScheduleBlock.Free, appearance: Appearance, alsoFree: List<String> = emptyList(), fill: () -> Unit) {
    val outline = MaterialTheme.colorScheme.outline.copy(alpha = .48f)
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val gapDesc = stringResource(R.string.ah_free_gap_a11y, durationLabel(block.time.minutes), minuteLabel(block.time.start), minuteLabel(block.time.end))
    Surface(
        onClick = fill,
        shape = CircleShape,
        color = MaterialTheme.colorScheme.surfaceContainerLow.copy(alpha = 0.65f),
        modifier = Modifier
            .fillMaxWidth()
            .heightIn(min = 50.dp)
            .semantics { contentDescription = gapDesc }
            .drawWithContent {
                drawContent()
                val inset = 1.dp.toPx()
                drawRoundRect(
                    outline,
                    Offset(inset, inset),
                    Size(size.width - inset * 2, size.height - inset * 2),
                    CornerRadius(size.height / 2f),
                    style = Stroke(1.2.dp.toPx(), pathEffect = PathEffect.dashPathEffect(floatArrayOf(7.dp.toPx(), 5.dp.toPx()))),
                )
            },
    ) {
        Row(Modifier.padding(horizontal = 12.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            if (appearance.showIcons) {
                Surface(
                    shape = if (expressive) RoundedCornerShape(10.dp) else CircleShape,
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    modifier = Modifier.size(28.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Add, null, Modifier.size(16.dp))
                    }
                }
            }
            Text(stringResource(R.string.ah_duration_free, durationLabel(block.time.minutes)), Modifier.weight(1f), style = TempoEmphasizedType.labelEmphasized, fontSize = 13.sp, color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (alsoFree.isNotEmpty()) PeopleFree(alsoFree)
        }
    }
}

/** Colour used for a scheduled break of this kind. */
fun breakColour(kind: BreakKind): Color = when (kind) {
    BreakKind.LUNCH -> Color(0xFFFFD59B); BreakKind.CHANGEOVER -> Color(0xFFACE0D3)
    BreakKind.BREAK -> Color(0xFFFFB6C6); BreakKind.CUSTOM -> Color(0xFFD3BCFF)
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun BlockCard(block: ScheduleBlock, appearance: Appearance, current: Boolean, progress: Float,
    checkedIn: Boolean? = null, toggleCheckIn: (Boolean) -> Unit = {}, together: List<String> = emptyList(), onClick: () -> Unit) {
    val isBreak = block is ScheduleBlock.Break
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val outlined = (if (isBreak) appearance.effectiveBreakStyle else appearance.blockStyle) == BlockStyle.OUTLINED
    val colour = when (block) { is ScheduleBlock.Lesson -> Color(block.subject.colour); is ScheduleBlock.Break -> breakColour(block.scheduled.kind); else -> Color.Transparent }
    val surface = MaterialTheme.colorScheme.surface
    val accent = subjectOutline(colour, surface)
    val fill = colour.compositeOver(surface)
    val foreground = if (outlined) MaterialTheme.colorScheme.onSurface else subjectForeground(fill)
    // Proportional but clamped, so a short break stays readable and a long lesson doesn't dominate.
    val height = (block.time.minutes * 1.1f).coerceIn(if (isBreak) 50f else 68f, 156f).dp
    val compact = block.time.minutes < 40
    val name = when (block) { is ScheduleBlock.Lesson -> block.subject.name; is ScheduleBlock.Break -> block.scheduled.name; else -> "" }
    val elapsed = if (outlined) accent.copy(alpha = .12f) else Color.Black.copy(alpha = .05f)
    val blockDesc = if (current) stringResource(R.string.ah_block_now_a11y, name, minuteLabel(block.time.start), minuteLabel(block.time.end))
        else stringResource(R.string.ah_block_a11y, name, minuteLabel(block.time.start), minuteLabel(block.time.end))
    val blockShape = when {
        isBreak -> CircleShape
        compact -> RoundedCornerShape(20.dp)
        expressive -> RoundedCornerShape(28.dp)
        else -> RoundedCornerShape(22.dp)
    }
    val border = when {
        current && outlined -> BorderStroke(2.5.dp, accent)
        current -> BorderStroke(2.5.dp, foreground.copy(alpha = 0.55f))
        outlined -> BorderStroke(1.5.dp, accent)
        else -> null
    }
    val medallionShape = when (block) {
        is ScheduleBlock.Lesson -> subjectExpressiveShape(block.subject.name, block.subject.icon)
        is ScheduleBlock.Break -> breakExpressiveShape(block.scheduled.kind)
        else -> CircleShape
    }
    Surface(
        onClick = onClick,
        color = if (outlined) Color.Transparent else fill,
        contentColor = foreground,
        shape = blockShape,
        border = border,
        modifier = Modifier.fillMaxWidth().heightIn(min = height).semantics {
            contentDescription = blockDesc
        },
    ) {
        Box {
            // Elapsed part of the current block fills from the top, following the vertical time axis,
            // and is clipped by the block's shape.
            if (current) Box(Modifier.matchParentSize()) {
                Box(Modifier.fillMaxWidth().fillMaxHeight(progress.coerceIn(0f, 1f)).background(elapsed))
            }
            Column {
                Row(
                    Modifier
                        .fillMaxWidth()
                        .heightIn(min = height)
                        .padding(horizontal = if (compact || isBreak) 12.dp else 16.dp, vertical = if (compact || isBreak) 8.dp else 14.dp),
                    verticalAlignment = if (compact || isBreak) Alignment.CenterVertically else Alignment.Top,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    val icon = when (block) { is ScheduleBlock.Lesson -> block.subject.icon; is ScheduleBlock.Break -> block.scheduled.kind.icon(); else -> SubjectIcon.NONE }
                    if (appearance.showIcons) icon.vector()?.let { vec ->
                        ExpressiveShapeMedallion(
                            shape = medallionShape,
                            containerColor = if (outlined) accent.copy(alpha = 0.16f) else foreground.copy(alpha = 0.14f),
                            contentColor = if (outlined) accent else foreground,
                            size = if (compact || isBreak) 32.dp else 40.dp,
                        ) {
                            Icon(vec, null, Modifier.size(if (compact || isBreak) 17.dp else 20.dp))
                        }
                    }
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            name,
                            style = if (compact || isBreak) TempoEmphasizedType.labelEmphasized else TempoEmphasizedType.titleEmphasized,
                            maxLines = 2,
                            overflow = TextOverflow.Ellipsis,
                        )
                        Text(
                            "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)} · ${durationLabel(block.time.minutes)}",
                            style = TempoEmphasizedType.tabularLabel,
                            fontSize = if (compact || isBreak) 11.5.sp else 12.sp,
                            fontWeight = FontWeight.Medium,
                            color = foreground.copy(alpha = 0.90f),
                        )
                        if (!compact && !isBreak && appearance.showLocations && block is ScheduleBlock.Lesson && block.location.isNotBlank()) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.Place, null, Modifier.size(13.dp), tint = foreground.copy(alpha = 0.90f))
                                Text(block.location, style = MaterialTheme.typography.bodySmall.copy(fontWeight = FontWeight.Medium), color = foreground.copy(alpha = 0.90f))
                            }
                        }
                        // Same subject, same room: they're in this lesson with you.
                        if (together.isNotEmpty()) Box(Modifier.padding(top = 4.dp)) { PeopleFree(together, textColour = LocalContentColor.current) }
                    }
                    if (checkedIn != null) CheckInButton(checkedIn, foreground, toggleCheckIn)
                    else if (current) {
                        Surface(shape = CircleShape, color = foreground, contentColor = subjectForeground(foreground)) {
                            Row(
                                Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Box(
                                    Modifier
                                        .size(7.dp)
                                        .clip(if (expressive) CachedExpressiveShapes.Sunny else CircleShape)
                                        .background(subjectForeground(foreground)),
                                )
                                Text(stringResource(R.string.ah_now_badge), style = TempoEmphasizedType.eyebrow)
                            }
                        }
                    }
                }
            }
        }
    }
}

private sealed interface NowState {
    data class During(val block: ScheduleBlock, val next: ScheduleBlock.Lesson?) : NowState
    data class Upcoming(val next: ScheduleBlock.Lesson) : NowState
    data class Done(val date: LocalDate, val finishedAt: Int, val nextDay: Pair<LocalDate, ScheduleBlock.Lesson>?) : NowState
    /** Nothing today: the card only appears to point at the next session on a later day. */
    data class Nothing(val date: LocalDate, val nextDay: Pair<LocalDate, ScheduleBlock.Lesson>) : NowState
}

/** First lesson on a later date within the next fortnight, for "what's next" after today. */
private fun firstLessonAfter(timetable: Timetable, date: LocalDate): Pair<LocalDate, ScheduleBlock.Lesson>? =
    (1..14L).asSequence().map { date.plusDays(it) }.firstNotNullOfOrNull { day ->
        ScheduleResolver.resolve(timetable, day).filterIsInstance<ScheduleBlock.Lesson>().firstOrNull()?.let { day to it }
    }

/**
 * Live card for today. It ticks every second while visible, shows a progress ring for the
 * current block and opens whatever it is about when tapped.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun NowCard(timetable: Timetable, blocks: List<ScheduleBlock>, date: LocalDate,
    edit: (Session) -> Unit, editFree: (TimeSpan) -> Unit, editBreak: (ScheduledBreak) -> Unit, selectDate: (LocalDate) -> Unit,
    shared: List<SharedFree> = emptyList()) {
    val clockRevision = TempoClock.revision
    val clock by produceState(TempoClock.localDateTime(), TempoClock.isFrozen, clockRevision) {
        value = TempoClock.localDateTime()
        if (TempoClock.isFrozen) return@produceState
        while (true) { value = TempoClock.localDateTime(); delay(1_000L - System.currentTimeMillis() % 1_000L) }
    }
    if (clock.toLocalDate() != date) return
    val seconds = clock.toLocalTime().toSecondOfDay()
    val minute = seconds / 60
    val lessons = remember(blocks) { blocks.filterIsInstance<ScheduleBlock.Lesson>() }
    val finishedAt = remember(lessons) { lessons.maxOfOrNull { it.time.end } ?: 0 }
    val currentBlock = ScheduleResolver.current(blocks, minute)
    val next = ScheduleResolver.nextLesson(blocks, minute)
    val nextDay = remember(timetable, date) { firstLessonAfter(timetable, date) }
    val state: NowState = when {
        // No sessions at all: point at the next one instead of describing an empty day as "free time".
        lessons.isEmpty() -> NowState.Nothing(date, nextDay ?: return)
        // Free time or a break after the last session means the day is done, not "free".
        currentBlock is ScheduleBlock.Lesson || (currentBlock != null && next != null) -> NowState.During(currentBlock, next)
        next != null -> NowState.Upcoming(next)
        else -> NowState.Done(date, finishedAt, nextDay)
    }
    val colour = when (state) {
        is NowState.During -> when (val b = state.block) { is ScheduleBlock.Lesson -> Color(b.subject.colour); is ScheduleBlock.Break -> breakColour(b.scheduled.kind); else -> null }
        is NowState.Upcoming -> Color(state.next.subject.colour)
        is NowState.Nothing -> Color(state.nextDay.second.subject.colour)
        else -> null
    }
    val container = colour?.compositeOver(MaterialTheme.colorScheme.surface) ?: MaterialTheme.colorScheme.primaryContainer
    val animatedContainer by androidx.compose.animation.animateColorAsState(container, TempoMotion.effects(), label = "now colour")
    val content = if (colour != null) subjectForeground(container) else MaterialTheme.colorScheme.onPrimaryContainer
    val onClick: (() -> Unit)? = when (state) {
        is NowState.During -> when (val b = state.block) {
            is ScheduleBlock.Lesson -> ({ edit(b.session) }); is ScheduleBlock.Break -> ({ editBreak(b.scheduled) }); is ScheduleBlock.Free -> ({ editFree(b.time) })
        }
        is NowState.Upcoming -> ({ edit(state.next.session) })
        is NowState.Done -> state.nextDay?.let { (day, _) -> { selectDate(day) } }
        is NowState.Nothing -> ({ selectDate(state.nextDay.first) })
    }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val duringCurrent = (state as? NowState.During)?.block
    val duringProgress = if (duringCurrent != null && duringCurrent.time.minutes > 0) {
        ((seconds - duringCurrent.time.start * 60f) / (duringCurrent.time.minutes * 60f)).coerceIn(0f, 1f)
    } else 0f
    val watermarkShape = when (state) {
        is NowState.During -> when (val b = state.block) {
            is ScheduleBlock.Lesson -> subjectExpressiveShape(b.subject.name, b.subject.icon)
            is ScheduleBlock.Break -> breakExpressiveShape(b.scheduled.kind)
            is ScheduleBlock.Free -> if (expressive) CachedExpressiveShapes.SoftBurst else CircleShape
        }
        is NowState.Upcoming -> subjectExpressiveShape(state.next.subject.name, state.next.subject.icon)
        is NowState.Done -> if (expressive) CachedExpressiveShapes.Cookie12Sided else CircleShape
        is NowState.Nothing -> subjectExpressiveShape(state.nextDay.second.subject.name, state.nextDay.second.subject.icon)
    }
    val body: @Composable () -> Unit = { Box {
        ExpressiveWatermarkShape(
            shape = watermarkShape,
            tint = content.copy(alpha = 0.08f),
            size = 136.dp,
            rotationDegrees = 16f,
            ambientSway = true,
            modifier = Modifier.align(Alignment.TopEnd).offset(x = 34.dp, y = (-30).dp),
        )
        if (state is NowState.Done && timetable.progress != ProgressMode.OFF) {
            val primary = MaterialTheme.colorScheme.primary
            val tertiary = MaterialTheme.colorScheme.tertiary
            val secondary = MaterialTheme.colorScheme.secondary
            val confettiColours = remember(primary, tertiary, secondary, lessons) {
                listOf(primary, tertiary, secondary) + lessons.map { Color(it.subject.colour) }.distinct()
            }
            DayCompleteConfetti(date, confettiColours, Modifier.matchParentSize())
        }
        Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                AnimatedContent(state::class to nowTitle(state), label = "now title", transitionSpec = {
                    (fadeIn(TempoMotion.effects()) + scaleIn(TempoMotion.spatial(), initialScale = .96f)) togetherWith fadeOut(TempoMotion.exit())
                }) { (_, title) ->
                    Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        nowEyebrow(state)?.let { Text(it, style = TempoEmphasizedType.eyebrow, color = content.copy(alpha = .90f)) }
                        Text(title, style = if (expressive) TempoEmphasizedType.headlineEmphasized.copy(fontSize = 22.sp, lineHeight = 26.sp) else MaterialTheme.typography.headlineSmall, maxLines = 4, overflow = TextOverflow.Ellipsis)
                    }
                }
                nowDetail(state, timetable.appearance.showLocations, minute)?.let {
                    Text(it, style = MaterialTheme.typography.bodyMedium.copy(fontWeight = FontWeight.Medium), color = content.copy(alpha = 0.90f))
                }
                // "Alex is free too": the social moment, only while you're actually free.
                if (state is NowState.During && state.block is ScheduleBlock.Free) {
                    val freeNow = remember(shared, minute) {
                        if (shared.isEmpty()) null
                        else shared.filter { minute >= it.time.start && minute < it.time.end }
                            .flatMap { s -> s.people.map { it to s.time.end } }
                            .distinctBy { it.first }
                            .takeIf { it.isNotEmpty() }
                            ?.let { list -> list.map { it.first } to list.minOf { it.second } }
                    }
                    freeNow?.let { (names, minEnd) ->
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            PeopleFree(names, showText = false)
                            Text(
                                if (names.size == 1) stringResource(R.string.ah_free_too_one, localizedPeopleList(names), minuteLabel(minEnd))
                                else stringResource(R.string.ah_free_too_many, localizedPeopleList(names), minuteLabel(minEnd)),
                                style = MaterialTheme.typography.titleSmall)
                        }
                    }
                }
                nowFollowing(state)?.let {
                    HorizontalDivider(Modifier.padding(vertical = 8.dp), color = content.copy(alpha = .2f))
                    Text(it, style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                }
            }
            NowDial(state, seconds, content)
        }
    } }
    val modifier = Modifier.fillMaxWidth().semantics(mergeDescendants = true) {}
    val cardShape = RoundedCornerShape(if (expressive) 32.dp else 24.dp)
    if (onClick != null) Surface(onClick = onClick, color = animatedContainer, contentColor = content, shape = cardShape, modifier = modifier) { body() }
    else Surface(color = animatedContainer, contentColor = content, shape = cardShape, modifier = modifier) { body() }
}

/**
 * The eyebrow names the moment and the title names the thing, so they never repeat each other.
 * "Done for today" needs no eyebrow at all.
 */
@Composable
private fun nowEyebrow(state: NowState): String? = when (state) {
    is NowState.During -> stringResource(R.string.ah_now_eyebrow)
    is NowState.Upcoming -> stringResource(R.string.ah_up_next_eyebrow)
    is NowState.Nothing -> stringResource(R.string.ah_next_session_eyebrow)
    is NowState.Done -> null
}

@Composable
private fun nowTitle(state: NowState) = when (state) {
    is NowState.During -> when (val b = state.block) { is ScheduleBlock.Lesson -> b.subject.name; is ScheduleBlock.Break -> b.scheduled.name; else -> stringResource(R.string.ah_free_time) }
    is NowState.Upcoming -> state.next.subject.name
    is NowState.Done -> stringResource(R.string.ah_done_for_today)
    is NowState.Nothing -> state.nextDay.second.subject.name
}

/** "tomorrow at 09:00" or "Friday at 09:00". */
@Composable
private fun whenLabel(from: LocalDate, day: LocalDate, minute: Int) =
    stringResource(R.string.ah_when_at, if (day == from.plusDays(1)) stringResource(R.string.ah_tomorrow_lower) else stringResource(weekdayNameRes(day.dayOfWeek.value)), minuteLabel(minute))

@Composable
private fun nowDetail(state: NowState, showLocations: Boolean, minute: Int): String? = when (state) {
    is NowState.During -> {
        val b = state.block
        if (b is ScheduleBlock.Lesson && showLocations && b.location.isNotBlank()) stringResource(R.string.ah_place_until, b.location, minuteLabel(b.time.end))
        else stringResource(R.string.ah_until, minuteLabel(b.time.end))
    }
    is NowState.Upcoming -> {
        if (showLocations && state.next.location.isNotBlank()) stringResource(R.string.ah_starts_at_place, minuteLabel(state.next.time.start), state.next.location)
        else stringResource(R.string.ah_starts_at, minuteLabel(state.next.time.start))
    }
    // Done for today says just that; what's next follows below.
    is NowState.Done -> null
    is NowState.Nothing -> {
        val (day, lesson) = state.nextDay
        val place = if (showLocations && lesson.location.isNotBlank()) " · ${lesson.location}" else ""
        whenLabel(state.date, day, lesson.time.start).replaceFirstChar { it.titlecase() } + place
    }
}

@Composable
private fun nowFollowing(state: NowState): String? = when (state) {
    is NowState.During -> state.next?.let { stringResource(R.string.ah_then_at, it.subject.name, minuteLabel(it.time.start)) }
    is NowState.Done -> state.nextDay?.let { (day, lesson) -> stringResource(R.string.ah_next_session_when, lesson.subject.name, if (day == state.date.plusDays(1)) stringResource(R.string.ah_tomorrow_lower) else stringResource(weekdayNameRes(day.dayOfWeek.value)), minuteLabel(lesson.time.start)) }
    is NowState.Nothing, is NowState.Upcoming -> null
}

/** Countdown ring for the current block, a countdown for what's next, or a check when done. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun NowDial(state: NowState, seconds: Int, content: Color) {
    Box(Modifier.size(84.dp), contentAlignment = Alignment.Center) {
        when (state) {
            is NowState.During -> {
                val span = state.block.time
                val total = span.minutes * 60f
                val left = (span.end * 60 - seconds).coerceAtLeast(0)
                val progress by animateFloatAsState(((total - left) / total).coerceIn(0f, 1f), TempoMotion.effects(), label = "ring")
                // A wavy ring: the remaining time ripples gently, which reads as "live" at a glance.
                CircularWavyProgressIndicator(progress = { progress }, modifier = Modifier.fillMaxSize(), color = content,
                    trackColor = content.copy(alpha = .18f))
                CountdownText(left, stringResource(R.string.ah_left), content)
            }
            is NowState.Upcoming -> Box(Modifier.fillMaxSize().border(2.dp, content.copy(alpha = .3f), CircleShape), contentAlignment = Alignment.Center) {
                CountdownText((state.next.time.start * 60 - seconds).coerceAtLeast(0), stringResource(R.string.ah_to_go), content)
            }
            is NowState.Done -> DoneBadge(content)
            is NowState.Nothing -> Icon(Icons.Outlined.EventNote, null, Modifier.size(40.dp), tint = content)
        }
    }
}

@Composable
private fun CountdownText(secondsLeft: Int, suffix: String, content: Color) {
    val minutes = secondsLeft / 60
    val headline = when {
        secondsLeft < 60 -> "${secondsLeft}s"
        minutes >= 60 -> "${minutes / 60}h ${minutes % 60}m"
        else -> "${minutes + 1}m"
    }
    Column(horizontalAlignment = Alignment.CenterHorizontally) {
        Text(headline, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold, color = content, maxLines = 1)
        Text(suffix, style = MaterialTheme.typography.labelSmall, color = content.copy(alpha = .75f))
    }
}

/** A scalloped badge with a check that springs in once when the day completes. */
@Composable
internal fun DoneBadge(content: Color) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    var shown by remember { mutableStateOf(false) }
    LaunchedEffect(Unit) { shown = true }
    val scale by animateFloatAsState(if (shown) 1f else .4f, TempoMotion.fastSpatial(LocalExpressiveFeel.current), label = "done badge")
    val rotation by animateFloatAsState(if (shown) 0f else -60f, TempoMotion.spatial(LocalExpressiveFeel.current), label = "done rotation")
    Box(Modifier.size(68.dp).graphicsLayer { scaleX = scale; scaleY = scale; rotationZ = rotation }
        .clip(if (expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape).background(content.copy(alpha = .18f)), contentAlignment = Alignment.Center) {
        Icon(Icons.Outlined.Check, stringResource(R.string.ah_day_complete), Modifier.size(34.dp), tint = content)
    }
}

/** Dates that have already celebrated in this app session, so scrolling or recomposing never replays it. */
private val celebratedDates = mutableSetOf<LocalDate>()

private class ConfettiPiece(val shape: androidx.compose.ui.graphics.Shape, val colour: Color, val angle: Float, val speed: Float,
    val size: Float, val spin: Float, val delay: Float)

/**
 * A short burst of Material Expressive shapes from the completion badge, clipped to the card.
 * Plays once per day per app session: on opening Tempo after the day is done, or when the last
 * session ends while Tempo is open. Skipped entirely when system animations are off.
 */
@Composable
internal fun DayCompleteConfetti(date: LocalDate, colours: List<Color>, modifier: Modifier) {
    val context = androidx.compose.ui.platform.LocalContext.current
    val animationsOn = remember {
        android.provider.Settings.Global.getFloat(context.contentResolver, android.provider.Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
    }
    // Decided once when the card appears; the card recomposes every second for its clock.
    val play = remember(date) { animationsOn && date !in celebratedDates }
    if (!play) return
    val haptics = rememberTempoHaptics()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val shapes = remember(expressive) {
        if (expressive) {
            listOf(
                CachedExpressiveShapes.Cookie4Sided,
                CachedExpressiveShapes.Cookie9Sided,
                CachedExpressiveShapes.Clover4Leaf,
                CachedExpressiveShapes.Sunny,
                CachedExpressiveShapes.Pill,
                CachedExpressiveShapes.Circle,
                CachedExpressiveShapes.Triangle,
                CachedExpressiveShapes.Gem,
            )
        } else {
            listOf(CircleShape, RoundedCornerShape(4.dp))
        }
    }
    val pieces = remember(date) {
        val random = kotlin.random.Random(date.toEpochDay())
        List(46) {
            // Mostly up and to the left, away from the badge on the right edge.
            ConfettiPiece(shapes[random.nextInt(shapes.size)], colours[random.nextInt(colours.size)],
                angle = Math.toRadians(95.0 + random.nextDouble() * 110.0).toFloat(), speed = 0.55f + random.nextFloat() * 0.75f,
                size = 7f + random.nextFloat() * 9f, spin = (random.nextFloat() - .5f) * 900f, delay = random.nextFloat() * .12f)
        }
    }
    val progress = remember { androidx.compose.animation.core.Animatable(0f) }
    LaunchedEffect(Unit) {
        celebratedDates += date
        delay(250)
        haptics.celebrate()
        progress.animateTo(1f, androidx.compose.animation.core.tween(2200, easing = androidx.compose.animation.core.LinearEasing))
    }
    val layoutDirection = androidx.compose.ui.platform.LocalLayoutDirection.current
    val density = androidx.compose.ui.platform.LocalDensity.current
    val outlines = remember(pieces, layoutDirection, density) {
        pieces.map { piece ->
            val side = with(density) { piece.size.dp.toPx() }
            piece.shape.createOutline(Size(side, side), layoutDirection, density)
        }
    }
    androidx.compose.foundation.Canvas(modifier) {
        val t = progress.value
        if (t <= 0f || t >= 1f) return@Canvas
        // Burst origin: the completion badge, centred vertically near the right edge.
        val origin = Offset(size.width - 62.dp.toPx(), size.height / 2f)
        val reach = size.width * .9f
        pieces.forEachIndexed { index, piece ->
            val local = ((t - piece.delay) / (1f - piece.delay)).coerceIn(0f, 1f)
            if (local <= 0f) return@forEachIndexed
            // Fast launch that eases out, then gravity takes over.
            val travel = reach * piece.speed * (1f - (1f - local) * (1f - local))
            val x = origin.x + kotlin.math.cos(piece.angle) * travel
            val y = origin.y - kotlin.math.sin(piece.angle) * travel * .9f + 210.dp.toPx() * local * local
            val alpha = if (local > .7f) (1f - local) / .3f else 1f
            val side = piece.size.dp.toPx()
            drawContext.canvas.save()
            drawContext.transform.translate(x - side / 2, y - side / 2)
            drawContext.transform.rotate(piece.spin * local, Offset(side / 2, side / 2))
            drawOutline(outlines[index], piece.colour, alpha = alpha.coerceIn(0f, 1f))
            drawContext.canvas.restore()
        }
    }
}

/** One tap to say you attended; morphs smoothly from circle to rounded square when checked. */
@Composable
private fun CheckInButton(checked: Boolean, ink: Color, toggle: (Boolean) -> Unit) {
    val haptics = rememberTempoHaptics()
    val checkDesc = if (checked) stringResource(R.string.ah_attended_undo_a11y) else stringResource(R.string.ah_check_in_a11y)
    val checkState = if (checked) stringResource(R.string.home_checked_in) else stringResource(R.string.ah_not_checked_in)
    ExpressiveMorphToggle(
        checked = checked,
        onCheckedChange = { next ->
            if (next) haptics.confirm()
            toggle(next)
        },
        activeColor = ink,
        activeContentColor = subjectForeground(ink),
        inactiveColor = ink.copy(alpha = .14f),
        inactiveContentColor = ink,
        size = 42.dp,
        border = if (checked) null else BorderStroke(1.5.dp, ink.copy(alpha = .55f)),
        contentDescriptionText = checkDesc,
        stateDescriptionText = checkState,
    ) {
        Icon(if (checked) Icons.Outlined.Check else Icons.Outlined.TaskAlt, null, Modifier.size(22.dp))
    }
}

/** Streak at a glance; opens the progress drawer. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun StreakChip(summary: Progress.Summary, open: () -> Unit) {
    val active = summary.streak > 0 && !summary.paused
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val pausedPart = if (summary.paused) stringResource(R.string.ah_comma_paused) else ""
    val xpPart = if (summary.xpToday > 0) stringResource(R.string.ah_comma_xp_today, summary.xpToday) else ""
    val streakDesc = stringResource(R.string.ah_streak_chip_a11y, summary.streak, pausedPart, xpPart, summary.level)
    Surface(
        onClick = open,
        shape = CircleShape,
        color = if (active) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
        contentColor = if (active) MaterialTheme.colorScheme.onTertiaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
        modifier = Modifier.semantics { contentDescription = streakDesc },
    ) {
        Row(
            Modifier.padding(start = 5.dp, end = 11.dp, top = 4.dp, bottom = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(5.dp),
        ) {
            Box(
                Modifier
                    .size(24.dp)
                    .clip(if (expressive) CachedExpressiveShapes.Sunny else CircleShape)
                    .background(if (active) MaterialTheme.colorScheme.tertiary else MaterialTheme.colorScheme.outlineVariant),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.Outlined.LocalFireDepartment,
                    null,
                    Modifier.size(14.dp),
                    tint = if (active) MaterialTheme.colorScheme.onTertiary else MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            AnimatedContent(summary.streak, label = "streak", transitionSpec = { (slideInVertically { it } + fadeIn()) togetherWith (slideOutVertically { -it } + fadeOut()) }) {
                Text(it.toString(), style = TempoEmphasizedType.labelEmphasized)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ProgressSheet(timetable: Timetable, today: LocalDate, dismiss: () -> Unit, freezeToday: ((Boolean) -> Unit)? = null) {
    val summary = remember(timetable, today) { Progress.summary(timetable, today) }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    EditorSheet(stringResource(R.string.ah_your_progress), dismiss) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
            ExpressiveShapeMedallion(
                shape = if (expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape,
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                size = 84.dp,
                ambientSway = true,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(R.string.ah_level_upper), style = TempoEmphasizedType.eyebrow)
                    Text(summary.level.toString(), style = MaterialTheme.typography.headlineMedium, fontWeight = FontWeight.Bold)
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(stringResource(R.string.ah_xp_value, summary.xp), style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    StreakBonusTag(summary.multiplier)
                }
                val fraction by animateFloatAsState(summary.levelXp.toFloat() / summary.levelGoal, TempoMotion.spatial(), label = "level")
                // Still waves: the bar only moves when XP actually changes.
                LinearWavyProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth(), waveSpeed = 0.dp)
                Text(stringResource(R.string.ah_xp_to_level, summary.levelGoal - summary.levelXp, summary.level + 1), style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val streakDays = if (summary.streak == 1) stringResource(R.string.ah_one_day, summary.streak) else stringResource(R.string.ah_many_days, summary.streak)
            val bestDays = if (summary.bestStreak == 1) stringResource(R.string.ah_one_day, summary.bestStreak) else stringResource(R.string.ah_many_days, summary.bestStreak)
            val tiles = listOf(
                Triple(stringResource(R.string.profile_streak), streakDays, MaterialTheme.colorScheme.primaryContainer to MaterialTheme.colorScheme.onPrimaryContainer),
                Triple(stringResource(R.string.ah_best), bestDays, MaterialTheme.colorScheme.tertiaryContainer to MaterialTheme.colorScheme.onTertiaryContainer),
                Triple(stringResource(R.string.action_today), "+${summary.xpToday} XP", MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer),
            )
            tiles.forEach { (label, value, colors) ->
                Surface(Modifier.weight(1f), shape = RoundedCornerShape(22.dp), color = colors.first, contentColor = colors.second) {
                    Column(Modifier.padding(14.dp)) {
                        Text(value, style = TempoEmphasizedType.titleEmphasized, maxLines = 1)
                        Text(label, style = MaterialTheme.typography.labelMedium, color = colors.second.copy(alpha = 0.88f))
                    }
                }
            }
        }
        // Freeze: for illness or a day you can't make. The day counts as if nothing was scheduled.
        val frozenToday = today.toString() in timetable.frozenDays
        val lessonsToday = remember(timetable, today) { ScheduleResolver.resolve(timetable, today).any { it is ScheduleBlock.Lesson } }
        if (freezeToday != null && (lessonsToday || frozenToday) && summary.checkedInToday == 0) {
            if (frozenToday) OutlinedButton(onClick = { freezeToday(false) }, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Icon(Icons.Outlined.AcUnit, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ah_unfreeze_today))
            } else FilledTonalButton(onClick = { freezeToday(true) }, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(50.dp)) {
                Icon(Icons.Outlined.AcUnit, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.ah_freeze_today))
            }
            if (frozenToday) Text(stringResource(R.string.ah_frozen_desc),
                style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        if (summary.paused) Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
            Text(stringResource(R.string.ah_streak_paused_msg, timetable.sessionWord), Modifier.padding(14.dp))
        }
        Text(stringResource(R.string.ah_how_it_works), style = TempoEmphasizedType.titleEmphasized)
        val howRows = listOf(
            Triple(Icons.Outlined.CheckCircle, CachedExpressiveShapes.Cookie6Sided, stringResource(R.string.ah_how_checkin_title) to stringResource(R.string.ah_how_checkin_desc, Progress.XP_PER_CHECK_IN, timetable.sessionWord, Progress.FULL_DAY_BONUS)),
            Triple(Icons.Outlined.LocalFireDepartment, CachedExpressiveShapes.Sunny, stringResource(R.string.ah_how_streaks_title) to stringResource(R.string.ah_how_streaks_desc, timetable.sessionWord)),
            Triple(Icons.Outlined.Bolt, CachedExpressiveShapes.SoftBurst, stringResource(R.string.ah_how_bonus_title) to stringResource(R.string.ah_how_bonus_desc)),
            Triple(Icons.Outlined.AcUnit, CachedExpressiveShapes.Clover4Leaf, stringResource(R.string.ah_how_freeze_title) to stringResource(R.string.ah_how_freeze_desc)),
            Triple(Icons.Outlined.MilitaryTech, CachedExpressiveShapes.Cookie9Sided, stringResource(R.string.ah_how_levels_title) to stringResource(R.string.ah_how_levels_desc)),
        )
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            howRows.forEachIndexed { idx, (icon, polyShape, text) ->
                ExpressiveSegmentedRow(idx, howRows.size, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    ExpressiveShapeMedallion(
                        shape = if (expressive) polyShape else CircleShape,
                        containerColor = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        size = 38.dp,
                    ) {
                        Icon(icon, null, Modifier.size(19.dp))
                    }
                    Column(Modifier.weight(1f)) {
                        Text(text.first, style = TempoEmphasizedType.titleEmphasized)
                        Text(text.second, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
        }
    }
}

/** "×1.3" pill for the current streak bonus; nothing when there's no bonus. */
@Composable
fun StreakBonusTag(multiplier: Float, showIcon: Boolean = true) {
    if (multiplier <= 1f) return
    val bonusDesc = stringResource(R.string.ah_bonus_a11y, "%.1f".format(multiplier))
    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.tertiary, contentColor = MaterialTheme.colorScheme.onTertiary,
        modifier = Modifier.semantics { contentDescription = bonusDesc }) {
        Row(Modifier.padding(horizontal = 8.dp, vertical = 2.dp), verticalAlignment = Alignment.CenterVertically) {
            if (showIcon) Icon(Icons.Outlined.Bolt, null, Modifier.size(14.dp))
            Text("×${"%.1f".format(multiplier)}", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
        }
    }
}

fun peopleList(names: List<String>): String = when (names.size) {
    0 -> ""; 1 -> names[0]; 2 -> "${names[0]} and ${names[1]}"; else -> "${names[0]}, ${names[1]} and ${names.size - 2} more"
}

@Composable
internal fun localizedPeopleList(names: List<String>): String = when (names.size) {
    0 -> ""
    1 -> names[0]
    2 -> stringResource(R.string.ah_people_two, names[0], names[1])
    else -> stringResource(R.string.ah_people_more, names[0], names[1], names.size - 2)
}

/** Overlapping initials for people who share this free, with "Alex is free too". */
@Composable
fun PeopleFree(names: List<String>, showText: Boolean = true, textColour: Color = Color.Unspecified) {
    val peopleTooDesc = stringResource(R.string.ah_people_too_a11y, localizedPeopleList(names))
    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp),
        modifier = Modifier.semantics(mergeDescendants = true) { contentDescription = peopleTooDesc }) {
        Box {
            names.take(3).forEachIndexed { i, name ->
                Box(Modifier.padding(start = (i * 15).dp)) {
                    ScallopedInitial(name, size = 26.dp)
                }
            }
        }
        if (showText) Text(if (names.size == 1) stringResource(R.string.ah_people_too_a11y, names[0]) else stringResource(R.string.ah_count_too, names.size), style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp, color = textColour.takeOrElse { MaterialTheme.colorScheme.tertiary }, maxLines = 1)
    }
}

/** A stable colour per person name. */
fun personColour(name: String): Color = Color(cc.xdan.tempo.design.subjectColours[Math.floorMod(name.lowercase().hashCode(), cc.xdan.tempo.design.subjectColours.size)].argb)

/** An icon on a slowly turning Material cookie shape, for calm empty states. Still when animations are off. */
@Composable
fun SpinningShapeBadge(icon: androidx.compose.ui.graphics.vector.ImageVector, modifier: Modifier = Modifier) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val animationsOn = rememberAnimationsEnabled()
    val rotationState = if (expressive && animationsOn) {
        val turn = androidx.compose.animation.core.rememberInfiniteTransition(label = "badge")
        turn.animateFloat(0f, 360f, androidx.compose.animation.core.infiniteRepeatable(androidx.compose.animation.core.tween(24_000, easing = androidx.compose.animation.core.LinearEasing)), label = "spin")
    } else null
    val badgeShape = if (expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape
    Box(modifier.size(88.dp), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .matchParentSize()
                .then(if (rotationState != null) Modifier.graphicsLayer { rotationZ = rotationState.value } else Modifier)
                .clip(badgeShape)
                .background(MaterialTheme.colorScheme.secondaryContainer),
        )
        Icon(icon, null, Modifier.size(34.dp), tint = MaterialTheme.colorScheme.onSecondaryContainer)
    }
}

/** A shared free's time, by period name when it matches your periods exactly, otherwise as a time range. */
fun freeTimeLabel(timetable: Timetable, span: TimeSpan): String =
    periodLabel(timetable.periods, span) ?: "${minuteLabel(span.start)}–${minuteLabel(span.end)}"
