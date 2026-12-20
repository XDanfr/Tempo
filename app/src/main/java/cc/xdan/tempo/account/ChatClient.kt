package cc.xdan.tempo.account

import android.content.Context
import androidx.compose.runtime.mutableStateMapOf
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONObject
import java.util.Base64

/**
 * End-to-end encrypted group & 1:1 chat client plus reactive local thread cache.
 * Keys never leave the device: groups use their AES-256-GCM group key, and 1:1 threads
 * derive a symmetric key from both friends' profile keys.
 */
object ChatClient {
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()

    /** Reactive cache keyed by `threadId` so Home, Meet-ups, and Thread views stay in sync. */
    val threads = mutableStateMapOf<String, List<ChatMessage>>()
    private val etags = mutableMapOf<String, String>()

    fun clear() {
        threads.clear()
        etags.clear()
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

    /** Fetches encrypted messages for [threadId] newer than the cached latest message. */
    suspend fun fetch(context: Context, account: SignedIn, threadId: String, key: String? = threadKey(context, account, threadId)): List<ChatMessage> {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return threads[threadId].orEmpty()
        if (key == null) return threads[threadId].orEmpty()
        val cached = threads[threadId].orEmpty()
        val after = cached.maxOfOrNull { it.createdAt } ?: 0L
        val etagKey = "$threadId:$after"
        val headers = etags[etagKey]?.let { mapOf("If-None-Match" to it) }.orEmpty()
        val (code, body, respHeaders) = Accounts.callJsonWithHeaders("GET", "/chat/$threadId?after=$after", session = account.session, headers = headers)
        if (code == 304) return cached
        if (code != 200) Accounts.fail(code, body)
        respHeaders.entries.firstOrNull { it.key.equals("etag", true) }?.value?.firstOrNull()?.let { etags[etagKey] = it }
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
        if (fresh.isEmpty()) return cached
        val merged = (cached + fresh).distinctBy { it.id }.sortedBy { it.createdAt }
        threads[threadId] = merged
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
        val updated = (threads[threadId].orEmpty() + msg).distinctBy { it.id }.sortedBy { it.createdAt }
        threads[threadId] = updated
        return msg
    }

    /** Refreshes all visible groups & DM threads in the social snapshot so Home, Meet-ups, and notifications stay current. */
    suspend fun refreshAll(context: Context, account: SignedIn, snapshot: SocialSnapshot) {
        if (cc.xdan.tempo.showcase.ShowcaseHooks.isActive) return
        snapshot.groups.forEach { group ->
            runCatching { fetch(context, account, group.id) }
        }
        snapshot.friends.friends.forEach { friend ->
            val dmId = dmThreadId(account.accountId, friend.accountId)
            runCatching { fetch(context, account, dmId) }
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
