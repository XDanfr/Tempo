package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.alpha
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.subjectForeground
import androidx.compose.foundation.BorderStroke
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.*
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.TextStyle
import java.util.Locale

/** One resolved day of the shown week. */
private data class WeekDay(val date: LocalDate, val blocks: List<ScheduleBlock>)

/** Totals for a set of blocks; [cutoff] counts only time after that moment (for "still ahead"). */
private data class WeekTotals(val sessions: Int, val sessionMinutes: Int, val freeMinutes: Int, val breakMinutes: Int,
    val bySubject: List<Triple<Subject, Int, Int>>)

private fun totals(days: List<WeekDay>, cutoff: LocalDateTime?): WeekTotals {
    var sessions = 0; var sessionMinutes = 0; var free = 0; var breaks = 0
    val subjects = linkedMapOf<String, Triple<Subject, Int, Int>>()
    days.forEach { day ->
        day.blocks.forEach { block ->
            // Only the part of a block after the cutoff counts as still ahead.
            val start = if (cutoff != null && day.date == cutoff.toLocalDate()) maxOf(block.time.start, cutoff.hour * 60 + cutoff.minute) else block.time.start
            val skipped = cutoff != null && day.date < cutoff.toLocalDate()
            val minutes = if (skipped) 0 else (block.time.end - start).coerceAtLeast(0)
            if (minutes == 0) return@forEach
            when (block) {
                is ScheduleBlock.Lesson -> {
                    sessions++; sessionMinutes += minutes
                    val (s, c, m) = subjects[block.subject.id] ?: Triple(block.subject, 0, 0)
                    subjects[block.subject.id] = Triple(s, c + 1, m + minutes)
                }
                is ScheduleBlock.Free -> free += minutes
                is ScheduleBlock.Break -> breaks += minutes
            }
        }
    }
    return WeekTotals(sessions, sessionMinutes, free, breaks, subjects.values.sortedByDescending { it.third })
}

/**
 * Week overview: a summary of the resolved week (whole week or what's still ahead) and a
 * time-aligned grid. Tapping a block opens that day in Schedule.
 */
@Composable
fun WeekScreen(timetable: Timetable, now: LocalDateTime, date: LocalDate, selectDate: (LocalDate) -> Unit, openDay: (LocalDate) -> Unit,
    people: List<Pair<String, Timetable>> = emptyList(), groups: List<GroupSnapshot> = emptyList()) {
    val monday = date.with(DayOfWeek.MONDAY)
    val thisMonday = now.toLocalDate().with(DayOfWeek.MONDAY)
    Column(Modifier.fillMaxSize()) {
        WeekHeader(monday, thisMonday, { selectDate(date.plusWeeks(it.toLong())) }, { selectDate(now.toLocalDate()) })
        AnimatedContent(monday, label = "week", transitionSpec = {
            val direction = if (targetState > initialState) 1 else -1
            (slideInHorizontally(TempoMotion.slide) { it * direction / 4 } + fadeIn(TempoMotion.effects())) togetherWith
                (slideOutHorizontally(TempoMotion.slide) { -it * direction / 6 } + fadeOut(TempoMotion.exit()))
        }) { shownMonday ->
            val days = remember(timetable, shownMonday) { (0 until 7).map { shownMonday.plusDays(it.toLong()) }.map { WeekDay(it, ScheduleResolver.resolve(timetable, it)) } }
            WeekBody(timetable, days, now, shownMonday == thisMonday, shownMonday < thisMonday, openDay, people, groups)
        }
    }
}

@Composable
private fun WeekHeader(monday: LocalDate, thisMonday: LocalDate, move: (Int) -> Unit, thisWeek: () -> Unit) {
    val sunday = monday.plusDays(6)
    val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
    val range = if (monday.month == sunday.month) "${monday.dayOfMonth}–${sunday.dayOfMonth} ${sunday.month.getDisplayName(TextStyle.FULL, locale)}"
        else "${monday.dayOfMonth} ${monday.month.getDisplayName(TextStyle.SHORT, locale)} – ${sunday.dayOfMonth} ${sunday.month.getDisplayName(TextStyle.SHORT, locale)}"
    val title = when (monday) {
        thisMonday -> stringResource(R.string.ah_this_week)
        thisMonday.plusWeeks(1) -> stringResource(R.string.ah_next_week)
        thisMonday.minusWeeks(1) -> stringResource(R.string.ah_last_week_title)
        else -> stringResource(R.string.action_week)
    }
    Row(
        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        FilledTonalIconButton(onClick = { move(-1) }, colors = IconButtonDefaults.filledTonalIconButtonColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
            Icon(Icons.Outlined.ChevronLeft, stringResource(R.string.ah_previous_week))
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.headlineMedium, maxLines = 1, modifier = Modifier.semantics { heading() })
            Text(range, style = TempoEmphasizedType.tabularLabel, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
        }
        if (monday != thisMonday) FilledTonalButton(
            onClick = thisWeek,
            colors = ButtonDefaults.filledTonalButtonColors(
                containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
            ),
            contentPadding = PaddingValues(horizontal = 12.dp),
        ) {
            Icon(Icons.Outlined.Today, null, Modifier.size(16.dp)); Spacer(Modifier.width(4.dp)); Text(stringResource(R.string.ah_this_week), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
        }
        FilledTonalIconButton(onClick = { move(1) }, colors = IconButtonDefaults.filledTonalIconButtonColors(containerColor = MaterialTheme.colorScheme.surfaceContainerHigh)) {
            Icon(Icons.Outlined.ChevronRight, stringResource(R.string.ah_next_week))
        }
    }
}

@Composable
private fun WeekBody(timetable: Timetable, days: List<WeekDay>, now: LocalDateTime, current: Boolean, past: Boolean, openDay: (LocalDate) -> Unit,
    people: List<Pair<String, Timetable>>, groups: List<GroupSnapshot>) {
    // "Still ahead" only means something for the week you're in.
    var ahead by rememberSaveable { mutableStateOf(false) }
    val showAhead = current && ahead
    val stats = remember(days, showAhead, now) { totals(days, if (showAhead) now else null) }
    Column(Modifier.fillMaxSize().verticalScroll(rememberScrollState()).padding(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 120.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp)) {
        if (current) {
            ExpressiveConnectedGroup(
                options = listOf(false, true),
                selectedOption = ahead,
                onSelect = { ahead = it },
                label = { value -> stringResource(if (value) R.string.ah_still_ahead else R.string.ah_whole_week) },
                minHeight = 44.dp,
            )
        }
        if (timetable.progress == ProgressMode.STREAKS) WeekXp(timetable, days, now.toLocalDate())
        StatTiles(stats, timetable.sessionWord)
        var hidden by rememberSaveable { mutableStateOf(emptyList<String>()) }
        val shown = people.filter { it.first !in hidden }
        val shared = remember(timetable, shown, days, showAhead, now) {
            days.filter { day -> isWorkingDay(timetable, day.date) }.associate { day ->
                val frees = sharedFrees(timetable, shown.filter { isWorkingDay(it.second, day.date) }, day.date)
                // "Still ahead" keeps only the part of each shared free that hasn't happened yet.
                day.date to if (!showAhead) frees else frees.mapNotNull { free ->
                    when {
                        day.date < now.toLocalDate() -> null
                        day.date > now.toLocalDate() -> free
                        else -> (now.hour * 60 + now.minute).let { m -> if (free.time.end <= m) null else free.copy(time = TimeSpan(maxOf(free.time.start, m), free.time.end)) }
                    }
                }
            }
        }
        val groupRows = remember(timetable, groups, days, showAhead, now) {
            if (groups.isEmpty()) emptyList() else days.filter { day -> isWorkingDay(timetable, day.date) }.flatMap { day ->
                groups.flatMap { group ->
                    val working = group.members.filter { isWorkingDay(it.second, day.date) }
                    val frees = groupFrees(timetable, working, day.date)
                    val remaining = if (!showAhead) frees else frees.mapNotNull { free ->
                        when {
                            day.date < now.toLocalDate() -> null
                            day.date > now.toLocalDate() -> free
                            else -> (now.hour * 60 + now.minute).let { m -> if (free.time.end <= m) null else free.copy(time = TimeSpan(maxOf(free.time.start, m), free.time.end)) }
                        }
                    }
                    remaining.map { Triple(day.date, group.name, it) }
                }
            }
        }
        if (people.isNotEmpty() || groups.isNotEmpty()) SharedFreesCard(timetable, people, hidden, { name -> hidden = if (name in hidden) hidden - name else hidden + name }, shared, groupRows, openDay)
        if (stats.bySubject.isNotEmpty()) SubjectBreakdown(stats)
        Text(stringResource(R.string.ah_week_at_glance), style = MaterialTheme.typography.titleMedium)
        WeekGrid(timetable, days, now, openDay, if (people.isEmpty()) emptyMap() else shared)
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun StatTiles(stats: WeekTotals, word: String) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val tileShape = RoundedCornerShape(if (expressive) 30.dp else 20.dp)
    val tiles = listOf(
        Triple("${word.replaceFirstChar(Char::titlecase)}s", stats.sessions.toString(), Triple(MaterialTheme.colorScheme.primaryContainer, MaterialTheme.colorScheme.onPrimaryContainer, MaterialShapes.Cookie9Sided.toShape())),
        Triple(stringResource(R.string.ah_scheduled), durationLabel(stats.sessionMinutes), Triple(MaterialTheme.colorScheme.secondaryContainer, MaterialTheme.colorScheme.onSecondaryContainer, MaterialShapes.Arch.toShape())),
        Triple(stringResource(R.string.ah_free_time), durationLabel(stats.freeMinutes), Triple(MaterialTheme.colorScheme.tertiaryContainer, MaterialTheme.colorScheme.onTertiaryContainer, MaterialShapes.SoftBurst.toShape())),
        Triple(stringResource(R.string.ah_breaks), durationLabel(stats.breakMinutes), Triple(MaterialTheme.colorScheme.surfaceContainerHigh, MaterialTheme.colorScheme.onSurface, MaterialShapes.Clover4Leaf.toShape())),
    )
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        tiles.chunked(2).forEachIndexed { rowIndex, row ->
            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                row.forEachIndexed { colIndex, (label, value, style) ->
                    val isPlain = rowIndex == 1 && colIndex == 1
                    val (bg, fg, shape) = style
                    Surface(
                        Modifier.weight(1f).heightIn(min = 112.dp),
                        shape = tileShape,
                        color = bg,
                        contentColor = fg,
                        border = if (isPlain) BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)) else null,
                    ) {
                        Box(Modifier.fillMaxWidth()) {
                            ExpressiveWatermarkShape(
                                shape = shape,
                                tint = fg.copy(alpha = 0.09f),
                                size = 94.dp,
                                rotationDegrees = if ((rowIndex + colIndex) % 2 == 0) 14f else -14f,
                                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 22.dp, y = 20.dp),
                            )
                            Column(Modifier.padding(16.dp).semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                AnimatedContent(value, label = label, transitionSpec = { fadeIn(TempoMotion.effects()) togetherWith fadeOut(TempoMotion.exit()) }) {
                                    Text(
                                        it,
                                        style = TempoEmphasizedType.heroStat.copy(
                                            fontSize = if (it.length >= 6) 24.sp else 30.sp,
                                            lineHeight = if (it.length >= 6) 28.sp else 34.sp,
                                        ),
                                        maxLines = 1,
                                        softWrap = false,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                                Text(label, style = TempoEmphasizedType.labelEmphasized, color = fg.copy(alpha = 0.82f), maxLines = 1)
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun SubjectBreakdown(stats: WeekTotals) {
    val most = stats.bySubject.maxOf { it.third }.coerceAtLeast(1)
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Surface(shape = RoundedCornerShape(if (expressive) 30.dp else 22.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(14.dp)) {
            Text(stringResource(R.string.ah_by_subject), style = TempoEmphasizedType.titleEmphasized)
            stats.bySubject.forEach { (subject, count, minutes) ->
                val share by animateFloatAsState(minutes.toFloat() / most, TempoMotion.spatial(), label = "share")
                val fill = Color(subject.colour)
                Column(Modifier.semantics(mergeDescendants = true) {}, verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        ExpressiveShapeMedallion(
                            shape = subjectExpressiveShape(subject.name, subject.icon),
                            containerColor = fill,
                            contentColor = subjectForeground(fill),
                            size = 34.dp,
                        ) {
                            subject.icon.vector()?.let { Icon(it, null, Modifier.size(17.dp)) }
                        }
                        Text(subject.name, Modifier.weight(1f), style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(
                            "${countLabel(count, stringResource(R.string.ah_session_word))} · ${durationLabel(minutes)}",
                            style = TempoEmphasizedType.tabularLabel,
                            fontSize = 12.sp,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Box(Modifier.fillMaxWidth().height(12.dp).clip(CircleShape).background(MaterialTheme.colorScheme.surfaceContainerHighest)) {
                        Box(Modifier.fillMaxWidth(share).fillMaxHeight().clip(CircleShape).background(fill))
                    }
                }
            }
        }
    }
}

private const val MinuteHeight = 0.9f

/** Time-aligned week grid. Overlapping blocks share their column side by side. */
@Composable
private fun WeekGrid(timetable: Timetable, days: List<WeekDay>, now: LocalDateTime, openDay: (LocalDate) -> Unit,
    shared: Map<LocalDate, List<SharedFree>> = emptyMap()) {
    // Weekend columns appear only when something happens on them.
    val shown = days.filter { it.date.dayOfWeek.value <= 5 || it.blocks.any { b -> b !is ScheduleBlock.Free } }
    val occupied = shown.flatMap { it.blocks }
    if (occupied.isEmpty()) {
        Text(stringResource(R.string.ah_nothing_this_week), color = MaterialTheme.colorScheme.onSurfaceVariant); return
    }
    val start = (occupied.minOf { it.time.start } / 60) * 60
    val end = ((occupied.maxOf { it.time.end } + 59) / 60) * 60
    val height = ((end - start) * MinuteHeight).dp
    val today = now.toLocalDate()
    val surface = MaterialTheme.colorScheme.surface
    Row(Modifier.fillMaxWidth()) {
        // Hour labels.
        Column(Modifier.width(36.dp)) {
            Spacer(Modifier.height(28.dp))
            Box(Modifier.height(height)) {
                (start until end step 60).forEach { minute ->
                    Text(minuteLabel(minute).take(2), Modifier.offset(y = ((minute - start) * MinuteHeight).dp - 6.dp),
                        style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        shown.forEach { day ->
            val isToday = day.date == today
            val dayName = stringResource(weekdayNameRes(day.date.dayOfWeek.value))
            val openDayDesc = stringResource(R.string.ah_open_day_a11y, dayName, day.date.dayOfMonth)
            Column(Modifier.weight(1f).padding(horizontal = 1.5.dp)) {
                Surface(onClick = { openDay(day.date) }, shape = CircleShape, color = if (isToday) MaterialTheme.colorScheme.primary else Color.Transparent,
                    contentColor = if (isToday) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.fillMaxWidth().height(26.dp).semantics { contentDescription = openDayDesc }) {
                    Box(contentAlignment = Alignment.Center) {
                        Text("${dayName.take(1)} ${day.date.dayOfMonth}", style = MaterialTheme.typography.labelMedium, fontWeight = FontWeight.Bold)
                    }
                }
                Spacer(Modifier.height(2.dp))
                BoxWithConstraints(Modifier.fillMaxWidth().height(height).clip(RoundedCornerShape(10.dp))
                    .background(MaterialTheme.colorScheme.surfaceContainerLow)) {
                    // Shared frees sit behind the blocks as soft bands.
                    shared[day.date].orEmpty().forEach { free ->
                        Box(Modifier.offset(y = ((free.time.start - start) * MinuteHeight).dp).fillMaxWidth().height((free.time.minutes * MinuteHeight).dp)
                            .background(MaterialTheme.colorScheme.tertiary.copy(alpha = .28f)))
                    }
                    val lanes = laneOf(day.blocks.filterNot { it is ScheduleBlock.Free })
                    lanes.forEach { (block, lane, laneCount) ->
                        val colour = when (block) { is ScheduleBlock.Lesson -> Color(block.subject.colour); is ScheduleBlock.Break -> breakColour(block.scheduled.kind); else -> Color.Transparent }
                        val fill = colour.compositeOver(surface)
                        val past = day.date < today || (isToday && block.time.end <= now.hour * 60 + now.minute)
                        val name = when (block) { is ScheduleBlock.Lesson -> block.subject.name; is ScheduleBlock.Break -> block.scheduled.name; else -> "" }
                        val laneWidth = maxWidth / laneCount
                        val blockDesc = stringResource(R.string.ah_week_block_a11y, name, dayName, minuteLabel(block.time.start), minuteLabel(block.time.end))
                        Surface(
                            onClick = { openDay(day.date) },
                            color = fill,
                            contentColor = subjectForeground(fill),
                            shape = RoundedCornerShape(if (block is ScheduleBlock.Break) 100.dp else 12.dp),
                            modifier = Modifier
                                .offset(x = laneWidth * lane, y = ((block.time.start - start) * MinuteHeight).dp)
                                .width(laneWidth)
                                .height(((block.time.minutes * MinuteHeight).dp - 2.dp).coerceAtLeast(6.dp))
                                .padding(1.dp)
                                .alpha(if (past) .5f else 1f)
                                .semantics { contentDescription = blockDesc },
                        ) {
                            if (block is ScheduleBlock.Lesson && block.time.minutes >= 30) Text(name, Modifier.padding(4.dp), style = MaterialTheme.typography.labelSmall,
                                maxLines = (block.time.minutes / 20).coerceIn(1, 4), overflow = TextOverflow.Ellipsis)
                        }
                    }
                    if (isToday) {
                        val minute = now.hour * 60 + now.minute
                        if (minute in start..end) Box(Modifier.offset(y = ((minute - start) * MinuteHeight).dp).fillMaxWidth().height(2.dp).background(MaterialTheme.colorScheme.primary))
                    }
                }
            }
        }
    }
}


/** Greedy lanes for overlapping blocks: returns each block with its lane and the lane count of its cluster. */
private fun laneOf(blocks: List<ScheduleBlock>): List<Triple<ScheduleBlock, Int, Int>> {
    val sorted = blocks.sortedBy { it.time.start }
    val result = mutableListOf<Triple<ScheduleBlock, Int, Int>>()
    var cluster = mutableListOf<Pair<ScheduleBlock, Int>>()
    var clusterEnd = -1
    fun flush() { val count = (cluster.maxOfOrNull { it.second } ?: 0) + 1; cluster.forEach { result += Triple(it.first, it.second, count) }; cluster = mutableListOf() }
    val laneEnds = mutableListOf<Int>()
    sorted.forEach { block ->
        if (block.time.start >= clusterEnd) { flush(); laneEnds.clear() }
        val lane = laneEnds.indexOfFirst { it <= block.time.start }.let { if (it == -1) { laneEnds += 0; laneEnds.lastIndex } else it }
        laneEnds[lane] = block.time.end
        cluster += block to lane
        clusterEnd = maxOf(clusterEnd, block.time.end)
    }
    flush()
    return result
}

/** XP earned this week so far and how far it is to the next level. */
@Composable
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun WeekXp(timetable: Timetable, days: List<WeekDay>, today: LocalDate) {
    val weekXp = remember(timetable, days, today) { days.filter { !it.date.isAfter(today) }.sumOf { Progress.xpForDay(timetable, it.date) } }
    val summary = remember(timetable, today) { Progress.summary(timetable, today) }
    val fraction by animateFloatAsState(summary.levelXp.toFloat() / summary.levelGoal, TempoMotion.spatial(), label = "week xp")
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Surface(
        shape = RoundedCornerShape(if (expressive) 32.dp else 24.dp),
        color = MaterialTheme.colorScheme.tertiaryContainer,
        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
    ) {
        Row(
            Modifier.fillMaxWidth().padding(18.dp).semantics(mergeDescendants = true) {},
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            ExpressiveShapeMedallion(
                shape = if (expressive) MaterialShapes.Cookie9Sided.toShape() else CircleShape,
                containerColor = MaterialTheme.colorScheme.tertiary,
                contentColor = MaterialTheme.colorScheme.onTertiary,
                size = 62.dp,
            ) {
                Column(horizontalAlignment = Alignment.CenterHorizontally) {
                    Text(stringResource(R.string.ah_level_upper), style = TempoEmphasizedType.eyebrow, fontSize = 9.sp)
                    Text(summary.level.toString(), style = TempoEmphasizedType.headlineEmphasized, lineHeight = 26.sp)
                }
            }
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text("+$weekXp XP", style = MaterialTheme.typography.displaySmall.copy(fontSize = 30.sp, lineHeight = 34.sp))
                LinearWavyProgressIndicator(
                    progress = { fraction },
                    modifier = Modifier.fillMaxWidth(),
                    color = MaterialTheme.colorScheme.onTertiaryContainer,
                    trackColor = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = .2f),
                    waveSpeed = 0.dp,
                )
                Text(
                    stringResource(R.string.ah_earned_week_to_level, summary.levelGoal - summary.levelXp, summary.level + 1),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.85f),
                )
            }
        }
    }
}

/** Who's free when you are this week, with people you can toggle in and out. */
@OptIn(ExperimentalLayoutApi::class)
@Composable
private fun SharedFreesCard(timetable: Timetable, people: List<Pair<String, Timetable>>, hidden: List<String>, toggle: (String) -> Unit,
    shared: Map<LocalDate, List<SharedFree>>, groupRows: List<Triple<LocalDate, String, GroupFree>>, openDay: (LocalDate) -> Unit) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Surface(shape = RoundedCornerShape(if (expressive) 30.dp else 22.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(stringResource(R.string.ah_frees_you_share), style = TempoEmphasizedType.titleEmphasized)
            if (people.isNotEmpty()) FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                people.map { it.first }.distinct().forEach { name ->
                    FilterChip(name !in hidden, { toggle(name) }, label = { Text(name, style = TempoEmphasizedType.labelEmphasized) }, leadingIcon = {
                        ScallopedInitial(name, size = 20.dp)
                    })
                }
            }
            val rows = shared.entries.sortedBy { it.key }.flatMap { (day, frees) -> frees.map { day to it } }
            val totalRows = groupRows.size + rows.size
            if (totalRows == 0) {
                Text(stringResource(R.string.ah_no_shared_frees_week), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            } else {
                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                    groupRows.forEachIndexed { idx, (day, groupName, free) ->
                        val container = if (free.everyoneFree) MaterialTheme.colorScheme.tertiaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh
                        val content = if (free.everyoneFree) MaterialTheme.colorScheme.onTertiaryContainer else MaterialTheme.colorScheme.onSurface
                        val secondary = if (free.everyoneFree) MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = .82f) else MaterialTheme.colorScheme.onSurfaceVariant
                        val groupHeadline = if (free.everyoneFree) stringResource(R.string.as_everyone_in_group, groupName)
                        else stringResource(R.string.as_n_of_m_in_group, free.freePeople.size + 1, free.totalMembers + 1, groupName)
                        ExpressiveSegmentedRow(
                            index = idx,
                            count = totalRows,
                            onClick = { openDay(day) },
                            containerColor = container,
                            contentColor = content,
                            outerRadius = 20.dp,
                            innerRadius = 6.dp,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("${stringResource(weekdayNameRes(day.dayOfWeek.value))} · ${freeTimeLabel(timetable, free.time)}", style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                Text("$groupHeadline · ${durationLabel(free.time.minutes)}", style = MaterialTheme.typography.bodySmall, color = secondary)
                            }
                            PeopleFree(free.freePeople, showText = false)
                        }
                    }
                    rows.forEachIndexed { offset, (day, free) ->
                        ExpressiveSegmentedRow(
                            index = groupRows.size + offset,
                            count = totalRows,
                            onClick = { openDay(day) },
                            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            outerRadius = 20.dp,
                            innerRadius = 6.dp,
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("${stringResource(weekdayNameRes(day.dayOfWeek.value))} · ${freeTimeLabel(timetable, free.time)}", style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                Text(stringResource(R.string.ah_duration_with_people, durationLabel(free.time.minutes), localizedPeopleList(free.people)), style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                            PeopleFree(free.people, showText = false)
                        }
                    }
                }
            }
        }
    }
}

/**
 * Days switched off in day hours, holidays and closed days don't count for shared frees. A
 * working day that simply has no sessions does.
 */
private fun isWorkingDay(timetable: Timetable, date: LocalDate): Boolean {
    val exception = timetable.exceptions.firstOrNull { it.date == date.toString() }
    if (exception != null) return !exception.closed
    if (timetable.holidays.any { !date.isBefore(LocalDate.parse(it.startDate)) && !date.isAfter(LocalDate.parse(it.endDate)) }) return false
    return timetable.days.any { it.day == date.dayOfWeek.value }
}
