package cc.xdan.tempo.ui

import android.content.Context
import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.account.*
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.GroupFree
import kotlinx.coroutines.launch

/** A group's synced member timetables on this device, ready for local free-time calculations. */
data class GroupSnapshot(val id: String, val name: String, val members: List<Pair<String, Timetable>>)

/** Builds [GroupSnapshot]s from cached group names and synced member timetables in [collection]. */
fun localGroupSnapshots(context: Context, collection: TimetableCollection?): List<GroupSnapshot> {
    if (collection == null) return emptyList()
    val byId = collection.timetables.associateBy { it.id }
    return GroupStore.groupNames(context).mapNotNull { (groupId, name) ->
        val members = GroupStore.syncedMembers(context, groupId).mapNotNull { (_, ttId) ->
            val saved = byId[ttId] ?: return@mapNotNull null
            if (!saved.timetable.onboarded || saved.id == collection.activeId) return@mapNotNull null
            (saved.timetable.person ?: saved.timetable.name) to saved.timetable
        }
        if (members.isEmpty()) null else GroupSnapshot(groupId, name, members)
    }
}

/** Human-readable group free label: "Everyone in Study group" or "3 of 4 in Study group". */
fun groupFreeHeadline(groupName: String, free: GroupFree): String =
    if (free.everyoneFree) "Everyone in $groupName"
    else "${free.freePeople.size + 1} of ${free.totalMembers + 1} in $groupName"

private fun ownCandidate(collection: TimetableCollection?): SavedTimetable? {
    val mine = collection?.timetables?.filter { it.timetable.person == null && it.timetable.onboarded }.orEmpty()
    return mine.firstOrNull { it.id == collection?.activeId } ?: mine.firstOrNull()
}

private suspend fun buildGroupEntry(
    context: Context,
    collection: TimetableCollection?,
    profileName: String,
    includeTimetable: Boolean,
): Accounts.GroupEntry {
    val displayName = profileName.ifBlank { context.getString(R.string.as_friend) }
    val link = if (includeTimetable) {
        ownCandidate(collection)?.let { friendLink(context, it.id, it.timetable, displayName) }
    } else null
    return Accounts.GroupEntry(displayName, link)
}

private fun shareGroupInvite(
    context: Context,
    groupName: String,
    groupId: String,
    groupKey: String,
    inviteToken: String? = null,
) {
    val link = Accounts.groupInviteLink(groupId, groupKey, inviteToken)
    context.startActivity(
        Intent.createChooser(
            Intent(Intent.ACTION_SEND).setType("text/plain")
                .putExtra(Intent.EXTRA_TEXT, context.getString(R.string.as_join_group_share_text, groupName, link)),
            context.getString(R.string.as_invite_to_group, groupName)
        )
    )
}

/** Groups on your profile: create groups, invite people by link, and see who shares their timetable. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun GroupsCard(
    account: SignedIn,
    collection: TimetableCollection?,
    profileName: String,
    showCreateButton: Boolean = true,
    createRequested: Boolean = false,
    onCreateConsumed: () -> Unit = {},
    externalGroups: List<Accounts.Group>? = null,
    externalBusy: Boolean = false,
    onOpenGroup: ((Accounts.Group) -> Unit)? = null,
    onChanged: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var internalGroups by remember { mutableStateOf<List<Accounts.Group>?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var internalBusy by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    var creating by remember { mutableStateOf(false) }
    var openedGroupId by remember { mutableStateOf<String?>(null) }
    var groupsInfo by remember { mutableStateOf(false) }

    val groups = externalGroups ?: internalGroups
    val busy = externalBusy || internalBusy

    LaunchedEffect(createRequested) {
        if (createRequested) {
            creating = true
            onCreateConsumed()
        }
    }

    LaunchedEffect(account, refresh, externalGroups != null) {
        if (externalGroups != null) return@LaunchedEffect
        runCatching { Accounts.groups(account, GroupStore.keys(context)) }
            .onSuccess { fetched ->
                // Collect/distribute group-key wraps and refresh my own
                // entry name; reload once if a wrap filled a missing key.
                val cachedFriends = SocialCache.forAccount(account.accountId)?.friends?.friends.orEmpty()
                val exchange = KeyExchange.run(context, account, cachedFriends, fetched)
                internalGroups = runCatching {
                    Accounts.refreshOwnGroupEntries(account, fetched, GroupStore.keys(context), profileName)
                }.getOrDefault(fetched)
                error = null
                if (exchange.applied > 0) refresh++
                runCatching { GroupStore.syncTimetables(context, internalGroups.orEmpty(), account.accountId) }
            }
            .onFailure { error = it.message }
    }

    fun act(action: suspend () -> Unit) {
        internalBusy = true
        scope.launch {
            try {
                action()
                if (onChanged != null) onChanged() else refresh++
            } catch (e: Exception) {
                error = e.message
            } finally {
                internalBusy = false
            }
        }
    }

    Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer, modifier = Modifier.padding(top = 8.dp)) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.as_groups), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (busy) LoadingIndicator(Modifier.size(28.dp))
                IconButton(onClick = { groupsInfo = true }, modifier = Modifier.size(32.dp)) {
                    Icon(Icons.Outlined.Info, stringResource(R.string.as_about_groups), Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
            val list = groups
            if (list != null && list.isEmpty()) {
                Text(stringResource(R.string.as_no_groups_yet), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                FilledTonalButton(onClick = { creating = true }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Outlined.GroupAdd, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.as_new_group))
                }
            }
            list.orEmpty().forEach { group ->
                val memberNames = group.members.map { m -> m.displayLabel() }
                Surface(
                    onClick = { if (onOpenGroup != null) onOpenGroup(group) else openedGroupId = group.id },
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        if (memberNames.isNotEmpty()) PeopleFree(memberNames, showText = false)
                        else Icon(Icons.Outlined.Groups, null, tint = MaterialTheme.colorScheme.primary)
                        Column(Modifier.weight(1f)) {
                            Text(group.name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            val countLabel = if (group.members.size == 1) stringResource(R.string.as_member_one, group.members.size) else stringResource(R.string.as_member_other, group.members.size)
                            Text(
                                if (group.isOwner) stringResource(R.string.as_member_owner_suffix, countLabel) else countLabel,
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            if (showCreateButton && !list.isNullOrEmpty()) {
                FilledTonalButton(onClick = { creating = true }, modifier = Modifier.fillMaxWidth()) {
                    Icon(Icons.Outlined.GroupAdd, null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.as_new_group))
                }
            }
        }
    }

    if (groupsInfo) {
        AlertDialog(
            onDismissRequest = { groupsInfo = false },
            icon = { Icon(Icons.Outlined.Groups, null) },
            title = { Text(stringResource(R.string.as_groups)) },
            text = { Text(stringResource(R.string.as_groups_info_desc)) },
            confirmButton = { TextButton(onClick = { groupsInfo = false }) { Text(stringResource(R.string.as_got_it)) } },
        )
    }

    if (creating) {
        var groupName by remember { mutableStateOf("") }
        var shareTimetable by remember { mutableStateOf(ownCandidate(collection) != null) }
        val candidate = ownCandidate(collection)
        EditorSheet(
            title = stringResource(R.string.as_new_group),
            dismiss = { creating = false },
            confirm = {
                val trimmed = groupName.trim()
                if (trimmed.isNotEmpty()) {
                    creating = false
                    act {
                        val entry = buildGroupEntry(context, collection, profileName, shareTimetable)
                        val (id, key) = Accounts.createGroup(account, trimmed, entry)
                        GroupStore.saveKey(context, id, key)
                        GroupStore.saveGroupName(context, id, trimmed)
                        runCatching { CloudSync.sync(context) }
                        openedGroupId = id
                    }
                }
            },
            enabled = groupName.trim().isNotEmpty(),
            confirmLabel = stringResource(R.string.as_create),
        ) {
            OutlinedTextField(
                value = groupName,
                onValueChange = { groupName = it.take(40) },
                label = { Text(stringResource(R.string.as_group_name)) },
                placeholder = { Text(stringResource(R.string.as_group_name_placeholder)) },
                singleLine = true,
                modifier = Modifier.fillMaxWidth(),
            )
            if (candidate != null) {
                Row(
                    Modifier.fillMaxWidth().hapticToggleable(shareTimetable, role = Role.Switch) { shareTimetable = it }.padding(vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Column(Modifier.weight(1f)) {
                        Text(stringResource(R.string.as_share_my_timetable), style = MaterialTheme.typography.bodyLarge)
                        Text(stringResource(R.string.as_without_rooms_notes, candidate.timetable.name), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                    Switch(shareTimetable, null)
                }
            }
        }
    }

    val opened = groups?.firstOrNull { it.id == openedGroupId }
    if (opened != null) {
        GroupDetailSheet(
            group = opened,
            account = account,
            collection = collection,
            profileName = profileName,
            dismiss = { openedGroupId = null },
            onAction = { action -> act(action) },
        )
    }
}

@Composable
internal fun GroupInfoSheet(
    group: Accounts.Group,
    account: SignedIn,
    collection: TimetableCollection?,
    profileName: String,
    dismiss: () -> Unit,
    onGroupChanged: () -> Unit,
) {
    val scope = rememberCoroutineScope()
    GroupDetailSheet(
        group = group,
        account = account,
        collection = collection,
        profileName = profileName,
        dismiss = dismiss,
        onAction = { action ->
            scope.launch {
                runCatching { action() }
                onGroupChanged()
            }
        },
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun GroupDetailSheet(
    group: Accounts.Group,
    account: SignedIn,
    collection: TimetableCollection?,
    profileName: String,
    dismiss: () -> Unit,
    onAction: (suspend () -> Unit) -> Unit,
) {
    val context = LocalContext.current
    val key = GroupStore.keyFor(context, group.id)
    val myMember = group.members.firstOrNull { it.accountId == account.accountId }
    var sharingMine by remember(group.rev) { mutableStateOf(myMember?.entry?.link != null) }
    var confirmEnd by remember { mutableStateOf(false) }
    val candidate = ownCandidate(collection)

    EditorSheet(group.name, dismiss) {
        if (key != null) {
            Button(
                onClick = { shareGroupInvite(context, group.name, group.id, key, group.inviteToken) },
                modifier = Modifier.fillMaxWidth(),
            ) {
                Icon(Icons.Outlined.Share, null)
                Spacer(Modifier.width(8.dp))
                Text(stringResource(R.string.as_share_invite_link))
            }
        }
        if (candidate != null && key != null) {
            Row(
                Modifier.fillMaxWidth().hapticToggleable(sharingMine, role = Role.Switch) { on ->
                    sharingMine = on
                    onAction {
                        val entry = buildGroupEntry(context, collection, profileName, on)
                        Accounts.updateGroupEntry(account, group.id, key, entry)
                    }
                }.padding(vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.as_share_my_timetable), style = MaterialTheme.typography.bodyLarge)
                    Text(stringResource(R.string.as_without_rooms_notes, candidate.timetable.name), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(sharingMine, null)
            }
        }
        Text(stringResource(R.string.as_members_count_max, group.members.size), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        group.members.forEach { member ->
            val isMe = member.accountId == account.accountId
            val isOwnerMember = member.accountId == group.ownerId
            val name = member.displayLabel().takeIf { it != "Member" } ?: if (isMe) profileName.ifBlank { stringResource(R.string.as_you) } else stringResource(R.string.as_member)
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    PersonAvatar(name)
                    Column(Modifier.weight(1f)) {
                        val suffix = listOfNotNull(if (isMe) stringResource(R.string.as_you) else null, if (isOwnerMember) stringResource(R.string.as_owner) else null).joinToString(" · ")
                        Text(if (suffix.isNotEmpty()) "$name ($suffix)" else name, style = MaterialTheme.typography.bodyLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            if (member.entry?.link != null) stringResource(R.string.as_shares_timetable) else stringResource(R.string.as_timetable_not_shared),
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                    if (group.isOwner && !isMe) {
                        IconButton(onClick = { onAction { Accounts.removeGroupMember(account, group.id, member.accountId) } }) {
                            Icon(Icons.Outlined.PersonRemove, stringResource(R.string.as_remove_name, name), tint = MaterialTheme.colorScheme.error)
                        }
                    }
                }
            }
        }
        Spacer(Modifier.height(4.dp))
        if (!confirmEnd) {
            DeleteButton(if (group.isOwner) stringResource(R.string.as_delete_group) else stringResource(R.string.as_leave_group), onClick = { confirmEnd = true })
        } else {
            Surface(shape = RoundedCornerShape(16.dp), color = MaterialTheme.colorScheme.errorContainer, contentColor = MaterialTheme.colorScheme.onErrorContainer) {
                Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    Text(
                        if (group.isOwner) stringResource(R.string.as_delete_group_confirm)
                        else stringResource(R.string.as_leave_group_confirm, group.name),
                        style = MaterialTheme.typography.bodySmall,
                    )
                    val cancelPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    val confirmPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        OutlinedButton(onClick = { confirmEnd = false }, modifier = squishWeight(cancelPress), interactionSource = cancelPress) { Text(stringResource(R.string.action_cancel)) }
                        Button(
                            onClick = {
                                confirmEnd = false
                                dismiss()
                                onAction {
                                    if (group.isOwner) Accounts.deleteGroup(account, group.id)
                                    else Accounts.leaveGroup(account, group.id)
                                    GroupStore.forget(context, group.id)
                                }
                            },
                            modifier = squishWeight(confirmPress),
                            interactionSource = confirmPress,
                            colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = MaterialTheme.colorScheme.onError),
                        ) { Text(if (group.isOwner) stringResource(R.string.action_delete) else stringResource(R.string.as_leave)) }
                    }
                }
            }
        }
    }
}

/** Opened from a `/g/<id>#k=<key>&t=<inviteToken>` link: join a group, signing in first if needed. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun GroupJoinSheet(
    groupId: String,
    groupKey: String,
    collection: TimetableCollection?,
    profileName: String,
    inviteToken: String? = null,
    dismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val flow = rememberAccountFlow(profileName)
    var joined by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var shareTimetable by remember { mutableStateOf(ownCandidate(collection) != null) }
    val candidate = ownCandidate(collection)

    EditorSheet(stringResource(R.string.as_group_invite_title), dismiss) {
        val account = flow.account
        when {
            joined -> {
                Text(stringResource(R.string.as_joined_group_desc))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            account?.vaultKey == null -> {
                Text(stringResource(R.string.as_sign_in_to_join_group))
                (flow.error ?: error)?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                if (flow.busy) LoadingIndicator(Modifier.size(36.dp))
                else {
                    val signInPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    val createPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        Button(
                            onClick = flow::signInAccount,
                            modifier = squishWeight(signInPress, base = 1f),
                            interactionSource = signInPress,
                            contentPadding = PaddingValues(horizontal = 12.dp),
                        ) { Text(stringResource(R.string.as_sign_in), maxLines = 1, softWrap = false) }
                        OutlinedButton(
                            onClick = flow::createAccount,
                            modifier = squishWeight(createPress, base = 1.55f),
                            interactionSource = createPress,
                            contentPadding = PaddingValues(horizontal = 12.dp),
                        ) { Text(stringResource(R.string.as_create_account), maxLines = 1, softWrap = false) }
                    }
                }
            }
            else -> {
                Text(stringResource(R.string.as_join_group_prompt))
                if (candidate != null) {
                    Row(
                        Modifier.fillMaxWidth().hapticToggleable(shareTimetable, role = Role.Switch) { shareTimetable = it }.padding(vertical = 4.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Column(Modifier.weight(1f)) {
                            Text(stringResource(R.string.as_share_my_timetable), style = MaterialTheme.typography.bodyLarge)
                            Text(stringResource(R.string.as_without_rooms_notes, candidate.timetable.name), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                        Switch(shareTimetable, null)
                    }
                }
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                if (busy) LoadingIndicator(Modifier.size(36.dp))
                else Button(
                    onClick = {
                        busy = true
                        scope.launch {
                            try {
                                val entry = buildGroupEntry(context, collection, profileName, shareTimetable)
                                Accounts.joinGroup(account, groupId, groupKey, entry, inviteToken)
                                GroupStore.saveKey(context, groupId, groupKey)
                                runCatching { CloudSync.sync(context) }
                                runCatching {
                                    val updated = Accounts.groups(account, GroupStore.keys(context))
                                    // Distribute the group key to co-members who
                                    // may be missing it, and collect any wraps.
                                    val cachedFriends = SocialCache.forAccount(account.accountId)?.friends?.friends.orEmpty()
                                    KeyExchange.run(context, account, cachedFriends, updated, force = true)
                                    GroupStore.syncTimetables(context, updated, account.accountId)
                                }
                                joined = true
                            } catch (e: Exception) {
                                error = e.message
                            } finally {
                                busy = false
                            }
                        }
                    },
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Icon(Icons.Outlined.GroupAdd, null)
                    Spacer(Modifier.width(8.dp))
                    Text(stringResource(R.string.as_join_group))
                }
            }
        }
    }
}
