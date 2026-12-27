package cc.xdan.tempo.account

import android.content.Context
import androidx.work.NetworkType
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.runBlocking
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.json.JSONArray
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import java.util.Base64
import java.util.concurrent.TimeUnit
import javax.crypto.KeyGenerator

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class BackgroundQuotaTest {
    private lateinit var context: Context
    private val json = Json { ignoreUnknownKeys = true; encodeDefaults = true }
    private val b64 = Base64.getUrlEncoder().withoutPadding()

    private val vaultA = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
    private val vaultB = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8"

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        val kg = KeyGenerator.getInstance("AES").apply { init(256) }
        SecretPrefs.testKeyOverride = kg.generateKey()
        listOf("account", "identity-publish", "chat-sync", "key-exchange", "friends", "groups").forEach {
            context.getSharedPreferences(it, Context.MODE_PRIVATE).edit().clear().commit()
        }
        ChatClient.clear()
        KeyExchange.resetThrottleForTests()
        Accounts.testHttpOverride = null
    }

    @After
    fun tearDown() {
        Accounts.testHttpOverride = null
        SecretPrefs.testKeyOverride = null
        ChatClient.clear()
        KeyExchange.resetThrottleForTests()
    }

    private fun sealBody(key: String, text: String): String =
        b64.encodeToString(ShareCrypto.seal(json.encodeToString(ChatPayload(text = text)).toByteArray(), key))

    // ---- Fix 1: Persisted publishIdentity() throttle ----

    @Test
    fun publishIdentityPersists24hSuccessAnd15mFailureAndConflictThrottle() = runBlocking {
        var now = 1_700_000_000_000L
        var calls = 0
        var nextStatus = 204
        Accounts.testHttpOverride = { method, path, _, _, _, _ ->
            assertEquals("PUT", method)
            assertEquals("/me/identity", path)
            calls++
            Triple(nextStatus, ByteArray(0), emptyMap())
        }

        val accA = SignedIn("acc-a", "sess-a", vaultA)
        // First publish succeeds and persists for 24h.
        assertTrue(Accounts.publishIdentity(accA, context, nowMs = { now }))
        assertEquals(1, calls)

        // Repeated calls within 24h (e.g. cold-start background wakes) skip network.
        now += 15L * 60_000L
        assertTrue(Accounts.publishIdentity(accA, context, nowMs = { now }))
        assertEquals(1, calls)

        // Different account is not throttled by accA.
        val accB = SignedIn("acc-b", "sess-b", vaultB)
        assertTrue(Accounts.publishIdentity(accB, context, nowMs = { now }))
        assertEquals(2, calls)

        // After 24h, accA publishes again.
        now += Accounts.IDENTITY_PUBLISH_OK_TTL_MS
        assertTrue(Accounts.publishIdentity(accA, context, nowMs = { now }))
        assertEquals(3, calls)

        // Changing public key (different vaultKey) for accA bypasses throttle immediately.
        val accARotated = accA.copy(vaultKey = vaultB)
        assertTrue(Accounts.publishIdentity(accARotated, context, nowMs = { now }))
        assertEquals(4, calls)

        // Conflict (409) throttles for 15m, then retries.
        nextStatus = 409
        val accConflict = SignedIn("acc-c", "sess-c", vaultA)
        assertFalse(Accounts.publishIdentity(accConflict, context, nowMs = { now }))
        assertEquals(5, calls)
        now += 10L * 60_000L
        assertFalse(Accounts.publishIdentity(accConflict, context, nowMs = { now }))
        assertEquals(5, calls)
        now += 5L * 60_000L
        nextStatus = 204
        assertTrue(Accounts.publishIdentity(accConflict, context, nowMs = { now }))
        assertEquals(6, calls)

        // Sign-out clears accA's persisted throttle without clearing accB's.
        // Re-publish accB at current `now` first so it is well within its 24h TTL.
        assertTrue(Accounts.publishIdentity(accB, context, nowMs = { now }))
        assertEquals(7, calls)
        AccountStore.save(context, accA)
        AccountStore.clear(context)
        assertTrue(Accounts.publishIdentity(accA, context, nowMs = { now }))
        assertEquals(8, calls)
        assertTrue(Accounts.publishIdentity(accB, context, nowMs = { now }))
        assertEquals(8, calls)
    }

    // ---- Fix 2: Persisted ChatClient ETags & per-thread after/afterId cursors ----

    @Test
    fun chatClientPersistsCursorsAndEtagsAcrossColdStartsAndClearsOnSignOut() = runBlocking {
        val accA = SignedIn("acc-a", "sess-a", vaultA)
        val accB = SignedIn("acc-b", "sess-b", vaultB)
        val threadId = "group-1"
        val key = ShareCrypto.newKey()

        val requests = mutableListOf<Pair<String, Map<String, String>>>()
        var handler: (String, Map<String, String>) -> Triple<Int, ByteArray, Map<String, List<String>>> = { _, _ ->
            Triple(200, JSONObject().put("messages", JSONArray()).toString().toByteArray(), emptyMap())
        }
        Accounts.testHttpOverride = { _, path, _, _, _, headers ->
            requests += path to headers
            handler(path, headers)
        }

        // 1. Initial fetch (after=0) receives 2 messages; cursor persists (2000, m2).
        handler = { _, _ ->
            val arr = JSONArray()
                .put(JSONObject().put("id", "m1").put("senderId", "u1").put("createdAt", 1000L).put("bodyBlob", sealBody(key, "hi")))
                .put(JSONObject().put("id", "m2").put("senderId", "u2").put("createdAt", 2000L).put("bodyBlob", sealBody(key, "hey")))
            Triple(200, JSONObject().put("messages", arr).toString().toByteArray(), mapOf("ETag" to listOf("\"g1:0:m2:2\"")))
        }
        val initial = ChatClient.fetch(context, accA, threadId, key = key)
        assertEquals(2, initial.size)
        assertEquals("/chat/group-1?after=0", requests.last().first)
        assertNull(requests.last().second["If-None-Match"])

        // 2. Simulate cold-start worker wake: clear in-memory state.
        ChatClient.clear()
        handler = { _, _ ->
            Triple(
                200,
                JSONObject().put("messages", JSONArray()).toString().toByteArray(),
                mapOf("ETag" to listOf("\"g1:2000:m2:empty:0\"")),
            )
        }
        ChatClient.fetch(context, accA, threadId, key = key)
        assertEquals("/chat/group-1?after=2000&afterId=m2", requests.last().first)
        assertNull(requests.last().second["If-None-Match"])

        // 3. Simulate another cold-start worker wake: must send persisted cursor + If-None-Match and handle 304.
        ChatClient.clear()
        handler = { _, headers ->
            assertEquals("\"g1:2000:m2:empty:0\"", headers["If-None-Match"])
            Triple(304, ByteArray(0), mapOf("ETag" to listOf("\"g1:2000:m2:empty:0\"")))
        }
        val unchanged = ChatClient.fetch(context, accA, threadId, key = key)
        assertTrue(unchanged.isEmpty())
        assertEquals("/chat/group-1?after=2000&afterId=m2", requests.last().first)
        assertEquals("\"g1:2000:m2:empty:0\"", requests.last().second["If-None-Match"])

        // 4. Foreground cold-start hydration fetches after=0 (without If-None-Match) so history renders,
        //    then subsequent foreground polls use the persisted incremental cursor + ETag.
        ChatClient.clear()
        handler = { path, headers ->
            if (path == "/chat/group-1?after=0") {
                assertNull(headers["If-None-Match"])
                val arr = JSONArray()
                    .put(JSONObject().put("id", "m1").put("senderId", "u1").put("createdAt", 1000L).put("bodyBlob", sealBody(key, "hi")))
                    .put(JSONObject().put("id", "m2").put("senderId", "u2").put("createdAt", 2000L).put("bodyBlob", sealBody(key, "hey")))
                Triple(200, JSONObject().put("messages", arr).toString().toByteArray(), mapOf("ETag" to listOf("\"g1:0:m2:2\"")))
            } else {
                Triple(304, ByteArray(0), mapOf("ETag" to listOf("\"g1:2000:m2:empty:0\"")))
            }
        }
        val hydrated = ChatClient.fetch(context, accA, threadId, key = key, hydrate = true)
        assertEquals(2, hydrated.size)
        assertEquals("/chat/group-1?after=0", requests.last().first)

        // Second poll while hydrated uses incremental cursor + persisted ETag.
        val nextPoll = ChatClient.fetch(context, accA, threadId, key = key, hydrate = true)
        assertEquals(2, nextPoll.size)
        assertEquals("/chat/group-1?after=2000&afterId=m2", requests.last().first)
        assertEquals("\"g1:2000:m2:empty:0\"", requests.last().second["If-None-Match"])

        // 5. Account B has isolated persisted cursors/ETags for the same threadId.
        ChatClient.clear()
        handler = { _, _ ->
            Triple(200, JSONObject().put("messages", JSONArray()).toString().toByteArray(), mapOf("ETag" to listOf("\"accB-etag\"")))
        }
        ChatClient.fetch(context, accB, threadId, key = key)
        assertEquals("/chat/group-1?after=0", requests.last().first)
        assertNull(requests.last().second["If-None-Match"])

        // 6. Signing out Account A clears Account A's persisted cursors/ETags but preserves Account B's.
        AccountStore.save(context, accA)
        AccountStore.clear(context)
        handler = { _, _ ->
            Triple(200, JSONObject().put("messages", JSONArray()).toString().toByteArray(), emptyMap())
        }
        ChatClient.fetch(context, accA, threadId, key = key)
        assertEquals("/chat/group-1?after=0", requests.last().first)
        assertNull(requests.last().second["If-None-Match"])

        ChatClient.clear()
        handler = { _, headers ->
            assertEquals("\"accB-etag\"", headers["If-None-Match"])
            Triple(304, ByteArray(0), emptyMap())
        }
        ChatClient.fetch(context, accB, threadId, key = key)
        assertEquals("\"accB-etag\"", requests.last().second["If-None-Match"])
    }

    // ---- Fix 3: FriendRequestWorker schedule & persisted KeyExchange throttle ----

    @Test
    fun friendRequestWorkerUses60MinIntervalWith15MinFlex() {
        val request = FriendNotifications.buildWorkRequest()
        val spec = request.workSpec
        assertEquals(TimeUnit.MINUTES.toMillis(60), spec.intervalDuration)
        assertEquals(TimeUnit.MINUTES.toMillis(15), spec.flexDuration)
        assertEquals(NetworkType.CONNECTED, spec.constraints.requiredNetworkType)
    }

    @Test
    fun keyExchangePersistsLastRunAtAcrossColdStartsAndAllowsForce() = runBlocking {
        var now = 1_700_000_000_000L
        var wrapFetches = 0
        Accounts.testHttpOverride = { method, path, _, _, _, _ ->
            if (method == "GET" && path == "/key-wraps") {
                wrapFetches++
                Triple(200, JSONObject().put("wraps", JSONArray()).toString().toByteArray(), emptyMap())
            } else {
                Triple(200, "{}".toByteArray(), emptyMap())
            }
        }

        val accA = SignedIn("acc-a", "sess-a", vaultA)
        val accB = SignedIn("acc-b", "sess-b", vaultB)

        // First run fetches key wraps and persists lastRunAt.
        val first = KeyExchange.run(context, accA, emptyList(), emptyList(), nowMs = { now })
        assertFalse(first.skipped)
        assertEquals(1, wrapFetches)

        // Simulate cold start (clear in-memory lastRunAt): within 15m, skipped with 0 network calls.
        KeyExchange.resetThrottleForTests()
        now += 10L * 60_000L
        val coldSkipped = KeyExchange.run(context, accA, emptyList(), emptyList(), nowMs = { now })
        assertTrue(coldSkipped.skipped)
        assertEquals(1, wrapFetches)

        // Different account is not throttled by accA.
        val accBRun = KeyExchange.run(context, accB, emptyList(), emptyList(), nowMs = { now })
        assertFalse(accBRun.skipped)
        assertEquals(2, wrapFetches)

        // Explicit force = true bypasses persisted throttle (foreground user refresh).
        val forced = KeyExchange.run(context, accA, emptyList(), emptyList(), force = true, nowMs = { now })
        assertFalse(forced.skipped)
        assertEquals(3, wrapFetches)

        // After 15 minutes, cold-start wake runs again.
        KeyExchange.resetThrottleForTests()
        now += KeyExchange.BACKGROUND_MIN_RUN_INTERVAL_MS
        val afterWindow = KeyExchange.run(context, accA, emptyList(), emptyList(), nowMs = { now })
        assertFalse(afterWindow.skipped)
        assertEquals(4, wrapFetches)

        // Signing out accA clears its persisted lastRunAt.
        AccountStore.save(context, accA)
        AccountStore.clear(context)
        val afterSignOut = KeyExchange.run(context, accA, emptyList(), emptyList(), nowMs = { now })
        assertFalse(afterSignOut.skipped)
        assertEquals(5, wrapFetches)
    }
}
