package cc.xdan.tempo.account

import android.content.Context
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import java.util.UUID

/**
 * Friends' profile keys (needed to read their profiles), and which local timetable shows each friend's shared
 * timetable. Part of the encrypted cloud copy so friends come with you to a new phone.
 */
object FriendStore {
    private fun prefs(context: Context) = context.getSharedPreferences("friends", Context.MODE_PRIVATE)
    fun isSyncedKey(key: String): Boolean = key != "mineExplicit" && !RawStoreMerge.isReservedKey(key)

    fun keys(context: Context): Map<String, String> = prefs(context).all.filterKeys { it.startsWith("key:") }
        .mapKeys { it.key.removePrefix("key:") }.mapValues { it.value as String }

    fun saveKey(context: Context, accountId: String, key: String) {
        val p = prefs(context)
        val prefKey = "key:$accountId"
        val editor = p.edit().putString(prefKey, key)
        RawStoreMerge.recordWrite(p, editor, prefKey)
        editor.apply()
    }

    fun timetableFor(context: Context, accountId: String): String? = prefs(context).getString("tt:$accountId", null)

    fun forget(context: Context, accountId: String) {
        val p = prefs(context)
        val keyPref = "key:$accountId"
        val ttPref = "tt:$accountId"
        val editor = p.edit().remove(keyPref).remove(ttPref)
        RawStoreMerge.recordDelete(p, editor, keyPref)
        RawStoreMerge.recordDelete(p, editor, ttPref)
        editor.apply()
    }

    /** Whether your shared timetable is offered to friends, and which one. */
    fun sharedTimetable(context: Context): String? = prefs(context).getString("mine", null)
    fun setSharedTimetable(context: Context, timetableId: String?, explicit: Boolean = true) {
        val p = prefs(context)
        val editor = p.edit()
        if (timetableId != null) {
            editor.putString("mine", timetableId)
            RawStoreMerge.recordWrite(p, editor, "mine")
        } else {
            editor.remove("mine")
            RawStoreMerge.recordDelete(p, editor, "mine")
        }
        if (explicit) editor.putBoolean("mineExplicit", true)
        editor.apply()
    }

    /**
     * Migrates a 0.7.0 owned share link to friend sharing automatically, unless the user has
     * explicitly turned friend sharing off.
     */
    fun migrateOwnedShare(context: Context, collection: cc.xdan.tempo.model.TimetableCollection?): String? {
        if (AccountStore.current(context)?.vaultKey == null) return null
        sharedTimetable(context)?.let { return it }
        if (prefs(context).getBoolean("mineExplicit", false)) return null
        val ownIds = collection?.timetables?.filter { it.timetable.person == null && it.timetable.onboarded }?.map { it.id }?.toSet().orEmpty()
        val ownedId = ShareStore.allOwned(context).keys.firstOrNull { it in ownIds } ?: return null
        setSharedTimetable(context, ownedId, explicit = false)
        return ownedId
    }

    /** Followed or imported people's timetables from 0.7.0 that aren't yet linked to a Friend or Group. */
    fun legacyPeople(context: Context, collection: cc.xdan.tempo.model.TimetableCollection?): List<cc.xdan.tempo.model.SavedTimetable> {
        if (collection == null) return emptyList()
        val linkedIds = prefs(context).all.filterKeys { it.startsWith("tt:") }.values.filterIsInstance<String>().toSet() +
            GroupStore.exportRaw(context).filterKeys { it.startsWith("tt:") }.values.toSet()
        val followedIds = ShareStore.followed(context).keys
        return collection.timetables.filter { saved ->
            saved.timetable.onboarded && saved.id !in linkedIds && (saved.timetable.person != null || saved.id in followedIds)
        }
    }

    fun exportRaw(context: Context): Map<String, String> = prefs(context).all
        .filter { (k, v) -> isSyncedKey(k) && v is String }.mapValues { it.value as String }

    fun exportMeta(context: Context, now: Long = System.currentTimeMillis()): RawStoreMeta =
        RawStoreMerge.exportMeta(prefs(context), ::isSyncedKey, now)

    fun mergeRaw(
        context: Context,
        entries: Map<String, String>,
        remoteMeta: RawStoreMeta?,
        preferLocal: Boolean,
        now: Long = System.currentTimeMillis(),
    ) {
        val p = prefs(context)
        val localEntries = exportRaw(context)
        val localMeta = exportMeta(context, now)
        val merged = RawStoreMerge.merge(entries, remoteMeta, localEntries, localMeta, preferLocal, ::isSyncedKey, now)
        RawStoreMerge.applyMerged(p, merged, ::isSyncedKey)
    }

    /** Starred friends/groups ("f:<accountId>" or "g:<groupId>") shown in the Favourites strip. */
    fun favourites(context: Context): Set<String> =
        prefs(context).getString("favourites_v1", "")?.split(",")?.map { it.trim() }?.filter { it.isNotEmpty() }?.toSet().orEmpty()

    fun isFavourite(context: Context, entryId: String): Boolean = entryId in favourites(context)

    fun toggleFavourite(context: Context, entryId: String): Set<String> {
        val current = favourites(context).toMutableSet()
        if (!current.add(entryId)) current.remove(entryId)
        val p = prefs(context)
        val editor = p.edit().putString("favourites_v1", current.joinToString(","))
        RawStoreMerge.recordWrite(p, editor, "favourites_v1")
        editor.apply()
        return current
    }

    /**
     * Adds each friend's shared timetable as a person, following their link, and removes timetables of people
     * who are no longer friends. Their updates then arrive through the normal share sync.
     */
    suspend fun syncTimetables(context: Context, friends: List<Accounts.Person>) {
        val repository = TimetableRepository(context)
        val current = friends.map { it.accountId }.toSet()
        val groupTimetableIds = GroupStore.exportRaw(context).filterKeys { it.startsWith("tt:") }.values.toSet()
        // No longer friends: remove the timetable this device added for them, unless still referenced by a group.
        prefs(context).all.keys.filter { it.startsWith("tt:") }.map { it.removePrefix("tt:") }.filter { it !in current }.forEach { gone ->
            timetableFor(context, gone)?.let { id ->
                if (id !in groupTimetableIds) {
                    repository.updateCollection { c -> if (c.timetables.size > 1) c.remove(id) else c }
                    ShareStore.unfollow(context, id)
                }
            }
            val p = prefs(context)
            val key = "tt:$gone"
            val editor = p.edit().remove(key)
            RawStoreMerge.recordDelete(p, editor, key)
            editor.apply()
        }
        for (friend in friends) {
            val link = friend.profile?.link ?: continue
            val existing = timetableFor(context, friend.accountId)
            val followed = ShareStore.followed(context)
            if (existing != null && followed[existing]?.link?.id == link.id) continue
            // Adopt an existing 0.7.0 followed timetable with the same share link instead of duplicating it.
            val adopted = if (existing == null) followed.entries.firstOrNull { it.value.link.id == link.id }?.key else null
            if (adopted != null) {
                val name = friend.profile.name.ifBlank { null }
                if (name != null) {
                    repository.updateCollection { c ->
                        val cur = c.timetables.firstOrNull { it.id == adopted } ?: return@updateCollection c
                        val base = cur.timetable.name.substringAfter(" · ", cur.timetable.name)
                        c.update(adopted) { cur.timetable.copy(person = name, name = "$name · $base") }
                    }
                }
                val p = prefs(context)
                val key = "tt:${friend.accountId}"
                val editor = p.edit().putString(key, adopted)
                RawStoreMerge.recordWrite(p, editor, key)
                editor.apply()
                continue
            }
            val shared = runCatching { ShareCrypto.decrypt(ShareClient.fetch(link.id), link.key) }.getOrNull() ?: continue
            val name = friend.profile.name.ifBlank { shared.sharer.ifBlank { "Friend" } }
            val id = existing ?: UUID.randomUUID().toString()
            repository.updateCollection { c ->
                val copy = shared.timetable.copy(onboarded = true, person = name, name = "$name · ${shared.timetable.name}")
                if (c.timetables.any { it.id == id }) c.update(id) { copy } else c.add(id, copy).select(c.activeId)
            }
            ShareStore.follow(context, id, link)
            val p = prefs(context)
            val key = "tt:${friend.accountId}"
            val editor = p.edit().putString(key, id)
            RawStoreMerge.recordWrite(p, editor, key)
            editor.apply()
        }
    }
}
