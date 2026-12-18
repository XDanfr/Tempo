package cc.xdan.tempo.account

import android.content.SharedPreferences
import org.json.JSONObject

/**
 * Per-key update timestamps and deletion tombstones for raw key-value stores
 * (`shares`, `friends`, `groups`), mirroring Web's `rawStoreMeta.ts`.
 */
data class RawStoreMeta(
    val updatedAt: Map<String, Long> = emptyMap(),
    val tombstones: Map<String, Long> = emptyMap(),
)

data class RawStoreMergeResult(
    val entries: Map<String, String>,
    val meta: RawStoreMeta,
    val removedKeys: Set<String>,
    val updatedKeys: Set<String>,
)

object RawStoreMerge {
    const val TS_PREFIX = "__ts:"
    const val DEL_PREFIX = "__del:"
    const val TOMBSTONE_TTL_MS = 90L * 24 * 60 * 60 * 1000 // 90 days
    const val MAX_TOMBSTONES = 500

    fun isReservedKey(key: String): Boolean = key.startsWith(TS_PREFIX) || key.startsWith(DEL_PREFIX)

    fun pruneTombstones(
        tombstones: Map<String, Long>,
        now: Long = System.currentTimeMillis(),
    ): Map<String, Long> {
        val valid = tombstones.entries
            .filter { (_, ts) -> ts > 0L && (now - ts <= TOMBSTONE_TTL_MS) }
            .sortedWith(compareByDescending<Map.Entry<String, Long>> { it.value }.thenBy { it.key })
            .take(MAX_TOMBSTONES)
        val out = LinkedHashMap<String, Long>(valid.size)
        for ((k, ts) in valid) {
            out[k] = ts
        }
        return out
    }

    fun recordWrite(
        prefs: SharedPreferences,
        editor: SharedPreferences.Editor,
        key: String,
        now: Long = System.currentTimeMillis(),
    ) {
        val prevUpdated = prefs.getLong(TS_PREFIX + key, 0L)
        val prevDeleted = prefs.getLong(DEL_PREFIX + key, 0L)
        val minAfterDelete = if (prevDeleted > 0L) prevDeleted + 1L else 0L
        val ts = maxOf(now, prevUpdated, minAfterDelete)
        editor.putLong(TS_PREFIX + key, ts)
        editor.remove(DEL_PREFIX + key)
    }

    fun recordDelete(
        prefs: SharedPreferences,
        editor: SharedPreferences.Editor,
        key: String,
        now: Long = System.currentTimeMillis(),
    ) {
        val prevUpdated = prefs.getLong(TS_PREFIX + key, 0L)
        val prevDeleted = prefs.getLong(DEL_PREFIX + key, 0L)
        val ts = maxOf(now, prevUpdated, prevDeleted)
        editor.putLong(DEL_PREFIX + key, ts)
        editor.remove(TS_PREFIX + key)
    }

    fun exportMeta(
        prefs: SharedPreferences,
        isSyncedKey: (String) -> Boolean,
        now: Long = System.currentTimeMillis(),
    ): RawStoreMeta {
        val updatedAt = LinkedHashMap<String, Long>()
        val rawTombstones = LinkedHashMap<String, Long>()
        for ((k, v) in prefs.all) {
            val ts = (v as? Number)?.toLong() ?: continue
            if (ts <= 0L) continue
            when {
                k.startsWith(TS_PREFIX) -> {
                    val dataKey = k.removePrefix(TS_PREFIX)
                    if (isSyncedKey(dataKey)) updatedAt[dataKey] = ts
                }
                k.startsWith(DEL_PREFIX) -> {
                    val dataKey = k.removePrefix(DEL_PREFIX)
                    if (isSyncedKey(dataKey)) rawTombstones[dataKey] = ts
                }
            }
        }
        return RawStoreMeta(
            updatedAt = updatedAt,
            tombstones = pruneTombstones(rawTombstones, now),
        )
    }

    fun applyMerged(
        prefs: SharedPreferences,
        merged: RawStoreMergeResult,
        isSyncedKey: (String) -> Boolean,
        extraEdits: (SharedPreferences.Editor) -> Unit = {},
    ) {
        val editor = prefs.edit()
        for (k in merged.removedKeys) {
            editor.remove(k)
        }
        for (k in merged.updatedKeys) {
            merged.entries[k]?.let { editor.putString(k, it) }
        }
        // Replace synced metadata keys cleanly while preserving device-local keys.
        for (k in prefs.all.keys) {
            if (k.startsWith(TS_PREFIX) && isSyncedKey(k.removePrefix(TS_PREFIX))) {
                editor.remove(k)
            } else if (k.startsWith(DEL_PREFIX) && isSyncedKey(k.removePrefix(DEL_PREFIX))) {
                editor.remove(k)
            }
        }
        for ((k, ts) in merged.meta.updatedAt) {
            if (isSyncedKey(k) && ts > 0L) editor.putLong(TS_PREFIX + k, ts)
        }
        for ((k, ts) in merged.meta.tombstones) {
            if (isSyncedKey(k) && ts > 0L) editor.putLong(DEL_PREFIX + k, ts)
        }
        extraEdits(editor)
        editor.apply()
    }

    /**
     * Deterministic Last-Write-Wins merge for a raw key-value store, mirroring
     * CloudSync.merge and Web's mergeRawStore.
     */
    fun merge(
        remoteEntries: Map<String, String>,
        remoteMeta: RawStoreMeta?,
        localEntries: Map<String, String>,
        localMeta: RawStoreMeta,
        preferLocal: Boolean,
        isSyncedKey: (String) -> Boolean,
        now: Long = System.currentTimeMillis(),
    ): RawStoreMergeResult {
        val tombstones = LinkedHashMap<String, Long>()
        remoteMeta?.tombstones?.forEach { (k, ts) ->
            if (isSyncedKey(k) && ts > 0L) tombstones[k] = ts
        }
        localMeta.tombstones.forEach { (k, ts) ->
            if (isSyncedKey(k) && ts > 0L) {
                tombstones[k] = maxOf(tombstones[k] ?: 0L, ts)
            }
        }

        val allKeys = LinkedHashSet<String>()
        remoteEntries.keys.filter(isSyncedKey).forEach { allKeys.add(it) }
        localEntries.keys.filter(isSyncedKey).forEach { allKeys.add(it) }

        val mergedEntries = LinkedHashMap<String, String>()
        val mergedUpdatedAt = LinkedHashMap<String, Long>()

        for (k in allKeys) {
            val hasR = remoteEntries.containsKey(k)
            val hasL = localEntries.containsKey(k)
            val rVal = remoteEntries[k]
            val lVal = localEntries[k]
            val rTs = remoteMeta?.updatedAt?.get(k)?.takeIf { it > 0L } ?: 0L
            val lTs = localMeta.updatedAt[k]?.takeIf { it > 0L } ?: 0L

            val chosenVal: String
            val chosenTs: Long
            when {
                hasR && hasL -> when {
                    remoteMeta == null -> {
                        if (preferLocal) {
                            chosenVal = lVal!!
                            chosenTs = lTs
                        } else {
                            chosenVal = rVal!!
                            chosenTs = rTs
                        }
                    }
                    rTs != lTs && (rTs > 0L || lTs > 0L) -> {
                        if (lTs > rTs) {
                            chosenVal = lVal!!
                            chosenTs = lTs
                        } else {
                            chosenVal = rVal!!
                            chosenTs = rTs
                        }
                    }
                    preferLocal -> {
                        chosenVal = lVal!!
                        chosenTs = lTs
                    }
                    else -> {
                        chosenVal = rVal!!
                        chosenTs = rTs
                    }
                }
                hasL -> {
                    chosenVal = lVal!!
                    chosenTs = lTs
                }
                else -> {
                    chosenVal = rVal!!
                    chosenTs = rTs
                }
            }

            val deletedAt = tombstones[k]
            if (deletedAt != null && deletedAt >= chosenTs) {
                continue
            }
            if (deletedAt != null && chosenTs > deletedAt) {
                tombstones.remove(k)
            }

            mergedEntries[k] = chosenVal
            if (chosenTs > 0L) {
                mergedUpdatedAt[k] = chosenTs
            }
        }

        val prunedTombstones = pruneTombstones(tombstones, now)
        val removedKeys = localEntries.keys.filter { isSyncedKey(it) && !mergedEntries.containsKey(it) }.toSet()
        val updatedKeys = mergedEntries.entries.filter { (k, v) -> localEntries[k] != v }.map { it.key }.toSet()

        return RawStoreMergeResult(
            entries = mergedEntries,
            meta = RawStoreMeta(updatedAt = mergedUpdatedAt, tombstones = prunedTombstones),
            removedKeys = removedKeys,
            updatedKeys = updatedKeys,
        )
    }

    fun toJson(meta: RawStoreMeta): JSONObject {
        val updatedObj = JSONObject()
        meta.updatedAt.forEach { (k, ts) -> if (ts > 0L) updatedObj.put(k, ts) }
        val tombstonesObj = JSONObject()
        meta.tombstones.forEach { (k, ts) -> if (ts > 0L) tombstonesObj.put(k, ts) }
        return JSONObject()
            .put("updatedAt", updatedObj)
            .put("tombstones", tombstonesObj)
    }

    fun fromJson(
        obj: JSONObject?,
        isSyncedKey: (String) -> Boolean,
        now: Long = System.currentTimeMillis(),
    ): RawStoreMeta? {
        if (obj == null) return null
        val updatedAt = LinkedHashMap<String, Long>()
        obj.optJSONObject("updatedAt")?.let { u ->
            u.keys().forEach { k ->
                val ts = u.optLong(k, 0L)
                if (isSyncedKey(k) && ts > 0L) updatedAt[k] = ts
            }
        }
        val rawTombstones = LinkedHashMap<String, Long>()
        obj.optJSONObject("tombstones")?.let { t ->
            t.keys().forEach { k ->
                val ts = t.optLong(k, 0L)
                if (isSyncedKey(k) && ts > 0L) rawTombstones[k] = ts
            }
        }
        return RawStoreMeta(
            updatedAt = updatedAt,
            tombstones = pruneTombstones(rawTombstones, now),
        )
    }

    fun canonicalString(entries: Map<String, String>, meta: RawStoreMeta): String =
        entries.toSortedMap().toString() +
            "|u:" + meta.updatedAt.toSortedMap().toString() +
            "|d:" + meta.tombstones.toSortedMap().toString()
}
