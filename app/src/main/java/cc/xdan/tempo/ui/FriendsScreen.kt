package cc.xdan.tempo.ui

import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.widget.Toast
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsetsSides
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.only
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.Block
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Chat
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Directions
import androidx.compose.material.icons.outlined.DirectionsWalk
import androidx.compose.material.icons.outlined.Flag
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.GroupAdd
import androidx.compose.material.icons.outlined.Groups
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.outlined.Person
import androidx.compose.material.icons.outlined.PersonAdd
import androidx.compose.material.icons.outlined.PersonRemove
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material.icons.outlined.Visibility
import androidx.compose.material.icons.outlined.VisibilityOff
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.ScaffoldDefaults
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.TopAppBar
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.R
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.ActivePin
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.replyPreviewFor
import cc.xdan.tempo.account.CloudSync
import cc.xdan.tempo.account.KeyExchange
import cc.xdan.tempo.account.FriendNotifications
import cc.xdan.tempo.account.FriendStore
import cc.xdan.tempo.account.GroupStore
import cc.xdan.tempo.account.Profile
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialCache
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareLink
import cc.xdan.tempo.data.ShareOptions
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ExpressiveFeel
import androidx.compose.foundation.background
import androidx.compose.ui.draw.clip
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.SavedTimetable
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.overview
import cc.xdan.tempo.schedule.sharedFrees
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import cc.xdan.tempo.share.ShareSync
import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.SavedSpotsStore
import cc.xdan.tempo.ui.map.SpotIcon
import cc.xdan.tempo.ui.map.spotIconTint
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate
import java.time.LocalDateTime

enum class SocialTabMode { MEETUPS, FRIENDS }

/**
 * Local blocked account IDs store for Play Store UGC safety compliance.
 * Blocking removes the friendship on the server and hides requests/messages from that account locally.
 */
object BlockedAccountsStore {
    private const val PREFS = "blocked-accounts"
    private const val KEY_IDS = "ids"

    private fun prefs(context: Context) = context.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun all(context: Context): Set<String> = prefs(context).getStringSet(KEY_IDS, emptySet()).orEmpty().toSet()

    fun isBlocked(context: Context, accountId: String): Boolean = accountId in all(context)

    fun block(context: Context, accountId: String): Set<String> {
        val next = all(context) + accountId
        prefs(context).edit().putStringSet(KEY_IDS, next).apply()
        return next
    }

    fun unblock(context: Context, accountId: String): Set<String> {
        val next = all(context) - accountId
        prefs(context).edit().putStringSet(KEY_IDS, next).apply()
        return next
    }

    fun clear(context: Context): Set<String> {
        prefs(context).edit().remove(KEY_IDS).apply()
        return emptySet()
    }
}

/**
 * Hosts the Meet-ups (pins, active threads, groups rail) and Friends (friends, groups, sharing)
 * bottom tabs cleanly using shared cached social state.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
fun FriendsScreen(
    timetable: Timetable,
    collection: TimetableCollection?,
    profileName: String,
    openTimetable: (String) -> Unit,
    openProfile: () -> Unit,
    onDeleteTimetable: (String) -> Unit = {},
    mode: SocialTabMode = SocialTabMode.MEETUPS,
    onOpenPeopleTab: () -> Unit = {},
    onOverlayOpenChanged: (Boolean) -> Unit = {},
    parentOverlayOpen: Boolean = false,
    openThreadIdRequest: String? = null,
    onOpenedThreadRequest: () -> Unit = {},
    openDropPinRequest: Boolean = false,
    onOpenedDropPinRequest: () -> Unit = {},
    previewAccount: SignedIn? = null,
    previewSnapshot: SocialSnapshot? = null,
    previewShared: Boolean = false,
    previewSubTab: Int? = null,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val account = previewAccount ?: remember(collection?.activeId) { AccountStore.current(context) }
    val snapshot = previewSnapshot ?: account?.takeIf { it.vaultKey != null }?.let { SocialCache.forAccount(it.accountId) }
    val friends = snapshot?.friends
    val groups = snapshot?.groups

    val effectiveMode = if (previewSubTab != null) {
        if (previewSubTab == 1) SocialTabMode.FRIENDS else SocialTabMode.MEETUPS
    } else mode
    var error by remember { mutableStateOf<String?>(null) }
    var busy by remember { mutableStateOf(false) }
    var removing by remember { mutableStateOf<Accounts.Person?>(null) }
    var blocking by remember { mutableStateOf<Accounts.Person?>(null) }
    var reporting by remember { mutableStateOf<Accounts.Person?>(null) }
    var blockedIds by remember { mutableStateOf(BlockedAccountsStore.all(context)) }
    var viewingFriend by remember { mutableStateOf<Accounts.Person?>(null) }
    var viewingGroupId by remember { mutableStateOf<String?>(null) }
    var openedThreadId by remember { mutableStateOf<String?>(null) }
    var dropPinSpot by remember { mutableStateOf<MapPlace?>(null) }
    var dropPinSpan by remember { mutableStateOf<TimeSpan?>(null) }
    var dropPinThreadIds by remember { mutableStateOf<Set<String>>(emptySet()) }
    var dropPinKind by remember { mutableStateOf("meetup") }
    var droppingPin by remember { mutableStateOf(false) }
    var createGroup by remember { mutableStateOf(false) }
    var addingByHandle by remember { mutableStateOf(false) }
    var friendsInfo by remember { mutableStateOf(false) }
    var shareVersion by remember { mutableIntStateOf(0) }
    var favouriteIds by remember { mutableStateOf(FriendStore.favourites(context)) }
    val savedSpots = remember(droppingPin) { SavedSpotsStore.all(context) }

    val anyOverlayOpen = viewingFriend != null || viewingGroupId != null || openedThreadId != null || droppingPin || addingByHandle
    LaunchedEffect(anyOverlayOpen) { onOverlayOpenChanged(anyOverlayOpen) }
    DisposableEffect(Unit) { onDispose { onOverlayOpenChanged(false) } }

    val registryOwner = LocalActivityResultRegistryOwner.current
    val notifyLauncher = if (registryOwner != null && previewSnapshot == null) {
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { }
    } else null

    var sharedId by remember(collection?.activeId, account?.vaultKey, previewShared) {
        mutableStateOf(
            if (previewShared) collection?.activeId
            else FriendStore.migrateOwnedShare(context, collection) ?: FriendStore.sharedTimetable(context),
        )
    }

    LaunchedEffect(openThreadIdRequest) {
        if (openThreadIdRequest != null) {
            openedThreadId = openThreadIdRequest
            onOpenedThreadRequest()
        }
    }
    LaunchedEffect(openDropPinRequest) {
        if (openDropPinRequest) {
            dropPinSpot = null
            dropPinSpan = null
            dropPinThreadIds = emptySet()
            droppingPin = true
            onOpenedDropPinRequest()
        }
    }

    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    val unlockedCount = remember(timetable, showcaseSession) {
        showcaseSession?.unlockedAchievements?.size ?: Achievements.unlocked(context).size
    }
    val level = remember(timetable, TempoClock.revision) {
        if (timetable.progress == ProgressMode.STREAKS) Progress.summary(timetable, TempoClock.localDate()).level else 1
    }

    suspend fun loadSocial(signedIn: SignedIn, forceKeyExchange: Boolean = false) {
        runCatching { SocialCache.refresh(context, signedIn, profileName, forceKeyExchange = forceKeyExchange) }
            .onSuccess { refreshed ->
                error = null
                FriendNotifications.markSeen(context, refreshed.friends.incoming)
                runCatching { ChatClient.refreshAll(context, signedIn, refreshed, hydrate = true) }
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
        val existing = SocialCache.forAccount(signedIn.accountId)
        if (existing == null) {
            busy = true
            try { loadSocial(signedIn) } finally { busy = false }
        } else {
            scope.launch { runCatching { ChatClient.refreshAll(context, signedIn, existing, hydrate = true) } }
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
                account?.takeIf { it.vaultKey != null }?.let { loadSocial(it, forceKeyExchange = true) }
            } catch (e: Exception) {
                error = e.message
            } finally {
                busy = false
            }
        }
    }

    fun inviteFriend() {
        val signedIn = account ?: return
        act {
            val link = Accounts.invite(signedIn)
            context.startActivity(
                Intent.createChooser(
                    Intent(Intent.ACTION_SEND).setType("text/plain")
                        .putExtra(Intent.EXTRA_TEXT, context.getString(R.string.as_invite_friend_text, link)),
                    context.getString(R.string.as_invite_friend),
                ),
            )
        }
    }

    val legacyPeople = remember(collection, friends, groups, showcaseSession) {
        if (showcaseSession != null) emptyList() else FriendStore.legacyPeople(context, collection)
    }
    val followedIds = remember(collection, friends, groups) { ShareStore.followed(context).keys }
    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val today = now.toLocalDate()
    val minuteNow = now.hour * 60 + now.minute
    val byId = remember(collection) { collection?.timetables.orEmpty().associateBy { it.id } }

    val friendKeys = remember(friends, previewSnapshot) { FriendStore.keys(context) }
    val memberNames = remember(snapshot, profileName) {
        buildMap {
            account?.accountId?.let { put(it, profileName.ifBlank { context.getString(R.string.as_you) }) }
            snapshot?.friends?.friends.orEmpty().forEach { f ->
                put(
                    f.accountId,
                    f.profile?.name?.ifBlank { null }
                        ?: f.displayName?.ifBlank { null }
                        ?: f.handle?.let { "@$it" }
                        ?: context.getString(R.string.as_friend),
                )
            }
            snapshot?.groups.orEmpty().forEach { g ->
                g.members.forEach { m ->
                    // Entry name -> displayName -> @handle -> "Member",
                    // without clobbering a better friend/profile name.
                    val label = m.displayLabel()
                    if (label != "Member" || m.accountId !in this) put(m.accountId, label)
                }
            }
        }
    }

    val currentFree = remember(timetable, today, minuteNow) {
        ScheduleResolver.resolve(timetable, today)
            .filterIsInstance<ScheduleBlock.Free>()
            .firstOrNull { it.time.end > minuteNow }
    }

    val activeThreadEntries by remember(groups, friends, account, context, blockedIds) {
        derivedStateOf {
            val groupEntries = groups.orEmpty().mapNotNull { g ->
                val msgs = ChatClient.threads[g.id].orEmpty()
                val pins = ChatClient.activePins(msgs)
                val recent = msgs.filter { !ChatClient.isHiddenPayloadType(it.payload.type) }.takeLast(2)
                if (pins.isEmpty() && recent.isEmpty()) null
                else Triple(g.id, g.name, pins to recent)
            }
            val dmEntries = if (account != null) friends?.friends.orEmpty()
                .filter { it.accountId !in blockedIds }
                .mapNotNull { f ->
                val dmId = ChatClient.dmThreadId(account.accountId, f.accountId)
                val msgs = ChatClient.threads[dmId].orEmpty()
                val pins = ChatClient.activePins(msgs)
                val recent = msgs.filter { !ChatClient.isHiddenPayloadType(it.payload.type) }.takeLast(2)
                if (pins.isEmpty() && recent.isEmpty()) null
                else Triple(dmId, f.profile?.name?.ifBlank { null } ?: context.getString(R.string.as_friend), pins to recent)
            } else emptyList()
            groupEntries + dmEntries
        }
    }

    val peopleCount = (friends?.friends?.size ?: 0) + (groups?.size ?: 0)

    Box(Modifier.fillMaxSize()) {
    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(12.dp),
    ) {
        item(key = "header") {
            val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
            Row(
                Modifier.fillMaxWidth().padding(horizontal = 4.dp, vertical = 4.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(
                    if (effectiveMode == SocialTabMode.MEETUPS) stringResource(R.string.nav_meetups) else stringResource(R.string.nav_friends),
                    style = MaterialTheme.typography.headlineLarge,
                    modifier = Modifier.semantics { heading() },
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    if (account?.vaultKey != null) {
                        if (effectiveMode == SocialTabMode.MEETUPS) {
                            ExpressiveSurface(
                                onClick = {
                                    dropPinSpot = null
                                    dropPinSpan = currentFree?.time
                                    dropPinThreadIds = emptySet()
                                    dropPinKind = "spot"
                                    droppingPin = true
                                },
                                shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                color = MaterialTheme.colorScheme.tertiaryContainer,
                                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.AddLocationAlt, stringResource(R.string.as_drop_pin), Modifier.size(20.dp))
                                }
                            }
                        } else {
                            ExpressiveSurface(
                                onClick = { addingByHandle = true },
                                shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                color = MaterialTheme.colorScheme.primaryContainer,
                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                modifier = Modifier.size(44.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.PersonAdd, stringResource(R.string.friends_add), Modifier.size(20.dp))
                                }
                            }
                        }
                    }
                    ExpressiveSurface(
                        onClick = openProfile,
                        shape = CircleShape,
                        color = Color.Transparent,
                    ) {
                        ProfileAvatar(profileName, 40.dp)
                    }
                }
            }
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
                                    if (account == null) stringResource(R.string.as_account_required_title) else stringResource(R.string.as_unlock_account_title),
                                    style = MaterialTheme.typography.titleLarge,
                                )
                                Text(
                                    if (account == null) stringResource(R.string.as_account_required_desc)
                                    else stringResource(R.string.as_unlock_account_desc),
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
                            Text(if (account == null) stringResource(R.string.as_setup_account) else stringResource(R.string.as_open_profile))
                        }
                    }
                }
            }
        } else {
            if (effectiveMode == SocialTabMode.MEETUPS) {
                if (peopleCount > 0) {
                    item(key = "broadcast") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                Text(stringResource(R.string.as_broadcast_spot_title), style = MaterialTheme.typography.titleMedium)
                                if (currentFree != null) {
                                    val rem = (currentFree.time.end - maxOf(currentFree.time.start, minuteNow)).coerceAtLeast(1)
                                    Text(stringResource(R.string.as_free_duration, durationLabel(rem)), style = MaterialTheme.typography.labelLarge, color = meetupTeal())
                                }
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                savedSpots.take(4).forEachIndexed { i, spot ->
                                    val icon = SpotIcon.fromKey(spot.iconKey)
                                    ExpressiveSurface(
                                        onClick = {
                                            dropPinSpot = spot
                                            dropPinSpan = currentFree?.time
                                            dropPinThreadIds = emptySet()
                                            dropPinKind = "spot"
                                            droppingPin = true
                                        },
                                        shape = CircleShape,
                                        color = if (i == 0) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                        contentColor = if (i == 0) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                    ) {
                                        Row(
                                            Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Icon(icon.vector, null, Modifier.size(16.dp))
                                            Text(spot.name, style = MaterialTheme.typography.labelLarge, maxLines = 1)
                                        }
                                    }
                                }
                                ExpressiveSurface(
                                    onClick = {
                                        dropPinSpot = null
                                        dropPinSpan = currentFree?.time
                                        dropPinThreadIds = emptySet()
                                        dropPinKind = "spot"
                                        droppingPin = true
                                    },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.primaryContainer,
                                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                ) {
                                    Row(
                                        Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp))
                                        Text(if (savedSpots.isEmpty()) stringResource(R.string.as_drop_pin) else stringResource(R.string.as_custom), style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                            }
                        }
                    }
                }
                }

                item(key = "activeThreadsHeader") {
                    Text(stringResource(R.string.as_active_threads), style = MaterialTheme.typography.titleMedium, modifier = Modifier.padding(horizontal = 4.dp))
                }

                if (activeThreadEntries.isEmpty()) {
                    item(key = "noActiveThreads") {
                        Surface(
                            shape = RoundedCornerShape(24.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                            modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 24.dp),
                        ) {
                            Column(Modifier.padding(20.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                                Text(
                                    if (groups.isNullOrEmpty() && friends?.friends.isNullOrEmpty())
                                        stringResource(R.string.as_no_threads_no_people)
                                    else stringResource(R.string.as_no_threads_with_people),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Button(
                                        onClick = {
                                            if (peopleCount == 0) onOpenPeopleTab()
                                            else {
                                                dropPinSpot = null
                                                dropPinSpan = currentFree?.time
                                                dropPinThreadIds = emptySet()
                                                droppingPin = true
                                            }
                                        },
                                        shape = CircleShape,
                                    ) {
                                        Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(18.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text(if (peopleCount == 0) stringResource(R.string.as_open_friends) else stringResource(R.string.meetups_drop_pin))
                                    }
                                }
                            }
                        }
                    }
                } else {
                    activeThreadEntries.forEach { (threadId, threadTitle, pinsAndMsgs) ->
                        val (pins, recentMsgs) = pinsAndMsgs
                        val pin = pins.firstOrNull()
                        item(key = "thread:$threadId") {
                            val teal = meetupTeal()
                            val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
                            ExpressiveSurface(
                                onClick = { openedThreadId = threadId },
                                modifier = Modifier.fillMaxWidth(),
                                shape = RoundedCornerShape(if (expressive) 32.dp else 24.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                                border = if (pin != null) BorderStroke(1.5.dp, teal.copy(alpha = 0.55f)) else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)),
                            ) {
                                Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                        Row(Modifier.weight(1f), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                            ScallopedInitial(threadTitle, size = 38.dp)
                                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                                Text(threadTitle, style = TempoEmphasizedType.titleEmphasized, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(
                                                    if (threadId.startsWith("dm:")) stringResource(R.string.as_direct_thread_e2ee) else stringResource(R.string.as_group_thread_e2ee),
                                                    style = MaterialTheme.typography.labelSmall,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                        if (pin != null) {
                                            val friendFallback = stringResource(R.string.as_friend)
                                            val names = pin.goingIds.map { memberNames[it] ?: friendFallback }
                                            if (names.isNotEmpty() && pin.pin.kind != "spot") {
                                                PeopleFree(names, showText = false)
                                            }
                                        }
                                    }

                                    if (pin != null) {
                                        Surface(
                                            shape = RoundedCornerShape(TempoShapes.nestedRadius(32.dp, 14.dp)),
                                            color = teal.copy(alpha = 0.14f),
                                            border = BorderStroke(1.dp, teal.copy(alpha = 0.45f)),
                                        ) {
                                            Row(
                                                Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 9.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                ExpressiveShapeMedallion(
                                                    shape = if (expressive) CachedExpressiveShapes.Arch else CircleShape,
                                                    containerColor = teal.copy(alpha = 0.24f),
                                                    contentColor = teal,
                                                    size = 30.dp,
                                                ) {
                                                    Icon(SpotIcon.fromKey(pin.pin.iconKey).vector, null, Modifier.size(16.dp))
                                                }
                                                Text(
                                                    pin.pin.name,
                                                    style = TempoEmphasizedType.labelEmphasized,
                                                    color = MaterialTheme.colorScheme.onSurface,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                    modifier = Modifier.weight(1f),
                                                )
                                                val pinBadge = if (pin.pin.kind == "spot") stringResource(R.string.as_spot) else stringResource(R.string.as_n_going, pin.goingIds.size)
                                                Surface(shape = CircleShape, color = teal.copy(alpha = 0.22f), contentColor = teal) {
                                                    Text(
                                                        buildString {
                                                            append(pinBadge)
                                                            if (pins.size > 1) append(" · +${pins.size - 1}")
                                                        },
                                                        style = TempoEmphasizedType.tabularLabel,
                                                        fontSize = 11.sp,
                                                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }

                                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))

                                    Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        recentMsgs.forEach { m ->
                                            val isMe = m.senderId == account.accountId
                                            val sName = if (isMe) stringResource(R.string.as_you) else memberNames[m.senderId] ?: stringResource(R.string.as_friend)
                                            Column(
                                                Modifier.fillMaxWidth(),
                                                horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
                                                verticalArrangement = Arrangement.spacedBy(2.dp),
                                            ) {
                                                if (!isMe) {
                                                    Text(sName, style = MaterialTheme.typography.labelSmall, color = personColour(sName), modifier = Modifier.padding(start = 4.dp))
                                                }
                                                Surface(
                                                    shape = if (isMe) RoundedCornerShape(20.dp, 20.dp, 4.dp, 20.dp)
                                                    else RoundedCornerShape(20.dp, 20.dp, 20.dp, 4.dp),
                                                    color = if (isMe) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                                    contentColor = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                                ) {
                                                    Column(
                                                        Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                                        verticalArrangement = Arrangement.spacedBy(6.dp),
                                                    ) {
                                                        val previewBody = m.payload.text.ifBlank {
                                                            if (m.payload.type != "pin") replyPreviewFor(m.payload) else ""
                                                        }
                                                        if (previewBody.isNotBlank()) {
                                                            Text(
                                                                previewBody,
                                                                style = MaterialTheme.typography.bodySmall,
                                                                maxLines = 2,
                                                                overflow = TextOverflow.Ellipsis,
                                                            )
                                                        }
                                                        m.payload.pin?.let { attachedPin ->
                                                            Surface(
                                                                shape = RoundedCornerShape(12.dp),
                                                                color = MaterialTheme.colorScheme.surfaceContainer,
                                                                border = BorderStroke(1.dp, teal.copy(alpha = 0.4f)),
                                                            ) {
                                                                Row(
                                                                    Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                                    verticalAlignment = Alignment.CenterVertically,
                                                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                                ) {
                                                                    Icon(SpotIcon.fromKey(attachedPin.iconKey).vector, null, Modifier.size(14.dp), tint = teal)
                                                                    Text(
                                                                        attachedPin.name,
                                                                        style = MaterialTheme.typography.labelMedium,
                                                                        maxLines = 1,
                                                                        overflow = TextOverflow.Ellipsis,
                                                                    )
                                                                    Text(
                                                                        if (attachedPin.kind == "spot") stringResource(R.string.as_dot_spot) else stringResource(R.string.as_dot_meetup),
                                                                        style = MaterialTheme.typography.labelSmall,
                                                                        color = teal,
                                                                    )
                                                                }
                                                            }
                                                        }
                                                        Text(
                                                            formatEpochTime(m.createdAt),
                                                            style = MaterialTheme.typography.labelSmall,
                                                            color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.65f) else MaterialTheme.colorScheme.outline,
                                                            modifier = Modifier.align(Alignment.End),
                                                        )
                                                    }
                                                }
                                            }
                                        }
                                    }

                                    val allThreadMsgs by remember(threadId) {
                                        derivedStateOf {
                                            ChatClient.threads[threadId].orEmpty().filter { !ChatClient.isHiddenPayloadType(it.payload.type) }
                                        }
                                    }
                                    ThreadCardActions(
                                        threadId = threadId,
                                        activePin = pin,
                                        account = account,
                                        messages = allThreadMsgs,
                                        memberNames = memberNames,
                                        onOpenThread = { openedThreadId = threadId },
                                    )
                                }
                            }
                        }
                    }
                }

                item(key = "groupsRail") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(stringResource(R.string.as_your_groups), style = MaterialTheme.typography.titleMedium)
                                ExpressiveSurface(
                                    onClick = { createGroup = true },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    modifier = Modifier.size(34.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Outlined.Add, stringResource(R.string.as_new_group), Modifier.size(18.dp))
                                    }
                                }
                            }
                            if (groups.isNullOrEmpty()) {
                                Text(stringResource(R.string.as_no_groups_hint), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            } else {
                                Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                groups!!.forEachIndexed { idx, group ->
                                    val memberList = group.members.map { m -> m.displayLabel() }
                                    val gMsgs = ChatClient.threads[group.id].orEmpty()
                                    val gPins = ChatClient.activePins(gMsgs).size
                                    var freeMembers = 0
                                    group.members.forEach { m ->
                                        val tt = if (m.accountId == account.accountId) timetable
                                        else (showcaseSession?.groupMemberTimetableIds?.get(group.id)?.get(m.accountId)
                                            ?: GroupStore.timetableFor(context, group.id, m.accountId))?.let { byId[it]?.timetable }
                                        if (tt != null) {
                                            val cur = overview(tt, now).current
                                            if (cur is ScheduleBlock.Free) freeMembers++
                                        }
                                    }
                                    ExpressiveSegmentedRow(
                                        index = idx,
                                        count = groups!!.size,
                                        onClick = { viewingGroupId = group.id },
                                        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        outerRadius = 22.dp,
                                        innerRadius = 6.dp,
                                    ) {
                                        if (memberList.isNotEmpty()) PeopleFree(memberList, showText = false)
                                        else Icon(Icons.Outlined.Groups, null)
                                        Column(Modifier.weight(1f)) {
                                            Text(group.name, style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                listOfNotNull(
                                                    if (freeMembers > 0) stringResource(R.string.as_n_free_now, freeMembers) else null,
                                                    if (gPins > 0) {
                                                        if (gPins == 1) stringResource(R.string.as_active_pin_one, gPins) else stringResource(R.string.as_active_pin_other, gPins)
                                                    } else {
                                                        if (group.members.size == 1) stringResource(R.string.as_member_one, group.members.size) else stringResource(R.string.as_member_other, group.members.size)
                                                    },
                                                ).joinToString(" · "),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (gPins > 0 || freeMembers > 1) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                        Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                                }
                            }
                        }
                    }
                }
            } else {
                // People tab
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
                                        Text(stringResource(R.string.as_friends_see_timetable), style = MaterialTheme.typography.titleMedium)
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
                                            label = { Text(stringResource(R.string.as_rooms)) },
                                            leadingIcon = if (showRooms) ({ Icon(Icons.Outlined.Check, null, Modifier.size(16.dp)) }) else null,
                                        )
                                        FilterChip(
                                            selected = showNotes,
                                            onClick = { updateOptions(showRooms, !showNotes) },
                                            label = { Text(stringResource(R.string.as_notes)) },
                                            leadingIcon = if (showNotes) ({ Icon(Icons.Outlined.Check, null, Modifier.size(16.dp)) }) else null,
                                        )
                                    }
                                }
                            }
                            val addPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                            val groupPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                            Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                Button(
                                    onClick = { addingByHandle = true },
                                    modifier = squishWeight(addPress),
                                    interactionSource = addPress,
                                    contentPadding = PaddingValues(horizontal = 12.dp),
                                ) {
                                    Icon(Icons.Outlined.PersonAdd, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(stringResource(R.string.friends_add), maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                                }
                                FilledTonalButton(
                                    onClick = { createGroup = true },
                                    modifier = squishWeight(groupPress),
                                    interactionSource = groupPress,
                                    contentPadding = PaddingValues(horizontal = 12.dp),
                                ) {
                                    Icon(Icons.Outlined.GroupAdd, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(stringResource(R.string.as_new_group), maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                    }
                }

                val visibleIncoming = friends?.incoming.orEmpty().filter { it.accountId !in blockedIds }
                if (visibleIncoming.isNotEmpty()) {
                    item(key = "requests") {
                        Surface(
                            shape = RoundedCornerShape(24.dp),
                            color = MaterialTheme.colorScheme.secondaryContainer,
                            contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                        ) {
                            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                                    Text(stringResource(R.string.as_requests), style = MaterialTheme.typography.titleMedium)
                                    Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
                                        Text(stringResource(R.string.as_n_new, visibleIncoming.size), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp))
                                    }
                                }
                                visibleIncoming.forEach { request ->
                                    val name = request.profile?.name?.ifBlank { null }
                                        ?: request.displayName?.ifBlank { null }
                                        ?: request.handle?.let { "@$it" }
                                        ?: stringResource(R.string.as_someone)
                                    val requestSub = if (request.handle != null) stringResource(R.string.as_handle_wants_friends, request.handle) else stringResource(R.string.as_wants_friends)
                                    Surface(
                                        shape = RoundedCornerShape(16.dp),
                                        color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = 0.65f),
                                        contentColor = MaterialTheme.colorScheme.onSurface,
                                    ) {
                                        Row(
                                            Modifier.fillMaxWidth().padding(12.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                                        ) {
                                            PersonAvatar(name)
                                            Column(Modifier.weight(1f)) {
                                                Text(name, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                Text(requestSub, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                            Surface(
                                                onClick = {
                                                    act {
                                                        Accounts.removeFriend(account, request.accountId)
                                                        KeyExchange.clearKeyExchangeStateForPeer(
                                                            context, account, request.accountId,
                                                        )
                                                    }
                                                },
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                                modifier = Modifier.size(36.dp),
                                            ) {
                                                Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Close, stringResource(R.string.as_decline), Modifier.size(18.dp)) }
                                            }
                                            Surface(
                                                onClick = {
                                                    act {
                                                        // Fill gaps only: never overwrite an existing key.
                                                        if (!FriendStore.keys(context).containsKey(request.accountId)) {
                                                            request.profileKey?.let { FriendStore.saveKey(context, request.accountId, it) }
                                                        }
                                                        Accounts.accept(account, request.id)
                                                        // Deposit my profile key sealed to the
                                                        // requester, forcing past the sent-marker
                                                        // (unfriend/re-add: they no longer hold
                                                        // our key, but an old marker would
                                                        // suppress this for 30 days); reconciler
                                                        // retries on failure and deposits both
                                                        // directions regardless.
                                                        KeyExchange.depositProfileKeyWrap(
                                                            context, account, request.accountId, request.identityPub,
                                                            force = true,
                                                        )
                                                        runCatching { CloudSync.sync(context) }
                                                    }
                                                },
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.primary,
                                                contentColor = MaterialTheme.colorScheme.onPrimary,
                                                modifier = Modifier.size(36.dp),
                                            ) {
                                                Box(contentAlignment = Alignment.Center) { Icon(Icons.Outlined.Check, stringResource(R.string.as_accept), Modifier.size(18.dp)) }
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
                                Text(stringResource(R.string.friends_title), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                                if (busy) LoadingIndicator(Modifier.size(28.dp))
                                IconButton(onClick = { friendsInfo = true }, modifier = Modifier.size(32.dp)) {
                                    Icon(Icons.Outlined.Info, stringResource(R.string.as_about_friends), Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                            error?.let { Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error) }
                            val list = friends?.friends?.filter { it.accountId !in blockedIds }
                            if (list != null && list.isEmpty()) {
                                Text(stringResource(R.string.as_no_friends_yet), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                FilledTonalButton(onClick = { addingByHandle = true }, modifier = Modifier.fillMaxWidth()) {
                                    Icon(Icons.Outlined.PersonAdd, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(8.dp))
                                    Text(stringResource(R.string.friends_add))
                                }
                            }
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                            val friendsList = list.orEmpty()
                            friendsList.forEachIndexed { idx, friend ->
                                val name = friend.profile?.name?.ifBlank { null }
                                    ?: friend.displayName?.ifBlank { null }
                                    ?: friend.handle?.let { "@$it" }
                                    ?: stringResource(R.string.as_friend)
                                val favKey = "f:${friend.accountId}"
                                val isFav = favKey in favouriteIds
                                val dmId = ChatClient.dmThreadId(account.accountId, friend.accountId)
                                val dmPin = ChatClient.activePins(ChatClient.threads[dmId].orEmpty()).firstOrNull()
                                val syncedTt = (showcaseSession?.friendTimetableIds?.get(friend.accountId)
                                    ?: FriendStore.timetableFor(context, friend.accountId))?.let { byId[it]?.timetable }
                                val curBlock = syncedTt?.let { overview(it, now).current }
                                val isFreeStatus = dmPin != null || (syncedTt != null && curBlock is ScheduleBlock.Free)
                                val statusLine = when {
                                    dmPin != null -> stringResource(R.string.as_free_now_at, dmPin.pin.name)
                                    syncedTt != null -> when (curBlock) {
                                        is ScheduleBlock.Free -> stringResource(R.string.as_free_now)
                                        is ScheduleBlock.Lesson -> stringResource(R.string.as_in_subject, curBlock.subject.name)
                                        is ScheduleBlock.Break -> stringResource(R.string.as_on_break, curBlock.scheduled.name.lowercase())
                                        null -> friend.handle?.let { "@$it" }
                                    }
                                    friend.handle != null -> "@${friend.handle}"
                                    friend.profile != null -> null
                                    else -> stringResource(R.string.as_profile_not_shared)
                                }
                                ExpressiveSegmentedRow(
                                    index = idx,
                                    count = friendsList.size,
                                    onClick = { viewingFriend = friend },
                                    containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    outerRadius = 22.dp,
                                    innerRadius = 6.dp,
                                ) {
                                    ScallopedInitial(name, size = 40.dp)
                                    Column(Modifier.weight(1f)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                                            Text(name, style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis, modifier = Modifier.weight(1f, fill = false))
                                            PlusNameBadge(active = friend.badges.contains("plus"), size = 18.dp, onClick = { viewingFriend = friend })
                                            CompactBadgeIcons(friend.badges, size = 16.dp)
                                        }
                                        if (statusLine != null) {
                                            Text(
                                                statusLine,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (isFreeStatus) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 3,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                    }
                                    val starScale by animateFloatAsState(
                                        targetValue = if (isFav) 1.12f else 1f,
                                        animationSpec = TempoMotion.fastSpatial(),
                                        label = "starScale",
                                    )
                                    ExpressiveSurface(
                                        onClick = { favouriteIds = FriendStore.toggleFavourite(context, favKey) },
                                        shape = if (isFav) RoundedCornerShape(12.dp) else CircleShape,
                                        color = if (isFav) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                        contentColor = if (isFav) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(36.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(
                                                if (isFav) Icons.Filled.Star else Icons.Outlined.StarOutline,
                                                stringResource(R.string.as_favourite_name, name),
                                                Modifier.size(18.dp).graphicsLayer { scaleX = starScale; scaleY = starScale },
                                            )
                                        }
                                    }
                                    ExpressiveSurface(
                                        onClick = {
                                            dropPinSpot = null
                                            dropPinSpan = currentFree?.time
                                            dropPinThreadIds = setOf(dmId)
                                            dropPinKind = "meetup"
                                            droppingPin = true
                                        },
                                        shape = if (dmPin != null) RoundedCornerShape(12.dp) else CircleShape,
                                        color = if (dmPin != null) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainer,
                                        contentColor = if (dmPin != null) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                        modifier = Modifier.size(36.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(Icons.Outlined.NearMe, stringResource(R.string.as_ping_name, name), Modifier.size(18.dp))
                                        }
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
                        onOpenGroup = { viewingGroupId = it.id },
                        onChanged = {
                            scope.launch {
                                busy = true
                                try { loadSocial(account, forceKeyExchange = true) } finally { busy = false }
                            }
                        },
                    )
                }
            }
        }

        if (legacyPeople.isNotEmpty() && (effectiveMode == SocialTabMode.FRIENDS || account?.vaultKey == null)) {
            item(key = "legacy") {
                Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(R.string.as_from_links_files), style = MaterialTheme.typography.titleMedium)
                        Text(stringResource(R.string.as_added_links_files), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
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
                                            "$timetableTitle · ${if (isLink) stringResource(R.string.as_via_share_link) else stringResource(R.string.as_from_file)}",
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                    if (account?.vaultKey != null) {
                                        FilledTonalIconButton(onClick = ::inviteFriend) {
                                            Icon(Icons.Outlined.PersonAdd, stringResource(R.string.as_invite_as_friend, personName))
                                        }
                                    }
                                    if ((collection?.timetables?.size ?: 0) > 1) {
                                        androidx.compose.material3.IconButton(onClick = { onDeleteTimetable(saved.id) }) {
                                            Icon(Icons.Outlined.Delete, stringResource(R.string.as_delete_timetable_of, personName), tint = MaterialTheme.colorScheme.error)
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
            title = { Text(stringResource(R.string.friends_title)) },
            text = {
                Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    Text(stringResource(R.string.as_friends_info_desc))
                    if (blockedIds.isNotEmpty()) {
                        HorizontalDivider()
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                stringResource(R.string.safety_blocked_users, blockedIds.size),
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                            TextButton(onClick = { blockedIds = BlockedAccountsStore.clear(context) }) {
                                Text(stringResource(R.string.safety_unblock_all))
                            }
                        }
                    }
                }
            },
            confirmButton = { TextButton(onClick = { friendsInfo = false }) { Text(stringResource(R.string.as_got_it)) } },
        )
    }

    blocking?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null }
            ?: friend.displayName?.ifBlank { null }
            ?: friend.handle?.let { "@$it" }
            ?: stringResource(R.string.as_this_friend)
        AlertDialog(
            onDismissRequest = { blocking = null },
            icon = { Icon(Icons.Outlined.Block, null, tint = MaterialTheme.colorScheme.error) },
            title = { Text(stringResource(R.string.safety_block_title, name)) },
            text = { Text(stringResource(R.string.safety_block_body, name)) },
            confirmButton = {
                Button(
                    onClick = {
                        blocking = null
                        blockedIds = BlockedAccountsStore.block(context, friend.accountId)
                        Toast.makeText(context, context.getString(R.string.safety_blocked_toast, name), Toast.LENGTH_SHORT).show()
                        act {
                            runCatching { Accounts.removeFriend(account!!, friend.accountId) }
                            FriendStore.forget(context, friend.accountId)
                            KeyExchange.clearKeyExchangeStateForPeer(context, account!!, friend.accountId)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(stringResource(R.string.safety_block_confirm)) }
            },
            dismissButton = {
                TextButton(onClick = { blocking = null }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }

    reporting?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null }
            ?: friend.displayName?.ifBlank { null }
            ?: friend.handle?.let { "@$it" }
            ?: stringResource(R.string.as_this_friend)
        val reasons = listOf(
            stringResource(R.string.safety_reason_harassment),
            stringResource(R.string.safety_reason_spam),
            stringResource(R.string.safety_reason_inappropriate),
            stringResource(R.string.safety_reason_impersonation),
            stringResource(R.string.safety_reason_other),
        )
        var selectedReason by remember(friend.accountId) { mutableStateOf(reasons.first()) }
        var details by remember(friend.accountId) { mutableStateOf("") }
        AlertDialog(
            onDismissRequest = { reporting = null },
            icon = { Icon(Icons.Outlined.Flag, null, tint = MaterialTheme.colorScheme.error) },
            title = { Text(stringResource(R.string.safety_report_title, name)) },
            text = {
                Column(
                    Modifier.verticalScroll(rememberScrollState()),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Text(stringResource(R.string.safety_report_body), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    Text(stringResource(R.string.safety_report_reason), style = MaterialTheme.typography.labelLarge)
                    FlowRow(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        reasons.forEach { reason ->
                            FilterChip(
                                selected = selectedReason == reason,
                                onClick = { selectedReason = reason },
                                label = { Text(reason) },
                            )
                        }
                    }
                    androidx.compose.material3.OutlinedTextField(
                        value = details,
                        onValueChange = { details = it.take(300) },
                        placeholder = { Text(stringResource(R.string.safety_report_notes_hint)) },
                        maxLines = 3,
                        modifier = Modifier.fillMaxWidth(),
                    )
                    TextButton(
                        onClick = {
                            val summary = buildString {
                                appendLine("Reported account: ${friend.accountId}")
                                friend.handle?.let { appendLine("Handle: @$it") }
                                appendLine("Reason: $selectedReason")
                                if (details.isNotBlank()) appendLine("Details: ${details.trim()}")
                            }
                            val emailIntent = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@xdan.cc"))
                                .putExtra(Intent.EXTRA_SUBJECT, "Tempo safety report: $selectedReason")
                                .putExtra(Intent.EXTRA_TEXT, summary)
                            runCatching { context.startActivity(emailIntent) }.onFailure {
                                val cm = context.getSystemService(ClipboardManager::class.java)
                                cm?.setPrimaryClip(ClipData.newPlainText("Tempo safety report", summary))
                                Toast.makeText(context, context.getString(R.string.safety_report_copied), Toast.LENGTH_SHORT).show()
                            }
                        },
                    ) {
                        Text(stringResource(R.string.safety_report_email))
                    }
                }
            },
            confirmButton = {
                Button(
                    onClick = {
                        reporting = null
                        blockedIds = BlockedAccountsStore.block(context, friend.accountId)
                        Toast.makeText(context, context.getString(R.string.safety_blocked_toast, name), Toast.LENGTH_SHORT).show()
                        act {
                            runCatching { Accounts.removeFriend(account!!, friend.accountId) }
                            FriendStore.forget(context, friend.accountId)
                            KeyExchange.clearKeyExchangeStateForPeer(context, account!!, friend.accountId)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(stringResource(R.string.safety_report_and_block)) }
            },
            dismissButton = {
                TextButton(onClick = { reporting = null }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }

    removing?.let { friend ->
        val name = friend.profile?.name?.ifBlank { null } ?: stringResource(R.string.as_this_friend)
        AlertDialog(
            onDismissRequest = { removing = null },
            icon = { Icon(Icons.Outlined.PersonRemove, null, tint = MaterialTheme.colorScheme.error) },
            title = { Text(stringResource(R.string.as_remove_name_title, name)) },
            text = { Text(stringResource(R.string.as_remove_friend_desc)) },
            confirmButton = {
                Button(
                    onClick = {
                        removing = null
                        act {
                            Accounts.removeFriend(account!!, friend.accountId)
                            FriendStore.forget(context, friend.accountId)
                            // Clear key-exchange markers/pin so re-adding
                            // them later re-deposits keys instead of being
                            // marker-suppressed.
                            KeyExchange.clearKeyExchangeStateForPeer(context, account!!, friend.accountId)
                        }
                    },
                    colors = ButtonDefaults.buttonColors(
                        containerColor = MaterialTheme.colorScheme.error,
                        contentColor = MaterialTheme.colorScheme.onError,
                    ),
                ) { Text(stringResource(R.string.as_remove)) }
            },
            dismissButton = {
                TextButton(onClick = { removing = null }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }

    PredictiveOverlayHost(
        targetState = viewingFriend,
        onDismiss = { viewingFriend = null },
        backEnabled = !parentOverlayOpen,
    ) { friend ->
        val name = friend.profile?.name?.ifBlank { null } ?: stringResource(R.string.as_friend)
        val syncedTtId = (showcaseSession?.friendTimetableIds?.get(friend.accountId)
            ?: FriendStore.timetableFor(context, friend.accountId))
            ?.takeIf { id -> collection?.timetables?.any { it.id == id } == true }
        val friendTt = syncedTtId?.let { byId[it]?.timetable }
        val dmThreadId = account?.let { ChatClient.dmThreadId(it.accountId, friend.accountId) }
        val canDm = dmThreadId != null && friendKeys[friend.accountId] != null
        val mutualGroups = groups.orEmpty().filter { g -> g.members.any { it.accountId == friend.accountId } }
        val sharedToday = remember(timetable, friendTt, today, minuteNow) {
            if (friendTt == null) emptyList()
            else sharedFrees(timetable, listOf(name to friendTt), today).filter { it.time.end > minuteNow }
        }
        val dmPin = dmThreadId?.let { id -> ChatClient.activePins(ChatClient.threads[id].orEmpty()).firstOrNull() }
        val favKey = "f:${friend.accountId}"

        FriendProfileScreen(
            name = name,
            handle = friend.handle,
            badges = friend.badges,
            profile = friend.profile,
            friendTimetable = friendTt,
            sharedFreesToday = sharedToday.map { it.time },
            mutualGroups = mutualGroups,
            activePin = dmPin,
            isFavourite = favKey in favouriteIds,
            canMessage = canDm,
            onToggleFavourite = { favouriteIds = FriendStore.toggleFavourite(context, favKey) },
            onMessage = {
                if (dmThreadId != null) {
                    viewingFriend = null
                    openedThreadId = dmThreadId
                }
            },
            onDropPin = {
                if (dmThreadId != null) {
                    viewingFriend = null
                    dropPinSpot = null
                    dropPinSpan = sharedToday.firstOrNull()?.time ?: currentFree?.time
                    dropPinThreadIds = setOf(dmThreadId)
                    dropPinKind = "meetup"
                    droppingPin = true
                }
            },
            onOpenGroup = { g -> viewingFriend = null; viewingGroupId = g.id },
            onBack = { viewingFriend = null },
            onViewTimetable = syncedTtId?.let { id ->
                { openTimetable(id) }
            },
            onRemove = { viewingFriend = null; removing = friend },
            onBlock = { viewingFriend = null; blocking = friend },
            onReport = { viewingFriend = null; reporting = friend },
        )
    }

    val openedGroup = groups?.firstOrNull { it.id == viewingGroupId }
    PredictiveOverlayHost(
        targetState = if (openedGroup != null && account != null) openedGroup else null,
        onDismiss = { viewingGroupId = null },
    ) { group ->
        GroupDetailDialog(
            group = group,
            account = account!!,
            timetable = timetable,
            collection = collection,
            profileName = profileName,
            snapshot = snapshot,
            onOpenThread = {
                viewingGroupId = null
                openedThreadId = group.id
            },
            onOpenMemberTimetable = { id ->
                viewingGroupId = null
                openTimetable(id)
            },
            onDropPin = { span ->
                viewingGroupId = null
                dropPinSpot = null
                dropPinSpan = span
                dropPinThreadIds = setOf(group.id)
                dropPinKind = "meetup"
                droppingPin = true
            },
            onGroupChanged = {
                scope.launch {
                    busy = true
                    try { loadSocial(account, forceKeyExchange = true) } finally { busy = false }
                }
            },
            asDialog = false,
            onDismiss = { viewingGroupId = null },
        )
    }

    PredictiveOverlayHost(
        targetState = if (openedThreadId != null && account != null) openedThreadId else null,
        onDismiss = { openedThreadId = null },
    ) { currentThreadId ->
        val groupForThread = groups?.firstOrNull { it.id == currentThreadId }
        val friendIdForThread = if (currentThreadId.startsWith("dm:")) {
            currentThreadId.split(":").drop(1).firstOrNull { it != account!!.accountId }
        } else null
        val friendForThread = friends?.friends?.firstOrNull { it.accountId == friendIdForThread }
        val threadTitle = groupForThread?.name
            ?: friendForThread?.profile?.name?.ifBlank { null }
            ?: stringResource(R.string.as_thread)
        val threadSubtitle = if (groupForThread != null) stringResource(R.string.as_group_thread_subtitle, groupForThread.members.size) else stringResource(R.string.as_dm_thread_subtitle)
        val threadMemberTts = remember(groupForThread, friendForThread, collection, showcaseSession) {
            when {
                groupForThread != null -> {
                    val synced = showcaseSession?.groupMemberTimetableIds?.get(groupForThread.id)?.toList()
                        ?: GroupStore.syncedMembers(context, groupForThread.id)
                    synced.mapNotNull { (_, ttId) ->
                        val saved = byId[ttId] ?: return@mapNotNull null
                        (saved.timetable.person ?: saved.timetable.name) to saved.timetable
                    }
                }
                friendForThread != null -> listOfNotNull(
                    (showcaseSession?.friendTimetableIds?.get(friendForThread.accountId)
                        ?: FriendStore.timetableFor(context, friendForThread.accountId))?.let { byId[it] }?.let {
                        (it.timetable.person ?: it.timetable.name) to it.timetable
                    },
                )
                else -> emptyList()
            }
        }
        MeetupThreadDialog(
            threadId = currentThreadId,
            title = threadTitle,
            subtitle = threadSubtitle,
            account = account!!,
            memberNames = memberNames,
            memberTimetables = threadMemberTts,
            timetable = timetable,
            snapshot = snapshot,
            onOpenGroupInfo = groupForThread?.let { g ->
                { openedThreadId = null; viewingGroupId = g.id }
            },
            asDialog = false,
            onDismiss = { openedThreadId = null },
        )
    }

    PredictiveOverlayHost(
        targetState = if (droppingPin && account != null) Unit else null,
        onDismiss = { droppingPin = false },
    ) {
        DropPinDialog(
            account = account!!,
            timetable = timetable,
            snapshot = snapshot,
            onDismiss = { droppingPin = false },
            onPinSent = { sentThreadId ->
                droppingPin = false
                openedThreadId = sentThreadId
            },
            initialSpot = dropPinSpot,
            initialSpan = dropPinSpan,
            initialThreadIds = dropPinThreadIds,
            initialKind = dropPinKind,
            asDialog = false,
        )
    }

    PredictiveOverlayHost(
        targetState = if (addingByHandle && account != null) Unit else null,
        onDismiss = { addingByHandle = false },
    ) {
        AddByHandleDialog(
            account = account!!,
            profileName = profileName,
            snapshot = snapshot,
            onRequestSent = {
                scope.launch { runCatching { loadSocial(account) } }
            },
            onShareInviteLink = ::inviteFriend,
            asDialog = false,
            onDismiss = { addingByHandle = false },
        )
    }
    }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun FriendProfileScreen(
    name: String,
    handle: String? = null,
    badges: List<String> = emptyList(),
    profile: Profile?,
    friendTimetable: Timetable? = null,
    sharedFreesToday: List<TimeSpan> = emptyList(),
    mutualGroups: List<Accounts.Group> = emptyList(),
    activePin: ActivePin? = null,
    isFavourite: Boolean = false,
    canMessage: Boolean = false,
    onToggleFavourite: () -> Unit = {},
    onMessage: () -> Unit = {},
    onDropPin: () -> Unit = {},
    onOpenGroup: (Accounts.Group) -> Unit = {},
    onBack: () -> Unit,
    onViewTimetable: (() -> Unit)?,
    onRemove: () -> Unit,
    onBlock: (() -> Unit)? = null,
    onReport: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val currentBlock = remember(friendTimetable, now) {
        friendTimetable?.let { overview(it, now).current }
    }
    Scaffold(
        topBar = {
            TopAppBar(
                title = {},
                navigationIcon = {
                    IconButton(onClick = onBack) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                    }
                },
                actions = {
                    Surface(
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.primaryContainer,
                        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                        modifier = Modifier.padding(end = 12.dp),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Outlined.Check, null, Modifier.size(16.dp))
                            Text(stringResource(R.string.friends_title), style = MaterialTheme.typography.labelLarge)
                        }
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
                .padding(horizontal = 16.dp, vertical = 12.dp),
            verticalArrangement = Arrangement.spacedBy(16.dp),
        ) {
            Column(
                Modifier.fillMaxWidth(),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalArrangement = Arrangement.spacedBy(8.dp),
            ) {
                ProfileAvatar(name, 88.dp, spin = true)
                var selectedBadge by remember { mutableStateOf<cc.xdan.tempo.plus.BadgeDefinition?>(null) }
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(name, style = MaterialTheme.typography.headlineMedium)
                    PlusNameBadge(
                        active = badges.contains("plus"),
                        size = 26.dp,
                        onClick = { selectedBadge = cc.xdan.tempo.plus.BadgeCatalog.find("plus") },
                    )
                }
                if (!handle.isNullOrBlank()) {
                    Text("@$handle", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                }
                if (badges.any { it != "plus" }) {
                    BadgeRow(badgeIds = badges, medallionSize = 38.dp, onBadgeClick = { selectedBadge = it })
                }
                selectedBadge?.let { BadgeDetailDialog(it) { selectedBadge = null } }
                Text(
                    if (profile != null) stringResource(R.string.as_level_achievements_of, profile.level, profile.achievements, Achievement.entries.size)
                    else stringResource(R.string.as_profile_not_shared),
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (canMessage || onToggleFavourite != {}) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    Button(
                        onClick = onMessage,
                        enabled = canMessage,
                        modifier = Modifier.weight(1f),
                        shape = CircleShape,
                    ) {
                        Icon(Icons.Outlined.Chat, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.as_message))
                    }
                    Surface(
                        onClick = onDropPin,
                        enabled = canMessage,
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        Row(
                            Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(stringResource(R.string.as_pin), style = MaterialTheme.typography.labelLarge)
                        }
                    }
                    Surface(
                        onClick = onToggleFavourite,
                        shape = CircleShape,
                        color = if (isFavourite) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                        contentColor = if (isFavourite) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(44.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(if (isFavourite) Icons.Filled.Star else Icons.Outlined.StarOutline, stringResource(R.string.as_favourite), Modifier.size(20.dp))
                        }
                    }
                }
            }

            if (currentBlock is ScheduleBlock.Lesson) {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer,
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                ) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(stringResource(R.string.as_in_lesson_now), style = MaterialTheme.typography.labelMedium)
                        Text(currentBlock.subject.name, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Text(
                                listOfNotNull(
                                    "${minuteLabel(currentBlock.time.start)}–${minuteLabel(currentBlock.time.end)}",
                                    currentBlock.location.takeIf { it.isNotBlank() },
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.labelLarge,
                            )
                            if (onViewTimetable != null) {
                                Surface(
                                    onClick = onViewTimetable,
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = 0.14f),
                                ) {
                                    Text(
                                        stringResource(R.string.as_full_timetable_arrow),
                                        style = MaterialTheme.typography.labelMedium,
                                        modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            } else if (profile != null) {
                Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                ) {
                    Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Row(verticalAlignment = Alignment.Bottom) {
                            Text(
                                stringResource(R.string.profile_level, profile.level),
                                style = MaterialTheme.typography.headlineSmall,
                                fontWeight = FontWeight.Bold,
                                modifier = Modifier.weight(1f),
                            )
                            Text(stringResource(R.string.as_n_achievements, profile.achievements), style = MaterialTheme.typography.labelLarge)
                        }
                        LinearWavyProgressIndicator(
                            progress = { (profile.achievements.toFloat() / Achievement.entries.size).coerceIn(0f, 1f) },
                            modifier = Modifier.fillMaxWidth(),
                            waveSpeed = 0.dp,
                            color = MaterialTheme.colorScheme.onTertiaryContainer,
                            trackColor = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = .2f),
                        )
                        Text(
                            if (profile.link != null) stringResource(R.string.as_timetable_shared_friends) else stringResource(R.string.as_no_timetable_shared),
                            style = MaterialTheme.typography.bodySmall,
                        )
                    }
                }
            }

            activePin?.let { pin ->
                val teal = meetupTeal()
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, teal.copy(alpha = 0.5f)),
                ) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                Icon(Icons.Outlined.LocationOn, null, Modifier.size(18.dp), tint = teal)
                                Text(stringResource(R.string.as_live_pin), style = MaterialTheme.typography.labelLarge, color = teal)
                            }
                            if (pin.pin.untilEpochMs > 0) {
                                Text(stringResource(R.string.as_until_time, formatEpochTime(pin.pin.untilEpochMs)), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                            }
                        }
                        Text(pin.pin.name, style = MaterialTheme.typography.titleMedium)
                        if (pin.pin.note.isNotBlank()) {
                            Surface(shape = RoundedCornerShape(14.dp), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                                Text(pin.pin.note, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.fillMaxWidth().padding(12.dp))
                            }
                        }
                        Surface(
                            onClick = { openDirections(context, pin.pin.name, pin.pin.latitude, pin.pin.longitude) },
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Row(Modifier.fillMaxWidth().padding(vertical = 10.dp), horizontalArrangement = Arrangement.Center, verticalAlignment = Alignment.CenterVertically) {
                                Icon(Icons.Outlined.Directions, null, Modifier.size(16.dp), tint = teal)
                                Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.as_directions), style = MaterialTheme.typography.labelLarge, color = teal)
                            }
                        }
                    }
                }
            }

            if (sharedFreesToday.isNotEmpty()) {
                Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(stringResource(R.string.as_shared_free_windows), style = MaterialTheme.typography.titleMedium)
                        sharedFreesToday.forEach { span ->
                            Surface(
                                onClick = onDropPin,
                                shape = RoundedCornerShape(18.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    Column {
                                        Text("${minuteLabel(span.start)}–${minuteLabel(span.end)}", style = MaterialTheme.typography.titleSmall)
                                        Text(stringResource(R.string.as_duration_overlap, durationLabel(span.minutes)), style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    if (canMessage) {
                                        Surface(shape = CircleShape, color = MaterialTheme.colorScheme.primaryContainer, contentColor = MaterialTheme.colorScheme.onPrimaryContainer) {
                                            Text(stringResource(R.string.as_tap_to_pin), style = MaterialTheme.typography.labelMedium, modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp))
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            if (mutualGroups.isNotEmpty()) {
                Surface(shape = RoundedCornerShape(24.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Text(stringResource(R.string.as_mutual_groups), style = MaterialTheme.typography.titleMedium)
                        mutualGroups.forEach { g ->
                            Surface(
                                onClick = { onOpenGroup(g) },
                                shape = RoundedCornerShape(18.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Icon(Icons.Outlined.Groups, null, tint = MaterialTheme.colorScheme.secondary)
                                    Text(stringResource(R.string.as_group_members_count, g.name, g.members.size), style = MaterialTheme.typography.titleSmall, modifier = Modifier.weight(1f))
                                    Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }

            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                if (onViewTimetable != null) {
                    Button(onClick = onViewTimetable, modifier = Modifier.fillMaxWidth()) {
                        Icon(Icons.Outlined.CalendarMonth, null, Modifier.size(18.dp))
                        Spacer(Modifier.width(8.dp))
                        Text(stringResource(R.string.as_view_timetable))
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
                    Text(stringResource(R.string.as_remove_friend))
                }
                if (onBlock != null || onReport != null) {
                    Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        if (onBlock != null) {
                            OutlinedButton(
                                onClick = onBlock,
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.error),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.55f)),
                            ) {
                                Icon(Icons.Outlined.Block, null, Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.safety_block))
                            }
                        }
                        if (onReport != null) {
                            OutlinedButton(
                                onClick = onReport,
                                modifier = Modifier.weight(1f),
                                colors = ButtonDefaults.outlinedButtonColors(contentColor = MaterialTheme.colorScheme.onSurfaceVariant),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Icon(Icons.Outlined.Flag, null, Modifier.size(16.dp))
                                Spacer(Modifier.width(6.dp))
                                Text(stringResource(R.string.safety_report))
                            }
                        }
                    }
                }
            }
        }
    }
}

@Composable
fun FriendProfilePreview() {
    val dummyLink = ShareLink("aaaaaaaaaaaaaaaaaaaaaa", "bbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbbb")
    TempoTheme(Appearance(preset = ThemePreset.FOREST, mode = ThemeMode.DARK)) {
        FriendProfileScreen(
            name = "Sam",
            profile = Profile("Sam", level = 4, achievements = 11, link = dummyLink),
            sharedFreesToday = listOf(TimeSpan(790, 880)),
            mutualGroups = listOf(
                Accounts.Group("g1", "Study group", "me", true, 1L, listOf(Accounts.GroupMember("me", null), Accounts.GroupMember("1", null), Accounts.GroupMember("2", null), Accounts.GroupMember("3", null))),
            ),
            isFavourite = true,
            canMessage = true,
            onBack = {},
            onViewTimetable = {},
            onRemove = {},
        )
    }
}

@OptIn(ExperimentalMaterial3Api::class)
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
                Accounts.Person("2", Profile("Nadia", level = 3, achievements = 8, link = dummyLink)),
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
                    Accounts.GroupMember("2", Accounts.GroupEntry("Nadia", dummyLink)),
                    Accounts.GroupMember("3", Accounts.GroupEntry("Alex", dummyLink)),
                ),
            ),
            Accounts.Group(
                id = "g2", name = "College squad", ownerId = "1", isOwner = false, rev = 3,
                members = listOf(
                    Accounts.GroupMember("me", Accounts.GroupEntry("Dan", dummyLink)),
                    Accounts.GroupMember("1", Accounts.GroupEntry("Sam", dummyLink)),
                    Accounts.GroupMember("2", Accounts.GroupEntry("Nadia", dummyLink)),
                    Accounts.GroupMember("3", Accounts.GroupEntry("Alex", dummyLink)),
                    Accounts.GroupMember("4", Accounts.GroupEntry("Jordan", null)),
                    Accounts.GroupMember("5", Accounts.GroupEntry("Leo", null)),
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
                    actions = { ProfileAvatar("Dan", 32.dp) },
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
                    previewSubTab = 1,
                )
                FloatingNavBar(
                    destination = Destination.MEETUPS,
                    onSelect = {},
                    modifier = Modifier.align(Alignment.BottomCenter),
                )
            }
        }
    }
}
