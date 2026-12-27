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

    /**
     * Fetches friends/groups, publishes the identity key and runs the
     * key-exchange reconciler (collect/apply/distribute sealed key wraps),
     * then re-fetches once if wraps filled in missing keys so profiles and
     * group names decrypt in the same load. [profileName], when given,
     * refreshes my own group entries. All identity work is best-effort and
     * old-server tolerant; it never fails the refresh itself.
     */
    suspend fun refresh(
        context: Context,
        account: SignedIn,
        profileName: String? = null,
        forceKeyExchange: Boolean = false,
    ): SocialSnapshot {
        cc.xdan.tempo.showcase.ShowcaseHooks.session?.socialSnapshot?.let { return it }
        suspend fun fetch(): Pair<Accounts.Friends, List<Accounts.Group>> = coroutineScope {
            val friendsJob = async { Accounts.friends(account, FriendStore.keys(context)) }
            val groupsJob = async { Accounts.groups(account, GroupStore.keys(context)) }
            friendsJob.await() to groupsJob.await()
        }
        var (friends, groups) = fetch()
        if (account.vaultKey != null) {
            Accounts.publishIdentity(account, context)
            val exchange = KeyExchange.run(context, account, friends.friends, groups, force = forceKeyExchange)
            if (exchange.applied > 0) {
                runCatching { fetch() }.onSuccess { (f, g) -> friends = f; groups = g }
            }
            if (profileName != null) {
                groups = runCatching {
                    Accounts.refreshOwnGroupEntries(account, groups, GroupStore.keys(context), profileName)
                }.getOrDefault(groups)
            }
        }
        val next = SocialSnapshot(account.accountId, friends, groups)
        snapshot = next
        runCatching { FriendStore.syncTimetables(context, friends.friends) }
        runCatching { GroupStore.syncTimetables(context, groups, account.accountId) }
        return next
    }
}
