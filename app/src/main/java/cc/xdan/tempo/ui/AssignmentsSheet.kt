package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.Checkbox
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.IconButton
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.text.style.TextDecoration
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.Assignment
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.model.parseMinute
import java.time.LocalDate
import java.util.UUID

private enum class AssignmentFilter(val label: String) {
    UPCOMING("Upcoming"),
    OVERDUE("Overdue"),
    COMPLETED("Done"),
}

/**
 * Clean M3 Expressive Homework & Assignments sheet backed by `Timetable.assignments`.
 */
@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun AssignmentsSheet(
    timetable: Timetable,
    onUpdate: ((Timetable) -> Timetable) -> Unit,
    onDismiss: () -> Unit,
) {
    val today = remember(TempoClock.revision) { TempoClock.localDate() }
    var filter by rememberSaveable { mutableStateOf(AssignmentFilter.UPCOMING) }
    var editing by remember { mutableStateOf<Assignment?>(null) }
    var creating by remember { mutableStateOf(false) }
    val subjectsById = remember(timetable.subjects) { timetable.subjects.associateBy { it.id } }
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)

    val filtered = remember(timetable.assignments, filter, today) {
        timetable.assignments
            .filter { item ->
                val due = runCatching { LocalDate.parse(item.dueDate) }.getOrNull() ?: today
                when (filter) {
                    AssignmentFilter.COMPLETED -> item.completed
                    AssignmentFilter.OVERDUE -> !item.completed && due.isBefore(today)
                    AssignmentFilter.UPCOMING -> !item.completed && !due.isBefore(today)
                }
            }
            .sortedWith(compareBy({ it.dueDate }, { it.dueMinute ?: 1440 }, { it.title.lowercase() }))
    }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        sheetGesturesEnabled = true,
        dragHandle = { BottomSheetDefaults.DragHandle() },
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "header") {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    ExpressiveShapeMedallion(
                        shape = CachedExpressiveShapes.Cookie6Sided,
                        containerColor = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        size = 44.dp,
                    ) {
                        Icon(Icons.Outlined.Assignment, null, Modifier.size(22.dp))
                    }
                    Column(Modifier.weight(1f)) {
                        Text("Assignments", style = TempoEmphasizedType.headlineEmphasized)
                        Text(
                            "${timetable.assignments.count { !it.completed }} open · ${timetable.assignments.count { it.completed }} done",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    Button(onClick = { creating = true }, shape = CircleShape) {
                        Icon(Icons.Outlined.Add, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(4.dp))
                        Text("Add")
                    }
                }
            }

            item(key = "filters") {
                val overdueCount = timetable.assignments.count {
                    !it.completed && (runCatching { LocalDate.parse(it.dueDate).isBefore(today) }.getOrDefault(false))
                }
                ExpressiveConnectedGroup(
                    options = AssignmentFilter.entries,
                    selectedOption = filter,
                    onSelect = { filter = it },
                    label = { f ->
                        if (f == AssignmentFilter.OVERDUE && overdueCount > 0) "${f.label} ($overdueCount)" else f.label
                    },
                    minHeight = 40.dp,
                )
            }

            if (filtered.isEmpty()) {
                item(key = "empty") {
                    Surface(
                        shape = RoundedCornerShape(24.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(24.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(
                                when (filter) {
                                    AssignmentFilter.COMPLETED -> Icons.Outlined.CheckCircle
                                    else -> Icons.Outlined.RadioButtonUnchecked
                                },
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.size(28.dp),
                            )
                            Text(
                                when (filter) {
                                    AssignmentFilter.UPCOMING -> "No upcoming homework"
                                    AssignmentFilter.OVERDUE -> "Nothing overdue"
                                    AssignmentFilter.COMPLETED -> "No completed items yet"
                                },
                                style = TempoEmphasizedType.titleEmphasized,
                            )
                            Text(
                                "Tap Add to track homework, deadlines, and notes.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            } else {
                items(filtered, key = { it.id }) { item ->
                    val subject = item.subjectId?.let { subjectsById[it] }
                    val due = runCatching { LocalDate.parse(item.dueDate) }.getOrNull()
                    val isOverdue = !item.completed && due != null && due.isBefore(today)
                    Surface(
                        onClick = { editing = item },
                        shape = RoundedCornerShape(22.dp),
                        color = if (isOverdue) MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.55f)
                        else MaterialTheme.colorScheme.surfaceContainerLow,
                        border = BorderStroke(
                            1.dp,
                            if (isOverdue) MaterialTheme.colorScheme.error.copy(alpha = 0.35f)
                            else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f),
                        ),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Checkbox(
                                checked = item.completed,
                                onCheckedChange = { checked ->
                                    onUpdate { t ->
                                        t.copy(
                                            assignments = t.assignments.map {
                                                if (it.id == item.id) it.copy(completed = checked) else it
                                            },
                                        )
                                    }
                                },
                            )
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                Text(
                                    item.title,
                                    style = TempoEmphasizedType.titleEmphasized,
                                    fontSize = 15.sp,
                                    textDecoration = if (item.completed) TextDecoration.LineThrough else TextDecoration.None,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Row(
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    if (subject != null) {
                                        Row(
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                                        ) {
                                            Box(
                                                Modifier
                                                    .size(9.dp)
                                                    .clip(CircleShape)
                                                    .background(Color(subject.colour)),
                                            )
                                            Text(
                                                subject.name,
                                                style = MaterialTheme.typography.labelSmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                    }
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(3.dp),
                                    ) {
                                        Icon(
                                            Icons.Outlined.Schedule,
                                            null,
                                            Modifier.size(12.dp),
                                            tint = if (isOverdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                        Text(
                                            buildString {
                                                append(due?.let { friendlyDate(it) } ?: item.dueDate)
                                                item.dueMinute?.let { append(" · ").append(minuteLabel(it)) }
                                            },
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (isOverdue) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                                if (item.notes.isNotBlank()) {
                                    Text(
                                        item.notes,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            IconButton(onClick = { editing = item }) {
                                Icon(Icons.Outlined.Edit, "Edit assignment", Modifier.size(18.dp))
                            }
                        }
                    }
                }
            }

            item(key = "footer") {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                    TextButton(onClick = onDismiss, shape = CircleShape) { Text("Close") }
                }
            }
        }
    }

    if (creating) {
        AssignmentEditorDialog(
            initial = null,
            timetable = timetable,
            onSave = { saved ->
                onUpdate { t -> t.copy(assignments = t.assignments + saved) }
                creating = false
            },
            onDelete = null,
            onDismiss = { creating = false },
        )
    }

    editing?.let { current ->
        AssignmentEditorDialog(
            initial = current,
            timetable = timetable,
            onSave = { saved ->
                onUpdate { t ->
                    t.copy(assignments = t.assignments.map { if (it.id == saved.id) saved else it })
                }
                editing = null
            },
            onDelete = {
                onUpdate { t -> t.copy(assignments = t.assignments.filterNot { it.id == current.id }) }
                editing = null
            },
            onDismiss = { editing = null },
        )
    }
}

@Composable
private fun AssignmentEditorDialog(
    initial: Assignment?,
    timetable: Timetable,
    onSave: (Assignment) -> Unit,
    onDelete: (() -> Unit)?,
    onDismiss: () -> Unit,
) {
    val today = remember { TempoClock.localDate() }
    var title by rememberSaveable(initial?.id) { mutableStateOf(initial?.title ?: "") }
    var subjectId by rememberSaveable(initial?.id) { mutableStateOf(initial?.subjectId) }
    var dueDateText by rememberSaveable(initial?.id) { mutableStateOf(initial?.dueDate ?: today.plusDays(1).toString()) }
    var hasDueTime by rememberSaveable(initial?.id) { mutableStateOf(initial?.dueMinute != null) }
    var dueTimeText by rememberSaveable(initial?.id) { mutableStateOf(initial?.dueMinute?.let(::minuteLabel) ?: "09:00") }
    var notes by rememberSaveable(initial?.id) { mutableStateOf(initial?.notes ?: "") }

    val parsedDate = validDate(dueDateText)
    val parsedMinute = if (hasDueTime) parseMinute(dueTimeText.trim()) else null
    val canSave = title.isNotBlank() && parsedDate != null && (!hasDueTime || parsedMinute != null)
    val initialDirtySnapshot = remember(initial?.id) {
        Triple(initial?.title ?: "", initial?.dueDate ?: today.plusDays(1).toString(), initial?.notes ?: "")
    }
    val dirty = Triple(title, dueDateText, notes) != initialDirtySnapshot ||
        subjectId != initial?.subjectId ||
        hasDueTime != (initial?.dueMinute != null) ||
        (hasDueTime && dueTimeText != (initial?.dueMinute?.let(::minuteLabel) ?: "09:00"))

    EditorSheet(
        title = if (initial == null) "New assignment" else "Edit assignment",
        dismiss = onDismiss,
        confirm = {
            val date = parsedDate ?: return@EditorSheet
            onSave(
                Assignment(
                    id = initial?.id ?: UUID.randomUUID().toString(),
                    title = title.trim(),
                    subjectId = subjectId,
                    dueDate = date.toString(),
                    dueMinute = parsedMinute,
                    notes = notes.trim(),
                    completed = initial?.completed ?: false,
                ),
            )
        },
        enabled = canSave,
        dirty = dirty,
    ) {
        OutlinedTextField(
            value = title,
            onValueChange = { title = it },
            label = { Text("Title") },
            singleLine = true,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        )
        if (timetable.subjects.isNotEmpty()) {
            val byId = remember(timetable.subjects) { timetable.subjects.associateBy { it.id } }
            val noneKey = "__none__"
            ChoiceField(
                label = "Subject",
                selected = subjectId ?: noneKey,
                options = listOf(noneKey) + timetable.subjects.map { it.id },
                optionLabel = { id -> if (id == noneKey) "No subject" else byId[id]?.name ?: "" },
                select = { picked -> subjectId = if (picked == noneKey) null else picked },
                leading = { id ->
                    if (id == noneKey) {
                        Box(
                            Modifier
                                .size(28.dp)
                                .clip(CircleShape)
                                .background(MaterialTheme.colorScheme.surfaceContainerHighest),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Outlined.Assignment,
                                contentDescription = null,
                                modifier = Modifier.size(16.dp),
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    } else {
                        byId[id]?.let { SubjectBadge(it, 28) }
                    }
                },
            )
        }
        DateField("Due date", dueDateText) { dueDateText = it }
        Surface(
            onClick = { hasDueTime = !hasDueTime },
            shape = RoundedCornerShape(20.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f)),
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 10.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Icon(Icons.Outlined.Schedule, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                Spacer(Modifier.width(10.dp))
                Text("Add due time", style = TempoEmphasizedType.titleEmphasized, modifier = Modifier.weight(1f))
                Switch(checked = hasDueTime, onCheckedChange = { hasDueTime = it })
            }
        }
        if (hasDueTime) {
            TimeField("Due time", dueTimeText, { dueTimeText = it })
        }
        OutlinedTextField(
            value = notes,
            onValueChange = { notes = it },
            label = { Text("Notes") },
            shape = RoundedCornerShape(18.dp),
            minLines = 2,
            maxLines = 4,
            modifier = Modifier.fillMaxWidth(),
        )
        if (onDelete != null) {
            DeleteButton("Delete assignment", onDelete)
        }
    }
}
