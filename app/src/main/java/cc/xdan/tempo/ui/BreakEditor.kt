package cc.xdan.tempo.ui

import androidx.annotation.StringRes
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*
import java.util.UUID

fun BreakKind.label(): String = when (this) { BreakKind.BREAK -> "Break"; BreakKind.LUNCH -> "Lunch"; BreakKind.CHANGEOVER -> "Changeover"; BreakKind.CUSTOM -> "Custom" }
@StringRes fun BreakKind.labelRes(): Int = when (this) { BreakKind.BREAK -> R.string.ap_break_kind_break; BreakKind.LUNCH -> R.string.ap_break_kind_lunch; BreakKind.CHANGEOVER -> R.string.ap_break_kind_changeover; BreakKind.CUSTOM -> R.string.ap_break_kind_custom }
fun BreakKind.icon(): SubjectIcon = when (this) { BreakKind.BREAK -> SubjectIcon.BREAK; BreakKind.LUNCH -> SubjectIcon.LUNCH; BreakKind.CHANGEOVER -> SubjectIcon.CHANGEOVER; BreakKind.CUSTOM -> SubjectIcon.TIME }

@Composable
fun BreakEditor(timetable: Timetable, existing: ScheduledBreak? = null, initialDay: Int? = null, initialTime: TimeSpan? = null,
    dismiss: () -> Unit, save: (ScheduledBreak) -> Unit, delete: (String) -> Unit,
    initialCycleWeek: Int = 1, dated: Boolean = false, scopeControls: (@Composable () -> Unit)? = null) {
    val id = rememberSaveable { existing?.id ?: UUID.randomUUID().toString() }
    var kind by rememberSaveable { mutableStateOf(existing?.kind ?: BreakKind.BREAK) }
    val defaultBreakName = stringResource(R.string.ap_break_kind_break)
    var name by rememberSaveable { mutableStateOf(existing?.name ?: defaultBreakName) }
    var days by rememberSaveable { mutableStateOf((existing?.days ?: initialDay?.let { listOf(it) } ?: timetable.days.map { it.day }).joinToString(",")) }
    val selectedDays = days.split(",").mapNotNull { it.toIntOrNull() }
    val time = existing?.time ?: initialTime ?: TimeSpan(630, 645)
    var start by rememberSaveable { mutableStateOf(minuteLabel(time.start)) }
    var end by rememberSaveable { mutableStateOf(minuteLabel(time.end)) }
    var week by rememberSaveable { mutableIntStateOf(existing?.cycleWeek ?: if (existing == null && timetable.cycle.weeks > 1) initialCycleWeek else 0) }
    val span = validSpan(start, end)
    val overlaps = span != null && (timetable.sessions.any { (week == 0 || it.cycleWeek == null || week == it.cycleWeek) && it.day in selectedDays && it.time.start < span.end && span.start < it.time.end } ||
        timetable.breaks.any { (week == 0 || it.cycleWeek == null || week == it.cycleWeek) && it.id != id && it.days.any { d -> d in selectedDays } && it.time.start < span.end && span.start < it.time.end })
    val draft = listOf(kind, name.trim(), selectedDays, span, week)
    val initial = remember { draft }
    val kindLabels = BreakKind.entries.associateWith { stringResource(it.labelRes()) }
    val everyWeekLabel = stringResource(R.string.ap_common_every_week)
    val weekLabels = (1..timetable.cycle.weeks).associateWith { stringResource(R.string.ap_common_week_n, it) }
    EditorSheet(if (existing == null) stringResource(R.string.ap_break_add_title) else stringResource(R.string.ap_break_edit_title), dismiss,
        confirm = { span?.let { save(ScheduledBreak(id, name.trim(), if (dated) listOf(initialDay!!) else selectedDays, it, kind, if (dated || week == 0) null else week)) } }, enabled = span != null && name.isNotBlank() && selectedDays.isNotEmpty(),
        dirty = draft != initial) {
        scopeControls?.invoke()
        ChoiceField(stringResource(R.string.ap_break_type), kind, BreakKind.entries, { kindLabels.getValue(it) }, { chosen -> if (name == kindLabels.getValue(kind) || name == kind.label()) name = kindLabels.getValue(chosen); kind = chosen })
        OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.library_name)) }, modifier = Modifier.fillMaxWidth(), singleLine = true)
        TimeFields(start, end, { start = it }, { end = it })
        if (dated) Text(stringResource(R.string.ap_break_only_this_date)) else {
        if (timetable.cycle.weeks > 1) ChoiceField(stringResource(R.string.ap_common_cycle_week), week, (0..timetable.cycle.weeks).toList(), { if (it == 0) everyWeekLabel else weekLabels.getValue(it) }, { week = it })
        Text(stringResource(R.string.ap_break_repeats_on), style = MaterialTheme.typography.labelLarge)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            (1..7).forEach { day -> FilterChip(day in selectedDays, {
                days = (if (day in selectedDays) selectedDays - day else selectedDays + day).sorted().joinToString(",")
            }, label = { Text(stringResource(weekdayShortRes(day))) }) }
        }
        }
        if (overlaps) Text(stringResource(R.string.ap_break_overlap_warning), color = MaterialTheme.colorScheme.error)
        Text(stringResource(R.string.ap_break_helper), style = MaterialTheme.typography.bodySmall)
        if (existing != null) DeleteButton(stringResource(R.string.ap_break_delete), { delete(id) })
    }
}
