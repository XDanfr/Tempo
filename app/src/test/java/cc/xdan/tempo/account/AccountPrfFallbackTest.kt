package cc.xdan.tempo.account

import android.app.Activity
import androidx.credentials.exceptions.GetCredentialCancellationException
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
import org.junit.After
import org.junit.Assert.assertArrayEquals
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.util.Base64

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AccountPrfFallbackTest {
    private lateinit var activity: Activity
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()

    @Before
    fun setUp() {
        activity = Robolectric.buildActivity(Activity::class.java).setup().get()
    }

    @After
    fun tearDown() {
        Accounts.testHttpOverride = null
        Accounts.testCreatePasskeyJsonOverride = null
        Accounts.testGetPasskeyJsonOverride = null
    }

    private fun registrationJson(credId: String, prfEnabled: Boolean = true): String =
        JSONObject()
            .put("id", credId)
            .put(
                "response",
                JSONObject()
                    .put("clientDataJSON", "Y2xpZW50")
                    .put("attestationObject", "YXR0ZXN0"),
            )
            .put(
                "clientExtensionResults",
                JSONObject().put("prf", JSONObject().put("enabled", prfEnabled)),
            )
            .toString()

    private fun assertionJson(credId: String, prfBytes: ByteArray): String =
        JSONObject()
            .put("id", credId)
            .put(
                "clientExtensionResults",
                JSONObject().put(
                    "prf",
                    JSONObject().put(
                        "results",
                        JSONObject().put("first", b64.encodeToString(prfBytes)),
                    ),
                ),
            )
            .toString()

    @Test
    fun createEvaluatesPrfLocallyWithPinnedCredentialAndSkipsLogin() = runBlocking {
        val credId = b64.encodeToString(byteArrayOf(1, 2, 3, 4, 5, 6, 7, 8))
        val prfBytes = ByteArray(32) { 7 }
        val httpCalls = mutableListOf<Triple<String, String, JSONObject?>>()
        var capturedGetRequest: JSONObject? = null

        Accounts.testHttpOverride = { method, path, json, _, _, _ ->
            httpCalls += Triple(method, path, json)
            when {
                method == "POST" && path == "/auth/challenge" -> Triple(
                    200,
                    JSONObject()
                        .put("challengeId", "ch-reg")
                        .put("challenge", b64.encodeToString(ByteArray(16) { 1 }))
                        .put("rpId", "tempo.xdan.cc")
                        .put("userId", "user-1")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "POST" && path == "/auth/register" -> Triple(
                    201,
                    JSONObject()
                        .put("accountId", "acc-1")
                        .put("session", "sess-1")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "PUT" && path == "/me/vault-key" -> Triple(204, ByteArray(0), emptyMap())
                else -> throw AssertionError("Unexpected HTTP call: $method $path")
            }
        }
        Accounts.testCreatePasskeyJsonOverride = { _, _ -> registrationJson(credId, prfEnabled = true) }
        Accounts.testGetPasskeyJsonOverride = { _, requestJson ->
            capturedGetRequest = JSONObject(requestJson)
            assertionJson(credId, prfBytes)
        }

        val result = Accounts.create(activity, "Dan")
        assertEquals("acc-1", result.account.accountId)
        assertEquals("sess-1", result.account.session)
        assertNotNull(result.account.vaultKey)
        assertNotNull(result.recoveryCode)

        // Verify pinned allowCredentials and 32-byte random challenge.
        val req = requireNotNull(capturedGetRequest)
        assertEquals("tempo.xdan.cc", req.getString("rpId"))
        assertEquals(32, unb64.decode(req.getString("challenge")).size)
        val allow = req.getJSONArray("allowCredentials")
        assertEquals(1, allow.length())
        assertEquals("public-key", allow.getJSONObject(0).getString("type"))
        assertEquals(credId, allow.getJSONObject(0).getString("id"))

        // Zero /auth/login calls and only one /auth/challenge call.
        assertEquals(0, httpCalls.count { it.second == "/auth/login" })
        assertEquals(1, httpCalls.count { it.second == "/auth/challenge" })

        // First vault-key PUT is createOnly recovery vault; second is PRF-wrapped credential key.
        val vaultPuts = httpCalls.filter { it.first == "PUT" && it.second == "/me/vault-key" }
        assertEquals(2, vaultPuts.size)
        val recoveryBody = requireNotNull(vaultPuts[0].third)
        assertTrue(recoveryBody.optBoolean("createOnly", false))
        assertFalse(recoveryBody.has("credentialId"))
        val prfBody = requireNotNull(vaultPuts[1].third)
        assertEquals(credId, prfBody.getString("credentialId"))
        assertFalse(prfBody.has("createOnly"))
    }

    @Test
    fun createRejectsMismatchedCredentialIdDuringPrfFallback() = runBlocking {
        val credId = b64.encodeToString(byteArrayOf(10, 11, 12, 13))
        val otherCredId = b64.encodeToString(byteArrayOf(99, 98, 97, 96))
        val prfBytes = ByteArray(32) { 9 }
        val httpCalls = mutableListOf<Triple<String, String, JSONObject?>>()

        Accounts.testHttpOverride = { method, path, json, _, _, _ ->
            httpCalls += Triple(method, path, json)
            when {
                method == "POST" && path == "/auth/challenge" -> Triple(
                    200,
                    JSONObject()
                        .put("challengeId", "ch-reg")
                        .put("challenge", b64.encodeToString(ByteArray(16) { 2 }))
                        .put("rpId", "tempo.xdan.cc")
                        .put("userId", "user-2")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "POST" && path == "/auth/register" -> Triple(
                    201,
                    JSONObject()
                        .put("accountId", "acc-2")
                        .put("session", "sess-2")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "PUT" && path == "/me/vault-key" -> Triple(204, ByteArray(0), emptyMap())
                else -> throw AssertionError("Unexpected HTTP call: $method $path")
            }
        }
        Accounts.testCreatePasskeyJsonOverride = { _, _ -> registrationJson(credId, prfEnabled = true) }
        Accounts.testGetPasskeyJsonOverride = { _, _ -> assertionJson(otherCredId, prfBytes) }

        val result = Accounts.create(activity, "Dan")
        assertEquals("acc-2", result.account.accountId)
        assertNotNull(result.recoveryCode)

        assertEquals(0, httpCalls.count { it.second == "/auth/login" })
        val vaultPuts = httpCalls.filter { it.first == "PUT" && it.second == "/me/vault-key" }
        assertEquals(1, vaultPuts.size)
        val recoveryBody = requireNotNull(vaultPuts[0].third)
        assertTrue(recoveryBody.optBoolean("createOnly", false))
        assertFalse(recoveryBody.has("credentialId"))
    }

    @Test
    fun createFallsBackToRecoveryOnlyWhenPrfPromptCancelled() = runBlocking {
        val credId = b64.encodeToString(byteArrayOf(21, 22, 23, 24))
        val httpCalls = mutableListOf<Triple<String, String, JSONObject?>>()

        Accounts.testHttpOverride = { method, path, json, _, _, _ ->
            httpCalls += Triple(method, path, json)
            when {
                method == "POST" && path == "/auth/challenge" -> Triple(
                    200,
                    JSONObject()
                        .put("challengeId", "ch-reg")
                        .put("challenge", b64.encodeToString(ByteArray(16) { 3 }))
                        .put("rpId", "tempo.xdan.cc")
                        .put("userId", "user-3")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "POST" && path == "/auth/register" -> Triple(
                    201,
                    JSONObject()
                        .put("accountId", "acc-3")
                        .put("session", "sess-3")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "PUT" && path == "/me/vault-key" -> Triple(204, ByteArray(0), emptyMap())
                else -> throw AssertionError("Unexpected HTTP call: $method $path")
            }
        }
        Accounts.testCreatePasskeyJsonOverride = { _, _ -> registrationJson(credId, prfEnabled = true) }
        Accounts.testGetPasskeyJsonOverride = { _, _ -> throw GetCredentialCancellationException("Cancelled") }

        val result = Accounts.create(activity, "Dan")
        assertEquals("acc-3", result.account.accountId)
        assertNotNull(result.recoveryCode)
        assertEquals(0, httpCalls.count { it.second == "/auth/login" })
        assertEquals(1, httpCalls.count { it.first == "PUT" && it.second == "/me/vault-key" })
    }

    @Test
    fun evaluatePrfReturnsMatchingBytesAndRejectsMismatchWithoutHttp() = runBlocking {
        val credId = b64.encodeToString(byteArrayOf(31, 32, 33, 34))
        val prfBytes = ByteArray(32) { 5 }
        Accounts.testHttpOverride = { method, path, _, _, _, _ ->
            throw AssertionError("evaluatePrf must not make HTTP calls: $method $path")
        }

        Accounts.testGetPasskeyJsonOverride = { _, _ -> assertionJson(credId, prfBytes) }
        assertArrayEquals(prfBytes, Accounts.evaluatePrf(activity, "tempo.xdan.cc", credId))

        Accounts.testGetPasskeyJsonOverride = { _, _ -> assertionJson("other-id", prfBytes) }
        assertNull(Accounts.evaluatePrf(activity, "tempo.xdan.cc", credId))

        Accounts.testGetPasskeyJsonOverride = { _, _ -> throw GetCredentialCancellationException("Cancelled") }
        assertNull(Accounts.evaluatePrf(activity, "tempo.xdan.cc", credId))
    }

    @Test
    fun regenerateRecoveryCodeOmitsCreateOnly() = runBlocking {
        var capturedPayload: JSONObject? = null
        Accounts.testHttpOverride = { method, path, json, _, _, _ ->
            assertEquals("PUT", method)
            assertEquals("/me/vault-key", path)
            capturedPayload = json
            Triple(204, ByteArray(0), emptyMap())
        }

        val code = Accounts.regenerateRecoveryCode(SignedIn("acc-1", "sess-1", ShareCrypto.newKey()))
        assertTrue(code.isNotBlank())
        val payload = requireNotNull(capturedPayload)
        assertTrue(payload.getString("wrapped").isNotEmpty())
        assertFalse(payload.has("createOnly"))
        assertFalse(payload.has("credentialId"))
    }

    @Test
    fun addPasskeyEvaluatesPrfFallbackAndWrapsVault() = runBlocking {
        val credId = b64.encodeToString(byteArrayOf(41, 42, 43, 44, 45, 46, 47, 48))
        val prfBytes = ByteArray(32) { 11 }
        var capturedPostBody: JSONObject? = null
        Accounts.testHttpOverride = { method, path, json, _, _, _ ->
            when {
                method == "POST" && path == "/auth/challenge" -> Triple(
                    200,
                    JSONObject()
                        .put("challengeId", "ch-add")
                        .put("challenge", b64.encodeToString(ByteArray(16) { 4 }))
                        .put("rpId", "tempo.xdan.cc")
                        .put("userId", "user-add")
                        .toString()
                        .toByteArray(),
                    emptyMap(),
                )
                method == "POST" && path == "/me/passkeys" -> {
                    capturedPostBody = json
                    Triple(
                        201,
                        JSONObject()
                            .put("id", credId)
                            .put("label", "Phone 2")
                            .put("createdAt", 1_700_000_000_000L)
                            .toString()
                            .toByteArray(),
                        emptyMap(),
                    )
                }
                else -> throw AssertionError("Unexpected HTTP call: $method $path")
            }
        }
        Accounts.testCreatePasskeyJsonOverride = { _, _ -> registrationJson(credId, prfEnabled = true) }
        Accounts.testGetPasskeyJsonOverride = { _, _ -> assertionJson(credId, prfBytes) }

        val info = Accounts.addPasskey(activity, SignedIn("acc-1", "sess-1", ShareCrypto.newKey()), "Phone 2")
        assertTrue(info.hasWrappedVault)
        val postBody = requireNotNull(capturedPostBody)
        assertTrue(postBody.optString("wrappedVault").isNotEmpty())
    }
}
