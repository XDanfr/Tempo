package cc.xdan.tempo.account

import android.content.Context
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import kotlinx.coroutines.flow.first
import java.util.UUID

/**
 * Group encryption keys (`key:<groupId>`) and synced local timetable IDs (`tt:<groupId>:<accountId>`).
 * Exported inside the encrypted cloud copy so groups carry across devices.
 */
object GroupStore {
    private fun prefs(context: Context) = context.getSharedPreferences("groups", Context.MODE_PRIVATE)

    fun keys(context: Context): Map<String, String> = prefs(context).all.filterKeys { it.startsWith("key:") }
        .mapKeys { it.key.removePrefix("key:") }.mapValues { it.value as String }

    fun keyFor(context: Context, groupId: String): String? = prefs(context).getString("key:$groupId", null)
    fun saveKey(context: Context, groupId: String, key: String) = prefs(context).edit().putString("key:$groupId", key).apply()

    fun timetableFor(context: Context, groupId: String, accountId: String): String? =
        prefs(context).getString("tt:$groupId:$accountId", null)

    /** Names and local timetable IDs for members of [groupId] whose timetables are synced on this device. */
    fun syncedMembers(context: Context, groupId: String): List<Pair<String, String>> {
        val prefix = "tt:$groupId:"
        return prefs(context).all.entries
            .filter { it.key.startsWith(prefix) && it.value is String }
            .map { it.key.removePrefix(prefix) to (it.value as String) }
    }

    /** Cached mapping from group ID to display name, used by Home/Week without needing a network round-trip. */
    fun groupNames(context: Context): Map<String, String> = prefs(context).all.filterKeys { it.startsWith("name:") }
        .mapKeys { it.key.removePrefix("name:") }.mapValues { it.value as String }

    fun saveGroupName(context: Context, groupId: String, name: String) =
        prefs(context).edit().putString("name:$groupId", name).apply()

    fun forget(context: Context, groupId: String) {
        val editor = prefs(context).edit().remove("key:$groupId").remove("name:$groupId")
        prefs(context).all.keys.filter { it.startsWith("tt:$groupId:") }.forEach { editor.remove(it) }
        editor.apply()
    }

    fun exportRaw(context: Context): Map<String, String> = prefs(context).all.filterValues { it is String }.mapValues { it.value as String }
    fun importRaw(context: Context, entries: Map<String, String>) {
        val p = prefs(context)
        p.edit().apply { entries.filterKeys { !p.contains(it) }.forEach { (k, v) -> putString(k, v) } }.apply()
    }

    /**
     * Syncs group members' shared timetables locally so they participate in shared-free calculations,
     * and removes local copies for members who left or groups that were deleted. Avoids duplicating
     * a friend's timetable if it is already followed by link ID.
     */
    suspend fun syncTimetables(context: Context, groups: List<Accounts.Group>, myAccountId: String) {
        val repository = TimetableRepository(context)
        val activeGroupIds = groups.map { it.id }.toSet()
        val p = prefs(context)

        // Remove timetables for groups no longer present.
        val storedGroupIds = p.all.keys.filter { it.startsWith("tt:") }
            .mapNotNull { it.removePrefix("tt:").substringBefore(':', "").takeIf(String::isNotEmpty) }.toSet()
        for (goneGroup in storedGroupIds - activeGroupIds) {
            removeGroupTimetables(context, repository, goneGroup)
            forget(context, goneGroup)
        }

        val activeKeys = mutableSetOf<String>()
        for (group in groups) {
            saveGroupName(context, group.id, group.name)
            for (member in group.members) {
                if (member.accountId == myAccountId) continue
                val link = member.entry?.link ?: continue
                val prefKey = "tt:${group.id}:${member.accountId}"
                activeKeys += prefKey

                val followed = ShareStore.followed(context)
                // If already tracked for this group with the same link, keep it.
                val existingGroupTt = p.getString(prefKey, null)
                if (existingGroupTt != null && followed[existingGroupTt]?.link?.id == link.id) continue

                // If another timetable (e.g. a Friend) already follows this share link, reuse its ID without creating a duplicate.
                val alreadyFollowedId = followed.entries.firstOrNull { it.value.link.id == link.id }?.key
                if (alreadyFollowedId != null) {
                    p.edit().putString(prefKey, alreadyFollowedId).apply()
                    continue
                }

                val shared = runCatching { ShareCrypto.decrypt(ShareClient.fetch(link.id), link.key) }.getOrNull() ?: continue
                val name = member.displayLabel().takeIf { it != "Member" } ?: shared.sharer.ifBlank { "Member" }
                val id = existingGroupTt ?: UUID.randomUUID().toString()
                repository.updateCollection { c ->
                    val copy = shared.timetable.copy(onboarded = true, person = name, name = "$name · ${shared.timetable.name}")
                    if (c.timetables.any { it.id == id }) c.update(id) { copy } else c.add(id, copy).select(c.activeId)
                }
                ShareStore.follow(context, id, link)
                p.edit().putString(prefKey, id).apply()
            }
        }

        // Clean up individual member entries that left an active group.
        val staleMemberKeys = p.all.keys.filter { it.startsWith("tt:") && it !in activeKeys }
        if (staleMemberKeys.isNotEmpty()) {
            val stillReferencedIds = p.all.filterKeys { it in activeKeys }.values.filterIsInstance<String>().toSet() +
                FriendStore.exportRaw(context).filterKeys { it.startsWith("tt:") }.values.toSet()
            val editor = p.edit()
            for (key in staleMemberKeys) {
                val id = p.getString(key, null)
                if (id != null && id !in stillReferencedIds) {
                    val collectionSize = repository.collection.first().timetables.size
                    if (collectionSize > 1) {
                        repository.updateCollection { c -> if (c.timetables.size > 1) c.remove(id) else c }
                    }
                    ShareStore.unfollow(context, id)
                }
                editor.remove(key)
            }
            editor.apply()
        }
    }

    private suspend fun removeGroupTimetables(context: Context, repository: TimetableRepository, groupId: String) {
        val p = prefs(context)
        val prefix = "tt:$groupId:"
        val friendIds = FriendStore.exportRaw(context).filterKeys { it.startsWith("tt:") }.values.toSet()
        val otherGroupIds = p.all.filterKeys { it.startsWith("tt:") && !it.startsWith(prefix) }.values.filterIsInstance<String>().toSet()
        p.all.entries.filter { it.key.startsWith(prefix) }.forEach { (_, value) ->
            val id = value as? String ?: return@forEach
            if (id !in friendIds && id !in otherGroupIds) {
                repository.updateCollection { c -> if (c.timetables.size > 1) c.remove(id) else c }
                ShareStore.unfollow(context, id)
            }
        }
    }
}
