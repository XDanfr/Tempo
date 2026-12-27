package cc.xdan.tempo.ui

import androidx.annotation.StringRes
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.subjectForeground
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
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    EditorSheet(if (existing == null) stringResource(R.string.ap_break_add_title) else stringResource(R.string.ap_break_edit_title), dismiss,
        confirm = { span?.let { save(ScheduledBreak(id, name.trim(), if (dated) listOf(initialDay!!) else selectedDays, it, kind, if (dated || week == 0) null else week)) } }, enabled = span != null && name.isNotBlank() && selectedDays.isNotEmpty(),
        dirty = draft != initial) {
        scopeControls?.invoke()
        Text(stringResource(R.string.ap_break_type), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
            BreakKind.entries.chunked(2).forEach { pair ->
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    pair.forEach { option ->
                        val picked = kind == option
                        val fill = breakColour(option).compositeOver(MaterialTheme.colorScheme.surface)
                        val fg = subjectForeground(fill)
                        ExpressiveSurface(
                            onClick = {
                                if (name == kindLabels.getValue(kind) || name == kind.label()) name = kindLabels.getValue(option)
                                kind = option
                            },
                            shape = RoundedCornerShape(if (expressive) 20.dp else 14.dp),
                            color = if (picked) fill else MaterialTheme.colorScheme.surfaceContainerHigh,
                            contentColor = if (picked) fg else MaterialTheme.colorScheme.onSurface,
                            border = if (picked) BorderStroke(2.dp, fg.copy(alpha = 0.45f)) else null,
                            modifier = Modifier.weight(1f),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 12.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                ExpressiveShapeMedallion(
                                    shape = breakExpressiveShape(option),
                                    containerColor = if (picked) fg.copy(alpha = 0.16f) else fill,
                                    contentColor = if (picked) fg else subjectForeground(fill),
                                    size = 34.dp,
                                ) {
                                    option.icon().vector()?.let { Icon(it, null, Modifier.size(18.dp)) }
                                }
                                Text(kindLabels.getValue(option), style = TempoEmphasizedType.labelEmphasized, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }
        }
        OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.library_name)) }, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth(), singleLine = true)
        TimeFields(start, end, { start = it }, { end = it })
        if (dated) Text(stringResource(R.string.ap_break_only_this_date)) else {
        if (timetable.cycle.weeks > 1) {
            ExpressiveConnectedGroup(
                options = (0..timetable.cycle.weeks).toList(),
                selectedOption = week,
                onSelect = { week = it },
                label = { if (it == 0) everyWeekLabel else weekLabels.getValue(it) },
                minHeight = 42.dp,
            )
        }
        Text(stringResource(R.string.ap_break_repeats_on), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(Modifier.horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            (1..7).forEach { day ->
                val picked = day in selectedDays
                val corner by animateDpAsState(if (picked && expressive) 12.dp else 21.dp, TempoMotion.fastSpatial(), label = "breakDayCorner")
                val bg by animateColorAsState(if (picked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "breakDayBg")
                val fg by animateColorAsState(if (picked) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant, TempoMotion.effects(), label = "breakDayFg")
                ExpressiveSurface(
                    onClick = { days = (if (picked) selectedDays - day else selectedDays + day).sorted().joinToString(",") },
                    shape = RoundedCornerShape(corner),
                    color = bg,
                    contentColor = fg,
                    modifier = Modifier.height(42.dp).widthIn(min = 46.dp),
                ) {
                    Box(Modifier.padding(horizontal = 12.dp), contentAlignment = Alignment.Center) {
                        Text(stringResource(weekdayShortRes(day)), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
                    }
                }
            }
        }
        }
        if (overlaps) Text(stringResource(R.string.ap_break_overlap_warning), color = MaterialTheme.colorScheme.error)
        Text(stringResource(R.string.ap_break_helper), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        if (existing != null) DeleteButton(stringResource(R.string.ap_break_delete), { delete(id) })
    }
}
