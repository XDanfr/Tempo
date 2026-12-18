package cc.xdan.tempo.account

import android.content.Context
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareLink
import cc.xdan.tempo.data.ShareOptions
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.share.OwnedShare
import cc.xdan.tempo.share.ShareStore
import cc.xdan.tempo.share.ShareSync
import kotlinx.coroutines.runBlocking
import org.json.JSONObject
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
class RawStoreSyncTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = RuntimeEnvironment.getApplication()
        val kg = KeyGenerator.getInstance("AES").apply { init(256) }
        SecretPrefs.testKeyOverride = kg.generateKey()
        context.getSharedPreferences("shares", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("friends", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("groups", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("account_spaces", Context.MODE_PRIVATE).edit().clear().commit()
        context.getSharedPreferences("cloud", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @After
    fun tearDown() {
        SecretPrefs.testKeyOverride = null
    }

    @Test
    fun deletionsPropagateWithoutResurrectionAcrossSharesFriendsAndGroups() {
        val now = System.currentTimeMillis()
        val t1 = now - 20_000L
        val t2 = now - 10_000L

        // Stale device has older share, friend, and group entries
        ShareStore.save(context, "tt-1", OwnedShare("sh1", "k1", "tok1", rooms = true, notes = true))
        ShareStore.follow(context, "tt-2", ShareLink("sh2", "k2"), 3L)
        ShareStore.save(context, "tt-keep", OwnedShare("sh3", "k3", "tok3", rooms = false, notes = false))
        ShareStore.setUploadedHash(context, "tt-1", "stale-hash-1")

        val deleteTs = now + 5_000L
        ShareStore.mergeRaw(
            context,
            entries = emptyMap(),
            remoteMeta = RawStoreMeta(
                updatedAt = emptyMap(),
                tombstones = mapOf("own:tt-1" to deleteTs, "follow:tt-2" to deleteTs),
            ),
            preferLocal = true,
            now = now + 6_000L,
        )

        assertNull(ShareStore.owned(context, "tt-1"))
        assertNull(ShareStore.uploadedHash(context, "tt-1"))
        assertTrue(ShareStore.followed(context).isEmpty())
        assertNotNull(ShareStore.owned(context, "tt-keep"))
        val shareMeta = ShareStore.exportMeta(context, now + 6_000L)
        assertEquals(deleteTs, shareMeta.tombstones["own:tt-1"])
        assertEquals(deleteTs, shareMeta.tombstones["follow:tt-2"])

        // Friends: remote deletes friend f1 and clears "mine"
        FriendStore.saveKey(context, "f1", "fk1")
        FriendStore.saveKey(context, "f2", "fk2")
        FriendStore.setSharedTimetable(context, "tt-1", explicit = true)

        FriendStore.mergeRaw(
            context,
            entries = emptyMap(),
            remoteMeta = RawStoreMeta(
                updatedAt = emptyMap(),
                tombstones = mapOf("key:f1" to deleteTs, "tt:f1" to deleteTs, "mine" to deleteTs),
            ),
            preferLocal = true,
            now = now + 6_000L,
        )
        assertNull(FriendStore.keys(context)["f1"])
        assertEquals("fk2", FriendStore.keys(context)["f2"])
        assertNull(FriendStore.sharedTimetable(context))

        // Groups: remote deletes g1 while adding g3; local keeps concurrently added g2
        val mergedGroups = RawStoreMerge.merge(
            remoteEntries = mapOf("key:g3" to "gk3"),
            remoteMeta = RawStoreMeta(
                updatedAt = mapOf("key:g3" to t2),
                tombstones = mapOf("key:g1" to t2, "name:g1" to t2, "tt:g1:u1" to t2),
            ),
            localEntries = mapOf("key:g1" to "gk1", "name:g1" to "Old", "tt:g1:u1" to "tt-u1", "key:g2" to "gk2"),
            localMeta = RawStoreMeta(
                updatedAt = mapOf("key:g1" to t1, "name:g1" to t1, "tt:g1:u1" to t1, "key:g2" to t2),
                tombstones = emptyMap(),
            ),
            preferLocal = true,
            isSyncedKey = GroupStore::isSyncedKey,
            now = now,
        )
        assertEquals(mapOf("key:g2" to "gk2", "key:g3" to "gk3"), mergedGroups.entries)
        assertEquals(setOf("key:g1", "name:g1", "tt:g1:u1"), mergedGroups.removedKeys)
    }

    @Test
    fun privacyFlagDisablementOverwritesStaleEntryAndInvalidatesUploadHash() {
        val shareKey = ShareCrypto.newKey()
        val stale = OwnedShare("sh1", shareKey, "tok1", rooms = true, notes = true)
        ShareStore.save(context, "tt-1", stale)

        val tt = Timetable(
            name = "Term 1",
            onboarded = true,
            subjects = listOf(Subject(id = "s1", name = "Math", location = "Room 404")),
            sessions = listOf(
                Session(
                    id = "ses1",
                    subjectId = "s1",
                    day = 1,
                    time = TimeSpan(540, 600),
                    location = "Room 404",
                    notes = "Private note",
                ),
            ),
        )
        val staleHash = ShareSync.contentHash("Dan", tt, stale)
        ShareStore.setUploadedHash(context, "tt-1", staleHash)

        // Remote device disabled rooms & notes at a newer timestamp
        val newerTs = System.currentTimeMillis() + 5_000L
        val updatedRaw = "sh1|$shareKey|tok1|0|0"
        ShareStore.mergeRaw(
            context,
            entries = mapOf("own:tt-1" to updatedRaw),
            remoteMeta = RawStoreMeta(updatedAt = mapOf("own:tt-1" to newerTs), tombstones = emptyMap()),
            preferLocal = true,
            now = newerTs + 1_000L,
        )

        val mergedOwned = ShareStore.owned(context, "tt-1")
        assertNotNull(mergedOwned)
        assertFalse(mergedOwned!!.rooms)
        assertFalse(mergedOwned.notes)
        // Upload hash must be invalidated so ShareSync.pushOwned uses the new redacted flags
        assertNull(ShareStore.uploadedHash(context, "tt-1"))

        // Verify that encrypting with the merged flags strips room and note details
        val redactedCiphertext = ShareCrypto.encrypt("Dan", tt, ShareOptions(mergedOwned.rooms, mergedOwned.notes), shareKey)
        val decrypted = ShareCrypto.decrypt(redactedCiphertext, shareKey)
        assertEquals("", decrypted.timetable.subjects.single().location)
        assertEquals("", decrypted.timetable.sessions.single().location)
        assertEquals("", decrypted.timetable.sessions.single().notes)
    }

    @Test
    fun reSharingReAddingFriendAndRejoiningGroupClearOlderTombstones() {
        val now = System.currentTimeMillis()

        // Re-share
        ShareStore.save(context, "tt-1", OwnedShare("s1", "k1", "t1", rooms = true, notes = false))
        ShareStore.forget(context, "tt-1")
        assertTrue(ShareStore.exportMeta(context, now + 10_000L).tombstones.containsKey("own:tt-1"))

        ShareStore.save(context, "tt-1", OwnedShare("s2", "k2", "t2", rooms = false, notes = false))
        val shareMeta = ShareStore.exportMeta(context, now + 10_000L)
        assertFalse(shareMeta.tombstones.containsKey("own:tt-1"))
        assertTrue((shareMeta.updatedAt["own:tt-1"] ?: 0L) > 0L)

        // Re-add friend
        FriendStore.saveKey(context, "f1", "fk1")
        FriendStore.forget(context, "f1")
        assertTrue(FriendStore.exportMeta(context, now + 10_000L).tombstones.containsKey("key:f1"))

        FriendStore.saveKey(context, "f1", "fk2")
        val friendMeta = FriendStore.exportMeta(context, now + 10_000L)
        assertFalse(friendMeta.tombstones.containsKey("key:f1"))
        assertTrue((friendMeta.updatedAt["key:f1"] ?: 0L) > 0L)

        // Rejoin group
        GroupStore.saveKey(context, "g1", "gk1")
        GroupStore.forget(context, "g1")
        assertTrue(GroupStore.exportMeta(context, now + 10_000L).tombstones.containsKey("key:g1"))

        GroupStore.saveKey(context, "g1", "gk2")
        val groupMeta = GroupStore.exportMeta(context, now + 10_000L)
        assertFalse(groupMeta.tombstones.containsKey("key:g1"))
        assertTrue((groupMeta.updatedAt["key:g1"] ?: 0L) > 0L)
    }

    @Test
    fun legacyVaultFallbackAndJsonCompatibility() {
        val now = System.currentTimeMillis()
        // Legacy vault has no *Meta JSONObject
        assertNull(RawStoreMerge.fromJson(null, FriendStore::isSyncedKey, now))

        // Clean pull (!preferLocal) prefers remote
        val clean = RawStoreMerge.merge(
            remoteEntries = mapOf("key:f1" to "remote-fk"),
            remoteMeta = null,
            localEntries = mapOf("key:f1" to "local-fk"),
            localMeta = RawStoreMeta(updatedAt = mapOf("key:f1" to 500L), tombstones = emptyMap()),
            preferLocal = false,
            isSyncedKey = FriendStore::isSyncedKey,
            now = now,
        )
        assertEquals("remote-fk", clean.entries["key:f1"])

        // Dirty pull (preferLocal) preserves local
        val dirty = RawStoreMerge.merge(
            remoteEntries = mapOf("key:f1" to "remote-fk"),
            remoteMeta = null,
            localEntries = mapOf("key:f1" to "local-fk"),
            localMeta = RawStoreMeta(updatedAt = mapOf("key:f1" to 500L), tombstones = emptyMap()),
            preferLocal = true,
            isSyncedKey = FriendStore::isSyncedKey,
            now = now,
        )
        assertEquals("local-fk", dirty.entries["key:f1"])

        // JSON round-trip matches Web wire format {"updatedAt": {...}, "tombstones": {...}}
        val meta = RawStoreMeta(
            updatedAt = mapOf("own:tt-1" to now - 1_000L),
            tombstones = mapOf("own:tt-old" to now - 500L),
        )
        val json = RawStoreMerge.toJson(meta)
        val parsed = RawStoreMerge.fromJson(JSONObject(json.toString()), ShareStore::isSyncedKey, now)
        assertEquals(meta, parsed)
    }

    @Test
    fun deviceLocalKeysAreExcludedFromExportAndTombstones() {
        ShareStore.save(context, "tt-1", OwnedShare("s1", "k1", "t1", rooms = true, notes = true))
        ShareStore.setUploadedHash(context, "tt-1", "local-hash")
        ShareStore.forget(context, "tt-1")

        assertFalse(ShareStore.exportRaw(context).containsKey("hash:tt-1"))
        val shareMeta = ShareStore.exportMeta(context)
        assertFalse(shareMeta.updatedAt.containsKey("hash:tt-1"))
        assertFalse(shareMeta.tombstones.containsKey("hash:tt-1"))

        FriendStore.setSharedTimetable(context, "tt-1", explicit = true)
        FriendStore.setSharedTimetable(context, null, explicit = true)
        assertFalse(FriendStore.exportRaw(context).containsKey("mineExplicit"))
        val friendMeta = FriendStore.exportMeta(context)
        assertFalse(friendMeta.updatedAt.containsKey("mineExplicit"))
        assertFalse(friendMeta.tombstones.containsKey("mineExplicit"))
        assertTrue(friendMeta.tombstones.containsKey("mine"))
    }

    @Test
    fun prunesExpiredTombstonesAndCapsCount() {
        val now = 1_800_000_000_000L
        val oldTs = now - RawStoreMerge.TOMBSTONE_TTL_MS - 1L
        val freshTs = now - 1_000L

        val tombstones = LinkedHashMap<String, Long>()
        tombstones["key:expired"] = oldTs
        tombstones["key:fresh"] = freshTs
        for (i in 0 until RawStoreMerge.MAX_TOMBSTONES + 25) {
            tombstones["key:bulk-$i"] = now - 10_000L + i
        }

        val merged = RawStoreMerge.merge(
            remoteEntries = emptyMap(),
            remoteMeta = RawStoreMeta(updatedAt = emptyMap(), tombstones = tombstones),
            localEntries = emptyMap(),
            localMeta = RawStoreMeta(),
            preferLocal = false,
            isSyncedKey = FriendStore::isSyncedKey,
            now = now,
        )

        assertFalse(merged.meta.tombstones.containsKey("key:expired"))
        assertTrue(merged.meta.tombstones.size <= RawStoreMerge.MAX_TOMBSTONES)
        assertEquals(freshTs, merged.meta.tombstones["key:fresh"])
    }

    @Test
    fun accountSpacesPreservesRawStoreMetadataAcrossSwitch() = runBlocking {
        FriendStore.saveKey(context, "f1", "fk1")
        FriendStore.forget(context, "f1")
        val offlineTombstone = FriendStore.exportMeta(context).tombstones["key:f1"]
        assertNotNull(offlineTombstone)

        AccountSpaces.switchToAccount(context, "acc-meta", seedFromOfflineIfEmpty = false)
        assertNull(FriendStore.exportMeta(context).tombstones["key:f1"])

        AccountSpaces.switchToOffline(context)
        assertEquals(offlineTombstone, FriendStore.exportMeta(context).tombstones["key:f1"])
    }
}
