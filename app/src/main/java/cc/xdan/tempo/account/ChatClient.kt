package cc.xdan.tempo.account

import android.content.Context
import androidx.compose.runtime.mutableStateMapOf
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONObject
import java.net.URLEncoder
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap

/**
 * End-to-end encrypted group & 1:1 chat client plus reactive local thread cache.
 * Keys never leave the device: groups use their AES-256-GCM group key, and 1:1 threads
 * derive a symmetric key from both friends' profile keys.
 */
object ChatClient {
    private const val SYNC_PREFS = "chat-sync"
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()
    private val messageOrder = compareBy<ChatMessage>({ it.createdAt }, { it.id })

    /** Reactive cache keyed by `threadId` so Home, Meet-ups, and Thread views stay in sync. */
    val threads = mutableStateMapOf<String, List<ChatMessage>>()
    private val threadsLock = Any()
    private val etags = ConcurrentHashMap<String, String>()
    private val hydratedThreads = ConcurrentHashMap.newKeySet<String>()

    private fun syncPrefs(context: Context) = context.getSharedPreferences(SYNC_PREFS, Context.MODE_PRIVATE)
    private fun cursorTsKey(accountId: String, threadId: String) = "cursor_ts|$accountId|$threadId"
    private fun cursorIdKey(accountId: String, threadId: String) = "cursor_id|$accountId|$threadId"
    private fun etagCursorKey(accountId: String, threadId: String) = "etag_cursor|$accountId|$threadId"
    private fun etagValueKey(accountId: String, threadId: String) = "etag|$accountId|$threadId"
    private fun isNewerCursor(ts: Long, id: String, thanTs: Long, thanId: String): Boolean =
        ts > thanTs || (ts == thanTs && id > thanId)

    fun clear() {
        synchronized(threadsLock) {
            threads.clear()
        }
        etags.clear()
        hydratedThreads.clear()
    }

    /** Clears in-memory state and persisted cursors/ETags for [accountId]. */
    fun clear(context: Context, accountId: String) {
        clear()
        val prefs = syncPrefs(context)
        val prefixes = listOf(
            "cursor_ts|$accountId|",
            "cursor_id|$accountId|",
            "etag_cursor|$accountId|",
            "etag|$accountId|",
        )
        prefs.edit().apply {
            prefs.all.keys.filter { key -> prefixes.any { key.startsWith(it) } }.forEach { remove(it) }
        }.apply()
    }

    fun dmThreadId(accountA: String, accountB: String): String =
        if (accountA < accountB) "dm:$accountA:$accountB" else "dm:$accountB:$accountA"

    fun dmKey(account: SignedIn, friendProfileKey: String?): String? {
        val mine = Accounts.profileKey(account) ?: return null
        val theirs = friendProfileKey?.takeIf { it.isNotBlank() } ?: return null
        // tempo-dm-v1 derivation lives in :core:data, pinned by shared vectors.
        return ShareCrypto.dmKey(mine, theirs)
    }

    fun threadKey(context: Context, account: SignedIn, threadId: String): String? {
        if (threadId.startsWith("dm:")) {
            val parts = threadId.split(":")
            val otherId = parts.drop(1).firstOrNull { it != account.accountId } ?: return null
            return dmKey(account, FriendStore.keys(context)[otherId])
        }
        return GroupStore.keyFor(context, threadId)
    }

    /**
     * Fetches encrypted messages for [threadId] newer than the cached or persisted cursor.
     *
     * Persists per-account/per-thread `after` timestamp, `afterId`, and ETag in
     * SharedPreferences so cold-start background wakes send `If-None-Match` and an
     * incremental cursor instead of re-fetching from `after=0`.
     *
     * Pass [hydrate] = true from foreground UI screens so a cold process loads full
     * thread history once before switching to incremental cursor + ETag polling.
     */
    suspend fun fetch(
        context: Context,
        account: SignedIn,
        threadId: String,
        key: String? = threadKey(context, account, threadId),
        hydrate: Boolean = false,
    ): List<ChatMessage> {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return threads[threadId].orEmpty()
        if (key == null) return threads[threadId].orEmpty()
        val prefs = syncPrefs(context)
        val accountId = account.accountId
        val hydratedKey = "$accountId|$threadId"
        val cached = synchronized(threadsLock) { threads[threadId].orEmpty() }
        val persistedAfter = prefs.getLong(cursorTsKey(accountId, threadId), 0L).coerceAtLeast(0L)
        val persistedAfterId = prefs.getString(cursorIdKey(accountId, threadId), "").orEmpty()

        val needsFullHydration = hydrate && hydratedKey !in hydratedThreads
        val after: Long
        val afterId: String
        if (needsFullHydration) {
            after = 0L
            afterId = ""
        } else {
            val memLatest = cached.maxWithOrNull(messageOrder)
            if (memLatest != null && isNewerCursor(memLatest.createdAt, memLatest.id, persistedAfter, persistedAfterId)) {
                after = memLatest.createdAt
                afterId = memLatest.id
            } else {
                after = persistedAfter
                afterId = persistedAfterId
            }
        }

        val cursorToken = "$after|$afterId"
        val memEtagKey = "$accountId|$threadId|$cursorToken"
        val etag = if (needsFullHydration) {
            null
        } else {
            etags[memEtagKey] ?: prefs.getString(etagCursorKey(accountId, threadId), null)
                ?.takeIf { it == cursorToken }
                ?.let { prefs.getString(etagValueKey(accountId, threadId), null) }
                ?.also { etags[memEtagKey] = it }
        }

        val headers = etag?.let { mapOf("If-None-Match" to it) }.orEmpty()
        val path = if (after > 0L && afterId.isNotEmpty()) {
            "/chat/$threadId?after=$after&afterId=${URLEncoder.encode(afterId, "UTF-8")}"
        } else {
            "/chat/$threadId?after=$after"
        }
        val (code, body, respHeaders) = Accounts.callJsonWithHeaders("GET", path, session = account.session, headers = headers)
        if (code == 304) return cached
        if (code != 200) Accounts.fail(code, body)
        val respEtag = respHeaders.entries.firstOrNull { it.key.equals("etag", true) }?.value?.firstOrNull()
        if (respEtag != null) {
            etags[memEtagKey] = respEtag
        }
        val arr = JSONObject(body).getJSONArray("messages")
        val fresh = (0 until arr.length()).mapNotNull { i ->
            val obj = arr.getJSONObject(i)
            val blob = obj.optString("bodyBlob").takeIf { it.isNotEmpty() } ?: return@mapNotNull null
            val payload = runCatching {
                val plain = ShareCrypto.open(unb64.decode(blob), key)
                json.decodeFromString<ChatPayload>(String(plain))
            }.getOrNull() ?: return@mapNotNull null
            ChatMessage(
                id = obj.getString("id"),
                threadId = threadId,
                senderId = obj.getString("senderId"),
                createdAt = obj.getLong("createdAt"),
                payload = payload,
            )
        }
        if (after == 0L) {
            hydratedThreads.add(hydratedKey)
        }
        if (fresh.isEmpty()) {
            if (respEtag != null) {
                prefs.edit()
                    .putLong(cursorTsKey(accountId, threadId), after)
                    .putString(cursorIdKey(accountId, threadId), afterId)
                    .putString(etagCursorKey(accountId, threadId), cursorToken)
                    .putString(etagValueKey(accountId, threadId), respEtag)
                    .apply()
            }
            return cached
        }
        val merged = synchronized(threadsLock) {
            val next = (threads[threadId].orEmpty() + fresh).distinctBy { it.id }.sortedWith(messageOrder)
            threads[threadId] = next
            next
        }
        val latest = merged.last()
        if (isNewerCursor(latest.createdAt, latest.id, persistedAfter, persistedAfterId)) {
            prefs.edit()
                .putLong(cursorTsKey(accountId, threadId), latest.createdAt)
                .putString(cursorIdKey(accountId, threadId), latest.id)
                .remove(etagCursorKey(accountId, threadId))
                .remove(etagValueKey(accountId, threadId))
                .apply()
        }
        return merged
    }

    /** Encrypts and sends [payload] into [threadId], updating the local reactive cache immediately. */
    suspend fun send(
        context: Context,
        account: SignedIn,
        threadId: String,
        payload: ChatPayload,
        key: String? = threadKey(context, account, threadId),
    ): ChatMessage {
        val encryptionKey = key ?: throw AccountException("Missing encryption key for this thread.")
        val sealed = b64.encodeToString(ShareCrypto.seal(json.encodeToString(payload).toByteArray(), encryptionKey))
        val (code, body, _) = Accounts.callJsonWithHeaders("POST", "/chat/$threadId", JSONObject().put("bodyBlob", sealed), session = account.session)
        if (code != 201) Accounts.fail(code, body)
        val obj = JSONObject(body)
        val msg = ChatMessage(
            id = obj.getString("id"),
            threadId = threadId,
            senderId = obj.getString("senderId"),
            createdAt = obj.getLong("createdAt"),
            payload = payload,
        )
        synchronized(threadsLock) {
            val updated = (threads[threadId].orEmpty() + msg).distinctBy { it.id }.sortedWith(messageOrder)
            threads[threadId] = updated
        }
        return msg
    }

    /** Refreshes all visible groups & DM threads in the social snapshot so Home, Meet-ups, and notifications stay current. */
    suspend fun refreshAll(context: Context, account: SignedIn, snapshot: SocialSnapshot, hydrate: Boolean = false) {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return
        val threadIds = buildList {
            snapshot.groups.forEach { add(it.id) }
            snapshot.friends.friends.forEach { add(dmThreadId(account.accountId, it.accountId)) }
        }.distinct()
        if (threadIds.isEmpty()) return
        val semaphore = Semaphore(4)
        coroutineScope {
            threadIds.map { threadId ->
                async {
                    semaphore.withPermit {
                        runCatching { fetch(context, account, threadId, hydrate = hydrate) }
                    }
                }
            }.awaitAll()
        }
    }

    /** Resolves currently active meet-up pins in [messages] (or all cached threads) with RSVP counts and clears folded in. */
    fun activePins(messages: List<ChatMessage>, nowMs: Long = cc.xdan.tempo.model.TempoClock.millis()): List<ActivePin> {
        val clearedPinIds = messages
            .filter { it.payload.type == "pin_clear" && it.payload.replyToPinId != null }
            .mapNotNull { it.payload.replyToPinId }
            .toSet()
        val pinMessages = messages.filter { it.payload.type == "pin" && it.payload.pin != null }
        val rsvps = messages.filter { it.payload.type == "rsvp" && it.payload.replyToPinId != null }
        return pinMessages.mapNotNull { msg ->
            val pin = msg.payload.pin!!
            if (pin.id in clearedPinIds) return@mapNotNull null
            if (pin.untilEpochMs > 0L && pin.untilEpochMs <= nowMs) return@mapNotNull null
            val latestByUser = linkedMapOf<String, String>()
            latestByUser[msg.senderId] = "going"
            rsvps.filter { it.payload.replyToPinId == pin.id }.forEach { r ->
                r.payload.rsvp?.let { latestByUser[r.senderId] = it }
            }
            val going = latestByUser.filterValues { it == "going" || it == "on_my_way" }.keys.toList()
            val maybe = latestByUser.filterValues { it == "maybe" }.keys.toList()
            val cantGo = latestByUser.filterValues { it == "cant_go" }.keys.toList()
            ActivePin(pin, msg.threadId, msg.senderId, msg.createdAt, going, maybe, cantGo)
        }.sortedByDescending { it.createdAt }
    }
}
