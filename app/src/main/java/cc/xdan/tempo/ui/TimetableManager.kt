package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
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
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.R
import cc.xdan.tempo.TempoViewModel
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.*
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.overview
import java.time.LocalDateTime

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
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
    var showPlusSheet by rememberSaveable { mutableStateOf(false) }
    val plusEntitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val pluginInstalled = PlusRegistry.plugin.isPluginInstalled
    val own = remember(collection) { collection.timetables.filter { it.timetable.person == null } }
    val others = remember(collection) { collection.timetables.filter { it.timetable.person != null } }
    val context = androidx.compose.ui.platform.LocalContext.current
    val now = remember(cc.xdan.tempo.model.TempoClock.revision) { cc.xdan.tempo.model.TempoClock.localDateTime() }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    EditorSheet(stringResource(R.string.ap_mgr_title), dismiss) {
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            own.forEachIndexed { index, saved ->
                val active = saved.id == collection.activeId
                ExpressiveSegmentedRow(
                    index = index,
                    count = own.size,
                    onClick = { if (!active) model.select(saved.id); dismiss() },
                    containerColor = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.semantics { selected = active },
                ) {
                    ExpressiveShapeMedallion(
                        shape = if (expressive && active) CachedExpressiveShapes.Cookie6Sided else if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                        containerColor = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                        contentColor = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        size = 40.dp,
                    ) {
                        Icon(if (active) Icons.Outlined.CheckCircle else Icons.Outlined.CalendarViewWeek, null, Modifier.size(20.dp))
                    }
                    Column(Modifier.weight(1f)) {
                        Text(saved.timetable.name, style = TempoEmphasizedType.titleEmphasized, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        Text(
                            if (!saved.timetable.onboarded) stringResource(R.string.ap_mgr_setup_in_progress)
                            else stringResource(R.string.ap_mgr_summary, pluralStringResource(R.plurals.count_sessions, saved.timetable.sessions.size, saved.timetable.sessions.size), saved.timetable.subjects.size),
                            style = MaterialTheme.typography.bodySmall,
                            color = if (active) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.88f) else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    var menu by remember { mutableStateOf(false) }
                    Box {
                        ExpressiveSurface(
                            onClick = { menu = true },
                            shape = if (expressive) RoundedCornerShape(12.dp) else CircleShape,
                            color = if (active) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.12f) else MaterialTheme.colorScheme.surfaceContainerHighest,
                            modifier = Modifier.size(36.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(Icons.Outlined.MoreVert, stringResource(R.string.ap_mgr_options_for, saved.timetable.name), Modifier.size(18.dp))
                            }
                        }
                        DropdownMenu(
                            expanded = menu,
                            onDismissRequest = { menu = false },
                            shape = RoundedCornerShape(if (expressive) 24.dp else 16.dp),
                            containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                            shadowElevation = 6.dp,
                        ) {
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_rename), style = TempoEmphasizedType.labelEmphasized) }, leadingIcon = { Icon(Icons.Outlined.Edit, null) },
                                onClick = { menu = false; renameId = saved.id; name = saved.timetable.name; naming = true })
                            DropdownMenuItem(text = { Text(if (saved.timetable.person == null) stringResource(R.string.ap_mgr_someone_else) else stringResource(R.string.ap_mgr_mark_as_mine), style = TempoEmphasizedType.labelEmphasized) },
                                leadingIcon = { Icon(if (saved.timetable.person == null) Icons.Outlined.PersonAdd else Icons.Outlined.Person, null) },
                                onClick = { menu = false; if (saved.timetable.person == null) { personId = saved.id; personName = "" } else model.setPerson(saved.id, null) })
                            if (saved.timetable.person == null && saved.timetable.onboarded) DropdownMenuItem(text = { Text(stringResource(R.string.ap_mgr_share_link), style = TempoEmphasizedType.labelEmphasized) },
                                leadingIcon = { Icon(Icons.Outlined.Link, null) }, onClick = { menu = false; shareId = saved.id })
                            DropdownMenuItem(text = { Text(stringResource(R.string.action_duplicate), style = TempoEmphasizedType.labelEmphasized) }, leadingIcon = { Icon(Icons.Outlined.ContentCopy, null) },
                                onClick = { menu = false; model.duplicate(saved.id) })
                            // Export always saves the active timetable, so it is offered only there.
                            if (active) DropdownMenuItem(text = { Text(stringResource(R.string.ap_mgr_export_file), style = TempoEmphasizedType.labelEmphasized) }, leadingIcon = { Icon(Icons.Outlined.FileDownload, null) },
                                onClick = { menu = false; files.export(); dismiss() })
                            val canDelete = collection.timetables.size > 1
                            HorizontalDivider(Modifier.padding(horizontal = 12.dp, vertical = 4.dp))
                            DropdownMenuItem(
                                text = { Text(stringResource(R.string.action_delete), style = TempoEmphasizedType.labelEmphasized) },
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
                style = TempoEmphasizedType.eyebrow,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 4.dp),
            )
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                others.forEachIndexed { index, saved ->
                    val personName = saved.timetable.person?.ifBlank { null } ?: saved.timetable.name
                    val block = overview(saved.timetable, now).current
                    val isFree = block is ScheduleBlock.Free || block == null
                    val statusText = when (block) {
                        is ScheduleBlock.Lesson -> stringResource(R.string.ap_mgr_status_in, block.subject.name)
                        is ScheduleBlock.Break -> stringResource(R.string.ap_mgr_status_on_break)
                        is ScheduleBlock.Free, null -> stringResource(R.string.ap_mgr_status_free)
                    }
                    ExpressiveSegmentedRow(
                        index = index,
                        count = others.size,
                        onClick = { dismiss(); openFriendTimetable(saved.id) },
                        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        ScallopedInitial(personName, size = 38.dp)
                        Column(Modifier.weight(1f)) {
                            Text(personName, style = TempoEmphasizedType.titleEmphasized, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            Text(
                                statusText,
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isFree) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        Surface(
                            shape = if (expressive) RoundedCornerShape(10.dp) else CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainerHighest,
                            modifier = Modifier.size(32.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(
                                    Icons.AutoMirrored.Outlined.KeyboardArrowRight,
                                    stringResource(R.string.ap_mgr_view_person_timetable, personName),
                                    Modifier.size(18.dp),
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        if (collection.timetables.size > 1) {
                            ExpressiveSurface(
                                onClick = { deleteId = saved.id },
                                shape = if (expressive) RoundedCornerShape(10.dp) else CircleShape,
                                color = MaterialTheme.colorScheme.errorContainer,
                                contentColor = MaterialTheme.colorScheme.onErrorContainer,
                                modifier = Modifier.size(32.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.Delete, stringResource(R.string.ap_mgr_delete_person_timetable, personName), Modifier.size(16.dp))
                                }
                            }
                        }
                    }
                }
            }
        }
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val newPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            val importPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
            Button(
                onClick = { renameId = null; name = ""; naming = true },
                modifier = squishWeight(newPress).height(50.dp),
                shape = CircleShape,
                interactionSource = newPress,
            ) {
                Icon(Icons.Outlined.Add, null); Text(stringResource(R.string.ap_common_new), Modifier.padding(start = 8.dp), style = TempoEmphasizedType.labelEmphasized)
            }
            OutlinedButton(
                onClick = { files.import(); dismiss() },
                modifier = squishWeight(importPress).height(50.dp),
                shape = CircleShape,
                interactionSource = importPress,
            ) {
                Icon(Icons.Outlined.FileOpen, null); Text(stringResource(R.string.action_import), Modifier.padding(start = 8.dp), style = TempoEmphasizedType.labelEmphasized)
            }
        }
        val hasCompare = collection.timetables.size >= 2
        val extraCount = (if (hasCompare) 3 else 2) + if (pluginInstalled) 2 else 0
        var extraIdx = 0
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            ExpressiveSegmentedRow(extraIdx++, extraCount, onClick = { dismiss(); openFriends() }, containerColor = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
                Icon(Icons.Outlined.Group, null, Modifier.size(20.dp))
                Text(stringResource(R.string.ap_mgr_share_with_friends), style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp))
            }
            ExpressiveSegmentedRow(extraIdx++, extraCount, onClick = { pasted = ""; pasting = true }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Icon(Icons.Outlined.AddLink, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                Text(stringResource(R.string.ap_mgr_add_from_link), style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.weight(1f))
                Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            if (hasCompare) {
                ExpressiveSegmentedRow(extraIdx++, extraCount, onClick = { dismiss(); compare() }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Icon(Icons.Outlined.ViewColumn, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                    Text(stringResource(R.string.ap_compare_title), style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.weight(1f))
                    Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            if (pluginInstalled) {
                ExpressiveSegmentedRow(
                    extraIdx++,
                    extraCount,
                    onClick = {
                        if (plusEntitled) { files.importIcs(); dismiss() } else showPlusSheet = true
                    },
                    containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                ) {
                    Icon(Icons.Outlined.CalendarMonth, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                    Text("Import .ics calendar", style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.weight(1f))
                    if (!plusEntitled) PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 20.dp)
                    else Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                ExpressiveSegmentedRow(
                    extraIdx,
                    extraCount,
                    onClick = {
                        if (plusEntitled) { files.exportIcs(); dismiss() } else showPlusSheet = true
                    },
                    containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                ) {
                    Icon(Icons.Outlined.FileDownload, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                    Text("Export .ics calendar", style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.weight(1f))
                    if (!plusEntitled) PlusNameBadge(active = false, showWhenInactive = true, onClick = { showPlusSheet = true }, size = 20.dp)
                    else Icon(Icons.AutoMirrored.Outlined.KeyboardArrowRight, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(onDismiss = { showPlusSheet = false })
    }
    if (naming) AlertDialog(
        onDismissRequest = { naming = false },
        shape = RoundedCornerShape(32.dp),
        icon = {
            ExpressiveShapeMedallion(
                shape = if (expressive) CachedExpressiveShapes.Cookie6Sided else CircleShape,
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                size = 48.dp,
            ) { Icon(Icons.Outlined.EditCalendar, null, Modifier.size(24.dp)) }
        },
        title = { Text(if (renameId == null) stringResource(R.string.timetable_new) else stringResource(R.string.ap_mgr_rename_title)) },
        text = { OutlinedTextField(name, { name = it }, label = { Text(stringResource(R.string.library_name)) }, singleLine = true, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) },
        confirmButton = { Button(enabled = name.isNotBlank(), shape = CircleShape, onClick = {
            val id = renameId
            if (id == null) { model.create(name); dismiss() } else model.rename(id, name)
            naming = false
        }) { Text(if (renameId == null) stringResource(R.string.ap_mgr_create) else stringResource(R.string.action_save)) } },
        dismissButton = { TextButton(onClick = { naming = false }) { Text(stringResource(R.string.action_cancel)) } },
    )
    deleteId?.let { id ->
        val saved = collection.timetables.firstOrNull { it.id == id }
        val isFriend = saved?.timetable?.person != null
        // Deleting a whole timetable is the one delete that still confirms first.
        AlertDialog(
            onDismissRequest = { deleteId = null },
            shape = RoundedCornerShape(32.dp),
            icon = {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.SoftBurst else CircleShape,
                    containerColor = MaterialTheme.colorScheme.errorContainer,
                    contentColor = MaterialTheme.colorScheme.onErrorContainer,
                    size = 48.dp,
                ) { Icon(Icons.Outlined.Delete, null, Modifier.size(24.dp)) }
            },
            title = { Text(stringResource(R.string.ap_mgr_delete_confirm_title, saved?.timetable?.person?.ifBlank { null } ?: saved?.timetable?.name ?: "")) },
            text = {
                Text(
                    if (isFriend) stringResource(R.string.ap_mgr_delete_friend_body)
                    else stringResource(R.string.ap_mgr_delete_own_body)
                )
            },
            confirmButton = { Button(shape = CircleShape, onClick = { model.delete(id); cc.xdan.tempo.share.ShareStore.unfollow(context, id); deleteId = null }, colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error,
                contentColor = MaterialTheme.colorScheme.onError)) { Text(stringResource(R.string.ap_mgr_delete_cta)) } },
            dismissButton = { TextButton(onClick = { deleteId = null }) { Text(stringResource(R.string.ap_mgr_keep)) } },
        )
    }
    personId?.let { id ->
        AlertDialog(
            onDismissRequest = { personId = null },
            shape = RoundedCornerShape(32.dp),
            icon = {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Clover4Leaf else CircleShape,
                    containerColor = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    size = 48.dp,
                ) { Icon(Icons.Outlined.PersonAdd, null, Modifier.size(24.dp)) }
            },
            title = { Text(stringResource(R.string.ap_mgr_whose_title)) },
            text = { Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Text(stringResource(R.string.ap_mgr_whose_body))
                OutlinedTextField(personName, { personName = it }, label = { Text(stringResource(R.string.ap_mgr_their_name)) }, singleLine = true, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth())
            } },
            confirmButton = { Button(enabled = personName.isNotBlank(), shape = CircleShape, onClick = { model.setPerson(id, personName); personId = null }) { Text(stringResource(R.string.action_save)) } },
        )
    }
    shareId?.let { id -> collection.timetables.firstOrNull { it.id == id }?.let { saved ->
        ShareSheet(id, saved.timetable, collection.profileName, model::setProfileName) { shareId = null }
    } }
    if (pasting) AlertDialog(
        onDismissRequest = { pasting = false },
        shape = RoundedCornerShape(32.dp),
        icon = {
            ExpressiveShapeMedallion(
                shape = if (expressive) CachedExpressiveShapes.Arch else CircleShape,
                containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                size = 48.dp,
            ) { Icon(Icons.Outlined.AddLink, null, Modifier.size(24.dp)) }
        },
        title = { Text(stringResource(R.string.ap_mgr_add_from_link)) },
        text = { OutlinedTextField(pasted, { pasted = it }, label = { Text(stringResource(R.string.ap_mgr_paste_link)) }, singleLine = true, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth()) },
        confirmButton = { Button(enabled = cc.xdan.tempo.data.ShareLink.parse(pasted) != null, shape = CircleShape, onClick = { pasting = false; dismiss(); model.openShareLink(pasted) }) { Text(stringResource(R.string.ap_mgr_open)) } },
    )
}
