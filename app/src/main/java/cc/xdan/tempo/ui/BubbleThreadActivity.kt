package cc.xdan.tempo.ui

import android.os.Bundle
import androidx.activity.ComponentActivity
import androidx.activity.compose.setContent
import androidx.activity.enableEdgeToEdge
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.SocialCache
import cc.xdan.tempo.account.ThreadNotifications
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.TimetableCollection
import kotlinx.coroutines.flow.first

/**
 * Bubble-capable activity for Android 11+ Conversation Bubbles, rendering a single thread.
 */
class BubbleThreadActivity : ComponentActivity() {
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        enableEdgeToEdge()
        AccountStore.restore(this)
        val threadId = intent?.getStringExtra(ThreadNotifications.EXTRA_THREAD_ID)
        val fallbackTitle = intent?.getStringExtra(ThreadNotifications.EXTRA_THREAD_TITLE) ?: "Meet-up"
        val account = AccountStore.current(this)?.takeIf { it.vaultKey != null }
        if (threadId == null || account == null) {
            finish()
            return
        }
        val repo = TimetableRepository(this)
        setContent {
            var collection by remember { mutableStateOf<TimetableCollection?>(null) }
            LaunchedEffect(Unit) {
                collection = repo.collection.first()
            }
            val currentCollection = collection ?: return@setContent
            val timetable = currentCollection.active
            val snapshot = SocialCache.forAccount(account.accountId)
            val group = snapshot?.groups?.firstOrNull { it.id == threadId }
            val title = group?.name ?: fallbackTitle
            val subtitle = if (group != null) "${group.members.size} members" else "Direct message"
            val memberNames = remember(snapshot, currentCollection.profileName) {
                buildMap {
                    put(account.accountId, currentCollection.profileName.ifBlank { "You" })
                    snapshot?.friends?.friends.orEmpty().forEach { f ->
                        put(f.accountId, f.profile?.name?.ifBlank { null } ?: f.displayName?.ifBlank { null } ?: f.handle?.let { "@$it" } ?: "Friend")
                    }
                    snapshot?.groups.orEmpty().forEach { g ->
                        g.members.forEach { m ->
                            m.displayLabel().takeIf { it != "Member" || m.accountId !in this }?.let { put(m.accountId, it) }
                        }
                    }
                }
            }
            val memberTimetables = remember(currentCollection) {
                currentCollection.timetables
                    .filter { it.id != currentCollection.activeId && it.timetable.onboarded && it.timetable.person != null }
                    .map { (it.timetable.person ?: it.timetable.name) to it.timetable }
            }
            TempoTheme(timetable.appearance) {
                MeetupThreadDialog(
                    threadId = threadId,
                    title = title,
                    subtitle = subtitle,
                    account = account,
                    memberNames = memberNames,
                    memberTimetables = memberTimetables,
                    timetable = timetable,
                    snapshot = snapshot,
                    asDialog = false,
                    onDismiss = { finish() },
                )
            }
        }
    }
}
