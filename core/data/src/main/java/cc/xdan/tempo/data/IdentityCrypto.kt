package cc.xdan.tempo.data

import kotlinx.serialization.json.Json
import kotlinx.serialization.json.buildJsonObject
import kotlinx.serialization.json.int
import kotlinx.serialization.json.jsonObject
import kotlinx.serialization.json.jsonPrimitive
import kotlinx.serialization.json.put
import org.bouncycastle.math.ec.rfc7748.X25519
import java.security.MessageDigest
import java.security.SecureRandom
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.Mac
import javax.crypto.spec.GCMParameterSpec
import javax.crypto.spec.SecretKeySpec

/**
 * X25519 identity keys and sealed-box key wraps (identity-key plan §5.1/§5.2,
 * Phase 0 spike wired into the app in 0.8.2). Byte-exact behaviour is pinned
 * by the shared vectors in `docs/crypto-vectors.json`, asserted in
 * IdentityCryptoTest and by the web test suite against the same file.
 *
 * X25519 comes from Bouncy Castle's lightweight API
 * (`org.bouncycastle.math.ec.rfc7748.X25519`) on every API level: the
 * platform JCA only exposes XDH from API 33 and minSdk is 26, and one code
 * path means JVM unit tests exercise exactly what runs on device. No JCA
 * provider is registered; only the raw scalar-multiplication classes are
 * reachable, so R8 shrinks the rest of the jar away.
 */
object IdentityCrypto {
    const val KIND_PROFILE_KEY = "profile-key"
    const val KIND_GROUP_KEY = "group-key"

    private const val SEAL_VERSION: Byte = 0x01
    private const val WIRE_PREFIX = "x1."
    private val random = SecureRandom()
    private val encoder = Base64.getUrlEncoder().withoutPadding()
    private val decoder = Base64.getUrlDecoder()
    private val keyPattern = Regex("^[A-Za-z0-9_-]{43}$")

    /** True for a 43-char base64url 32-byte key (profile/group/identity public key). */
    fun isValidKeyB64(value: String?): Boolean = value != null && keyPattern.matches(value)

    /** True for a sealed-box wire payload (`x1.…`), as opposed to a legacy symmetric payload. */
    fun isSealedWire(value: String?): Boolean = value?.startsWith(WIRE_PREFIX) == true

    // ---- X25519 raw-seed API ----

    /** Public key for a raw 32-byte seed: X25519(seed, basepoint u=9). */
    fun x25519Public(seed: ByteArray): ByteArray {
        require(seed.size == X25519.SCALAR_SIZE) { "X25519 seed must be 32 bytes" }
        return ByteArray(X25519.POINT_SIZE).also { X25519.scalarMultBase(seed, 0, it, 0) }
    }

    /**
     * Shared secret X25519(seed, peerPublicKey). Throws if the result is all
     * zero, which happens exactly for small-order peer public keys — such a
     * key would let anyone predict the "secret", so it is never usable.
     */
    fun x25519Shared(seed: ByteArray, peerPublicKey: ByteArray): ByteArray {
        require(seed.size == X25519.SCALAR_SIZE) { "X25519 seed must be 32 bytes" }
        require(peerPublicKey.size == X25519.POINT_SIZE) { "X25519 public key must be 32 bytes" }
        val shared = ByteArray(X25519.POINT_SIZE)
        // calculateAgreement returns false exactly when the result is all zero.
        require(X25519.calculateAgreement(seed, 0, peerPublicKey, 0, shared, 0)) {
            "Small-order X25519 public key"
        }
        return shared
    }

    // ---- Identity keypair, derived deterministically from the vault key ----

    /**
     * identitySeed = SHA-256(UTF8("tempo-identity-v1:") || vaultKeyBytes).
     * Derived, never stored or transmitted: any device that can unlock the
     * vault derives the identical keypair. Not pre-clamped; X25519 clamps.
     *
     * This is the plan §5.1 construction and the one the shared vectors were
     * generated with. It is isolated in this single function because Dan's
     * approval note said "HKDF-SHA-256" — if he prefers HKDF here, this
     * function (and the vectors, on both platforms) is the only change, and
     * nothing is deployed yet. Flagged in the 0.8.2 PR for confirmation.
     */
    fun identitySeed(vaultKey: String): ByteArray {
        val vaultKeyBytes = decoder.decode(vaultKey)
        require(vaultKeyBytes.size == 32) { "Vault key must decode to 32 bytes" }
        val digest = MessageDigest.getInstance("SHA-256")
        digest.update("tempo-identity-v1:".toByteArray(Charsets.UTF_8))
        return digest.digest(vaultKeyBytes)
    }

    /** Base64url identity public key to publish for this vault key. */
    fun identityPublicKey(vaultKey: String): String = encoder.encodeToString(x25519Public(identitySeed(vaultKey)))

    // ---- HKDF-SHA-256 (RFC 5869), manual over HMAC so web and Android share one spec ----

    internal fun hkdfSha256(ikm: ByteArray, salt: ByteArray, info: ByteArray, length: Int): ByteArray {
        require(length in 1..255 * 32) { "HKDF output length out of range" }
        val mac = Mac.getInstance("HmacSHA256")
        // Extract: PRK = HMAC(salt, IKM); an absent salt is HashLen zeros.
        mac.init(SecretKeySpec(if (salt.isEmpty()) ByteArray(32) else salt, "HmacSHA256"))
        val prk = mac.doFinal(ikm)
        // Expand: T(i) = HMAC(PRK, T(i-1) || info || i), concatenated, truncated.
        val okm = ByteArray(length)
        var t = ByteArray(0)
        var offset = 0
        var counter = 1
        while (offset < length) {
            mac.init(SecretKeySpec(prk, "HmacSHA256"))
            mac.update(t)
            mac.update(info)
            t = mac.doFinal(byteArrayOf(counter.toByte()))
            val take = minOf(t.size, length - offset)
            t.copyInto(okm, offset, 0, take)
            offset += take
            counter++
        }
        return okm
    }

    // ---- Sealed box (plan §5.2) ----

    private fun aad(kind: String, fromAccountId: String, toAccountId: String, contextId: String): ByteArray =
        "tempo-seal-v1|$kind|$fromAccountId|$toAccountId|$contextId".toByteArray(Charsets.UTF_8)

    private fun checkContext(kind: String, contextId: String, groupId: String?) {
        when (kind) {
            KIND_PROFILE_KEY -> require(contextId.isEmpty() && groupId == null) {
                "profile-key wraps have no context or group"
            }
            KIND_GROUP_KEY -> require(groupId != null && contextId == groupId) {
                "group-key wraps are bound to their groupId"
            }
            else -> throw IllegalArgumentException("Unknown sealed-box kind: $kind")
        }
    }

    /**
     * Seals a symmetric [key] (base64url, 32 bytes) to [recipientPublicKey]
     * (base64url identity public key). Returns the wire form
     * `"x1." + base64url(0x01 || ephemeralPublicKey || iv || ciphertext || tag)`.
     * The AAD binds kind, sender, recipient and context so a blob cannot be
     * replayed into a different purpose or group.
     */
    fun sealKey(
        recipientPublicKey: String,
        kind: String,
        fromAccountId: String,
        toAccountId: String,
        contextId: String,
        key: String,
        groupId: String? = null,
    ): String = sealKeyDeterministic(
        recipientPublicKey, kind, fromAccountId, toAccountId, contextId, key, groupId,
        ephemeralSeed = ByteArray(32).also(random::nextBytes),
        iv = ByteArray(12).also(random::nextBytes),
    )

    /** Deterministic seal with caller-supplied ephemeral seed and IV. Test hook only. */
    internal fun sealKeyDeterministic(
        recipientPublicKey: String,
        kind: String,
        fromAccountId: String,
        toAccountId: String,
        contextId: String,
        key: String,
        groupId: String?,
        ephemeralSeed: ByteArray,
        iv: ByteArray,
    ): String {
        checkContext(kind, contextId, groupId)
        require(keyPattern.matches(key)) { "Sealed key must be 43-char base64url" }
        require(iv.size == 12) { "IV must be 12 bytes" }
        val recipientPub = decoder.decode(recipientPublicKey)
        val ephemeralPub = x25519Public(ephemeralSeed)
        val shared = x25519Shared(ephemeralSeed, recipientPub)
        val derivedKey = hkdfSha256(shared, ephemeralPub + recipientPub, "tempo-seal-v1".toByteArray(Charsets.UTF_8), 32)
        val plaintext = Json.encodeToString(
            kotlinx.serialization.json.JsonObject.serializer(),
            buildJsonObject {
                put("v", 1)
                put("kind", kind)
                put("key", key)
                if (groupId != null) put("groupId", groupId)
            },
        ).toByteArray(Charsets.UTF_8)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, SecretKeySpec(derivedKey, "AES"), GCMParameterSpec(128, iv))
        cipher.updateAAD(aad(kind, fromAccountId, toAccountId, contextId))
        val body = iv + cipher.doFinal(plaintext)
        return WIRE_PREFIX + encoder.encodeToString(byteArrayOf(SEAL_VERSION) + ephemeralPub + body)
    }

    /**
     * Opens a sealed box addressed to the identity keypair behind
     * [identitySeed], expecting exactly this kind/sender/recipient/context.
     * Returns the sealed key as base64url. Throws on any mismatch: wrong
     * version, small-order ephemeral key, AAD mismatch, tag failure, or a
     * plaintext whose kind/groupId does not match the expected context.
     */
    fun openSealed(
        identitySeed: ByteArray,
        wire: String,
        kind: String,
        fromAccountId: String,
        toAccountId: String,
        contextId: String,
        groupId: String? = null,
    ): String {
        checkContext(kind, contextId, groupId)
        require(wire.startsWith(WIRE_PREFIX)) { "Not a sealed-box payload" }
        val blob = decoder.decode(wire.removePrefix(WIRE_PREFIX))
        // 1 version + 32 ephemeral public key + 12 IV + at least 1 byte + 16 tag.
        require(blob.size > 1 + 32 + 12 + 16) { "Sealed box too short" }
        require(blob[0] == SEAL_VERSION) { "Unsupported sealed-box version" }
        val ephemeralPub = blob.copyOfRange(1, 33)
        val body = blob.copyOfRange(33, blob.size)
        val myPub = x25519Public(identitySeed)
        val shared = x25519Shared(identitySeed, ephemeralPub)
        val derivedKey = hkdfSha256(shared, ephemeralPub + myPub, "tempo-seal-v1".toByteArray(Charsets.UTF_8), 32)
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.DECRYPT_MODE, SecretKeySpec(derivedKey, "AES"), GCMParameterSpec(128, body.copyOfRange(0, 12)))
        cipher.updateAAD(aad(kind, fromAccountId, toAccountId, contextId))
        val plaintext = cipher.doFinal(body, 12, body.size - 12)
        val root = Json.parseToJsonElement(plaintext.toString(Charsets.UTF_8)).jsonObject
        require(root["v"]?.jsonPrimitive?.int == 1) { "Unsupported sealed-key version" }
        require(root["kind"]?.jsonPrimitive?.content == kind) { "Sealed-key kind mismatch" }
        if (kind == KIND_GROUP_KEY) {
            require(root["groupId"]?.jsonPrimitive?.content == groupId) { "Sealed-key group mismatch" }
        }
        val key = root["key"]?.jsonPrimitive?.content ?: throw IllegalArgumentException("Sealed box has no key")
        require(keyPattern.matches(key)) { "Sealed key is not 43-char base64url" }
        return key
    }
}
