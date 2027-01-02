package cc.xdan.tempo

import android.content.Context
import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.lifecycle.ViewModel
import androidx.lifecycle.ViewModelProvider
import androidx.lifecycle.viewmodel.compose.viewModel
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.ui.TempoApp
import androidx.compose.runtime.*
import androidx.lifecycle.compose.collectAsStateWithLifecycle

class MainActivity : ComponentActivity() {
    private var shareIntent by mutableStateOf<String?>(null)
    private var friendInvite by mutableStateOf<Pair<String, String>?>(null)
    private var handleRequest by mutableStateOf<String?>(null)
    private var groupInvite by mutableStateOf<GroupInvite?>(null)
    private var openFriends by mutableStateOf(false)
    private var openThreadId by mutableStateOf<String?>(null)
    private var pendingTimetableId by mutableStateOf<String?>(null)
    private var openDestination by mutableStateOf<String?>(null)
    private var openScheduleDate by mutableStateOf<String?>(null)
    private var openWeekView by mutableStateOf<Boolean?>(null)

    private fun handleIntent(intent: android.content.Intent?) {
        intent ?: return
        val showcaseRequest = cc.xdan.tempo.showcase.ShowcaseHooks.handleIntent(applicationContext, intent)
        if (showcaseRequest != null) {
            showcaseRequest.openDestination?.let { dest ->
                if (dest == "FRIENDS") openFriends = true
                openDestination = dest
            }
            showcaseRequest.weekView?.let { openWeekView = it }
            showcaseRequest.openScheduleDate?.let { openScheduleDate = it }
            cc.xdan.tempo.widgets.WidgetRefresh.refreshNow(applicationContext)
            return
        }
        shareLinkOf(intent)?.let { shareIntent = it }
        inviteOf(intent)?.let { friendInvite = it }
        handleLinkOf(intent)?.let { handleRequest = it }
        groupInviteOf(intent)?.let { groupInvite = it }
        val destination = intent.getStringExtra("openDestination")
        if (destination == "FRIENDS") openFriends = true
        if (destination in setOf("NOW", "TIMETABLE", "MEETUPS", "FRIENDS", "YOU", "LIBRARY", "SETTINGS")) openDestination = destination
        intent.getStringExtra("openThreadId")?.let { openThreadId = it }
        intent.getStringExtra("widgetTimetableId")?.takeIf { it.isNotBlank() }?.let { pendingTimetableId = it }
        intent.getStringExtra("openScheduleDate")?.takeIf { it.isNotBlank() }?.let { openScheduleDate = it }
    }

    override fun onNewIntent(intent: android.content.Intent) {
        super.onNewIntent(intent)
        setIntent(intent)
        handleIntent(intent)
    }

    override fun onStop() {
        super.onStop()
        if (!isChangingConfigurations) cc.xdan.tempo.widgets.WidgetRefresh.refreshNow(applicationContext)
    }

    override fun attachBaseContext(newBase: Context) {
        super.attachBaseContext(cc.xdan.tempo.i18n.LocaleStore.wrapContext(newBase))
    }

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        if (savedInstanceState == null) handleIntent(intent)
        if (!cc.xdan.tempo.showcase.ShowcaseHooks.isActive) {
            cc.xdan.tempo.account.AccountStore.restore(this)
            cc.xdan.tempo.plus.AccountStatusStore.restore(this)
            cc.xdan.tempo.account.FriendNotifications.ensureScheduled(applicationContext)
        }
        enableEdgeToEdge()
        val repository = TimetableRepository(applicationContext)
        setContent {
            val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
            LaunchedEffect(Unit) {
                cc.xdan.tempo.plus.PlusRegistry.plugin.initialize(applicationContext)
                if (showcaseSession == null) {
                    cc.xdan.tempo.plus.AccountStatusStore.recomputeEntitled(applicationContext)
                    if (cc.xdan.tempo.account.AccountStore.current(applicationContext) != null) {
                        cc.xdan.tempo.plus.AccountStatusStore.refresh(applicationContext)
                    }
                }
            }
            val model: TempoViewModel = viewModel(factory = object : ViewModelProvider.Factory {
                @Suppress("UNCHECKED_CAST")
                override fun <T : ViewModel> create(modelClass: Class<T>): T =
                    TempoViewModel(repository, showcaseSession?.collection) as T
            })
            LaunchedEffect(showcaseSession) {
                model.setShowcaseCollection(showcaseSession?.collection)
            }
            TempoApp(
                model = model,
                openFriends = openFriends,
                onOpenedFriends = { openFriends = false },
                openThreadId = openThreadId,
                onOpenedThread = { openThreadId = null },
                openDestination = openDestination,
                onOpenedDestination = { openDestination = null },
                openScheduleDate = openScheduleDate,
                onOpenedScheduleDate = { openScheduleDate = null },
                openWeekView = openWeekView,
                onOpenedWeekView = { openWeekView = null },
                pendingTimetableId = pendingTimetableId,
            )
            val current by model.state.collectAsStateWithLifecycle()
            friendInvite?.let { invite -> cc.xdan.tempo.ui.FriendInviteSheet(invite.first, invite.second) { friendInvite = null } }
            handleRequest?.let { handle -> cc.xdan.tempo.ui.HandleFriendSheet(handle) { handleRequest = null } }
            groupInvite?.let { invite ->
                cc.xdan.tempo.ui.GroupJoinSheet(
                    groupId = invite.groupId,
                    groupKey = invite.groupKey,
                    collection = current.collection,
                    profileName = current.collection?.profileName ?: "",
                    inviteToken = invite.inviteToken,
                ) {
                    groupInvite = null
                }
            }
            LaunchedEffect(current.collection) { cc.xdan.tempo.widgets.WidgetRefresh.start(applicationContext) }
            // A tapped share link opens once the timetables have loaded.
            LaunchedEffect(current.collection != null, shareIntent) {
                val link = shareIntent
                if (current.collection != null && link != null) { model.openShareLink(link); shareIntent = null }
            }
            LaunchedEffect(current.collection?.activeId, current.collection?.timetables, pendingTimetableId) {
                val id = pendingTimetableId ?: return@LaunchedEffect
                val collection = current.collection ?: return@LaunchedEffect
                when {
                    collection.activeId == id -> pendingTimetableId = null
                    collection.timetables.any { it.id == id } -> model.select(id)
                    else -> pendingTimetableId = null
                }
            }
        }
    }
}

/** Only real Tempo share links count; widget taps carry their own internal address, which isn't one. */
private fun shareLinkOf(intent: android.content.Intent): String? = intent.data?.takeIf {
    (it.scheme == "https" && it.host == "tempo.xdan.cc" && it.path?.startsWith("/t/") == true) || (it.scheme == "tempo" && it.host == "t")
}?.toString()

private fun parseFragmentParams(fragment: String?): Map<String, String> =
    fragment?.split("&")
        ?.mapNotNull { part ->
            val idx = part.indexOf('=')
            if (idx <= 0) null else part.substring(0, idx) to android.net.Uri.decode(part.substring(idx + 1))
        }
        ?.toMap()
        .orEmpty()

/** A friend invite: tempo.xdan.cc/f/<invite>#k=<their profile key>. */
internal fun parseFriendInviteUri(uri: android.net.Uri?): Pair<String, String>? = uri?.takeIf {
    it.scheme == "https" && it.host == "tempo.xdan.cc" && it.path?.startsWith("/f/") == true
}?.let { u ->
    val id = u.path!!.removePrefix("/f/").takeIf { it.matches(Regex("[A-Za-z0-9_-]{22}")) } ?: return null
    val key = parseFragmentParams(u.fragment)["k"]?.takeIf { it.length in 40..50 } ?: return null
    id to key
}

private fun inviteOf(intent: android.content.Intent): Pair<String, String>? = parseFriendInviteUri(intent.data)

/** A short friend link: tempo.xdan.cc/@<handle> or tempo://add/@<handle>. */
private fun handleLinkOf(intent: android.content.Intent): String? = intent.data?.let { uri ->
    val path = when {
        uri.scheme == "https" && uri.host == "tempo.xdan.cc" -> uri.path
        uri.scheme == "tempo" && uri.host == "add" -> uri.path
        else -> null
    } ?: return null
    val raw = path.removePrefix("/")
    if (!raw.startsWith("@")) return null
    val clean = cc.xdan.tempo.account.Accounts.normalizeHandle(raw)
    clean.takeIf { it.matches(Regex("[a-z0-9_]{3,24}")) }
}

internal data class GroupInvite(val groupId: String, val groupKey: String, val inviteToken: String? = null)

/** A group invite: tempo.xdan.cc/g/<groupId>#k=<group key>&t=<invite token>. */
internal fun parseGroupInviteUri(uri: android.net.Uri?): GroupInvite? = uri?.takeIf {
    it.scheme == "https" && it.host == "tempo.xdan.cc" && it.path?.startsWith("/g/") == true
}?.let { u ->
    val id = u.path!!.removePrefix("/g/").takeIf { it.matches(Regex("[A-Za-z0-9_-]{22}")) } ?: return null
    val fragmentParams = parseFragmentParams(u.fragment)
    val key = fragmentParams["k"]?.takeIf { it.length in 40..50 } ?: return null
    val token = (fragmentParams["t"] ?: u.getQueryParameter("t"))
        ?.takeIf { it.matches(Regex("[A-Za-z0-9_-]{22}")) }
    GroupInvite(id, key, token)
}

private fun groupInviteOf(intent: android.content.Intent): GroupInvite? = parseGroupInviteUri(intent.data)
