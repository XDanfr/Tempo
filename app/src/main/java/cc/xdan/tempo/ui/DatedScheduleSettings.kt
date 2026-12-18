package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.selection.toggleable
import androidx.compose.material3.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.unit.dp
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import cc.xdan.tempo.R
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.replacementDay
import java.time.LocalDate
import java.util.UUID

@Composable
fun DatedScheduleSettings(timetable: Timetable, update: ((Timetable) -> Timetable) -> Unit) {
    var cycleEditor by remember { mutableStateOf(false) }
    var holidayEditor by remember { mutableStateOf(false) }
    var holiday by remember { mutableStateOf<Holiday?>(null) }
    var exceptionEditor by remember { mutableStateOf(false) }
    var exception by remember { mutableStateOf<DatedException?>(null) }
    var batchEditor by remember { mutableStateOf(false) }
    Column {
        SettingsHeader(stringResource(R.string.ah_weeks))
        SettingsRow(Icons.Outlined.Autorenew, stringResource(R.string.dates_week_cycle), if (timetable.cycle.weeks == 1) stringResource(R.string.ah_every_week_same) else stringResource(R.string.ah_weeks_from, timetable.cycle.weeks, friendlyDate(timetable.cycle.anchorDate))) { cycleEditor = true }
        SettingsRow(Icons.Outlined.EditCalendar, stringResource(R.string.ah_your_week)) { batchEditor = true }
        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        SettingsHeader(stringResource(R.string.dates_holidays))
        timetable.holidays.forEach { item ->
            SettingsRow(Icons.Outlined.BeachAccess, item.name, "${friendlyDate(item.startDate)} – ${friendlyDate(item.endDate)}") { holiday = item; holidayEditor = true }
        }
        SettingsRow(Icons.Outlined.Add, stringResource(R.string.ah_add_holiday), chevron = false) { holiday = null; holidayEditor = true }
        HorizontalDivider(Modifier.padding(vertical = 8.dp))
        SettingsHeader(stringResource(R.string.ah_one_off_days))
        timetable.exceptions.sortedBy { it.date }.forEach { item ->
            SettingsRow(if (item.closed) Icons.Outlined.EventBusy else Icons.Outlined.Event, item.name.ifBlank { if (item.closed) stringResource(R.string.dates_day_off) else stringResource(R.string.ah_different_day) }, friendlyDate(item.date)) { exception = item; exceptionEditor = true }
        }
        SettingsRow(Icons.Outlined.Add, stringResource(R.string.ah_add_one_off_day), chevron = false) { exception = null; exceptionEditor = true }
    }
    if (cycleEditor) {
        var weeks by rememberSaveable { mutableStateOf(timetable.cycle.weeks.toString()) }
        var anchor by rememberSaveable { mutableStateOf(timetable.cycle.anchorDate) }
        val count = weeks.toIntOrNull()
        val highest = (timetable.sessions.mapNotNull { it.cycleWeek } + timetable.breaks.mapNotNull { it.cycleWeek }).maxOrNull() ?: 1
        val valid = count != null && count in highest..52 && validDate(anchor) != null
        EditorSheet(stringResource(R.string.ah_repeating_weeks), { cycleEditor = false }, confirm = {
            update { it.copy(schemaVersion = 3, cycle = WeekCycle(count!!, anchor)) }; cycleEditor = false
        }, enabled = valid) {
            CycleWeekFields(weeks, { weeks = it })
            DateField(stringResource(R.string.ah_date_in_week_1), anchor) { anchor = it }
            Text(stringResource(R.string.ah_repeating_weeks_desc))
            if (count != null && count < highest) Text(stringResource(R.string.ah_shorten_cycle_warn, highest), color = MaterialTheme.colorScheme.error)
        }
    }
    if (holidayEditor) {
        val id = rememberSaveable { holiday?.id ?: UUID.randomUUID().toString() }
        var name by rememberSaveable { mutableStateOf(holiday?.name ?: "") }
        var start by rememberSaveable { mutableStateOf(holiday?.startDate ?: LocalDate.now().toString()) }
        var end by rememberSaveable { mutableStateOf(holiday?.endDate ?: start) }
        val a = validDate(start); val b = validDate(end)
        EditorSheet(stringResource(R.string.ah_holiday), { holidayEditor = false }, confirm = {
            val item = Holiday(id, name.trim(), start, end)
            update { it.copy(holidays = it.holidays.filterNot { h -> h.id == id } + item) }; holidayEditor = false
        }, enabled = name.isNotBlank() && a != null && b != null && !b.isBefore(a)) {
            OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.ah_holiday_name)) }, modifier = Modifier.fillMaxWidth())
            DateField(stringResource(R.string.ah_first_day_included), start) { start = it }
            DateField(stringResource(R.string.ah_last_day_included), end) { end = it }
            if (a != null && b != null && b.isBefore(a)) Text(stringResource(R.string.ah_last_day_error), color = MaterialTheme.colorScheme.error)
            if (holiday != null) DeleteButton(stringResource(R.string.ah_delete_holiday), { update { it.copy(holidays = it.holidays.filterNot { h -> h.id == id }) }; holidayEditor = false })
        }
    }
    if (exceptionEditor) {
        var date by rememberSaveable { mutableStateOf(exception?.date ?: LocalDate.now().toString()) }
        var name by rememberSaveable { mutableStateOf(exception?.name ?: "") }
        var closed by rememberSaveable { mutableStateOf(exception?.closed ?: true) }
        val parsed = validDate(date)
        val duplicate = timetable.exceptions.any { it.date == date && it.date != exception?.date }
        EditorSheet(stringResource(R.string.ah_dated_exception), { exceptionEditor = false }, confirm = {
            val original = exception
            val chosenDate = date
            val chosenName = name.trim()
            val chosenClosed = closed
            update { table ->
                val replacement = if (chosenClosed) DatedException(chosenDate, chosenName, closed = true)
                else if (original != null && !original.closed) original.copy(name = chosenName)
                else table.copy(exceptions = table.exceptions.filterNot { it.date == chosenDate }, holidays = emptyList()).replacementDay(LocalDate.parse(chosenDate)).copy(name = chosenName)
                table.copy(exceptions = table.exceptions.filterNot { it.date == original?.date || it.date == chosenDate } + replacement)
            }; exceptionEditor = false
        }, enabled = parsed != null && !duplicate) {
            if (exception == null) DateField(stringResource(R.string.ah_date), date) { date = it } else Text(date)
            OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.ah_reason_label_optional)) }, modifier = Modifier.fillMaxWidth())
            Row(Modifier.fillMaxWidth().hapticToggleable(closed, role = Role.Switch) { closed = it }, verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.dates_day_off), Modifier.weight(1f)); Switch(closed, null)
            }
            Text(if (closed) stringResource(R.string.ah_closed_desc) else stringResource(R.string.ah_open_exception_desc))
            if (duplicate) Text(stringResource(R.string.ah_duplicate_exception_error), color = MaterialTheme.colorScheme.error)
            if (exception != null) DeleteButton(stringResource(R.string.ah_delete_exception_restore), {
                val originalDate = exception!!.date
                update { it.copy(exceptions = it.exceptions.filterNot { e -> e.date == originalDate }) }; exceptionEditor = false
            })
        }
    }
    if (batchEditor) EditorSheet(stringResource(R.string.ah_your_week), { batchEditor = false }) { WeekBuilder(timetable, update, tapToEdit = true) }
}
