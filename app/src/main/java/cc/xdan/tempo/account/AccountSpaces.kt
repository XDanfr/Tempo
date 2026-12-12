package cc.xdan.tempo.account

import android.content.Context
import android.content.SharedPreferences
import cc.xdan.tempo.data.TimetableRepository
import org.json.JSONObject

/**
 * Isolates offline timetables/links from each signed-in account's timetables, friends, groups, and shares.
 * Switching accounts or signing out swaps the active snapshot cleanly without mixing data.
 */
object AccountSpaces {
    private const val OFFLINE = "offline"
    private fun accountSpace(accountId: String) = "account:$accountId"
    private fun spacePrefs(context: Context) = context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE)

    private fun encodePrefs(prefs: SharedPreferences): String {
        val obj = JSONObject()
        prefs.all.forEach { (k, v) ->
            when (v) {
                is String -> obj.put(k, JSONObject().put("t", "s").put("v", v))
                is Boolean -> obj.put(k, JSONObject().put("t", "b").put("v", v))
                is Int -> obj.put(k, JSONObject().put("t", "i").put("v", v))
                is Long -> obj.put(k, JSONObject().put("t", "l").put("v", v))
            }
        }
        return obj.toString()
    }

    private fun restorePrefs(prefs: SharedPreferences, encoded: String?) {
        val editor = prefs.edit().clear()
        if (!encoded.isNullOrBlank()) {
            runCatching {
                val obj = JSONObject(encoded)
                obj.keys().forEach { k ->
                    val entry = obj.getJSONObject(k)
                    when (entry.optString("t")) {
                        "s" -> editor.putString(k, entry.getString("v"))
                        "b" -> editor.putBoolean(k, entry.getBoolean("v"))
                        "i" -> editor.putInt(k, entry.getInt("v"))
                        "l" -> editor.putLong(k, entry.getLong("v"))
                    }
                }
            }
        }
        editor.apply()
    }

    private fun storeNames(seedShares: Boolean) = buildList {
        add("friends")
        add("groups")
        if (!seedShares) add("shares")
    }

    suspend fun switchToAccount(context: Context, accountId: String, seedFromOfflineIfEmpty: Boolean) {
        switchTo(context, accountSpace(accountId), seedFromOfflineIfEmpty)
    }

    suspend fun switchToOffline(context: Context) {
        switchTo(context, OFFLINE, seedFromCurrentIfEmpty = false)
    }

    suspend fun deleteAccount(context: Context, accountId: String) {
        val space = accountSpace(accountId)
        switchToOffline(context)
        TimetableRepository(context).clearSpace(space)
        val sp = spacePrefs(context)
        sp.edit().apply {
            sp.all.keys.filter { it.startsWith("$space:") }.forEach { remove(it) }
        }.apply()
        val cloud = context.getSharedPreferences("cloud", Context.MODE_PRIVATE)
        cloud.edit().apply {
            cloud.all.keys.filter { it.endsWith("_$accountId") }.forEach { remove(it) }
        }.apply()
    }

    private suspend fun switchTo(context: Context, targetSpace: String, seedFromCurrentIfEmpty: Boolean) {
        val sp = spacePrefs(context)
        val fromSpace = sp.getString("active_space", null)
            ?: AccountStore.current(context)?.let { accountSpace(it.accountId) }
            ?: OFFLINE
        if (fromSpace == targetSpace) return

        TimetableRepository(context).switchSpace(fromSpace, targetSpace, seedFromCurrentIfEmpty)

        val editor = sp.edit()
        listOf("friends", "groups", "shares").forEach { name ->
            val p = context.getSharedPreferences(name, Context.MODE_PRIVATE)
            editor.putString("$fromSpace:$name", encodePrefs(p))
        }
        editor.putString("active_space", targetSpace)
        editor.apply()

        val hasSavedTargetShares = sp.contains("$targetSpace:shares")
        storeNames(seedShares = seedFromCurrentIfEmpty && !hasSavedTargetShares).forEach { name ->
            val p = context.getSharedPreferences(name, Context.MODE_PRIVATE)
            restorePrefs(p, sp.getString("$targetSpace:$name", null))
        }
        if (seedFromCurrentIfEmpty && hasSavedTargetShares) {
            val shares = context.getSharedPreferences("shares", Context.MODE_PRIVATE)
            restorePrefs(shares, sp.getString("$targetSpace:shares", null))
        }

        SocialCache.clear()
        ChatClient.clear()
    }
}
