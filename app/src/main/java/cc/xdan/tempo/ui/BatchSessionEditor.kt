package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.*

@Composable
fun BatchSessionEditor(table: Timetable, update: ((Timetable) -> Timetable) -> Unit, dismiss: () -> Unit) {
    var selected by rememberSaveable { mutableStateOf(emptyList<String>()) }
    var shift by rememberSaveable { mutableStateOf("0") }
    var day by rememberSaveable { mutableIntStateOf(0) }
    var week by rememberSaveable { mutableIntStateOf(-1) }
    var changeLocation by rememberSaveable { mutableStateOf(false) }
    var location by rememberSaveable { mutableStateOf("") }
    val minutes = shift.toIntOrNull()
    val change = minutes?.let { SessionBatchEdit(it, day.takeIf { d -> d != 0 }, week != -1, week.takeIf { w -> w > 0 }, if (changeLocation) location.trim() else null) }
    val preview = change?.let { runCatching { it.apply(table, selected.toSet()) }.getOrNull() }
    val hasChange = preview != null && preview != table
    val dayLabels = (1..7).associateWith { stringResource(weekdayNameRes(it)) }
    val keepDaysLabel = stringResource(R.string.ap_batch_keep_days)
    val keepWeeksLabel = stringResource(R.string.ap_batch_keep_weeks)
    val everyWeekLabel = stringResource(R.string.ap_common_every_week)
    val weekLabels = (1..table.cycle.weeks).associateWith { stringResource(R.string.ap_common_week_n, it) }
    EditorSheet(stringResource(R.string.ap_batch_title), dismiss, confirm = {
        update { change!!.apply(it, selected.toSet()) }; dismiss()
    }, confirmLabel = stringResource(R.string.ap_batch_apply), enabled = hasChange) {
        Text(stringResource(R.string.ap_batch_desc))
        TextButton(onClick = { selected = if (selected.size == table.sessions.size) emptyList() else table.sessions.map { it.id } }) {
            Text(if (selected.size == table.sessions.size) stringResource(R.string.ap_batch_clear_selection) else stringResource(R.string.ap_batch_select_all))
        }
        table.sessions.sortedWith(compareBy<Session> { it.day }.thenBy { it.time.start }).forEach { session ->
            val weekText = session.cycleWeek?.let { stringResource(R.string.ap_batch_week_lower, it) } ?: stringResource(R.string.ap_batch_every_week_lower)
            Row(Modifier.fillMaxWidth().hapticToggleable(session.id in selected) { checked -> selected = if (checked) selected + session.id else selected - session.id }, verticalAlignment = Alignment.CenterVertically) {
                Checkbox(session.id in selected, null)
                Text("${table.subjects.first { it.id == session.subjectId }.name} · ${stringResource(weekdayShortRes(session.day))} ${minuteLabel(session.time.start)} · $weekText")
            }
        }
        Text(stringResource(R.string.ap_batch_selected_count, selected.size), style = MaterialTheme.typography.titleMedium)
        OutlinedTextField(shift, { shift = it }, label = { Text(stringResource(R.string.ap_batch_shift_label)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
        ChoiceField(stringResource(R.string.ap_batch_move_to_day), day, (0..7).toList(), { if (it == 0) keepDaysLabel else dayLabels.getValue(it) }, { day = it })
        if (table.cycle.weeks > 1) ChoiceField(stringResource(R.string.ap_common_cycle_week), week, (-1..table.cycle.weeks).toList(), {
            when (it) { -1 -> keepWeeksLabel; 0 -> everyWeekLabel; else -> weekLabels.getValue(it) }
        }, { week = it })
        Row(Modifier.fillMaxWidth().hapticToggleable(changeLocation, role = Role.Switch) { changeLocation = it }, verticalAlignment = Alignment.CenterVertically) { Text(stringResource(R.string.ap_batch_replace_location), Modifier.weight(1f)); Switch(changeLocation, null) }
        if (changeLocation) OutlinedTextField(location, { location = it }, label = { Text(stringResource(R.string.ap_batch_new_location)) }, modifier = Modifier.fillMaxWidth())
        if (selected.isNotEmpty() && preview == null) Text(stringResource(R.string.ap_batch_invalid_times), color = MaterialTheme.colorScheme.error)
        if (preview != null && ScheduleResolver.conflicts(preview.sessions).any { it.first.id in selected || it.second.id in selected }) Text(stringResource(R.string.ap_batch_overlap_warning), color = MaterialTheme.colorScheme.error)
    }
}
