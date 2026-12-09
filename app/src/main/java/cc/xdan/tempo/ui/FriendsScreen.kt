package cc.xdan.tempo.ui

import android.content.Intent
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.account.*
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareLink
import cc.xdan.tempo.data.ShareOptions
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import cc.xdan.tempo.share.ShareSync
import androidx.compose.ui.tooling.preview.Preview
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

/**
 * Friends & Groups hub: share your timetable with friends, manage friend requests and groups,
 * jump straight to a friend's timetable, and migrate 0.7.0 share links into Friends.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FriendsScreen(
    timetable: Timetable,
    collection: TimetableCollection?,
    profileName: String,
    openTimetable: (String) -> Unit,
    openProfile: () -> Unit,
    previewAccount: SignedIn? = null,
    previewSnapshot: SocialSnapshot? = null,
    previewShared: Boolean = false,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val account = previewAccount ?: remember(collection?.activeId) { AccountStore.current(context) }
    val snapshot = previewSnapshot ?: account?.takeIf { it.vaultKey != null }?.let { SocialCache.forAccount(it.accountId) }
    val friends = snapshot?.friends
    val groups = snapshot?.groups
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf<Accounts.Person?>(null) }
    var viewingFriend by remember { mutableStateOf<Accounts.Person?>(null) }
    var createGroup by remember { mutableStateOf(false) }
    var friendsInfo by remember { mutableStateOf(false) }
    var shareVersion by remember { mutableIntStateOf(0) }
    val registryOwner = LocalActivityResultRegistryOwner.current
    val notifyLauncher = if (registryOwner != null && previewSnapshot == null) {
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    } else null
    var sharedId by remember(collection?.activeId, account?.vaultKey, previewShared) {
        mutableStateOf(
            if (previewShared) collection?.activeId
            else FriendStore.migrateOwnedShare(context, collection) ?: FriendStore.sharedTimetable(context)
        )
    }

    val unlockedCount = remember(timetable) { Achievements.unlocked(context).size }
    val level = remember(timetable) {
        if (timetable.progress == ProgressMode.STREAKS) Progress.summary(timetable, LocalDate.now()).level else 1
    }

    suspend fun loadSocial(signedIn: SignedIn) {
        runCatching { SocialCache.refresh(context, signedIn) }
            .onSuccess { refreshed ->
                error = null
                FriendNotifications.markSeen(context, refreshed.friends.incoming)
            }
            .onFailure {
                if (it.message == "Signed out") AccountStore.clear(context)
                else error = it.message
            }
    }

    LaunchedEffect(account?.accountId, account?.vaultKey, previewSnapshot) {
        if (previewSnapshot != null) return@LaunchedEffect
        val signedIn = account?.takeIf { it.vaultKey != null } ?: return@LaunchedEffect
        FriendNotifications.ensureScheduled(context)
        if (android.os.Build.VERSION.SDK_INT >= 33 &&
            context.checkSelfPermission(android.Manifest.permission.POST_NOTIFICATIONS) != android.content.pm.PackageManager.PERMISSION_GRANTED
        ) {
            val notifPrefs = FriendNotifications.prefs(context)
            if (!notifPrefs.getBoolean("askedNotifications", false)) {
                notifPrefs.edit().putBoolean("askedNotifications", true).apply()
                notifyLauncher?.launch(android.Manifest.permission.POST_NOTIFICATIONS)
            }
        }
        if (SocialCache.forAccount(signedIn.accountId) == null) {
            busy = true
            try { loadSocial(signedIn) } finally { busy = false }
        }
    }

    fun syncProfileNow(signedIn: SignedIn, linkTimetableId: String?) {
        scope.launch {
            val link = linkTimetableId?.let { ShareStore.owned(context, it)?.link }
            runCatching { Accounts.saveProfile(signedIn, Profile(profileName, level, unlockedCount, link)) }
        }
    }

    fun act(action: suspend () -> Unit) {
        busy = true
        scope.launch {
            try {
                action()
                account?.takeIf { it.vaultKey != null }?.let { loadSocial(it) }
            } catch (e: Exception) {
                error = e.message
            } finally {
                busy = false
            }
        }
    }

    val legacyPeople = remember(collection, friends, groups) { FriendStore.legacyPeople(context, collection) }
    val followedIds = remember(collection, friends, groups) { ShareStore.followed(context).keys }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "header") {
            Text(
                "Friends & groups",
                style = MaterialTheme.typography.headlineMedium,
                modifier = Modifier.padding(horizontal = 4.dp, vertical = 4.dp).semantics { heading() },
            )
        }

        if (account?.vaultKey == null) {
            item(key = "account") {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ) {
                    Column(Modifier.fillMaxWidth().padding(20.dp), verticalArrangement = Arrangement.spacedBy(16.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                            SpinningShapeBadge(Icons.Outlined.Group)
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                Text(
                                    if (account == null) "Friends & groups need an account" else "Unlock your account",
                                    style = MaterialTheme.typography.titleLarge,
                                )
                                Text(
                                    if (account == null) "Sign in with a passkey to add friends, create groups, and see when everyone's free."
                                    else "Sign in again on your profile to unlock friends and groups.",
                                    style = MaterialTheme.typography.bodyMedium,
                                )
                            }
                        }
                        Button(
                            onClick = openProfile,
                            modifier = Modifier.fillMaxWidth(),
                            colors = ButtonDefaults.buttonColors(
                                containerColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                contentColor = MaterialTheme.colorScheme.primaryContainer,
                            ),
                        ) {
                            Icon(Icons.Outlined.Person, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (account == null) "Set up account" else "Open profile")
                        }
                    }
                }
            }
        } else {
            item(key = "actions") {
                val mine = collection?.timetables?.filter { it.timetable.person == null && it.timetable.onboarded }.orEmpty()
                val candidate = mine.firstOrNull { it.id == collection?.activeId } ?: mine.firstOrNull()
                Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        if (candidate != null) {
                            val activeShared = mine.firstOrNull { it.id == sharedId } ?: candidate
                            val ownedShare = remember(sharedId, shareVersion) { sharedId?.let { ShareStore.owned(context, it) } }
                            Row(
                                Modifier.fillMaxWidth().hapticToggleable(sharedId != null, role = Role.Switch) { on ->
                                    if (on) act {
                                        friendLink(context, candidate.id, candidate.timetable, profileName)
                                        FriendStore.setSharedTimetable(context, candidate.id, explicit = true)
                                        sharedId = candidate.id
                                        shareVersion++
                                        syncProfileNow(account, candidate.id)
                                    } else {
                                        FriendStore.setSharedTimetable(context, null, explicit = true)
                                        sharedId = null
                                        syncProfileNow(account, null)
                                    }
                                }.padding(vertical = 2.dp),
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Column(Modifier.weight(1f)) {
                                    Text("Friends see my timetable", style = MaterialTheme.typography.titleMedium)
                                    Text(
                                        activeShared.timetable.name,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Switch(sharedId != null, null)
                            }
                            if (sharedId != null && (ownedShare != null || previewShared)) {
                                val showRooms = ownedShare?.rooms ?: true
                                val showNotes = ownedShare?.notes ?: false
                                fun updateOptions(rooms: Boolean, notes: Boolean) {
                                    val share = ownedShare ?: return
                                    val targetId = sharedId ?: return
                                    val target = mine.firstOrNull { it.id == targetId } ?: return
                                    act {
                                        val encrypted = withContext(Dispatchers.Default) {
                                            ShareCrypto.encrypt(profileName.trim(), target.timetable, ShareOptions(rooms, notes), share.key)
                                        }
                                        ShareClient.update(share.id, share.token, encrypted)
                                        val updated = share.copy(rooms = rooms, notes = notes)
                                        ShareStore.save(context, targetId, updated)
                                        ShareStore.setUploadedHash(context, targetId, ShareSync.contentHash(profileName.trim(), target.timetable, updated))
                                        shareVersion++
                                    }
                                }
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
                                    FilterChip(
                                        selected = showRooms,
                                        onClick = { updateOptions(!showRooms, showNotes) },
                                        label = { Text("Rooms") },
                                        leadingIcon = if (showRooms) ({ Icon(Icons.Outlined.Check, null, Modifier.size(16.dp)) }) else null,
                                    )
                                    FilterChip(
                                        selected = showNotes,
                                        onClick = { updateOptions(showRooms, !showNotes) },
                                        label = { Text("Notes") },
                                        leadingIcon = if (showNotes) ({ Icon(Icons.Outlined.Check, null, Modifier.size(16.dp)) }) else null,
                                    )
                                }
                            }
                        }
                        val addPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        val groupPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = {
                                    act {
                                        val link = Accounts.invite(account)
                                        context.startActivity(
                                            Intent.createChooser(
                                                Intent(Intent.ACTION_SEND).setType("text/plain")
                                                    .putExtra(Intent.EXTRA_TEXT, "Be my friend on Tempo: $link"),
                                                "Invite a friend"
                                            )
                                        )
                                    }
                                },
                                modifier = squishWeight(addPress),
                                interactionSource = addPress,
                                contentPadding = PaddingValues(horizontal = 12.dp),
                            ) {
                                Icon(Icons.Outlined.PersonAdd, null, Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("Add friend", maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                            }
                            FilledTonalButton(
                                onClick = { createGroup = true },
                                modifier = squishWeight(groupPress),
                                interactionSource = groupPress,
                                contentPadding = PaddingValues(horizontal = 12.dp),
                            ) {
                                Icon(Icons.Outlined.GroupAdd, null, Modifier.size(18.dp))
                                Spacer(Modifier.width(6.dp))
                                Text("New group", maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                }
            }

            if (friends?.incoming?.isNotEmpty() == true) {
                item(key = "requests") {
                    Surface(
                        shape = RoundedCornerShape(24.dp),
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    ) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text("Friend requests", style = MaterialTheme.typography.titleMedium)
                            friends!!.incoming.forEach { request ->
                                val name = request.profile?.name?.ifBlank { null } ?: "Someone"
                                Surface(
                                    shape = RoundedCornerShape(16.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.65f),
                                    contentColor = MaterialTheme.colorScheme.onSurface,
                                ) {
                                    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                                            PersonAvatar(name)
                                            Column(Modifier.weight(1f)) {
                                                Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text("Wants to be friends", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                            }
                                        }
                                        val declinePress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                                        val acceptPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                                        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                            OutlinedButton(
                                                onClick = { act { Accounts.removeFriend(account, request.accountId) } },
                                                modifier = squishWeight(declinePress),
                                                interactionSource = declinePress,
                                            ) { Text("Decline", maxLines = 1) }
                                            Button(
                                                onClick = {
                                                    act {
                                                        request.profileKey?.let { FriendStore.saveKey(context, request.accountId, it) }
                                                        Accounts.accept(account, request.id)
                                                    }
                                                },
                                                modifier = squishWeight(acceptPress),
                                                interactionSource = acceptPress,
                                            ) { Text("Accept", maxLines = 1) }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item(key = "friends") {
                Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(verticalAlignment = Alignment.CenterVertically) {
                            Text("Friends", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                            if (busy) LoadingIndicator(Modifier.size(28.dp))
                            IconButton(onClick = { friendsInfo = true }, modifier = Modifier.size(32.dp)) {
                                Icon(Icons.Outlined.Info, "About friends", Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
                        val list = friends?.friends
                        if (list != null && list.isEmpty()) {
                            Text("No friends yet", style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            FilledTonalButton(
                                onClick = {
                                    act {
                                        val link = Accounts.invite(account)
                                        context.startActivity(
                                            Intent.createChooser(
                                                Intent(Intent.ACTION_SEND).setType("text/plain")
                                                    .putExtra(Intent.EXTRA_TEXT, "Be my friend on Tempo: $link"),
                                                "Invite a friend"
                                            )
                                        )
                                    }
                                },
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Icon(Icons.Outlined.PersonAdd, null, Modifier.size(18.dp))
                                Spacer(Modifier.width(8.dp))
                                Text("Add friend")
                            }
                        }
                        list.orEmpty().forEach { friend ->
                            val name = friend.profile?.name?.ifBlank { null } ?: "Friend"
                            Surface(
                                onClick = { viewingFriend = friend },
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    PersonAvatar(name)
                                    Column(Modifier.weight(1f)) {
                                        Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            if (friend.profile != null) "Tap to view" else "Profile not shared yet",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    IconButton(onClick = { removing = friend }) {
                                        Icon(Icons.Outlined.PersonRemove, "Remove $name", tint = MaterialTheme.colorScheme.error)
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item(key = "groups") {
                GroupsCard(
                    account = account,
                    collection = collection,
                    profileName = profileName,
                    showCreateButton = false,
                    createRequested = createGroup,
                    onCreateConsumed = { createGroup = false },
                    externalGroups = groups,
                    externalBusy = busy,
                    onChanged = {
                        scope.launch {
                            busy = true
                            try { loadSocial(account) } finally { busy = false }
                        }
                    },
                )
            }
        }

        if (legacyPeople.isNotEmpty()) {
            item(key = "legacy") {
                Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text("From share links & files", style = MaterialTheme.typography.titleMedium)
                        Text("Added from links or files", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        legacyPeople.forEach { saved ->
                            val personName = saved.timetable.person?.ifBlank { null } ?: saved.timetable.name
                            val timetableTitle = saved.timetable.name.substringAfter(" · ", saved.timetable.name)
                            val isLink = saved.id in followedIds
                            Surface(
                                onClick = { openTimetable(saved.id) },
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 10.dp, bottom = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    PersonAvatar(personName)
                                    Column(Modifier.weight(1f)) {
                                        Text(personName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        Text(
                                            "$timetableTitle · ${if (isLink) "via share link" else "from file"}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    if (account?.vaultKey != null) {
                                        FilledTonalIconButton(onClick = {
                                            act {
                                                val link = Accounts.invite(account)
                                                context.startActivity(
                                                    Intent.createChooser(
                                                        Intent(Intent.ACTION_SEND).setType("text/plain")
                                                            .putExtra(Intent.EXTRA_TEXT, "Be my friend on Tempo: $link"),
                                                        "Invite $personName"
                                                    )
                                                )
                                            }
                                        }) {
                                            Icon(Icons.Outlined.PersonAdd, "Invite $personName as friend")
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    if (friendsInfo) {
        AlertDialog(
            onDismissRequest = { friendsInfo = false },
            icon = { Icon(Icons.Outlined.Group, null) },
            title = { Text("Friends") },
            text = { Text("Invite friends with a link to see each other's level and shared frees without passing timetable links around.") },
            confirmButton = { TextButton(onClick = { friendsInfo = false }) { Text("Got it") } },
        )
    }

    removing?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null } ?: "this friend"
        AlertDialog(
            onDismissRequest = { removing = null },
            icon = { Icon(Icons.Outlined.PersonRemove, null, tint = MaterialTheme.colorScheme.error) },
            title = { Text("Remove $name?") },
            text = { Text("You'll stop seeing each other's profile, and their shared timetable is removed from this phone.") },
            confirmButton = {
                Button(
                    onClick = {
                        removing = null
                        act {
                            Accounts.removeFriend(account!!, friend.accountId)
                            FriendStore.forget(context, friend.accountId)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text("Remove") }
            },
            dismissButton = {
                TextButton(onClick = { removing = null }) { Text("Cancel") }
            },
        )
    }

    viewingFriend?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null } ?: "Friend"
        val syncedTtId = FriendStore.timetableFor(context, friend.accountId)
            ?.takeIf { id -> collection?.timetables?.any { it.id == id } == true }
        Dialog(
            onDismissRequest = { viewingFriend = null },
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            FriendProfileScreen(
                name = name,
                profile = friend.profile,
                onBack = { viewingFriend = null },
                onViewTimetable = syncedTtId?.let { id ->
                    { viewingFriend = null; openTimetable(id) }
                },
                onRemove = { viewingFriend = null; removing = friend },
            )
        }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun FriendProfileScreen(
    name: String,
    profile: Profile?,
    onBack: () -> Unit,
    onViewTimetable: (() -> Unit)?,
    onRemove: () -> Unit,
) {
    Scaffold(
        topBar = {
            TopAppBar(
                title = { Text("Profile") },
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, "Back")
                    }
                },
            )
        },
    ) { padding ->
        Column(
            Modifier
                .padding(padding)
                .fillMaxSize()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 16.dp, vertical = 16.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Column(
                Modifier.fillMaxWidth().padding(vertical = 8.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                ProfileAvatar(name, 112.dp, spin = true)
                Text(name, style = MaterialTheme.typography.headlineMedium)
                Text(
                    if (profile != null) "${profile.achievements} of ${Achievement.entries.size} achievements" else "Profile not shared yet",
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (profile != null) {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                ) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(
                                "Level ${profile.level}",
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.weight(1f),
                            )
                            Text("${profile.achievements} achievements", style = MaterialTheme.typography.labelLarge)
                        }
                        LinearWavyProgressIndicator(
                            progress = { (profile.achievements.toFloat() / Achievement.entries.size).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth(),
                            waveSpeed = 0.dp,
                            color = MaterialTheme.colorScheme.onTertiaryContainer,
                            trackColor = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = .2f),
                        )
                        Text(
                            if (profile.link != null) "Timetable shared with friends" else "No timetable shared yet",
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (onViewTimetable != null) {
                    Button(onClick = onViewTimetable, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Outlined.CalendarMonth, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text("View timetable")
                    }
                }
                OutlinedButton(
                    onClick = onRemove,
                    modifier = Modifier.fillMaxWidth(),
                    colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.error),
                ) {
                    Icon(Icons.Outlined.PersonRemove, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text("Remove friend")
                }
            }
        }
    }
}

@Preview(showBackground = true, widthDp = 360, heightDp = 820)
@Composable
fun FriendProfilePreview() {
    val dummyLink = ShareLink("aaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
    TempoTheme(Appearance(preset = ThemePreset.FOREST, mode = ThemeMode.DARK)) {
        FriendProfileScreen(
            name = "Sam",
            profile = Profile("Sam", level = 4, achievements = 11, link = dummyLink),
            onBack = {},
            onViewTimetable = {},
            onRemove = {},
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
@Preview(showBackground = true, widthDp = 360, heightDp = 820)
@Composable
fun FriendsPopulatedPreview() {
    val timetable = Timetable(name = "Dan College", onboarded = true)
    val collection = TimetableCollection(
        timetables = listOf(SavedTimetable("mine", timetable)),
        activeId = "mine",
        profileName = "Dan",
    )
    val dummyLink = ShareLink("aaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
    val snapshot = SocialSnapshot(
        accountId = "me",
        friends = Accounts.Friends(
            friends = listOf(
                Accounts.Person("1", Profile("Sam", level = 4, achievements = 11, link = dummyLink)),
                Accounts.Person("2", Profile("Maya", level = 3, achievements = 8, link = dummyLink)),
                Accounts.Person("3", Profile("Alex", level = 5, achievements = 14, link = dummyLink)),
                Accounts.Person("4", Profile("Jordan", level = 2, achievements = 5, link = null)),
            ),
            incoming = listOf(
                Accounts.Request("req1", "5", null, Profile("Leo", level = 2, achievements = 4, link = null)),
            ),
            outgoing = emptySet(),
        ),
        groups = listOf(
            Accounts.Group(
                id = "g1", name = "Study group", ownerId = "me", isOwner = true, rev = 2,
                members = listOf(
                    Accounts.GroupMember("me", Accounts.GroupEntry("Dan", dummyLink)),
                    Accounts.GroupMember("1", Accounts.GroupEntry("Sam", dummyLink)),
                    Accounts.GroupMember("2", Accounts.GroupEntry("Maya", dummyLink)),
                    Accounts.GroupMember("3", Accounts.GroupEntry("Alex", dummyLink)),
                ),
            ),
            Accounts.Group(
                id = "g2", name = "College squad", ownerId = "1", isOwner = false, rev = 3,
                members = listOf(
                    Accounts.GroupMember("me", Accounts.GroupEntry("Dan", dummyLink)),
                    Accounts.GroupMember("1", Accounts.GroupEntry("Sam", dummyLink)),
                    Accounts.GroupMember("2", Accounts.GroupEntry("Maya", dummyLink)),
                    Accounts.GroupMember("3", Accounts.GroupEntry("Alex", dummyLink)),
                    Accounts.GroupMember("4", Accounts.GroupEntry("Jordan", null)),
                    Accounts.GroupMember("5", Accounts.GroupEntry("Leo", null)),
                ),
            ),
            Accounts.Group(
                id = "g3", name = "Music club", ownerId = "2", isOwner = false, rev = 1,
                members = listOf(
                    Accounts.GroupMember("me", Accounts.GroupEntry("Dan", dummyLink)),
                    Accounts.GroupMember("2", Accounts.GroupEntry("Maya", dummyLink)),
                    Accounts.GroupMember("6", Accounts.GroupEntry("Chloe", dummyLink)),
                ),
            ),
        ),
    )
    TempoTheme(Appearance(preset = ThemePreset.FOREST, mode = ThemeMode.DARK)) {
        Scaffold(
            contentWindowInsets = ScaffoldDefaults.contentWindowInsets.only(WindowInsetsSides.Horizontal + WindowInsetsSides.Top),
            topBar = {
                TopAppBar(
                    title = { TimetableChip("Dan College") {} },
                    actions = {
                        IconButton(onClick = {}) { Icon(Icons.Outlined.MoreVert, "More options") }
                        IconButton(onClick = {}) { ProfileAvatar("Dan", 32.dp) }
                    },
                )
            },
        ) { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                FriendsScreen(
                    timetable = timetable,
                    collection = collection,
                    profileName = "Dan",
                    openTimetable = {},
                    openProfile = {},
                    previewAccount = SignedIn("me", "sess", "vault"),
                    previewSnapshot = snapshot,
                    previewShared = true,
                )
                FloatingNavBar(
                    destination = Destination.FRIENDS,
                    onSelect = {},
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }
    }
}
