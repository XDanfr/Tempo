package cc.xdan.tempo.account

import android.content.Context
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import kotlinx.coroutines.async
import kotlinx.coroutines.coroutineScope

data class SocialSnapshot(
    val accountId: String,
    val friends: Accounts.Friends,
    val groups: List<Accounts.Group>,
)

/**
 * In-memory snapshot of the signed-in account's friends and groups so switching tabs never
 * reloads or pops cards in bit by bit, and parallel refresh updates both atomically.
 */
object SocialCache {
    var snapshot by mutableStateOf<SocialSnapshot?>(null)
        private set

    fun forAccount(accountId: String): SocialSnapshot? =
        snapshot?.takeIf { it.accountId == accountId }

    fun clear() {
        snapshot = null
    }

    suspend fun refresh(context: Context, account: SignedIn): SocialSnapshot = coroutineScope {
        val friendsJob = async { Accounts.friends(account, FriendStore.keys(context)) }
        val groupsJob = async { Accounts.groups(account, GroupStore.keys(context)) }
        val friends = friendsJob.await()
        val groups = groupsJob.await()
        val next = SocialSnapshot(account.accountId, friends, groups)
        snapshot = next
        runCatching { FriendStore.syncTimetables(context, friends.friends) }
        runCatching { GroupStore.syncTimetables(context, groups, account.accountId) }
        next
    }
}
