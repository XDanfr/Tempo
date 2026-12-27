package cc.xdan.tempo.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.splitSession
import java.util.UUID

@Composable
fun SessionEditor(timetable: Timetable, existing: Session?, initialDay: Int, initialTime: TimeSpan? = null,
    onDismiss: () -> Unit, onSave: (Session) -> Unit, onDelete: (String) -> Unit, onAddSubject: (Subject) -> Unit,
    initialCycleWeek: Int = 1, dated: Boolean = false, onSplit: (List<Session>) -> Unit = {}, scopeControls: (@Composable () -> Unit)? = null) {
    var addingSubject by remember { mutableStateOf(false) }
    if (timetable.subjects.isEmpty()) {
        EditorSheet(stringResource(R.string.ap_session_first_title), onDismiss) {
            Text(stringResource(R.string.ap_session_first_body))
            Button(onClick = { addingSubject = true }) { Text(stringResource(R.string.ap_session_add_subject_activity)) }
        }
        if (addingSubject) SubjectEditor(null, 0, { addingSubject = false }, { onAddSubject(it); addingSubject = false }, {})
        return
    }
    val id = rememberSaveable { existing?.id ?: UUID.randomUUID().toString() }
    var subject by rememberSaveable { mutableStateOf(existing?.subjectId ?: timetable.subjects.first().id) }
    // New sessions start with a quick subject pick that adds it straight away; tap it afterwards for the details.
    var quick by rememberSaveable { mutableStateOf(existing == null) }
    if (quick) {
        val quickDay = initialDay
        val quickWeek = if (dated || timetable.cycle.weeks <= 1) null else initialCycleWeek
        EditorSheet(stringResource(R.string.ap_session_quick_title, timetable.sessionWord, stringResource(weekdayShortRes(quickDay))), onDismiss) {
            Text(stringResource(R.string.ap_session_quick_body),
                style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
            @OptIn(ExperimentalLayoutApi::class)
            FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                timetable.subjects.forEach { item ->
                    Surface(onClick = {
                        val time = initialTime ?: nextFreeSlot(timetable, quickDay, quickWeek)
                        onSave(Session(id, item.id, quickDay, time, "", "", quickWeek))
                    }, shape = androidx.compose.foundation.shape.CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                        Row(Modifier.padding(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 6.dp), verticalAlignment = androidx.compose.ui.Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                            SubjectBadge(item, 32); Text(item.name, style = MaterialTheme.typography.titleSmall)
                        }
                    }
                }
                AssistChip(onClick = { addingSubject = true }, label = { Text(stringResource(R.string.ap_common_new)) }, leadingIcon = { Icon(androidx.compose.material.icons.Icons.Outlined.Add, null) },
                    modifier = Modifier.height(44.dp))
            }
            TextButton(onClick = { quick = false }) { Text(stringResource(R.string.ap_session_set_time_details)) }
        }
        if (addingSubject) SubjectEditor(null, 0, { addingSubject = false }, { onAddSubject(it); addingSubject = false }, {})
        return
    }
    var day by rememberSaveable { mutableIntStateOf(existing?.day ?: initialDay) }
    var week by rememberSaveable { mutableIntStateOf(existing?.cycleWeek ?: if (existing == null && timetable.cycle.weeks > 1) initialCycleWeek else 0) }
    val startingTime = existing?.time ?: initialTime ?: timetable.periods.firstOrNull()?.time ?: TimeSpan(540, 630)
    var splitAt by rememberSaveable { mutableStateOf(minuteLabel(startingTime.start + startingTime.minutes / 2)) }
    var start by rememberSaveable { mutableStateOf(minuteLabel(startingTime.start)) }
    var end by rememberSaveable { mutableStateOf(minuteLabel(startingTime.end)) }
    var location by rememberSaveable { mutableStateOf(existing?.location ?: "") }
    var notes by rememberSaveable { mutableStateOf(existing?.notes ?: "") }
    val time = validSpan(start, end)
    val candidate = time?.let { Session(id, subject, if (dated) initialDay else day, it, location.trim(), notes.trim(), if (dated || week == 0) null else week) }
    val overlapsSession = candidate != null && ScheduleResolver.conflicts(timetable.sessions.filterNot { it.id == id } + candidate).any { it.first.id == id || it.second.id == id }
    val overlapsBreak = time != null && timetable.breaks.any { day in it.days && (week == 0 || it.cycleWeek == null || week == it.cycleWeek) && time.start < it.time.end && it.time.start < time.end }
    val initial = remember { candidate }
    val dayLabels = (1..7).associateWith { stringResource(weekdayNameRes(it)) }
    val everyWeekLabel = stringResource(R.string.ap_common_every_week)
    val weekLabels = (1..timetable.cycle.weeks).associateWith { stringResource(R.string.ap_common_week_n, it) }
    val customTimesLabel = stringResource(R.string.ap_session_custom_times)
    val selectedSubject = timetable.subjects.first { it.id == subject }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val previewFill = Color(selectedSubject.colour).compositeOver(MaterialTheme.colorScheme.surface)
    val previewFg = subjectForeground(previewFill)
    EditorSheet(if (existing == null) stringResource(R.string.ap_session_add_word, timetable.sessionWord) else stringResource(R.string.ap_session_edit_word, timetable.sessionWord), onDismiss,
        confirm = { candidate?.let(onSave) }, enabled = candidate != null, dirty = candidate != initial) {
        Surface(
            shape = RoundedCornerShape(if (expressive) 24.dp else 18.dp),
            color = previewFill,
            contentColor = previewFg,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                ExpressiveShapeMedallion(
                    shape = subjectExpressiveShape(selectedSubject.name, selectedSubject.icon),
                    containerColor = previewFg.copy(alpha = 0.14f),
                    contentColor = previewFg,
                    size = 44.dp,
                ) {
                    val vec = selectedSubject.icon.vector()
                    if (vec != null) Icon(vec, null, Modifier.size(22.dp))
                    else Text(selectedSubject.name.take(1).uppercase(), style = TempoEmphasizedType.titleEmphasized)
                }
                Column(Modifier.weight(1f)) {
                    Text(selectedSubject.name, style = TempoEmphasizedType.titleEmphasized, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    Text(
                        buildString {
                            append(dayLabels.getValue(if (dated) initialDay else day))
                            append(" · $start–$end")
                            if (location.isNotBlank()) append(" · $location")
                        },
                        style = TempoEmphasizedType.tabularLabel,
                        color = previewFg.copy(alpha = 0.88f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
        scopeControls?.invoke()
        SubjectPickerField(stringResource(R.string.ap_session_subject_activity), subject, timetable.subjects) { subject = it }
        if (dated) {
            if (scopeControls == null) Text(stringResource(R.string.ap_session_only_this_date))
        } else {
            Text(stringResource(R.string.ap_common_day), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
            Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                (1..7).forEach { d ->
                    val picked = day == d
                    val corner by animateDpAsState(if (picked && expressive) 12.dp else 21.dp, TempoMotion.fastSpatial(), label = "sessDayCorner")
                    val bg by animateColorAsState(if (picked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "sessDayBg")
                    val fg by animateColorAsState(if (picked) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant, TempoMotion.effects(), label = "sessDayFg")
                    ExpressiveSurface(
                        onClick = { day = d },
                        shape = RoundedCornerShape(corner),
                        color = bg,
                        contentColor = fg,
                        modifier = Modifier.height(42.dp).widthIn(min = 46.dp),
                    ) {
                        Box(Modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                            Text(stringResource(weekdayShortRes(d)), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
                        }
                    }
                }
            }
            if (timetable.cycle.weeks > 1) {
                ExpressiveConnectedGroup(
                    options = (0..timetable.cycle.weeks).toList(),
                    selectedOption = week,
                    onSelect = { week = it },
                    label = { if (it == 0) everyWeekLabel else weekLabels.getValue(it) },
                    minHeight = 42.dp,
                )
            }
        }
        if (timetable.periods.isNotEmpty()) {
            val selected = timetable.periods.firstOrNull { it.time == time }?.id ?: "custom"
            ChoiceField(stringResource(R.string.ap_session_usual_period), selected, listOf("custom") + timetable.periods.map { it.id }, { key ->
                timetable.periods.firstOrNull { it.id == key }?.let { "${it.name} · ${minuteLabel(it.time.start)}–${minuteLabel(it.time.end)}" } ?: customTimesLabel
            }, { key -> timetable.periods.firstOrNull { it.id == key }?.let { start = minuteLabel(it.time.start); end = minuteLabel(it.time.end); if (location.isBlank() && it.location.isNotBlank()) location = it.location } })
        }
        TimeFields(start, end, { start = it }, { end = it })
        if (overlapsSession || overlapsBreak) Text(stringResource(R.string.ap_session_overlap_warning), color = MaterialTheme.colorScheme.error)
        val hours = timetable.days.firstOrNull { it.day == day }?.time
        if (time != null && (hours == null || time.start < hours.start || time.end > hours.end)) Text(stringResource(R.string.ap_session_outside_hours), style = MaterialTheme.typography.bodySmall)
        OutlinedTextField(location, { location = it }, label = { Text(stringResource(R.string.ap_session_location_override)) }, placeholder = { Text(selectedSubject.location) }, singleLine = true, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth())
        OutlinedTextField(notes, { notes = it }, label = { Text(stringResource(R.string.ap_session_notes)) }, minLines = 2, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth())
        if (existing != null) {
            OutlinedButton(onClick = { candidate?.let { onSave(it.copy(id = UUID.randomUUID().toString())) } }, enabled = candidate != null, shape = CircleShape) { Text(stringResource(R.string.ap_session_duplicate)) }
            TimeField(stringResource(R.string.ap_session_split_at), splitAt, { splitAt = it })
            val minute = parseMinute(splitAt)
            OutlinedButton(onClick = { candidate?.let { onSplit(splitSession(it, minute!!, UUID.randomUUID().toString())) } },
                enabled = candidate != null && minute != null && minute > candidate.time.start && minute < candidate.time.end, shape = CircleShape) { Text(stringResource(R.string.ap_session_split)) }
            DeleteButton(stringResource(R.string.ap_session_delete), { onDelete(id) })
        }
    }
}

/** The first period with nothing in it that day, or the hour after the day's last session. */
fun nextFreeSlot(timetable: Timetable, day: Int, week: Int?): TimeSpan {
    val taken = timetable.sessions.filter { it.day == day && (week == null || it.cycleWeek == null || it.cycleWeek == week) }.map { it.time }
    fun free(span: TimeSpan) = taken.none { span.start < it.end && it.start < span.end }
    timetable.periods.map { it.time }.sortedBy { it.start }.firstOrNull(::free)?.let { return it }
    val length = taken.lastOrNull()?.minutes ?: 60
    val start = taken.maxOfOrNull { it.end } ?: timetable.days.firstOrNull { it.day == day }?.time?.start ?: 540
    val from = start.coerceAtMost(24 * 60 - length)
    return TimeSpan(from, (from + length).coerceAtMost(24 * 60))
}
