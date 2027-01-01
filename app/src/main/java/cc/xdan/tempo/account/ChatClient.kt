package cc.xdan.tempo.account

import android.content.Context
import androidx.compose.runtime.mutableStateMapOf
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.async
import kotlinx.coroutines.awaitAll
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.sync.Semaphore
import kotlinx.coroutines.sync.withPermit
import kotlinx.coroutines.withContext
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONObject
import java.io.File
import java.net.URLEncoder
import java.security.MessageDigest
import java.util.Base64
import java.util.concurrent.ConcurrentHashMap

/**
 * End-to-end encrypted group & 1:1 chat client plus reactive local thread cache.
 * Keys never leave the device: groups use their AES-256-GCM group key, and 1:1 threads
 * derive a symmetric key from both friends' profile keys.
 */
object ChatClient {
    private const val SYNC_PREFS = "chat-sync"
    private const val MEDIA_CACHE_DIR = "chat_media"
    internal val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()
    private val messageOrder = compareBy<ChatMessage>({ it.createdAt }, { it.id })

    /** Reactive cache keyed by `threadId` so Home, Meet-ups, and Thread views stay in sync. */
    val threads = mutableStateMapOf<String, List<ChatMessage>>()
    private val threadsLock = Any()
    private val etags = ConcurrentHashMap<String, String>()
    private val hydratedThreads = ConcurrentHashMap.newKeySet<String>()

    fun isHiddenPayloadType(type: String): Boolean = cc.xdan.tempo.account.isHiddenPayloadType(type)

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

    /** Uploads opaque client-encrypted media bytes to the ephemeral thread relay and returns its `mediaId`. */
    suspend fun uploadEphemeralMedia(
        account: SignedIn,
        threadId: String,
        encryptedBytes: ByteArray,
    ): String {
        val encodedThread = URLEncoder.encode(threadId, "UTF-8").replace("%3A", ":")
        val (code, body, _) = Accounts.call(
            method = "POST",
            path = "/chat/$encodedThread/ephemeral",
            bytes = encryptedBytes,
            session = account.session,
        )
        val text = String(body)
        if (code != 200 && code != 201) Accounts.fail(code, text)
        val obj = JSONObject(text)
        return obj.optString("mediaId").takeIf { it.isNotBlank() }
            ?: obj.optString("id").takeIf { it.isNotBlank() }
            ?: throw AccountException("Missing mediaId from ephemeral upload.")
    }

    private fun mediaCacheFile(context: Context, mediaId: String): File {
        val dir = File(context.cacheDir, MEDIA_CACHE_DIR).apply { if (!exists()) mkdirs() }
        val digest = MessageDigest.getInstance("SHA-256").digest(mediaId.toByteArray(Charsets.UTF_8))
        val name = digest.joinToString("") { "%02x".format(it) }
        return File(dir, "$name.bin")
    }

    /** Stores decrypted media bytes in the local cache (used after uploading so sender sees photo instantaneously). */
    suspend fun cacheDecryptedMedia(context: Context, mediaId: String, plainBytes: ByteArray) = withContext(Dispatchers.IO) {
        runCatching {
            val target = mediaCacheFile(context, mediaId)
            val tmp = File(target.parentFile, "${target.name}.tmp")
            tmp.writeBytes(plainBytes)
            if (!tmp.renameTo(target)) {
                target.writeBytes(plainBytes)
                tmp.delete()
            }
        }
    }

    /**
     * Fetches encrypted ephemeral media from the server relay (or returns cached decrypted bytes),
     * decrypts with [mediaKey] via [ShareCrypto.open], verifies [sha256] if provided, and caches locally.
     */
    suspend fun downloadEphemeralMedia(
        context: Context,
        account: SignedIn,
        threadId: String,
        mediaId: String,
        mediaKey: String,
        sha256: String? = null,
    ): ByteArray? = withContext(Dispatchers.IO) {
        val cached = mediaCacheFile(context, mediaId)
        if (cached.exists() && cached.length() > 0L) {
            val bytes = runCatching { cached.readBytes() }.getOrNull()
            if (bytes != null && ChatMedia.matchesSha256(bytes, sha256)) {
                return@withContext bytes
            }
            cached.delete()
        }
        if (mediaId.startsWith("p2p:")) return@withContext null
        val encodedThread = URLEncoder.encode(threadId, "UTF-8").replace("%3A", ":")
        val encodedMedia = URLEncoder.encode(mediaId, "UTF-8")
        val (code, body, _) = runCatching {
            Accounts.call(
                method = "GET",
                path = "/chat/$encodedThread/ephemeral/$encodedMedia",
                session = account.session,
            )
        }.getOrNull() ?: return@withContext null
        if (code != 200 || body.isEmpty()) return@withContext null
        val plain = runCatching { ShareCrypto.open(body, mediaKey) }.getOrNull() ?: return@withContext null
        if (!ChatMedia.matchesSha256(plain, sha256)) return@withContext null
        cacheDecryptedMedia(context, mediaId, plain)
        plain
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

    /**
     * Folds `"reaction"` messages chronologically into `messageId -> emoji -> senderIds`.
     * Supports `"add"` and `"remove"` actions; empty emoji buckets are dropped.
     */
    fun resolveReactions(messages: List<ChatMessage>): Map<String, Map<String, List<String>>> {
        val folded = linkedMapOf<String, LinkedHashMap<String, LinkedHashSet<String>>>()
        messages
            .asSequence()
            .filter { it.payload.type == "reaction" }
            .sortedWith(messageOrder)
            .forEach { msg ->
                val targetId = msg.payload.targetMessageId?.takeIf { it.isNotBlank() } ?: return@forEach
                val emoji = msg.payload.emoji?.takeIf { it.isNotBlank() } ?: return@forEach
                val action = msg.payload.reactionAction ?: "add"
                val byEmoji = folded.getOrPut(targetId) { linkedMapOf() }
                val senders = byEmoji.getOrPut(emoji) { linkedSetOf() }
                if (action == "remove") {
                    senders.remove(msg.senderId)
                    if (senders.isEmpty()) byEmoji.remove(emoji)
                } else {
                    senders.add(msg.senderId)
                }
                if (byEmoji.isEmpty()) folded.remove(targetId)
            }
        return folded.mapValues { (_, byEmoji) ->
            byEmoji.mapValues { (_, senders) -> senders.toList() }
        }
    }

    /**
     * Folds `"poll_vote"` messages chronologically per `pollId`.
     * Single-choice polls keep each voter's latest option; multi-choice polls toggle each option on repeat votes.
     */
    fun resolvePolls(messages: List<ChatMessage>): Map<String, PollResult> {
        val sorted = messages.sortedWith(messageOrder)
        val votes = sorted.filter { it.payload.type == "poll_vote" && it.payload.replyToPollId != null && it.payload.pollOptionIndex != null }
        val result = linkedMapOf<String, PollResult>()
        sorted.forEach { msg ->
            if (msg.payload.type != "poll") return@forEach
            val poll = msg.payload.poll ?: return@forEach
            val perUser = linkedMapOf<String, LinkedHashSet<Int>>()
            votes.forEach { vote ->
                if (vote.payload.replyToPollId != poll.id) return@forEach
                val idx = vote.payload.pollOptionIndex ?: return@forEach
                if (idx !in poll.options.indices) return@forEach
                val picked = perUser.getOrPut(vote.senderId) { linkedSetOf() }
                if (poll.multi) {
                    if (!picked.add(idx)) picked.remove(idx)
                } else {
                    picked.clear()
                    picked.add(idx)
                }
            }
            val byOption = linkedMapOf<Int, MutableList<String>>()
            poll.options.indices.forEach { byOption[it] = mutableListOf() }
            perUser.forEach { (senderId, options) ->
                options.forEach { opt -> byOption.getOrPut(opt) { mutableListOf() }.add(senderId) }
            }
            val totalVoters = perUser.count { it.value.isNotEmpty() }
            result[poll.id] = PollResult(
                poll = poll,
                messageId = msg.id,
                creatorId = msg.senderId,
                votesByOption = byOption,
                totalVoters = totalVoters,
            )
        }
        return result
    }
}
