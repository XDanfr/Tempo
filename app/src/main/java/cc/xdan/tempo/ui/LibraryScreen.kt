package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.model.*
import cc.xdan.tempo.design.*
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.input.ImeAction
import cc.xdan.tempo.R
import cc.xdan.tempo.schedule.removeSubject
import java.util.UUID

@Composable
fun LibraryScreen(timetable: Timetable, readOnly: Boolean = false, update: (label: String?, (Timetable) -> Timetable) -> Unit) {
    var editor by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Subject?>(null) }
    LazyColumn(Modifier.fillMaxSize(), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, top = 20.dp, bottom = 112.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
        item {
            Text(stringResource(R.string.library_hero_title), style = MaterialTheme.typography.headlineMedium)
            Text(stringResource(R.string.library_hero_subtitle), color = MaterialTheme.colorScheme.onSurfaceVariant)
            if (!readOnly) Button(onClick = { selected = null; editor = true }, modifier = Modifier.padding(top = 16.dp)) { Icon(Icons.Outlined.Add, null); Text(stringResource(R.string.library_add_subject), Modifier.padding(start = 8.dp)) }
        }
        if (timetable.subjects.isEmpty()) item { Text(stringResource(R.string.library_empty_hint)) }
        items(timetable.subjects, key = { it.id }) { subject ->
            Card(onClick = { selected = subject; editor = true }, enabled = !readOnly, modifier = Modifier.fillMaxWidth(),
                colors = CardDefaults.cardColors(containerColor = if (timetable.appearance.blockStyle == BlockStyle.OUTLINED) MaterialTheme.colorScheme.surface else MaterialTheme.colorScheme.surfaceContainerHigh),
                border = if (timetable.appearance.blockStyle == BlockStyle.OUTLINED) BorderStroke(1.5.dp, subjectOutline(Color(subject.colour), MaterialTheme.colorScheme.surface)) else null) {
                Row(Modifier.padding(20.dp), horizontalArrangement = Arrangement.spacedBy(14.dp)) {
                    Box(Modifier.size(20.dp).background(Color(subject.colour), CircleShape))
                    if (timetable.appearance.showIcons) subject.icon.vector()?.let { Icon(it, null) }
                    Column { Text(subject.name, style = MaterialTheme.typography.titleMedium)
                        val count = timetable.sessions.count { it.subjectId == subject.id }
                        Text(pluralStringResource(R.plurals.count_sessions, count, count) + if (subject.location.isNotBlank()) " · ${subject.location}" else "", style = MaterialTheme.typography.bodySmall) }
                }
            }
        }
    }
    if (editor) SubjectEditor(selected, (timetable.sessions + timetable.exceptions.flatMap { it.sessions }).count { it.subjectId == selected?.id }, { editor = false },
        { subject -> update("${if (timetable.subjects.any { it.id == subject.id }) "Updated" else "Added"} ${subject.name}") { it.copy(subjects = it.subjects.filterNot { s -> s.id == subject.id } + subject) }; editor = false },
        { id -> update("Deleted ${timetable.subjects.firstOrNull { it.id == id }?.name ?: "subject"}") { it.removeSubject(id) }; editor = false })
}

@Composable
fun SubjectEditor(existing: Subject?, sessionCount: Int, onDismiss: () -> Unit, onSave: (Subject) -> Unit, onDelete: (String) -> Unit) {
    val id = rememberSaveable { existing?.id ?: UUID.randomUUID().toString() }
    var name by rememberSaveable { mutableStateOf(existing?.name ?: "") }
    var location by rememberSaveable { mutableStateOf(existing?.location ?: "") }
    var colour by rememberSaveable { mutableLongStateOf(existing?.colour ?: 0xFFB7F397) }
    var icon by rememberSaveable { mutableStateOf(existing?.icon ?: SubjectIcon.NONE) }
    var manualIcon by rememberSaveable { mutableStateOf(existing != null) }
    var showIcons by remember { mutableStateOf(false) }
    val draft = listOf(name.trim(), location.trim(), colour, icon)
    val initial = remember { draft }
    EditorSheet(if (existing == null) stringResource(R.string.library_add_subject) else stringResource(R.string.action_edit), onDismiss,
        confirm = { onSave(Subject(id, name.trim(), colour, icon, location.trim())) }, enabled = name.isNotBlank(), dirty = draft != initial) {
        val focus = LocalFocusManager.current
        val keyboard = LocalSoftwareKeyboardController.current
        val inputMode = LocalInputModeManager.current
        val done = KeyboardActions(onDone = { focus.clearFocus(); keyboard?.hide() })
        val textOptions = KeyboardOptions(imeAction = ImeAction.Done)
        OutlinedTextField(name, { name = it; if (!manualIcon) icon = suggestedSubjectIcon(it) }, label = { Text(stringResource(R.string.library_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth(), keyboardOptions = textOptions, keyboardActions = done)
        OutlinedTextField(location, { location = it }, label = { Text(stringResource(R.string.library_default_location)) }, singleLine = true, modifier = Modifier.fillMaxWidth(), keyboardOptions = textOptions, keyboardActions = done)
        Text(stringResource(R.string.appearance_colour), style = MaterialTheme.typography.labelLarge)
        FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            subjectColours.forEach { option -> Surface(onClick = { if (inputMode.inputMode == InputMode.Touch) focus.clearFocus(); keyboard?.hide(); colour = option.argb }, color = Color(option.argb), shape = CircleShape,
                modifier = Modifier.semantics { contentDescription = "${option.name} subject colour"; selected = colour == option.argb; role = Role.RadioButton },
                border = BorderStroke(if (colour == option.argb) 3.dp else 1.dp, subjectOutline(Color(option.argb), MaterialTheme.colorScheme.surface))) {
                Box(Modifier.size(48.dp), contentAlignment = androidx.compose.ui.Alignment.Center) {
                    if (colour == option.argb) Icon(Icons.Outlined.Check, null, tint = subjectForeground(Color(option.argb)))
                }
            } }
        }
        Text(subjectColours.firstOrNull { it.argb == colour }?.name ?: stringResource(R.string.library_colour_custom), style = MaterialTheme.typography.bodySmall)
        OutlinedButton(onClick = { focus.clearFocus(); keyboard?.hide(); showIcons = true }, modifier = Modifier.fillMaxWidth()) {
            Icon(icon.vector() ?: Icons.Outlined.GridView, null)
            Text(stringResource(R.string.library_icon_label, icon.label()), Modifier.padding(start = 12.dp))
        }
        if (!manualIcon && icon != SubjectIcon.NONE) Text(stringResource(R.string.library_icon_suggested), style = MaterialTheme.typography.bodySmall)
        if (existing != null) {
            if (sessionCount > 0) Text(stringResource(R.string.library_delete_warning, sessionCount), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            DeleteButton(stringResource(R.string.action_delete), { onDelete(id) })
        }
    }
    if (showIcons) IconPicker(icon, { showIcons = false }, { icon = it; manualIcon = true; showIcons = false })
}
