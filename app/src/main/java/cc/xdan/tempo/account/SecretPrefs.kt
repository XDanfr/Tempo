package cc.xdan.tempo.account

import android.content.SharedPreferences
import android.security.keystore.KeyGenParameterSpec
import android.security.keystore.KeyProperties
import java.security.KeyStore
import java.util.Base64
import javax.crypto.Cipher
import javax.crypto.KeyGenerator
import javax.crypto.SecretKey
import javax.crypto.spec.GCMParameterSpec

/**
 * Encrypts sensitive preference values (vault keys, session credentials, and space snapshots)
 * using an AES-256-GCM key held in the Android Keystore.
 */
object SecretPrefs {
    private const val KEYSTORE_PROVIDER = "AndroidKeyStore"
    private const val KEY_ALIAS = "tempo_account_master_v1"
    private const val PREFIX = "v1:"
    private const val GCM_TAG_BITS = 128
    private const val IV_BYTES = 12

    private val b64Enc = Base64.getUrlEncoder().withoutPadding()
    private val b64Dec = Base64.getUrlDecoder()
    private val lock = Any()

    /** Test-only hook for JVM/Robolectric unit tests where AndroidKeyStore is absent. */
    @Volatile
    internal var testKeyOverride: SecretKey? = null

    private fun masterKey(): SecretKey {
        testKeyOverride?.let { return it }
        synchronized(lock) {
            testKeyOverride?.let { return it }
            val ks = KeyStore.getInstance(KEYSTORE_PROVIDER).apply { load(null) }
            (ks.getKey(KEY_ALIAS, null) as? SecretKey)?.let { return it }
            val spec = KeyGenParameterSpec.Builder(
                KEY_ALIAS,
                KeyProperties.PURPOSE_ENCRYPT or KeyProperties.PURPOSE_DECRYPT,
            )
                .setBlockModes(KeyProperties.BLOCK_MODE_GCM)
                .setEncryptionPaddings(KeyProperties.ENCRYPTION_PADDING_NONE)
                .setKeySize(256)
                .build()
            return KeyGenerator.getInstance(KeyProperties.KEY_ALGORITHM_AES, KEYSTORE_PROVIDER)
                .apply { init(spec) }
                .generateKey()
        }
    }

    fun seal(keyName: String, plaintext: String): String {
        val cipher = Cipher.getInstance("AES/GCM/NoPadding")
        cipher.init(Cipher.ENCRYPT_MODE, masterKey())
        cipher.updateAAD(keyName.toByteArray(Charsets.UTF_8))
        val iv = cipher.iv
        val ct = cipher.doFinal(plaintext.toByteArray(Charsets.UTF_8))
        return PREFIX + b64Enc.encodeToString(iv + ct)
    }

    fun open(keyName: String, encoded: String): String? {
        if (!encoded.startsWith(PREFIX)) return null
        return runCatching {
            val raw = b64Dec.decode(encoded.removePrefix(PREFIX))
            if (raw.size <= IV_BYTES + 16) return null
            val iv = raw.copyOfRange(0, IV_BYTES)
            val cipher = Cipher.getInstance("AES/GCM/NoPadding")
            cipher.init(Cipher.DECRYPT_MODE, masterKey(), GCMParameterSpec(GCM_TAG_BITS, iv))
            cipher.updateAAD(keyName.toByteArray(Charsets.UTF_8))
            String(cipher.doFinal(raw, IV_BYTES, raw.size - IV_BYTES), Charsets.UTF_8)
        }.getOrNull()
    }

    /**
     * Reads an encrypted value from [prefs] at [encKey]. If a legacy plaintext value exists at [legacyKey],
     * migrates it into [encKey] and removes [legacyKey] immediately.
     */
    fun getOrMigrate(prefs: SharedPreferences, encKey: String, legacyKey: String? = null): String? {
        val enc = prefs.getString(encKey, null)
        if (enc != null) {
            return open(encKey, enc)
        }
        if (legacyKey != null) {
            val legacy = prefs.getString(legacyKey, null)
            if (legacy != null) {
                prefs.edit().putString(encKey, seal(encKey, legacy)).remove(legacyKey).apply()
                return legacy
            }
        }
        return null
    }

    fun putSealed(editor: SharedPreferences.Editor, encKey: String, value: String?, legacyKey: String? = null) {
        if (value == null) editor.remove(encKey) else editor.putString(encKey, seal(encKey, value))
        if (legacyKey != null) editor.remove(legacyKey)
    }
}
