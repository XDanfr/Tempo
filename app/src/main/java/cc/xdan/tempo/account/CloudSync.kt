package cc.xdan.tempo.account

import android.content.Context
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.TimetableCollectionCodec
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.share.ShareStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import org.json.JSONObject
import java.security.MessageDigest

/**
 * Encrypted cloud copy of every timetable, for signed-in accounts. The payload is the whole collection plus the
 * device's share links (owner tokens and keys), so sharing keeps working on another device. Encrypted with the
 * vault key, which the server never sees.
 */
object CloudSync {
    private const val FORMAT = "cc.xdan.tempo.vault"
    private val lock = Mutex()
    private fun prefs(context: Context) = context.getSharedPreferences("cloud", Context.MODE_PRIVATE)
    private fun hash(text: String) = MessageDigest.getInstance("SHA-256").digest(text.toByteArray()).joinToString("") { "%02x".format(it) }

    /** When the cloud copy was last brought up to date, or 0. */
    fun lastSynced(context: Context): Long {
        val id = AccountStore.current(context)?.accountId ?: return 0
        return prefs(context).getLong("syncedAt_$id", 0)
    }

    /**
     * Merges [remote] and [local] by timetable ID, honoring deletion [TimetableCollection.tombstones] and
     * per-timetable [cc.xdan.tempo.model.SavedTimetable.updatedAt] timestamps so deleted timetables do not reappear.
     */
    fun merge(remote: TimetableCollection, local: TimetableCollection, preferLocal: Boolean): TimetableCollection {
        val tombstones = LinkedHashMap<String, Long>()
        remote.tombstones.forEach { (id, ts) -> tombstones[id] = ts }
        local.tombstones.forEach { (id, ts) -> tombstones[id] = maxOf(tombstones[id] ?: 0L, ts) }

        val remoteById = remote.timetables.associateBy { it.id }
        val localById = local.timetables.associateBy { it.id }
        val allIds = (remoteById.keys + localById.keys).distinct()
        val byId = LinkedHashMap<String, cc.xdan.tempo.model.SavedTimetable>()
        for (id in allIds) {
            val r = remoteById[id]
            val l = localById[id]
            val chosen = when {
                r != null && l != null -> when {
                    r.updatedAt != l.updatedAt && (r.updatedAt > 0L || l.updatedAt > 0L) ->
                        if (l.updatedAt > r.updatedAt) l else r
                    preferLocal -> l
                    else -> r
                }
                else -> l ?: r!!
            }
            val deletedAt = tombstones[id]
            if (deletedAt != null && deletedAt >= chosen.updatedAt) {
                continue
            }
            if (deletedAt != null && chosen.updatedAt > deletedAt) {
                tombstones.remove(id)
            }
            byId[id] = chosen
        }
        val all = byId.values.toList().ifEmpty {
            listOf(cc.xdan.tempo.model.SavedTimetable(java.util.UUID.randomUUID().toString(), cc.xdan.tempo.model.Timetable()))
        }
        val active = local.activeId.takeIf { id -> all.any { it.id == id } && local.timetables.firstOrNull { it.id == id }?.timetable?.let { it.onboarded && it.person == null } == true }
            ?: remote.activeId.takeIf { id -> all.any { it.id == id } && remote.timetables.firstOrNull { it.id == id }?.timetable?.person == null }
            ?: all.firstOrNull { it.timetable.person == null }?.id ?: all.firstOrNull()?.id ?: all.first().id
        return remote.copy(
            timetables = all,
            activeId = active,
            profileName = local.profileName.ifBlank { remote.profileName },
            tombstones = tombstones,
        )
    }

    /**
     * Pulls newer changes from the cloud, merges them in, then pushes this device's changes. Safe to call often:
     * nothing is uploaded when nothing changed. Returns true when the collection was replaced from the cloud.
     */
    suspend fun sync(context: Context): Boolean = lock.withLock {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return@withLock false
        val account = AccountStore.current(context)?.takeIf { it.vaultKey != null } ?: return@withLock false
        val key = account.vaultKey!!
        val repository = TimetableRepository(context)
        val prefs = prefs(context)
        val revKey = "rev_${account.accountId}"
        val hashKey = "hash_${account.accountId}"
        val extrasKey = "extras_${account.accountId}"
        val syncedKey = "syncedAt_${account.accountId}"
        var rev = prefs.getLong(revKey, 0)
        var changed = false
        fun computeLegacyExtrasHash(
            sharesRaw: Map<String, String>,
            friendsRaw: Map<String, String>,
            groupsRaw: Map<String, String>,
        ): String = hash(
            sharesRaw.toSortedMap().toString() +
                friendsRaw.toSortedMap().toString() +
                groupsRaw.toSortedMap().toString()
        )

        fun computeExtrasHash(
            sharesRaw: Map<String, String>,
            sharesMeta: RawStoreMeta,
            friendsRaw: Map<String, String>,
            friendsMeta: RawStoreMeta,
            groupsRaw: Map<String, String>,
            groupsMeta: RawStoreMeta,
        ): String = hash(
            RawStoreMerge.canonicalString(sharesRaw, sharesMeta) +
                RawStoreMerge.canonicalString(friendsRaw, friendsMeta) +
                RawStoreMerge.canonicalString(groupsRaw, groupsMeta)
        )

        fun jsonStringMap(obj: JSONObject?): Map<String, String> =
            obj?.keys()?.asSequence()?.mapNotNull { k ->
                val v = obj.opt(k) as? String ?: return@mapNotNull null
                k to v
            }?.toMap().orEmpty()

        suspend fun pull(pullAccount: SignedIn): Boolean {
            val (remoteRev, body) = Accounts.getVault(pullAccount) ?: return false
            if (remoteRev <= rev) return false
            val now = System.currentTimeMillis()
            val root = JSONObject(String(ShareCrypto.open(body, key)))
            require(root.optString("format") == FORMAT) { "Unknown cloud format" }
            val remote = TimetableCollectionCodec.decode(root.getString("collection"))
            val savedHash = prefs.getString(hashKey, null)
            val savedExtrasHash = prefs.getString(extrasKey, null)

            val preSharesRaw = ShareStore.exportRaw(context)
            val preSharesMeta = ShareStore.exportMeta(context, now)
            val preFriendsRaw = FriendStore.exportRaw(context)
            val preFriendsMeta = FriendStore.exportMeta(context, now)
            val preGroupsRaw = GroupStore.exportRaw(context)
            val preGroupsMeta = GroupStore.exportMeta(context, now)
            val preExtrasHash = computeExtrasHash(preSharesRaw, preSharesMeta, preFriendsRaw, preFriendsMeta, preGroupsRaw, preGroupsMeta)
            val preLegacyExtrasHash = computeLegacyExtrasHash(preSharesRaw, preFriendsRaw, preGroupsRaw)

            var localDirty = false
            var nothingLocal = false
            repository.updateCollection { local ->
                localDirty = hash(TimetableCollectionCodec.encode(local)) != savedHash
                nothingLocal = local.timetables.none { it.timetable.onboarded }
                // Untouched or empty here: take the cloud copy; otherwise merge honoring tombstones.
                when {
                    nothingLocal && local.tombstones.isEmpty() -> remote.copy(profileName = local.profileName.ifBlank { remote.profileName })
                    !localDirty -> merge(remote, local, preferLocal = false)
                    else -> merge(remote, local, preferLocal = true)
                }
            }
            val extrasDirty = if (savedExtrasHash != null) {
                preExtrasHash != savedExtrasHash && preLegacyExtrasHash != savedExtrasHash
            } else {
                !nothingLocal && localDirty
            }
            val remoteFriendsMeta = RawStoreMerge.fromJson(root.optJSONObject("friendsMeta"), FriendStore::isSyncedKey, now)
            val remoteGroupsMeta = RawStoreMerge.fromJson(root.optJSONObject("groupsMeta"), GroupStore::isSyncedKey, now)
            val remoteSharesMeta = RawStoreMerge.fromJson(root.optJSONObject("sharesMeta"), ShareStore::isSyncedKey, now)
            FriendStore.mergeRaw(context, jsonStringMap(root.optJSONObject("friends")), remoteFriendsMeta, extrasDirty, now)
            GroupStore.mergeRaw(context, jsonStringMap(root.optJSONObject("groups")), remoteGroupsMeta, extrasDirty, now)
            ShareStore.mergeRaw(context, jsonStringMap(root.optJSONObject("shares")), remoteSharesMeta, extrasDirty, now)
            rev = remoteRev
            prefs.edit().putLong(revKey, rev).apply()
            changed = true
            return true
        }
        pull(account)
        // Rotate session token periodically if older than 7 days.
        val activeAccount = Accounts.maybeRotateSession(context, account)
        // Push: whatever is here now, if it differs from what was last saved.
        repeat(3) {
            val current = repository.collection.first()
            if (current.timetables.none { it.timetable.onboarded } && current.tombstones.isEmpty()) return@withLock changed
            val now = System.currentTimeMillis()
            val encoded = TimetableCollectionCodec.encode(current)
            val currentHash = hash(encoded)
            // Links, friends, groups and their sync metadata travel in the same payload; a change to any also needs saving.
            val sharesRaw = ShareStore.exportRaw(context)
            val sharesMeta = ShareStore.exportMeta(context, now)
            val friendsRaw = FriendStore.exportRaw(context)
            val friendsMeta = FriendStore.exportMeta(context, now)
            val groupsRaw = GroupStore.exportRaw(context)
            val groupsMeta = GroupStore.exportMeta(context, now)
            val extrasHash = computeExtrasHash(sharesRaw, sharesMeta, friendsRaw, friendsMeta, groupsRaw, groupsMeta)
            if (currentHash == prefs.getString(hashKey, null) && extrasHash == prefs.getString(extrasKey, null)) { prefs.edit().putLong(syncedKey, System.currentTimeMillis()).apply(); return@withLock changed }
            val payload = JSONObject().put("format", FORMAT).put("formatVersion", 1).put("collection", encoded)
                .put("shares", JSONObject(sharesRaw as Map<*, *>))
                .put("friends", JSONObject(friendsRaw as Map<*, *>))
                .put("groups", JSONObject(groupsRaw as Map<*, *>))
                .put("sharesMeta", RawStoreMerge.toJson(sharesMeta))
                .put("friendsMeta", RawStoreMerge.toJson(friendsMeta))
                .put("groupsMeta", RawStoreMerge.toJson(groupsMeta))
                .toString().toByteArray()
            val newRev = Accounts.putVault(activeAccount, rev, ShareCrypto.seal(payload, key))
            if (newRev != null) {
                prefs.edit().putLong(revKey, newRev).putString(hashKey, currentHash).putString(extrasKey, extrasHash).putLong(syncedKey, System.currentTimeMillis()).apply()
                return@withLock changed
            }
            // Another device saved first: bring its changes in, then try again.
            pull(activeAccount)
        }
        changed
    }
}
