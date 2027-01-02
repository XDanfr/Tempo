package cc.xdan.tempo.account

import android.app.Activity
import android.content.Context
import androidx.credentials.CreatePublicKeyCredentialRequest
import androidx.credentials.CreatePublicKeyCredentialResponse
import androidx.credentials.CredentialManager
import androidx.credentials.GetCredentialRequest
import androidx.credentials.GetPublicKeyCredentialOption
import androidx.credentials.PublicKeyCredential
import androidx.credentials.exceptions.CreateCredentialCancellationException
import androidx.credentials.exceptions.GetCredentialCancellationException
import android.util.Log
import androidx.credentials.exceptions.NoCredentialException
import cc.xdan.tempo.data.IdentityCrypto
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareLink
import cc.xdan.tempo.share.ShareClient
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.withContext
import org.json.JSONArray
import org.json.JSONObject
import java.net.HttpURLConnection
import java.net.URL
import java.security.MessageDigest
import java.util.Base64
import javax.crypto.SecretKeyFactory
import javax.crypto.spec.PBEKeySpec

/**
 * What's kept on the device for an account. [vaultKey] encrypts the cloud copy and the profile; it comes from
 * the passkey (PRF) or a recovery code, so the server never has it. Null until unlocked on this device.
 */
data class SignedIn(val accountId: String, val session: String, val vaultKey: String?)

/** The profile friends see, stored on the server only as ciphertext. [link] is the timetable shared with friends. */
data class Profile(val name: String, val level: Int, val achievements: Int, val link: cc.xdan.tempo.data.ShareLink? = null) {
    fun toJson(): ByteArray = JSONObject().put("name", name.take(40)).put("level", level).put("achievements", achievements)
        .apply { link?.let { put("link", JSONObject().put("id", it.id).put("key", it.key)) } }.toString().toByteArray()
    companion object {
        fun fromJson(bytes: ByteArray) = JSONObject(String(bytes)).let { j ->
            Profile(j.optString("name"), j.optInt("level", 1), j.optInt("achievements"),
                j.optJSONObject("link")?.let { cc.xdan.tempo.data.ShareLink(it.getString("id"), it.getString("key")) })
        }
    }
}

object AccountStore {
    private const val ENC_SESSION = "enc_session"
    private const val ENC_VAULT_KEY = "enc_vaultKey"
    private const val ROTATED_AT = "sessionRotatedAt"

    private class CachedAccount(
        val accountId: String,
        val rawSession: String?,
        val rawVaultKey: String?,
        val signedIn: SignedIn?,
    )

    @Volatile
    private var cached: CachedAccount? = null

    private fun prefs(context: Context) = context.getSharedPreferences("account", Context.MODE_PRIVATE)
    fun current(context: Context): SignedIn? = prefs(context).let { p ->
        val id = p.getString("accountId", null) ?: run {
            cached = null
            return null
        }
        val rawSession = p.getString(ENC_SESSION, null)
        val rawVaultKey = p.getString(ENC_VAULT_KEY, null)
        if (!p.contains("session") && !p.contains("vaultKey")) {
            cached?.let { entry ->
                if (entry.accountId == id && entry.rawSession == rawSession && entry.rawVaultKey == rawVaultKey) {
                    return entry.signedIn
                }
            }
        }
        val session = SecretPrefs.getOrMigrate(p, ENC_SESSION, "session")
        val vaultKey = if (session != null) SecretPrefs.getOrMigrate(p, ENC_VAULT_KEY, "vaultKey") else null
        val signedIn = session?.let { SignedIn(id, it, vaultKey) }
        val finalRawSession = p.getString(ENC_SESSION, null)
        val finalRawVaultKey = if (session != null) p.getString(ENC_VAULT_KEY, null) else rawVaultKey
        cached = CachedAccount(id, finalRawSession, finalRawVaultKey, signedIn)
        signedIn
    }
    fun save(context: Context, account: SignedIn) {
        val p = prefs(context)
        val sealedSession = SecretPrefs.seal(ENC_SESSION, account.session)
        val sealedVaultKey = account.vaultKey?.let { SecretPrefs.seal(ENC_VAULT_KEY, it) }
        p.edit().apply {
            putString("accountId", account.accountId)
            putString(ENC_SESSION, sealedSession)
            remove("session")
            if (sealedVaultKey == null) remove(ENC_VAULT_KEY) else putString(ENC_VAULT_KEY, sealedVaultKey)
            remove("vaultKey")
            if (!p.contains(ROTATED_AT)) putLong(ROTATED_AT, System.currentTimeMillis())
            remove("profileKey")
        }.apply()
        cached = CachedAccount(account.accountId, sealedSession, sealedVaultKey, account)
        ShareClient.session = account.session
        FriendNotifications.ensureScheduled(context)
    }
    fun sessionRotatedAt(context: Context): Long = prefs(context).getLong(ROTATED_AT, 0L)
    fun updateSession(context: Context, newSession: String) {
        val current = current(context) ?: return
        val sealedSession = SecretPrefs.seal(ENC_SESSION, newSession)
        val p = prefs(context)
        p.edit().apply {
            putString(ENC_SESSION, sealedSession)
            remove("session")
            putLong(ROTATED_AT, System.currentTimeMillis())
        }.apply()
        val updated = current.copy(session = newSession)
        cached = CachedAccount(updated.accountId, sealedSession, p.getString(ENC_VAULT_KEY, null), updated)
        ShareClient.session = newSession
    }
    fun clear(context: Context) {
        val accountId = prefs(context).getString("accountId", null)
        cached = null
        prefs(context).edit().clear().apply(); ShareClient.session = null
        SocialCache.clear()
        cc.xdan.tempo.plus.AccountStatusStore.clear(context)
        if (accountId != null) {
            ChatClient.clear(context, accountId)
            Accounts.clearIdentityPublishThrottle(context, accountId)
            KeyExchange.clearThrottle(context, accountId)
        } else {
            ChatClient.clear()
        }
        FriendNotifications.ensureScheduled(context)
    }
    /** Call once at start so shares made while signed in are account-owned. */
    fun restore(context: Context) { ShareClient.session = current(context)?.session }
}

/** Friendly failure; [cancelled] when the person closed the passkey prompt. */
class AccountException(message: String, val cancelled: Boolean = false) : Exception(message)

/**
 * Result of signing up or in. [recoveryCode] is a new code to show once;
 * [needsRecoveryCode] is set when this device must enter the account's recovery code to unlock the vault;
 * [needsRecoverySetup] when no recovery code exists yet and this sign-in couldn't unlock the vault.
 */
data class AccountResult(
    val account: SignedIn,
    val recoveryCode: String? = null,
    val needsRecoveryCode: String? = null,
    /** Signed in, but the existing vault can't be unlocked from this sign-in
     *  (no PRF returned and no recovery code exists yet). No new key was
     *  created; the user must make a recovery code on a device that can
     *  already unlock, then sign in again. */
    val needsRecoverySetup: Boolean = false,
)

/** Passkey sign-up and sign-in against tempo.xdan.cc, the vault key, and the account's encrypted profile. */
object Accounts {
    private const val API = "https://${ShareLink.HOST}/api"
    private val b64 = Base64.getUrlEncoder().withoutPadding()
    private val unb64 = Base64.getUrlDecoder()
    /** Fixed PRF input: the passkey turns it into a secret only it can reproduce. */
    private val prfSalt = b64.encodeToString(MessageDigest.getInstance("SHA-256").digest("tempo-vault-v1".toByteArray()))
    /** Generic warning only — never key material. Guarded for JVM unit tests. */
    private fun warnLog(message: String) {
        runCatching { Log.w("Tempo", message) }
    }
    private fun prfExtension() = JSONObject().put("prf", JSONObject().put("eval", JSONObject().put("first", prfSalt)))

    /** Test-only hooks for JVM/Robolectric unit tests where network / CredentialManager are absent. */
    @Volatile
    internal var testHttpOverride: (suspend (String, String, JSONObject?, ByteArray?, String?, Map<String, String>) -> Triple<Int, ByteArray, Map<String, List<String>>>)? = null
    @Volatile
    internal var testCreatePasskeyJsonOverride: (suspend (Activity, String) -> String)? = null
    @Volatile
    internal var testGetPasskeyJsonOverride: (suspend (Activity, String) -> String?)? = null

    internal suspend fun call(method: String, path: String, json: JSONObject? = null, bytes: ByteArray? = null, session: String? = null,
        headers: Map<String, String> = emptyMap()): Triple<Int, ByteArray, Map<String, List<String>>> = withContext(Dispatchers.IO) {
        testHttpOverride?.let { return@withContext it(method, path, json, bytes, session, headers) }
        val connection = URL(API + path).openConnection() as HttpURLConnection
        try {
            connection.requestMethod = method
            connection.connectTimeout = 15_000; connection.readTimeout = 30_000
            connection.setRequestProperty("User-Agent", "Tempo-Android")
            session?.let { connection.setRequestProperty("X-Tempo-Session", it) }
            headers.forEach { (k, v) -> connection.setRequestProperty(k, v) }
            val body = json?.toString()?.toByteArray() ?: bytes
            if (body != null) {
                connection.doOutput = true
                connection.setRequestProperty("Content-Type", if (json != null) "application/json" else "application/octet-stream")
                connection.outputStream.use { it.write(body) }
            }
            val code = connection.responseCode
            Triple(code, (if (code >= 400) connection.errorStream else connection.inputStream)?.use { it.readBytes() } ?: ByteArray(0), connection.headerFields.filterKeys { it != null })
        } catch (e: java.io.IOException) {
            throw AccountException("Couldn't reach Tempo. Check your connection and try again.")
        } finally { connection.disconnect() }
    }
    internal suspend fun callJsonWithHeaders(method: String, path: String, json: JSONObject? = null, session: String? = null,
        headers: Map<String, String> = emptyMap()): Triple<Int, String, Map<String, List<String>>> =
        call(method, path, json, session = session, headers = headers).let { Triple(it.first, String(it.second), it.third) }

    internal suspend fun callJson(method: String, path: String, json: JSONObject? = null, session: String? = null): Pair<Int, String> =
        call(method, path, json, session = session).let { it.first to String(it.second) }

    internal fun fail(code: Int, body: String): Nothing =
        throw AccountException(runCatching { JSONObject(body).getString("error") }.getOrNull() ?: "Something went wrong (error $code). Try again.")

    private suspend fun challenge(kind: String, session: String? = null): JSONObject {
        val (code, body) = callJson("POST", "/auth/challenge", JSONObject().put("kind", kind), session = session)
        if (code != 200) fail(code, body)
        return JSONObject(body)
    }

    private fun deviceName(): String =
        listOf(android.os.Build.MANUFACTURER, android.os.Build.MODEL)
            .filter { !it.isNullOrBlank() && it != "unknown" }
            .joinToString(" ")
            .trim()
            .take(48)
            .ifBlank { "Android device" }

    private fun prfResult(credential: JSONObject): ByteArray? = credential.optJSONObject("clientExtensionResults")?.optJSONObject("prf")
        ?.optJSONObject("results")?.optString("first")?.takeIf { it.isNotEmpty() }?.let { unb64.decode(it) }
    /** Key that wraps the vault key, from the passkey's PRF output. */
    private fun wrapKey(prf: ByteArray) = b64.encodeToString(MessageDigest.getInstance("SHA-256").digest(prf + "tempo-wrap".toByteArray()))
    /** Key that wraps the vault key, from a recovery code. Slow on purpose. */
    internal fun recoveryKey(code: String, accountId: String): String {
        val clean = code.uppercase().filter { it.isLetterOrDigit() }
        val spec = PBEKeySpec(clean.toCharArray(), accountId.toByteArray(), 210_000, 256)
        return b64.encodeToString(SecretKeyFactory.getInstance("PBKDF2WithHmacSHA256").generateSecret(spec).encoded)
    }
    internal fun newRecoveryCode(): String {
        val alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789"
        val random = java.security.SecureRandom()
        return (1..20).map { alphabet[random.nextInt(alphabet.length)] }.chunked(5).joinToString("-") { it.joinToString("") }
    }
    internal fun wrap(vaultKey: String, key: String) = b64.encodeToString(ShareCrypto.seal(vaultKey.toByteArray(), key))
    private fun unwrap(wrapped: String, key: String) = String(ShareCrypto.open(unb64.decode(wrapped), key))

    private suspend fun putVaultKey(session: String, wrapped: String, credentialId: String?, createOnly: Boolean = false) {
        val payload = JSONObject().put("wrapped", wrapped).apply {
            if (credentialId != null) put("credentialId", credentialId)
            else if (createOnly) put("createOnly", true)
        }
        val (code, body) = callJson("PUT", "/me/vault-key", payload, session)
        if (code != 204) fail(code, body)
    }

    /** Evaluates PRF locally against only [credentialId] without calling `/auth/challenge` or `/auth/login`. */
    internal suspend fun evaluatePrf(activity: Activity, rpId: String, credentialId: String): ByteArray? {
        val challenge = ByteArray(32).also { java.security.SecureRandom().nextBytes(it) }
        val request = JSONObject()
            .put("challenge", b64.encodeToString(challenge))
            .put("rpId", rpId)
            .put("timeout", 120_000)
            .put("userVerification", "required")
            .put(
                "allowCredentials",
                JSONArray().put(
                    JSONObject()
                        .put("type", "public-key")
                        .put("id", credentialId),
                ),
            )
            .put("extensions", prfExtension())
        val responseJson = try {
            val override = testGetPasskeyJsonOverride
            if (override != null) {
                override(activity, request.toString())
            } else {
                (CredentialManager.create(activity).getCredential(
                    activity,
                    GetCredentialRequest(listOf(GetPublicKeyCredentialOption(request.toString()))),
                ).credential as? PublicKeyCredential)?.authenticationResponseJson
            }
        } catch (_: GetCredentialCancellationException) {
            return null
        } catch (_: Exception) {
            return null
        } ?: return null
        val credential = runCatching { JSONObject(responseJson) }.getOrNull() ?: return null
        if (credential.optString("id") != credentialId) return null
        return prfResult(credential)
    }

    /** Runs a passkey assertion with PRF; returns the server's answer, the credential ID and the PRF secret if any. */
    private suspend fun assert(activity: Activity): Triple<JSONObject, String, ByteArray?> {
        val c = challenge("login")
        val request = JSONObject().put("challenge", c.getString("challenge")).put("rpId", c.getString("rpId"))
            .put("timeout", 120_000).put("userVerification", "required").put("allowCredentials", JSONArray()).put("extensions", prfExtension())
        val result = try {
            CredentialManager.create(activity).getCredential(activity, GetCredentialRequest(listOf(GetPublicKeyCredentialOption(request.toString()))))
        } catch (e: GetCredentialCancellationException) { throw AccountException("Cancelled", cancelled = true) }
        catch (e: NoCredentialException) { throw AccountException("No Tempo passkey on this device. Create an account first.") }
        catch (e: Exception) { throw AccountException("Couldn't sign in: ${e.message ?: "try again"}") }
        val credential = JSONObject((result.credential as? PublicKeyCredential)?.authenticationResponseJson ?: throw AccountException("That wasn't a passkey"))
        val id = credential.getString("id")
        val (code, body) = callJson(
            "POST",
            "/auth/login",
            JSONObject()
                .put("challengeId", c.getString("challengeId"))
                .put("credentialId", id)
                .put("deviceName", deviceName())
                .put("response", credential.getJSONObject("response").put("id", id)),
        )
        if (code != 200) fail(code, body)
        return Triple(JSONObject(body), id, prfResult(credential))
    }

    /**
     * Gives a signed-in account a vault key. Always wrapped by a new recovery
     * code, and by the passkey's PRF secret too when available: cross-device
     * (QR) passkey sign-in returns no PRF secret, so a PRF-only account could
     * never unlock its vault on another device.
     */
    private suspend fun newVault(accountId: String, session: String, credentialId: String, prf: ByteArray?): AccountResult {
        val vaultKey = ShareCrypto.newKey()
        val code = newRecoveryCode()
        putVaultKey(session, wrap(vaultKey, recoveryKey(code, accountId)), null, createOnly = true)
        if (prf != null) putVaultKey(session, wrap(vaultKey, wrapKey(prf)), credentialId)
        return AccountResult(SignedIn(accountId, session, vaultKey), recoveryCode = code)
    }

    /** Creates a passkey and an account, with its vault key ready. [name] labels the passkey. */
    suspend fun create(activity: Activity, name: String): AccountResult {
        val c = challenge("register")
        val label = deviceName()
        val request = JSONObject()
            .put("challenge", c.getString("challenge"))
            .put("rp", JSONObject().put("id", c.getString("rpId")).put("name", "Tempo"))
            .put("user", JSONObject().put("id", c.getString("userId")).put("name", name.ifBlank { "Tempo" }).put("displayName", name.ifBlank { "Tempo" }))
            .put("pubKeyCredParams", JSONArray().put(JSONObject().put("type", "public-key").put("alg", -7)).put(JSONObject().put("type", "public-key").put("alg", -257)))
            .put("timeout", 120_000)
            .put("attestation", "none")
            .put("authenticatorSelection", JSONObject().put("residentKey", "required").put("requireResidentKey", true).put("userVerification", "required"))
            .put("extensions", prfExtension())
        val registrationJson = try {
            testCreatePasskeyJsonOverride?.invoke(activity, request.toString())
                ?: (CredentialManager.create(activity).createCredential(activity, CreatePublicKeyCredentialRequest(request.toString())) as CreatePublicKeyCredentialResponse).registrationResponseJson
        } catch (e: CreateCredentialCancellationException) { throw AccountException("Cancelled", cancelled = true) }
        catch (e: Exception) { throw AccountException("Couldn't create a passkey: ${e.message ?: "try again"}") }
        val credential = JSONObject(registrationJson)
        val id = credential.getString("id")
        val (code, body) = callJson(
            "POST",
            "/auth/register",
            JSONObject()
                .put("challengeId", c.getString("challengeId"))
                .put("label", label)
                .put("deviceName", label)
                .put("response", credential.getJSONObject("response").put("id", id)),
        )
        if (code != 201) fail(code, body)
        val json = JSONObject(body)
        val accountId = json.getString("accountId"); val session = json.getString("session")
        // Some providers only give the PRF secret when signing in, not when creating; ask once more if it supports PRF.
        var prf = prfResult(credential)
        val supportsPrf = credential.optJSONObject("clientExtensionResults")?.optJSONObject("prf")?.optBoolean("enabled") == true
        if (prf == null && supportsPrf) prf = evaluatePrf(activity, c.getString("rpId"), id)
        return newVault(accountId, session, id, prf)
    }

    /** Signs in with a passkey and unlocks the vault key on this device when it can. */
    suspend fun signIn(activity: Activity): AccountResult {
        val (json, credentialId, prf) = assert(activity)
        val accountId = json.getString("accountId"); val session = json.getString("session")
        val wrapped = json.optString("wrappedVault").takeIf { it.isNotEmpty() && it != "null" }
        val recovery = json.optString("recoveryVault").takeIf { it.isNotEmpty() && it != "null" }
        if (wrapped != null && prf != null) return AccountResult(SignedIn(accountId, session, unwrap(wrapped, wrapKey(prf))))
        if (recovery != null) return AccountResult(SignedIn(accountId, session, null), needsRecoveryCode = recovery)
        // Never mint a new key over an existing vault: it could never decrypt
        // the stored blob, and uploading its recovery wrapping would orphan
        // the real one. This happens when an account created with a PRF
        // passkey (so no recovery code was ever made) signs in cross-device,
        // where no PRF secret comes back.
        val hasVault = json.optBoolean("hasVault") || json.optBoolean("hasWrappedVault") || wrapped != null
        if (hasVault) return AccountResult(SignedIn(accountId, session, null), needsRecoverySetup = true)
        // An account from before cloud saving: set its vault up now.
        return newVault(accountId, session, credentialId, prf)
    }

    /** Unlocks the vault key with the account's recovery code. */
    fun unlockWithCode(account: SignedIn, wrapped: String, code: String): SignedIn = try {
        account.copy(vaultKey = unwrap(wrapped, recoveryKey(code, account.accountId)))
    } catch (e: Exception) { throw AccountException("That recovery code doesn't match. Check it and try again.") }

    /** Key for the profile, shared with friends. Derived from the vault key, which itself is never shared. */
    fun profileKey(account: SignedIn): String? = account.vaultKey?.let { ShareCrypto.profileKey(it) }

    internal const val IDENTITY_PUBLISH_OK_TTL_MS = 24L * 60 * 60 * 1000L
    internal const val IDENTITY_PUBLISH_RETRY_TTL_MS = 15L * 60 * 1000L
    private const val IDENTITY_PUBLISH_PREFS = "identity-publish"

    private fun identityPublishPrefs(context: Context) =
        context.getSharedPreferences(IDENTITY_PUBLISH_PREFS, Context.MODE_PRIVATE)

    internal fun identityFingerprint(accountId: String, publicKey: String): String =
        b64.encodeToString(MessageDigest.getInstance("SHA-256").digest("$accountId:$publicKey".toByteArray()))

    fun clearIdentityPublishThrottle(context: Context, accountId: String? = null) {
        val prefs = identityPublishPrefs(context)
        if (accountId == null) {
            prefs.edit().clear().apply()
        } else {
            prefs.edit()
                .remove("ts:$accountId")
                .remove("ok:$accountId")
                .remove("fp:$accountId")
                .apply()
        }
    }

    /**
     * Publishes this account's X25519 identity public key (derived from the
     * vault key; the seed never leaves the device) so friends and group
     * members can seal key wraps to it. Fire-and-forget: never throws and
     * must never block sign-in. Returns false without publishing when the
     * vault is locked/blocked (there is nothing correct to publish), on an
     * old server without identity support (404, retry on a later sync), and
     * on 409 — a different key is already published (first-write-wins
     * server-side), which is logged and never overwritten.
     *
     * When [context] is provided, persists the last publish timestamp,
     * outcome, and identity fingerprint (`accountId` + public key) per
     * account so unchanged identities are not re-published on every
     * background wake (24h TTL after success, 15m TTL after failure/conflict).
     */
    suspend fun publishIdentity(
        account: SignedIn,
        context: Context? = null,
        force: Boolean = false,
        nowMs: () -> Long = { System.currentTimeMillis() },
    ): Boolean {
        val vaultKey = account.vaultKey ?: return false
        val publicKey = runCatching { IdentityCrypto.identityPublicKey(vaultKey) }.getOrNull() ?: return false
        val fingerprint = identityFingerprint(account.accountId, publicKey)
        val prefs = context?.let { identityPublishPrefs(it) }
        val now = nowMs()
        if (prefs != null && !force) {
            val savedFp = prefs.getString("fp:${account.accountId}", null)
            val savedAt = prefs.getLong("ts:${account.accountId}", 0L)
            val savedOk = prefs.getBoolean("ok:${account.accountId}", false)
            if (savedFp == fingerprint && savedAt > 0L) {
                val ttl = if (savedOk) IDENTITY_PUBLISH_OK_TTL_MS else IDENTITY_PUBLISH_RETRY_TTL_MS
                val elapsed = now - savedAt
                if (elapsed in 0 until ttl) {
                    return savedOk
                }
            }
        }
        val published = try {
            val (code, _) = callJson("PUT", "/me/identity", JSONObject().put("publicKey", publicKey), account.session)
            when (code) {
                204, 200 -> true
                404 -> false // Old server: identity exchange unavailable yet.
                409 -> {
                    warnLog("A different identity key is already published for this account; keeping the existing one.")
                    false
                }
                else -> false
            }
        } catch (e: Exception) {
            false
        }
        prefs?.edit()
            ?.putLong("ts:${account.accountId}", now)
            ?.putBoolean("ok:${account.accountId}", published)
            ?.putString("fp:${account.accountId}", fingerprint)
            ?.apply()
        return published
    }

    suspend fun saveProfile(account: SignedIn, profile: Profile) {
        val key = profileKey(account) ?: return
        val (code, body) = call("PUT", "/me/profile", bytes = ShareCrypto.seal(profile.toJson(), key), session = account.session)
        if (code != 204) fail(code, String(body))
    }

    /** IDs of links this account owns. */
    suspend fun ownedShares(account: SignedIn): Set<String> {
        val (code, body) = callJson("GET", "/me", session = account.session)
        if (code != 200) fail(code, body)
        val ids = JSONObject(body).getJSONArray("shares")
        return (0 until ids.length()).map { ids.getString(it) }.toSet()
    }

    /** The cloud copy: revision and ciphertext, or null when nothing is saved yet. */
    suspend fun getVault(account: SignedIn): Pair<Long, ByteArray>? {
        val (code, body, headers) = call("GET", "/me/vault", session = account.session)
        if (code == 404) return null
        if (code != 200) fail(code, String(body))
        return (headers.entries.firstOrNull { it.key.equals("x-tempo-rev", true) }?.value?.firstOrNull()?.toLongOrNull() ?: 0L) to body
    }
    /** Saves the cloud copy if [rev] is still the latest; returns the new revision, or null when another device saved first. */
    suspend fun putVault(account: SignedIn, rev: Long, body: ByteArray): Long? {
        val (code, response) = call("PUT", "/me/vault", bytes = body, session = account.session, headers = mapOf("X-Tempo-Rev" to rev.toString()))
        if (code == 412) return null
        if (code != 200) fail(code, String(response))
        return JSONObject(String(response)).getLong("rev")
    }

    // ---- Friends ----
    data class Person(
        val accountId: String,
        val profile: Profile?,
        val handle: String? = null,
        val displayName: String? = null,
        /** Published X25519 identity public key; null on old clients/servers. */
        val identityPub: String? = null,
        /** Server-issued profile badges (admin, og, early_supporter, plus, etc.). */
        val badges: List<String> = emptyList(),
    )
    data class Request(
        val id: String,
        val accountId: String,
        val profileKey: String?,
        val profile: Profile?,
        val handle: String? = null,
        val displayName: String? = null,
        val identityPub: String? = null,
        val badges: List<String> = emptyList(),
    )
    data class Friends(val friends: List<Person>, val incoming: List<Request>, val outgoing: Set<String>)
    data class HandleProfile(
        val accountId: String,
        val handle: String,
        val displayName: String,
        val isFriend: Boolean = false,
        val isSelf: Boolean = false,
        val outgoingRequest: Boolean = false,
        val identityPub: String? = null,
        val badges: List<String> = emptyList(),
    )

    private fun openProfile(blob: String?, key: String?): Profile? =
        if (blob == null || key == null || blob == "null") null else runCatching { Profile.fromJson(ShareCrypto.open(unb64.decode(blob), key)) }.getOrNull()

    private fun JSONObject.optCleanString(field: String): String? =
        optString(field).takeIf { it.isNotBlank() && it != "null" }

    /** Identity public key from a server object; absent/invalid on old servers or clients. */
    private fun JSONObject.optIdentityPub(): String? =
        optCleanString("identityPub")?.takeIf { IdentityCrypto.isValidKeyB64(it) }

    private fun JSONObject.optBadges(): List<String> =
        cc.xdan.tempo.plus.AccountStatusClient.parseStringArray(optJSONArray("badges"))

    /** A new invite link; the fragment carries this account's profile key, so only people you send it to can read your profile. */
    suspend fun invite(account: SignedIn): String {
        val key = profileKey(account) ?: throw AccountException("Unlock cloud saving first.")
        val (code, body) = callJson("POST", "/friends/invite", JSONObject(), account.session)
        if (code != 201) fail(code, body)
        return "https://${ShareLink.HOST}/f/${JSONObject(body).getString("inviteId")}#k=$key"
    }

    /** Sends a friend request from an invite link. Returns the inviter's account ID and profile key. */
    suspend fun request(account: SignedIn, inviteId: String, theirKey: String): String {
        val mine = profileKey(account) ?: throw AccountException("Unlock cloud saving first.")
        val payload = b64.encodeToString(ShareCrypto.seal(mine.toByteArray(), theirKey))
        val (code, body) = callJson("POST", "/friends/request", JSONObject().put("inviteId", inviteId).put("payload", payload), account.session)
        if (code != 200 && code != 201) fail(code, body)
        return JSONObject(body).getString("accountId")
    }

    /** Friends and requests, with profiles decrypted using the keys this device knows. */
    suspend fun friends(account: SignedIn, keys: Map<String, String>): Friends {
        val mine = profileKey(account)
        val (code, body) = callJson("GET", "/friends", session = account.session)
        if (code != 200) fail(code, body)
        val json = JSONObject(body)
        val friends = json.getJSONArray("friends").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }
            .map { obj ->
                val id = obj.getString("accountId")
                val handle = obj.optCleanString("handle")
                val displayName = obj.optCleanString("displayName")
                val prof = openProfile(obj.optString("profile"), keys[id])
                    ?: displayName?.let { Profile(it, 1, 0, null) }
                Person(id, prof, handle, displayName, obj.optIdentityPub(), obj.optBadges())
            }
        val incoming = json.getJSONArray("incoming").let { a -> (0 until a.length()).map { a.getJSONObject(it) } }.map { r ->
            val payload = r.optString("payload").takeIf { it.isNotEmpty() && it != "null" }
            val theirKey = when {
                payload == null -> null
                IdentityCrypto.isSealedWire(payload) -> {
                    // Handle request: profile key sealed to my identity key. A
                    // failed open is not fatal — after accept, both sides'
                    // reconcilers deposit profile-key wraps in both directions
                    // (the request payload is only a fast path).
                    account.vaultKey?.let { vaultKey ->
                        runCatching {
                            IdentityCrypto.openSealed(
                                IdentityCrypto.identitySeed(vaultKey), payload,
                                IdentityCrypto.KIND_PROFILE_KEY, r.getString("accountId"), account.accountId, "",
                            )
                        }.getOrNull()
                    }
                }
                else -> mine?.let { k ->
                    // Legacy invite request: profile key sealed under my profile key.
                    runCatching { String(ShareCrypto.open(unb64.decode(payload), k)) }.getOrNull()
                        ?.takeIf { IdentityCrypto.isValidKeyB64(it) }
                }
            }
            val handle = r.optCleanString("handle")
            val displayName = r.optCleanString("displayName")
            val prof = openProfile(r.optString("profile"), theirKey)
                ?: displayName?.let { Profile(it, 1, 0, null) }
            Request(r.getString("id"), r.getString("accountId"), theirKey, prof, handle, displayName, r.optIdentityPub(), r.optBadges())
        }
        val outgoing = json.getJSONArray("outgoing").let { a -> (0 until a.length()).map { a.getJSONObject(it).getString("accountId") }.toSet() }
        return Friends(friends, incoming, outgoing)
    }

    suspend fun accept(account: SignedIn, requestId: String) {
        val (code, body) = callJson("POST", "/friends/accept/$requestId", JSONObject(), account.session)
        if (code != 200) fail(code, body)
    }

    /** Unfriend, decline or cancel. */
    suspend fun removeFriend(account: SignedIn, accountId: String) {
        val (code, body) = callJson("POST", "/friends/remove/$accountId", JSONObject(), account.session)
        if (code != 204) fail(code, body)
    }

    // ---- Handles ----
    fun normalizeHandle(raw: String): String = raw.trim().removePrefix("@").lowercase()

    suspend fun myHandle(account: SignedIn): String? {
        val (code, body) = callJson("GET", "/handles/me", session = account.session)
        if (code != 200) fail(code, body)
        return JSONObject(body).optString("handle").takeIf { it.isNotBlank() && it != "null" }
    }

    suspend fun setHandle(account: SignedIn, handle: String, displayName: String): String {
        val clean = normalizeHandle(handle)
        val (code, body) = callJson(
            "PUT",
            "/handles/me",
            JSONObject().put("handle", clean).put("displayName", displayName.trim().take(40).ifBlank { "Tempo user" }),
            account.session,
        )
        if (code != 200) fail(code, body)
        return JSONObject(body).getString("handle")
    }

    suspend fun lookupHandle(account: SignedIn, handle: String): HandleProfile? {
        val clean = normalizeHandle(handle)
        if (clean.isEmpty()) return null
        val encoded = java.net.URLEncoder.encode(clean, "UTF-8")
        val (code, body) = callJson("GET", "/handles/$encoded", session = account.session)
        if (code == 404) return null
        if (code != 200) fail(code, body)
        val j = JSONObject(body)
        return HandleProfile(
            accountId = j.getString("accountId"),
            handle = j.getString("handle"),
            displayName = j.getString("displayName"),
            isFriend = j.optBoolean("isFriend"),
            isSelf = j.optBoolean("isSelf"),
            outgoingRequest = j.optBoolean("outgoingRequest"),
            identityPub = j.optIdentityPub(),
            badges = j.optBadges(),
        )
    }

    /**
     * Sealed profile-key payload for a handle request, or null when the
     * recipient has not published an identity key (old client/server) or this
     * vault is locked. The request then goes out with no payload exactly as
     * before; the key-exchange reconciler heals it after they update.
     */
    internal fun sealedProfilePayload(account: SignedIn, recipient: HandleProfile?): String? {
        val pub = recipient?.identityPub?.takeIf { IdentityCrypto.isValidKeyB64(it) } ?: return null
        val mine = profileKey(account) ?: return null
        return runCatching {
            IdentityCrypto.sealKey(
                pub, IdentityCrypto.KIND_PROFILE_KEY, account.accountId, recipient.accountId, "", mine,
            )
        }.getOrNull()
    }

    suspend fun requestByHandle(account: SignedIn, handle: String, recipient: HandleProfile? = null): String {
        val clean = normalizeHandle(handle)
        // Seal my profile key to the recipient's identity key when known.
        // Lookup/seal failure must not block the request itself.
        val target = recipient ?: runCatching { lookupHandle(account, clean) }.getOrNull()
        val payload = sealedProfilePayload(account, target)
        val request = JSONObject().put("handle", clean).apply { payload?.let { put("payload", it) } }
        val (code, body) = callJson("POST", "/friends/request", request, account.session)
        if (code != 200 && code != 201) fail(code, body)
        return JSONObject(body).getString("accountId")
    }

    // ---- Groups ----
    data class GroupEntry(val name: String, val link: ShareLink? = null) {
        fun toJson(): ByteArray = JSONObject().put("name", name.take(40))
            .apply { link?.let { put("link", JSONObject().put("id", it.id).put("key", it.key)) } }.toString().toByteArray()
        companion object {
            fun fromJson(bytes: ByteArray) = JSONObject(String(bytes)).let { j ->
                GroupEntry(j.optString("name"),
                    j.optJSONObject("link")?.let { ShareLink(it.getString("id"), it.getString("key")) })
            }
        }
    }
    data class GroupMember(
        val accountId: String,
        val entry: GroupEntry?,
        val identityPub: String? = null,
        val handle: String? = null,
        val displayName: String? = null,
    ) {
        /**
         * Member label fallback: entry name -> displayName -> @handle ->
         * "Member". A baked-in entry name of literally "Member" (empty
         * profile name at join) counts as missing when a better label exists.
         */
        fun displayLabel(): String {
            val entryName = entry?.name?.trim()?.takeIf { it.isNotEmpty() }
            if (entryName != null && entryName != "Member") return entryName
            displayName?.trim()?.takeIf { it.isNotEmpty() }?.let { return it }
            handle?.trim()?.takeIf { it.isNotEmpty() }?.let { return "@$it" }
            return entryName ?: "Member"
        }
    }
    data class Group(
        val id: String,
        val name: String,
        val ownerId: String,
        val isOwner: Boolean,
        val rev: Long,
        val members: List<GroupMember>,
        val inviteToken: String? = null,
    )

    private fun openString(blob: String?, key: String?): String? =
        if (blob == null || key == null) null else runCatching { String(ShareCrypto.open(unb64.decode(blob), key)) }.getOrNull()
    private fun openEntry(blob: String?, key: String?): GroupEntry? =
        if (blob == null || key == null) null else runCatching { GroupEntry.fromJson(ShareCrypto.open(unb64.decode(blob), key)) }.getOrNull()

    fun groupInviteLink(groupId: String, groupKey: String, inviteToken: String? = null): String =
        if (!inviteToken.isNullOrBlank()) "https://${ShareLink.HOST}/g/$groupId#k=$groupKey&t=$inviteToken"
        else "https://${ShareLink.HOST}/g/$groupId#k=$groupKey"

    /** Groups this account belongs to, with names and member entries decrypted using known group keys. */
    suspend fun groups(account: SignedIn, keys: Map<String, String>): List<Group> {
        val (code, body) = callJson("GET", "/groups", session = account.session)
        if (code != 200) fail(code, body)
        val arr = JSONObject(body).getJSONArray("groups")
        return (0 until arr.length()).map { i ->
            val g = arr.getJSONObject(i)
            val id = g.getString("id")
            val key = keys[id]
            val name = openString(g.optString("nameBlob"), key)?.ifBlank { null } ?: "Group"
            val mArr = g.getJSONArray("members")
            val members = (0 until mArr.length()).map { j ->
                val m = mArr.getJSONObject(j)
                GroupMember(
                    m.getString("accountId"),
                    openEntry(m.optString("entryBlob"), key),
                    m.optIdentityPub(),
                    m.optCleanString("handle"),
                    m.optCleanString("displayName"),
                )
            }
            Group(
                id = id,
                name = name,
                ownerId = g.getString("ownerId"),
                isOwner = g.optBoolean("isOwner"),
                rev = g.optLong("rev", 1L),
                members = members,
                inviteToken = g.optCleanString("inviteToken"),
            )
        }
    }

    /** Creates an encrypted group and returns `(groupId, groupKey)`. */
    suspend fun createGroup(account: SignedIn, name: String, entry: GroupEntry): Pair<String, String> {
        val groupKey = ShareCrypto.newKey()
        val nameBlob = b64.encodeToString(ShareCrypto.seal(name.trim().take(40).toByteArray(), groupKey))
        val entryBlob = b64.encodeToString(ShareCrypto.seal(entry.toJson(), groupKey))
        val (code, body) = callJson("POST", "/groups", JSONObject().put("nameBlob", nameBlob).put("entryBlob", entryBlob), account.session)
        if (code != 201) fail(code, body)
        return JSONObject(body).getString("id") to groupKey
    }

    suspend fun joinGroup(
        account: SignedIn,
        groupId: String,
        groupKey: String,
        entry: GroupEntry,
        inviteToken: String? = null,
    ) {
        val entryBlob = b64.encodeToString(ShareCrypto.seal(entry.toJson(), groupKey))
        val payload = JSONObject().put("entryBlob", entryBlob).apply {
            if (!inviteToken.isNullOrBlank()) put("inviteToken", inviteToken)
        }
        val (code, body) = callJson("POST", "/groups/$groupId/join", payload, account.session)
        if (code != 200) fail(code, body)
    }

    suspend fun updateGroupEntry(account: SignedIn, groupId: String, groupKey: String, entry: GroupEntry) {
        val entryBlob = b64.encodeToString(ShareCrypto.seal(entry.toJson(), groupKey))
        val (code, body) = callJson("PUT", "/groups/$groupId/entry", JSONObject().put("entryBlob", entryBlob), account.session)
        if (code != 200) fail(code, body)
    }

    /**
     * Refreshes my own encrypted entry in each group when my name has changed
     * since create/join (entry names were previously baked in forever,
     * including the placeholder "Member"). Only groups whose key I hold can
     * be updated; the existing entry link is preserved. Best-effort per
     * group; returns the groups with my entry updated locally so callers
     * render fresh values without a refetch.
     */
    suspend fun refreshOwnGroupEntries(
        account: SignedIn,
        groups: List<Group>,
        keys: Map<String, String>,
        profileName: String?,
    ): List<Group> {
        val name = profileName?.trim()?.takeIf { it.isNotEmpty() && it != "Member" } ?: return groups
        return groups.map { group ->
            val groupKey = keys[group.id] ?: return@map group
            val own = group.members.firstOrNull { it.accountId == account.accountId } ?: return@map group
            if (own.entry?.name == name) return@map group
            val entry = GroupEntry(name, own.entry?.link)
            runCatching { updateGroupEntry(account, group.id, groupKey, entry) }
                .map {
                    group.copy(members = group.members.map { if (it.accountId == account.accountId) it.copy(entry = entry) else it })
                }
                .getOrDefault(group)
        }
    }

    suspend fun leaveGroup(account: SignedIn, groupId: String) {
        val (code, body) = callJson("POST", "/groups/$groupId/leave", JSONObject(), account.session)
        if (code != 204) fail(code, body)
    }

    suspend fun removeGroupMember(account: SignedIn, groupId: String, memberId: String) {
        val (code, body) = callJson("DELETE", "/groups/$groupId/members/$memberId", session = account.session)
        if (code != 204) fail(code, body)
    }

    suspend fun deleteGroup(account: SignedIn, groupId: String) {
        val (code, body) = callJson("DELETE", "/groups/$groupId", session = account.session)
        if (code != 204) fail(code, body)
    }

    // ---- Key wraps (sealed-box mailbox; see KeyExchange) ----

    /** A sealed key wrap addressed to me, as stored by the server. Blob is opaque `x1.…`. */
    data class KeyWrap(val id: String, val fromAccount: String, val kind: String, val contextId: String, val blob: String)

    /** A sealed key wrap to deposit for another account. */
    data class OutgoingWrap(val toAccount: String, val kind: String, val contextId: String, val blob: String)

    /**
     * Result of a wrap deposit batch: per-wrap acceptance in request order,
     * [unavailable] for an old server (404), or accepted == null for a
     * transient failure (no sent-markers recorded, so a later run retries).
     */
    data class PostWrapsResult(val accepted: List<Boolean>?, val unavailable: Boolean = false)

    /** Result of collecting wraps: [unavailable] old server, [rateLimited] retry later. */
    data class GetWrapsResult(val wraps: List<KeyWrap>, val unavailable: Boolean = false, val rateLimited: Boolean = false)

    suspend fun postKeyWraps(account: SignedIn, wraps: List<OutgoingWrap>): PostWrapsResult {
        if (wraps.isEmpty()) return PostWrapsResult(emptyList())
        val payload = JSONObject().put("wraps", JSONArray().apply {
            wraps.forEach { w ->
                put(JSONObject()
                    .put("toAccount", w.toAccount)
                    .put("kind", w.kind)
                    .apply { if (w.contextId.isNotEmpty()) put("contextId", w.contextId) }
                    .put("blob", w.blob))
            }
        })
        val (code, body) = try {
            callJson("POST", "/key-wraps", payload, account.session)
        } catch (e: Exception) {
            return PostWrapsResult(null)
        }
        if (code == 404) return PostWrapsResult(null, unavailable = true)
        if (code != 200 && code != 201 && code != 204) return PostWrapsResult(null)
        if (code == 204) return PostWrapsResult(wraps.map { true })
        val results = runCatching { JSONObject(body).optJSONArray("results") }.getOrNull()
            ?: return PostWrapsResult(wraps.map { true })
        return PostWrapsResult(wraps.indices.map { i ->
            val r = results.optJSONObject(i) ?: return@map false
            when {
                r.has("accepted") -> r.optBoolean("accepted")
                r.has("ok") -> r.optBoolean("ok")
                else -> !r.has("error") || r.isNull("error")
            }
        })
    }

    suspend fun getKeyWraps(account: SignedIn): GetWrapsResult {
        val (code, body) = try {
            callJson("GET", "/key-wraps", session = account.session)
        } catch (e: Exception) {
            return GetWrapsResult(emptyList())
        }
        if (code == 404) return GetWrapsResult(emptyList(), unavailable = true)
        if (code == 429) return GetWrapsResult(emptyList(), rateLimited = true)
        if (code != 200) return GetWrapsResult(emptyList())
        val arr = runCatching { JSONObject(body).optJSONArray("wraps") }.getOrNull()
            ?: return GetWrapsResult(emptyList())
        val wraps = (0 until arr.length()).mapNotNull { i ->
            val w = arr.optJSONObject(i) ?: return@mapNotNull null
            val id = w.optCleanString("id") ?: return@mapNotNull null
            val from = w.optCleanString("fromAccount") ?: return@mapNotNull null
            val kind = w.optCleanString("kind") ?: return@mapNotNull null
            val blob = w.optCleanString("blob") ?: return@mapNotNull null
            KeyWrap(id, from, kind, w.optString("contextId").takeIf { it != "null" } ?: "", blob)
        }
        return GetWrapsResult(wraps)
    }

    /** Acks a collected wrap. Idempotent server-side; failure just re-collects next run. */
    suspend fun ackKeyWrap(account: SignedIn, wrapId: String): Boolean {
        val encoded = java.net.URLEncoder.encode(wrapId, "UTF-8")
        val (code, _) = try {
            callJson("DELETE", "/key-wraps/$encoded", session = account.session)
        } catch (e: Exception) {
            return false
        }
        return code == 204 || code == 200 || code == 404
    }

    // ---- Passkeys, recovery & sessions ----
    data class PasskeyInfo(val id: String, val label: String?, val createdAt: Long, val hasWrappedVault: Boolean)
    data class PasskeysState(val passkeys: List<PasskeyInfo>, val hasRecoveryVault: Boolean)
    data class SessionInfo(
        val id: String,
        val deviceName: String,
        val createdAt: Long,
        val lastUsedAt: Long,
        val expiresAt: Long,
        val current: Boolean,
    )

    suspend fun passkeys(account: SignedIn): PasskeysState {
        val (code, body) = callJson("GET", "/me/passkeys", session = account.session)
        if (code != 200) fail(code, body)
        val j = JSONObject(body)
        val arr = j.getJSONArray("passkeys")
        val list = (0 until arr.length()).map { i ->
            val p = arr.getJSONObject(i)
            PasskeyInfo(
                id = p.getString("id"),
                label = p.optString("label").takeIf { it.isNotBlank() && it != "null" },
                createdAt = p.optLong("createdAt", 0L),
                hasWrappedVault = p.optBoolean("hasWrappedVault", false),
            )
        }
        return PasskeysState(list, j.optBoolean("hasRecoveryVault", false))
    }

    suspend fun addPasskey(activity: Activity, account: SignedIn, label: String = deviceName()): PasskeyInfo {
        val c = challenge("add-passkey", session = account.session)
        val exclude = JSONArray().apply {
            val arr = c.optJSONArray("excludeCredentials") ?: JSONArray()
            for (i in 0 until arr.length()) {
                put(JSONObject().put("type", "public-key").put("id", arr.getString(i)))
            }
        }
        val cleanLabel = label.trim().take(40).ifBlank { deviceName() }
        val request = JSONObject()
            .put("challenge", c.getString("challenge"))
            .put("rp", JSONObject().put("id", c.getString("rpId")).put("name", "Tempo"))
            .put("user", JSONObject().put("id", c.getString("userId")).put("name", "Tempo").put("displayName", "Tempo"))
            .put("pubKeyCredParams", JSONArray().put(JSONObject().put("type", "public-key").put("alg", -7)).put(JSONObject().put("type", "public-key").put("alg", -257)))
            .put("excludeCredentials", exclude)
            .put("timeout", 120_000)
            .put("attestation", "none")
            .put("authenticatorSelection", JSONObject().put("residentKey", "required").put("requireResidentKey", true).put("userVerification", "required"))
            .put("extensions", prfExtension())
        val registrationJson = try {
            testCreatePasskeyJsonOverride?.invoke(activity, request.toString())
                ?: (CredentialManager.create(activity).createCredential(activity, CreatePublicKeyCredentialRequest(request.toString())) as CreatePublicKeyCredentialResponse).registrationResponseJson
        } catch (e: CreateCredentialCancellationException) { throw AccountException("Cancelled", cancelled = true) }
        catch (e: Exception) { throw AccountException("Couldn't add passkey: ${e.message ?: "try again"}") }
        val credential = JSONObject(registrationJson)
        val id = credential.getString("id")
        var prf = prfResult(credential)
        val supportsPrf = credential.optJSONObject("clientExtensionResults")?.optJSONObject("prf")?.optBoolean("enabled") == true
        if (prf == null && supportsPrf && account.vaultKey != null) prf = evaluatePrf(activity, c.getString("rpId"), id)
        val wrappedVault = if (prf != null && account.vaultKey != null) wrap(account.vaultKey, wrapKey(prf)) else null
        val payload = JSONObject()
            .put("challengeId", c.getString("challengeId"))
            .put("label", cleanLabel)
            .put("response", credential.getJSONObject("response").put("id", id))
            .apply { wrappedVault?.let { put("wrappedVault", it) } }
        val (code, body) = callJson("POST", "/me/passkeys", payload, session = account.session)
        if (code != 201) fail(code, body)
        val created = JSONObject(body)
        return PasskeyInfo(
            id = created.getString("id"),
            label = created.optString("label").takeIf { it.isNotBlank() && it != "null" },
            createdAt = created.optLong("createdAt", System.currentTimeMillis()),
            hasWrappedVault = wrappedVault != null,
        )
    }

    suspend fun removePasskey(account: SignedIn, credentialId: String) {
        val (code, body) = callJson("DELETE", "/me/passkeys/$credentialId", session = account.session)
        if (code != 204) fail(code, body)
    }

    /** Generates a new recovery code and rewraps the current vault key on the server. */
    suspend fun regenerateRecoveryCode(account: SignedIn): String {
        val vaultKey = account.vaultKey ?: throw AccountException("Unlock cloud saving first.")
        val code = newRecoveryCode()
        putVaultKey(account.session, wrap(vaultKey, recoveryKey(code, account.accountId)), null)
        return code
    }

    suspend fun sessions(account: SignedIn): List<SessionInfo> {
        val (code, body) = callJson("GET", "/me/sessions", session = account.session)
        if (code != 200) fail(code, body)
        val arr = JSONObject(body).getJSONArray("sessions")
        return (0 until arr.length()).map { i ->
            val s = arr.getJSONObject(i)
            SessionInfo(
                id = s.getString("id"),
                deviceName = s.optString("deviceName", "Android device"),
                createdAt = s.optLong("createdAt", 0L),
                lastUsedAt = s.optLong("lastUsedAt", 0L),
                expiresAt = s.optLong("expiresAt", 0L),
                current = s.optBoolean("current", false),
            )
        }
    }

    suspend fun revokeSession(account: SignedIn, sessionId: String) {
        val (code, body) = callJson("DELETE", "/me/sessions/$sessionId", session = account.session)
        if (code != 204) fail(code, body)
    }

    suspend fun revokeOtherSessions(account: SignedIn) {
        val (code, body) = callJson("DELETE", "/me/sessions", session = account.session)
        if (code != 204) fail(code, body)
    }

    /** Rotates the session token when older than 7 days, persisting the new token in [AccountStore]. */
    suspend fun maybeRotateSession(context: Context, account: SignedIn): SignedIn {
        val age = System.currentTimeMillis() - AccountStore.sessionRotatedAt(context)
        if (age < 7L * 86_400_000L) return account
        val (code, body) = runCatching { callJson("POST", "/me/session/rotate", JSONObject(), session = account.session) }
            .getOrElse { return account }
        if (code == 401) {
            AccountStore.clear(context)
            throw AccountException("Signed out")
        }
        if (code != 200) return account
        val newToken = runCatching { JSONObject(body).getString("session") }.getOrNull() ?: return account
        AccountStore.updateSession(context, newToken)
        return account.copy(session = newToken)
    }

    /** Ends this device's session. */
    suspend fun signOut(account: SignedIn) { runCatching { call("DELETE", "/me/session", session = account.session) } }

    /** Deletes the account, its passkey record, sessions, profile, cloud copy and every link it owns. */
    suspend fun delete(account: SignedIn) {
        val (code, body) = call("DELETE", "/me", session = account.session)
        if (code != 204 && code != 401) fail(code, String(body))
    }
}
