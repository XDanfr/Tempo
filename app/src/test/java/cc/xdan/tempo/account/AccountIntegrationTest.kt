package cc.xdan.tempo.account

import android.content.Context
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.share.OwnedShare
import cc.xdan.tempo.share.ShareStore
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.*
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import javax.crypto.KeyGenerator

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class AccountIntegrationTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        val kg = KeyGenerator.getInstance("AES").apply { init(256) }
        SecretPrefs.testKeyOverride = kg.generateKey()
        context.getSharedPreferences("account", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("shares", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("friends", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("groups", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @After
    fun tearDown() {
        SecretPrefs.testKeyOverride = null
    }

    @Test
    fun accountStoreEncryptsAndMigratesPlaintextCredentials() {
        val prefs = context.getSharedPreferences("account", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("accountId", "acc-1")
            .putString("session", "legacy-session-token")
            .putString("vaultKey", "legacy-vault-key")
            .commit()

        val migrated = AccountStore.current(context)
        assertNotNull(migrated)
        assertEquals("acc-1", migrated!!.accountId)
        assertEquals("legacy-session-token", migrated.session)
        assertEquals("legacy-vault-key", migrated.vaultKey)
        // Plaintext keys must be removed and replaced with encrypted values
        assertNull(prefs.getString("session", null))
        assertNull(prefs.getString("vaultKey", null))
        assertTrue(prefs.getString("enc_session", "")!!.startsWith("v1:"))
        assertTrue(prefs.getString("enc_vaultKey", "")!!.startsWith("v1:"))

        AccountStore.save(context, SignedIn("acc-2", "new-session", "new-vault"))
        assertNull(prefs.getString("session", null))
        assertEquals("new-session", AccountStore.current(context)?.session)
        assertEquals("new-vault", AccountStore.current(context)?.vaultKey)

        AccountStore.clear(context)
        assertNull(AccountStore.current(context))
    }

    @Test
    fun accountSpacesIsolatesTimetablesSharesAndDeletesCleanly() = runBlocking {
        val repo = TimetableRepository(context)
        repo.updateCollection { it.update("local") { t -> t.copy(name = "Offline TT", onboarded = true) } }
        ShareStore.save(context, "local", OwnedShare("share1", "key1", "tok1", rooms = false, notes = false))

        // Switch to account A (not seeded from offline)
        AccountSpaces.switchToAccount(context, "accA", seedFromOfflineIfEmpty = false)
        assertFalse(repo.collection.first().active.onboarded)
        assertNull(ShareStore.owned(context, "local"))

        repo.updateCollection { it.update("local") { t -> t.copy(name = "Account A TT", onboarded = true) } }
        FriendStore.saveKey(context, "friend1", "fkey1")

        // Switch back to offline: offline data is intact
        AccountSpaces.switchToOffline(context)
        assertEquals("Offline TT", repo.collection.first().active.name)
        assertEquals("tok1", ShareStore.owned(context, "local")?.token)
        assertTrue(FriendStore.keys(context).isEmpty())

        // Account spaces snapshot is encrypted in SharedPreferences
        val spacePrefs = context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE)
        val encShares = spacePrefs.getString("enc:offline:shares", null)
        assertNotNull(encShares)
        assertTrue(encShares!!.startsWith("v1:"))
        assertFalse(encShares.contains("tok1"))

        // Delete account A
        AccountSpaces.switchToAccount(context, "accA", seedFromOfflineIfEmpty = false)
        assertEquals("Account A TT", repo.collection.first().active.name)
        AccountSpaces.deleteAccount(context, "accA")
        assertEquals("Offline TT", repo.collection.first().active.name)
        assertNull(spacePrefs.getString("enc:account:accA:friends", null))
    }

    @Test
    fun recoveryCodeUnlocksVaultAndRejectsWrongCode() {
        val accountId = "user-12345"
        val vaultKey = ShareCrypto.newKey()
        val code = Accounts.newRecoveryCode()
        val wrapped = Accounts.wrap(vaultKey, Accounts.recoveryKey(code, accountId))
        val locked = SignedIn(accountId, "sess", null)

        val unlocked = Accounts.unlockWithCode(locked, wrapped, code)
        assertEquals(vaultKey, unlocked.vaultKey)
        assertNotNull(Accounts.profileKey(unlocked))

        try {
            Accounts.unlockWithCode(locked, wrapped, "AAAAA-BBBBB-CCCCC-DDDDD")
            fail("Expected AccountException for wrong recovery code")
        } catch (e: AccountException) {
            assertTrue(e.message!!.contains("recovery code", ignoreCase = true))
        }
    }
}
