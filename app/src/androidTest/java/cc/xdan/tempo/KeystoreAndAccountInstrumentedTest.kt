package cc.xdan.tempo

import android.content.Context
import androidx.test.ext.junit.runners.AndroidJUnit4
import androidx.test.platform.app.InstrumentationRegistry
import cc.xdan.tempo.account.AccountSpaces
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.SecretPrefs
import cc.xdan.tempo.account.SignedIn
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith

@RunWith(AndroidJUnit4::class)
class KeystoreAndAccountInstrumentedTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = InstrumentationRegistry.getInstrumentation().targetContext
        context.getSharedPreferences("account", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test
    fun hardwareKeystoreEncryptsAndMigratesAccountCredentials() {
        val prefs = context.getSharedPreferences("account", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("accountId", "fold5-acc")
            .putString("session", "fold5-legacy-session")
            .putString("vaultKey", "fold5-legacy-vault")
            .commit()

        val migrated = AccountStore.current(context)
        assertNotNull(migrated)
        assertEquals("fold5-acc", migrated!!.accountId)
        assertEquals("fold5-legacy-session", migrated.session)
        assertEquals("fold5-legacy-vault", migrated.vaultKey)
        assertNull(prefs.getString("session", null))
        assertNull(prefs.getString("vaultKey", null))
        assertTrue(prefs.getString("enc_session", "")!!.startsWith("v1:"))
        assertTrue(prefs.getString("enc_vaultKey", "")!!.startsWith("v1:"))

        AccountStore.save(context, SignedIn("fold5-acc", "new-sess", "new-vault"))
        assertEquals("new-sess", AccountStore.current(context)?.session)
        assertEquals("new-vault", AccountStore.current(context)?.vaultKey)

        // Verify tampered ciphertext fails decryption
        val raw = prefs.getString("enc_session", "")!!
        val tampered = raw.dropLast(2) + if (raw.endsWith("AA")) "BB" else "AA"
        assertNull(SecretPrefs.open("enc_session", tampered))

        AccountStore.clear(context)
        assertNull(AccountStore.current(context))
    }

    @Test
    fun accountSpacesSwitchWorksOnDevice() = runBlocking {
        AccountSpaces.switchToAccount(context, "fold5-space", seedFromOfflineIfEmpty = false)
        AccountSpaces.switchToOffline(context)
        val spacePrefs = context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE)
        val enc = spacePrefs.getString("enc:account:fold5-space:shares", null)
        assertNotNull(enc)
        assertTrue(enc!!.startsWith("v1:"))
        assertFalse(enc.contains("own:"))
        AccountSpaces.deleteAccount(context, "fold5-space")
        assertNull(spacePrefs.getString("enc:account:fold5-space:shares", null))
    }
}
