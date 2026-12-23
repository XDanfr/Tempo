package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.KeyboardArrowRight
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import cc.xdan.tempo.R
import cc.xdan.tempo.TempoViewModel
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.overview
import java.time.LocalDateTime

@Composable
fun TimetableManager(
    collection: TimetableCollection,
    model: TempoViewModel,
    files: TimetableFileActions,
    compare: () -> Unit,
    openFriends: () -> Unit,
    openFriendTimetable: (String) -> Unit,
    dismiss: () -> Unit,
) {
    var naming by rememberSaveable { mutableStateOf(false) }
    var renameId by rememberSaveable { mutableStateOf<String?>(null) }
    var name by rememberSaveable { mutableStateOf("") }
    var deleteId by rememberSaveable { mutableStateOf<String?>(null) }
    var personId by rememberSaveable { mutableStateOf<String?>(null) }
    var shareId by rememberSaveable { mutableStateOf<String?>(null) }
    var pasting by rememberSaveable { mutableStateOf(false) }
    var pasted by rememberSaveable { mutableStateOf("") }
    var personName by rememberSaveable { mutableStateOf("") }
    val own = remember(collection) { collection.timetables.filter { it.timetable.person == null } }
    val others = remember(collection) { collection.timetables.filter { it.timetable.person != null } }
    val context = androidx.compose.ui.platform.LocalContext.current
    val now = remember(cc.xdan.tempo.model.TempoClock.revision) { cc.xdan.tempo.model.TempoClock.localDateTime() }
    EditorSheet(stringResource(R.string.ap_mgr_title), dismiss) {
        own.forEach { saved ->
            val active = saved.id == collection.activeId
            // The whole card switches timetable; secondary actions live in its overflow menu.
            Surface(onClick = { if (!active) model.select(saved.id); dismiss() }, shape = MaterialTheme.shapes.medium,
                color = if (active) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.semantics { selected = active }) {
                Row(Modifier.fillMaxWidth().padding(start = 16.dp, top = 12.dp, bottom = 12.dp, end = 4.dp),
                    verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    Icon(if (active) Icons.Outlined.CheckCircle else Icons.Outlined.CalendarViewWeek, null)
                    Column(Modifier.weight(1f)) {
                        Text(saved.timetable.name, style = MaterialTheme.typography.titleMedium)
                        Text(if (!saved.timetable.onboarded) stringResource(R.string.ap_mgr_setup_in_progress) else stringResource(R.string.ap_mgr_summary, pluralStringResource(R.plurals.count_sessions, saved.timetable.sessions.size, saved.timetable.sessions.size), saved.timetable.subjects.size),
                            style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    var menu by remember { mutableStateOf(false) }
                    Box {
                        IconButton(onClick = { menu = true }) { Icon(Icons.Outlined.MoreVert, stringResource(R.string.ap_mgr_options_for, saved.timetable.name)) }
                        DropdownMenu(menu, { menu = false }, shape = MaterialTheme.shapes.medium) {
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_rename)) }, leadingIcon = { Icon(Icons.Outlined.Edit, null) },
                                onClick = { menu = false; renameId = saved.id; name = saved.timetable.name; naming = true })
                            DropdownMenuItem(text = { Text(if (saved.timetable.person == null) stringResource(R.string.ap_mgr_someone_else) else stringResource(R.string.ap_mgr_mark_as_mine)) },
                                leadingIcon = { Icon(if (saved.timetable.person == null) Icons.Outlined.PersonAdd else Icons.Outlined.Person, null) },
                                onClick = { menu = false; if (saved.timetable.person == null) { personId = saved.id; personName = "" } else model.setPerson(saved.id, null) })
                            if (saved.timetable.person == null && saved.timetable.onboarded) DropdownMenuItem(text = { Text(stringResource(R.string.ap_mgr_share_link)) },
                                leadingIcon = { Icon(Icons.Outlined.Link, null) }, onClick = { menu = false; shareId = saved.id })
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_duplicate)) }, leadingIcon = { Icon(Icons.Outlined.ContentCopy, null) },
                                onClick = { menu = false; model.duplicate(saved.id) })
                            // Export always saves the active timetable, so it is offered only there.
                            if (active) DropdownMenuItem(text = { Text(stringResource(R.string.ap_mgr_export_file)) }, leadingIcon = { Icon(Icons.Outlined.FileDownload, null) },
                                onClick = { menu = false; files.export(); dismiss() })
                            val canDelete = collection.timetables.size > 1
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.action_delete)) },
                                enabled = canDelete,
                                leadingIcon = { Icon(Icons.Outlined.Delete, null) },
                                colors = if (canDelete) MenuDefaults.itemColors(
                                    textColor = MaterialTheme.colorScheme.error,
                                    leadingIconColor = MaterialTheme.colorScheme.error,
                                ) else MenuDefaults.itemColors(),
                                onClick = { menu = false; deleteId = saved.id },
                            )
                        }
                    }
                }
            }
        }
        if (others.isNotEmpty()) {
            Spacer(Modifier.height(4.dp))
            Text(
                stringResource(R.string.ap_mgr_friends_timetables),
                style = MaterialTheme.typography.labelLarge,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
            others.forEach { saved ->
                val personName = saved.timetable.person?.ifBlank { null } ?: saved.timetable.name
                val statusText = when (val block = overview(saved.timetable, now).current) {
                    is ScheduleBlock.Lesson -> stringResource(R.string.ap_mgr_status_in, block.subject.name)
                    is ScheduleBlock.Break -> stringResource(R.string.ap_mgr_status_on_break)
                    is ScheduleBlock.Free, null -> stringResource(R.string.ap_mgr_status_free)
                }
                Surface(
                    onClick = { dismiss(); openFriendTimetable(saved.id) },
                    shape = MaterialTheme.shapes.medium,
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(start = 14.dp, end = 12.dp, top = 10.dp, bottom = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        PersonAvatar(personName)
                        Column(Modifier.weight(1f)) {
                            Text(personName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                statusText,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Icon(
                            Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                            stringResource(R.string.ap_mgr_view_person_timetable, personName),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (collection.timetables.size > 1) {
                            IconButton(onClick = { deleteId = saved.id }) {
                                Icon(Icons.Outlined.Delete, stringResource(R.string.ap_mgr_delete_person_timetable, personName), tint = MaterialTheme.colorScheme.error)
                            }
                        }
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val newPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            val importPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            Button(onClick = { renameId = null; name = ""; naming = true }, modifier = squishWeight(newPress), interactionSource = newPress) {
                Icon(Icons.Outlined.Add, null); Text(stringResource(R.string.ap_common_new), Modifier.padding(start = 8.dp))
            }
            OutlinedButton(onClick = { files.import(); dismiss() }, modifier = squishWeight(importPress), interactionSource = importPress) {
                Icon(Icons.Outlined.FileOpen, null); Text(stringResource(R.string.action_import), Modifier.padding(start = 8.dp))
            }
        }
        FilledTonalButton(onClick = { dismiss(); openFriends() }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Outlined.Group, null); Text(stringResource(R.string.ap_mgr_share_with_friends), Modifier.padding(start = 8.dp))
        }
        TextButton(onClick = { pasted = ""; pasting = true }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Outlined.AddLink, null); Text(stringResource(R.string.ap_mgr_add_from_link), Modifier.padding(start = 8.dp))
        }
        if (collection.timetables.size >= 2) TextButton(onClick = { dismiss(); compare() }, modifier = Modifier.fillMaxWidth()) {
            Icon(Icons.Outlined.ViewColumn, null); Text(stringResource(R.string.ap_compare_title), Modifier.padding(start = 8.dp))
        }
    }
    if (naming) AlertDialog(onDismissRequest = { naming = false }, title = { Text(if (renameId == null) stringResource(R.string.timetable_new) else stringResource(R.string.ap_mgr_rename_title)) },
        text = { OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.library_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth()) },
        confirmButton = { TextButton(enabled = name.isNotBlank(), onClick = {
            val id = renameId
            if (id == null) { model.create(name); dismiss() } else model.rename(id, name)
            naming = false
        }) { Text(if (renameId == null) stringResource(R.string.ap_mgr_create) else stringResource(R.string.action_save)) } },
        dismissButton = { TextButton(onClick = { naming = false }) { Text(stringResource(R.string.action_cancel)) } })
    deleteId?.let { id ->
        val saved = collection.timetables.firstOrNull { it.id == id }
        val isFriend = saved?.timetable?.person != null
        // Deleting a whole timetable is the one delete that still confirms first.
        AlertDialog(onDismissRequest = { deleteId = null }, icon = { Icon(Icons.Outlined.Delete, null, tint = MaterialTheme.colorScheme.error) },
            title = { Text(stringResource(R.string.ap_mgr_delete_confirm_title, saved?.timetable?.person?.ifBlank { null } ?: saved?.timetable?.name ?: "")) },
            text = {
                Text(
                    if (isFriend) stringResource(R.string.ap_mgr_delete_friend_body)
                    else stringResource(R.string.ap_mgr_delete_own_body)
                )
            },
            confirmButton = { Button(onClick = { model.delete(id); cc.xdan.tempo.share.ShareStore.unfollow(context, id); deleteId = null }, colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error,
                contentColor = MaterialTheme.colorScheme.onError)) { Text(stringResource(R.string.ap_mgr_delete_cta)) } },
            dismissButton = { TextButton(onClick = { deleteId = null }) { Text(stringResource(R.string.ap_mgr_keep)) } })
    }
    personId?.let { id ->
        AlertDialog(onDismissRequest = { personId = null }, icon = { Icon(Icons.Outlined.PersonAdd, null) },
            title = { Text(stringResource(R.string.ap_mgr_whose_title)) },
            text = { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.ap_mgr_whose_body))
                OutlinedTextField(personName, { personName = it }, label = { Text(stringResource(R.string.ap_mgr_their_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth())
            } },
            confirmButton = { Button(enabled = personName.isNotBlank(), onClick = { model.setPerson(id, personName); personId = null }) { Text(stringResource(R.string.action_save)) } })
    }
    shareId?.let { id -> collection.timetables.firstOrNull { it.id == id }?.let { saved ->
        ShareSheet(id, saved.timetable, collection.profileName, model::setProfileName) { shareId = null }
    } }
    if (pasting) AlertDialog(onDismissRequest = { pasting = false }, icon = { Icon(Icons.Outlined.AddLink, null) }, title = { Text(stringResource(R.string.ap_mgr_add_from_link)) },
        text = { OutlinedTextField(pasted, { pasted = it }, label = { Text(stringResource(R.string.ap_mgr_paste_link)) }, singleLine = true, modifier = Modifier.fillMaxWidth()) },
        confirmButton = { Button(enabled = cc.xdan.tempo.data.ShareLink.parse(pasted) != null, onClick = { pasting = false; dismiss(); model.openShareLink(pasted) }) { Text(stringResource(R.string.ap_mgr_open)) } })
}
