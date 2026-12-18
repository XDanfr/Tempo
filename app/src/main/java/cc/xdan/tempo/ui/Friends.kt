package cc.xdan.tempo.ui

import android.content.Intent
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.account.*
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareOptions
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.model.*
import cc.xdan.tempo.share.OwnedShare
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import kotlinx.coroutines.launch

/** Your timetable's share link for friends, creating one (without rooms or notes) if it has none yet. */
suspend fun friendLink(context: android.content.Context, timetableId: String, timetable: Timetable, name: String): cc.xdan.tempo.data.ShareLink {
    ShareStore.owned(context, timetableId)?.let { return it.link }
    val key = ShareCrypto.newKey()
    val (id, token) = ShareClient.create(ShareCrypto.encrypt(name, timetable, ShareOptions(false, false), key))
    return OwnedShare(id, key, token, rooms = false, notes = false).also { ShareStore.save(context, timetableId, it) }.link
}

/** Friends on your profile: invite, accept requests, and choose whether friends see your timetable. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FriendsCard(account: SignedIn, collection: TimetableCollection?, profileName: String, profileChanged: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var friends by remember { mutableStateOf<Accounts.Friends?>(null) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var refresh by remember { mutableIntStateOf(0) }
    var removing by remember { mutableStateOf<Accounts.Person?>(null) }
    var sharedId by remember { mutableStateOf(FriendStore.sharedTimetable(context)) }
    LaunchedEffect(account, refresh) {
        runCatching { Accounts.friends(account, FriendStore.keys(context)) }
            .onSuccess {
                friends = it; error = null
                // Repair missing keys (handle friends, lost stores) and
                // distribute mine; reload once if a wrap filled a gap so
                // profiles decrypt. Throttling prevents a loop.
                val cachedGroups = SocialCache.forAccount(account.accountId)?.groups.orEmpty()
                val exchange = KeyExchange.run(context, account, it.friends, cachedGroups)
                if (exchange.applied > 0) refresh++
                runCatching { FriendStore.syncTimetables(context, it.friends) }
            }
            .onFailure { error = it.message }
    }
    fun act(action: suspend () -> Unit) {
        busy = true
        scope.launch { try { action(); refresh++ } catch (e: Exception) { error = e.message } finally { busy = false } }
    }
    Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer, modifier = Modifier.padding(top = 8.dp)) {
        Column(Modifier.fillMaxWidth().padding(vertical = 14.dp)) {
            Row(Modifier.padding(horizontal = 18.dp), verticalAlignment = Alignment.CenterVertically) {
                Text(stringResource(R.string.friends_title), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (busy) LoadingIndicator(Modifier.size(28.dp))
            }
            error?.let { Text(it, Modifier.padding(horizontal = 18.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
            friends?.incoming?.forEach { request ->
                val name = request.profile?.name?.ifBlank { null } ?: stringResource(R.string.as_someone)
                ListItem(headlineContent = { Text(name) }, supportingContent = { Text(stringResource(R.string.as_wants_friends)) },
                    leadingContent = { PersonAvatar(name) },
                    trailingContent = { Row {
                        TextButton(onClick = { act {
                            Accounts.removeFriend(account, request.accountId)
                            KeyExchange.clearKeyExchangeStateForPeer(context, account, request.accountId)
                        } }) { Text(stringResource(R.string.as_decline)) }
                        FilledTonalButton(onClick = { act {
                            // Fill gaps only: never overwrite an existing key.
                            if (!FriendStore.keys(context).containsKey(request.accountId)) {
                                request.profileKey?.let { FriendStore.saveKey(context, request.accountId, it) }
                            }
                            Accounts.accept(account, request.id)
                            // Deposit my profile key sealed to the requester,
                            // forcing past the sent-marker: after an
                            // unfriend/re-add they no longer hold our key,
                            // but a marker from the previous friendship
                            // would otherwise suppress this for 30 days. The
                            // reconciler retries if this fails, and deposits
                            // in both directions regardless of whether the
                            // request payload decrypted.
                            KeyExchange.depositProfileKeyWrap(
                                context, account, request.accountId, request.identityPub, force = true,
                            )
                            runCatching { CloudSync.sync(context) }
                        } }) { Text(stringResource(R.string.as_accept)) }
                    } },
                    colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent))
            }
            friends?.friends?.forEach { friend ->
                val name = friend.profile?.name?.ifBlank { null } ?: stringResource(R.string.as_friend)
                ListItem(headlineContent = { Text(name) },
                    supportingContent = { Text(friend.profile?.let { p -> if (p.link != null) stringResource(R.string.as_level_achievements_shares, p.level, p.achievements) else stringResource(R.string.as_level_achievements, p.level, p.achievements) } ?: stringResource(R.string.as_profile_not_shared)) },
                    leadingContent = { PersonAvatar(name) },
                    trailingContent = { IconButton(onClick = { removing = friend }) { Icon(Icons.Outlined.PersonRemove, stringResource(R.string.as_remove_name, name)) } },
                    colors = ListItemDefaults.colors(containerColor = androidx.compose.ui.graphics.Color.Transparent))
            }
            if (friends != null && friends!!.friends.isEmpty() && friends!!.incoming.isEmpty())
                Text(stringResource(R.string.as_friends_card_empty),
                    Modifier.padding(horizontal = 18.dp, vertical = 4.dp), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            // Your timetable for friends: the open one if it's yours, otherwise your first.
            val mine = collection?.timetables?.filter { it.timetable.person == null && it.timetable.onboarded }.orEmpty()
            val candidate = mine.firstOrNull { it.id == collection?.activeId } ?: mine.firstOrNull()
            if (candidate != null) Row(Modifier.fillMaxWidth().hapticToggleable(sharedId != null, role = Role.Switch) { on ->
                if (on) act { friendLink(context, candidate.id, candidate.timetable, profileName); FriendStore.setSharedTimetable(context, candidate.id); sharedId = candidate.id; profileChanged() }
                else { FriendStore.setSharedTimetable(context, null); sharedId = null; profileChanged() }
            }.padding(horizontal = 18.dp, vertical = 10.dp), verticalAlignment = Alignment.CenterVertically) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.as_friends_see_timetable), style = MaterialTheme.typography.bodyLarge)
                    Text(stringResource(R.string.as_without_rooms_notes, (mine.firstOrNull { it.id == sharedId } ?: candidate).timetable.name), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(sharedId != null, null)
            }
            Button(onClick = { act {
                val link = Accounts.invite(account)
                context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                    .putExtra(Intent.EXTRA_TEXT, context.getString(R.string.as_invite_friend_text, link)), context.getString(R.string.as_invite_friend)))
            } }, modifier = Modifier.fillMaxWidth().padding(horizontal = 18.dp, vertical = 4.dp)) {
                Icon(Icons.Outlined.PersonAdd, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.as_invite_friend))
            }
        }
    }
    removing?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null } ?: stringResource(R.string.as_this_friend)
        EditorSheet(stringResource(R.string.as_remove_name_title, name), { removing = null }) {
            Text(stringResource(R.string.as_remove_friend_desc))
            Button(onClick = { removing = null; act {
                Accounts.removeFriend(account, friend.accountId)
                FriendStore.forget(context, friend.accountId)
                // Clear key-exchange markers/pin so re-adding them later
                // re-deposits keys instead of being marker-suppressed.
                KeyExchange.clearKeyExchangeStateForPeer(context, account, friend.accountId)
            } }, modifier = Modifier.fillMaxWidth(), colors = ButtonDefaults.buttonColors(containerColor = MaterialTheme.colorScheme.error, contentColor = MaterialTheme.colorScheme.onError)) { Text(stringResource(R.string.as_remove)) }
        }
    }
}

@Composable
internal fun PersonAvatar(name: String) {
    Surface(shape = CircleShape, color = personColour(name), contentColor = subjectForeground(personColour(name)), modifier = Modifier.size(36.dp)) {
        Box(contentAlignment = Alignment.Center) { Text(name.take(1).uppercase(), fontWeight = FontWeight.Bold) }
    }
}

/** Opened from an invite link: send a friend request, signing in first if needed. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FriendInviteSheet(inviteId: String, theirKey: String, dismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val flow = rememberAccountFlow("")
    var sent by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    EditorSheet(stringResource(R.string.as_friend_invite_title), dismiss) {
        val account = flow.account
        when {
            sent -> {
                Text(stringResource(R.string.as_request_sent_desc))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            account?.vaultKey == null -> {
                Text(stringResource(R.string.as_sign_in_to_add_friend))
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
                Text(stringResource(R.string.as_send_request_prompt))
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                if (busy) LoadingIndicator(Modifier.size(36.dp))
                else Button(onClick = {
                    busy = true
                    scope.launch {
                        try {
                            val inviter = Accounts.request(account, inviteId, theirKey)
                            if (!FriendStore.keys(context).containsKey(inviter)) {
                                FriendStore.saveKey(context, inviter, theirKey)
                            }
                            runCatching { CloudSync.sync(context) }
                            sent = true
                        } catch (e: Exception) { error = e.message } finally { busy = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.PersonAdd, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.as_send_request)) }
            }
        }
    }
}

/** Opened from a short @handle link (`tempo.xdan.cc/@handle`): look up and send a friend request. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun HandleFriendSheet(handle: String, dismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val flow = rememberAccountFlow("")
    var profile by remember { mutableStateOf<Accounts.HandleProfile?>(null) }
    var loading by remember { mutableStateOf(false) }
    var sent by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    val account = flow.account
    LaunchedEffect(account?.accountId, account?.vaultKey, handle) {
        if (account?.vaultKey == null) return@LaunchedEffect
        loading = true
        error = null
        runCatching { Accounts.lookupHandle(account, handle) }
            .onSuccess { res ->
                profile = res
                if (res == null) error = context.getString(R.string.as_no_account_for_handle, handle)
            }
            .onFailure { error = it.message }
        loading = false
    }
    EditorSheet("@$handle", dismiss) {
        when {
            sent -> {
                Text(stringResource(R.string.as_request_sent_to_handle, handle))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            account?.vaultKey == null -> {
                Text(stringResource(R.string.as_sign_in_to_add_handle, handle))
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
            loading -> LoadingIndicator(Modifier.size(36.dp))
            profile?.isSelf == true -> {
                Text(stringResource(R.string.as_own_handle))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            profile?.isFriend == true -> {
                Text(stringResource(R.string.as_already_friends_with, profile?.displayName ?: "@$handle"))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            profile?.outgoingRequest == true -> {
                Text(stringResource(R.string.as_already_requested_handle, handle))
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_done)) }
            }
            profile != null -> {
                val target = profile!!
                Text(stringResource(R.string.as_send_request_to_handle, target.displayName, target.handle))
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                if (busy) LoadingIndicator(Modifier.size(36.dp))
                else Button(onClick = {
                    busy = true
                    scope.launch {
                        try {
                            Accounts.requestByHandle(account, target.handle, target)
                            sent = true
                        } catch (e: Exception) { error = e.message } finally { busy = false }
                    }
                }, modifier = Modifier.fillMaxWidth()) { Icon(Icons.Outlined.PersonAdd, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.as_send_request)) }
            }
            else -> {
                error?.let { Text(it, color = MaterialTheme.colorScheme.error, style = MaterialTheme.typography.bodySmall) }
                Button(onClick = dismiss, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.action_close)) }
            }
        }
    }
}
