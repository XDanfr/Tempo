package cc.xdan.tempo.account

import cc.xdan.tempo.data.IdentityCrypto
import cc.xdan.tempo.data.ShareCrypto
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test

/**
 * Reconciler behaviour against in-memory stores and a fake mailbox, using
 * the real sealed-box crypto. Mirrors the web keyExchange tests: collect
 * applies only where a key is missing and acks applied/already-held and
 * structurally invalid wraps (undecryptable ones stay unacked), distribution
 * deposits profile/group wraps with 30-day markers and identity-key pinning,
 * markers are pruned/cleared on unfriend so re-adding re-deposits, and an
 * old server (404) is tolerated.
 */
class KeyExchangeTest {
    // Fixed test vault keys (published test values, never real accounts).
    private val aliceVault = "AAECAwQFBgcICQoLDA0ODxAREhMUFRYXGBkaGxwdHh8"
    private val bobVault = "ICEiIyQlJicoKSorLC0uLzAxMjM0NTY3ODk6Ozw9Pj8"
    private val aliceId = "test-account-alice"
    private val bobId = "test-account-bob"
    private val alicePub = IdentityCrypto.identityPublicKey(aliceVault)
    private val bobPub = IdentityCrypto.identityPublicKey(bobVault)

    private class FakeMailbox {
        var incoming: List<Accounts.KeyWrap> = emptyList()
        var getResult: Accounts.GetWrapsResult? = null
        var postUnavailable = false
        val posted = mutableListOf<Accounts.OutgoingWrap>()
        val postBatchSizes = mutableListOf<Int>()
        val acked = mutableListOf<String>()
    }

    private class FakeStores {
        val friendKeys = mutableMapOf<String, String>()
        val groupKeys = mutableMapOf<String, String>()
        var markers = mutableMapOf<String, Long>()
        var pins = mutableMapOf<String, String>()
        var now = 1_700_000_000_000L
    }

    private fun deps(stores: FakeStores, mailbox: FakeMailbox) = KeyExchange.Deps(
        friendKeys = { stores.friendKeys.toMap() },
        saveFriendKey = { id, key -> stores.friendKeys[id] = key },
        groupKeys = { stores.groupKeys.toMap() },
        saveGroupKey = { id, key -> stores.groupKeys[id] = key },
        loadMarkers = { stores.markers.toMutableMap() },
        saveMarkers = { stores.markers = it.toMutableMap() },
        loadPins = { stores.pins.toMutableMap() },
        savePins = { stores.pins = it.toMutableMap() },
        getWraps = { mailbox.getResult ?: Accounts.GetWrapsResult(mailbox.incoming) },
        postWraps = { wraps ->
            if (mailbox.postUnavailable) {
                Accounts.PostWrapsResult(null, unavailable = true)
            } else {
                mailbox.posted += wraps
                mailbox.postBatchSizes += wraps.size
                Accounts.PostWrapsResult(wraps.map { true })
            }
        },
        ackWrap = { id -> mailbox.acked += id; true },
        now = { stores.now },
    )

    private fun bobFriend(pub: String? = bobPub) =
        Accounts.Person(bobId, null, handle = "bob", displayName = "Bob", identityPub = pub)

    private fun groupWithBob(groupId: String = "test-group-1", bobIdentityPub: String? = bobPub) = Accounts.Group(
        id = groupId, name = "Group", ownerId = aliceId, isOwner = true, rev = 1L,
        members = listOf(
            Accounts.GroupMember(aliceId, Accounts.GroupEntry("Alice"), identityPub = alicePub),
            Accounts.GroupMember(bobId, null, identityPub = bobIdentityPub, handle = "bob", displayName = "Bob"),
        ),
    )

    @Test fun collectAppliesOnlyIfMissingAndLeavesUndecryptableUnacked() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        val bobProfileKey = ShareCrypto.profileKey(bobVault)
        val groupKey = ShareCrypto.newKey()
        val existingGroupKey = ShareCrypto.newKey()
        stores.groupKeys["test-group-1"] = existingGroupKey
        mailbox.incoming = listOf(
            Accounts.KeyWrap(
                "w1", bobId, "profile-key", "",
                IdentityCrypto.sealKey(alicePub, "profile-key", bobId, aliceId, "", bobProfileKey),
            ),
            // Already-held group key: must not be overwritten.
            Accounts.KeyWrap(
                "w2", bobId, "group-key", "test-group-1",
                IdentityCrypto.sealKey(alicePub, "group-key", bobId, aliceId, "test-group-1", groupKey, "test-group-1"),
            ),
            // Well-formed but undecryptable: left unacked in the mailbox
            // rather than destroyed while the sender's marker suppresses
            // any re-deposit.
            Accounts.KeyWrap("w3", bobId, "profile-key", "", "x1.not-a-real-blob"),
            // Wrong kind/context shape: structural garbage, acked away.
            Accounts.KeyWrap("w4", bobId, "profile-key", "test-group-1", "x1.whatever"),
        )
        val result = KeyExchange.runInner(aliceId, aliceVault, emptyList(), emptyList(), deps(stores, mailbox))
        assertEquals(1, result.appliedProfileKeys)
        assertEquals(0, result.appliedGroupKeys)
        assertEquals(bobProfileKey, stores.friendKeys[bobId])
        assertEquals(existingGroupKey, stores.groupKeys["test-group-1"])
        // w1 applied and w2 already held are acked; w4 is structurally
        // invalid so acked away; w3 undecryptable stays in the mailbox.
        assertEquals(listOf("w1", "w2", "w4"), mailbox.acked)
    }

    @Test fun distributeDepositsBothKindsAndMarkersSuppressResend() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        val groupKey = ShareCrypto.newKey()
        stores.groupKeys["test-group-1"] = groupKey
        val friends = listOf(bobFriend())
        val groups = listOf(groupWithBob())

        val first = KeyExchange.runInner(aliceId, aliceVault, friends, groups, deps(stores, mailbox))
        assertEquals(2, first.deposited)
        assertEquals(setOf("profile-key", "group-key"), mailbox.posted.map { it.kind }.toSet())
        // Bob can open both wraps with his identity seed.
        val bobSeed = IdentityCrypto.identitySeed(bobVault)
        val profileWrap = mailbox.posted.single { it.kind == "profile-key" }
        assertEquals(
            ShareCrypto.profileKey(aliceVault),
            IdentityCrypto.openSealed(bobSeed, profileWrap.blob, "profile-key", aliceId, bobId, ""),
        )
        val groupWrap = mailbox.posted.single { it.kind == "group-key" }
        assertEquals(
            groupKey,
            IdentityCrypto.openSealed(bobSeed, groupWrap.blob, "group-key", aliceId, bobId, "test-group-1", "test-group-1"),
        )
        assertEquals(bobPub, stores.pins[bobId])

        // Within the 30-day marker window nothing is re-sent.
        mailbox.posted.clear()
        val second = KeyExchange.runInner(aliceId, aliceVault, friends, groups, deps(stores, mailbox))
        assertEquals(0, second.deposited)
        assertTrue(mailbox.posted.isEmpty())

        // After the marker expires the wraps are deposited again.
        stores.now += 31L * 86_400_000L
        val third = KeyExchange.runInner(aliceId, aliceVault, friends, groups, deps(stores, mailbox))
        assertEquals(2, third.deposited)
    }

    @Test fun pinningRefusesChangedIdentityKey() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        stores.pins[bobId] = bobPub
        val changedPub = IdentityCrypto.identityPublicKey(ShareCrypto.newKey())
        val result = KeyExchange.runInner(
            aliceId, aliceVault, listOf(bobFriend(changedPub)), emptyList(), deps(stores, mailbox),
        )
        assertEquals(0, result.deposited)
        assertEquals(listOf(bobId), result.pinningWarnings)
        assertTrue(mailbox.posted.isEmpty())
        // Pin is not silently updated to the changed key.
        assertEquals(bobPub, stores.pins[bobId])
    }

    @Test fun oldServerIsTolerated() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        mailbox.getResult = Accounts.GetWrapsResult(emptyList(), unavailable = true)
        val collect = KeyExchange.runInner(
            aliceId, aliceVault, listOf(bobFriend()), emptyList(), deps(stores, mailbox),
        )
        assertTrue(collect.unavailable)
        assertEquals(0, collect.deposited)

        // Collect works but deposit 404s: unavailable, no markers recorded.
        mailbox.getResult = Accounts.GetWrapsResult(emptyList())
        mailbox.postUnavailable = true
        val deposit = KeyExchange.runInner(
            aliceId, aliceVault, listOf(bobFriend()), emptyList(), deps(stores, mailbox),
        )
        assertTrue(deposit.unavailable)
        assertEquals(0, deposit.deposited)
        assertTrue(stores.markers.isEmpty())
        assertTrue(stores.pins.isEmpty())
    }

    @Test fun depositsAreBatchedAtMostFifty() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        val friends = (1..60).map { i ->
            Accounts.Person(
                "friend-$i", null,
                identityPub = IdentityCrypto.identityPublicKey(ShareCrypto.newKey()),
            )
        }
        val result = KeyExchange.runInner(aliceId, aliceVault, friends, emptyList(), deps(stores, mailbox))
        assertEquals(60, result.deposited)
        assertEquals(listOf(50, 10), mailbox.postBatchSizes)
    }

    @Test fun depositProfileKeyWrapHonoursMarkersAndPins() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        val d = deps(stores, mailbox)
        assertTrue(KeyExchange.depositProfileKeyWrap(aliceId, aliceVault, bobId, bobPub, d))
        assertEquals(1, mailbox.posted.size)
        // Second deposit within the marker window is a no-op success.
        assertTrue(KeyExchange.depositProfileKeyWrap(aliceId, aliceVault, bobId, bobPub, d))
        assertEquals(1, mailbox.posted.size)
        // A changed key is refused.
        val changedPub = IdentityCrypto.identityPublicKey(ShareCrypto.newKey())
        assertFalse(KeyExchange.depositProfileKeyWrap(aliceId, aliceVault, bobId, changedPub, d))
        assertEquals(1, mailbox.posted.size)
    }

    @Test fun reDepositsAfterUnfriendReAddInsteadOfMarkerSuppressing() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        val d = deps(stores, mailbox)
        suspend fun run(friends: List<Accounts.Person>) =
            KeyExchange.runInner(aliceId, aliceVault, friends, emptyList(), d)

        assertEquals(1, run(listOf(bobFriend())).deposited)
        assertEquals(bobPub, stores.pins[bobId])
        // Unfriended: a run with Bob absent prunes his sent-marker (the pin
        // stays; only the unfriend handler clears it).
        assertEquals(0, run(emptyList()).deposited)
        assertTrue(stores.markers.isEmpty())
        assertEquals(bobPub, stores.pins[bobId])
        // Re-added within the marker window: deposit happens again.
        assertEquals(1, run(listOf(bobFriend())).deposited)
        // Accept-path force deposit also bypasses the marker; without force
        // it is still a marker-suppressed no-op success.
        assertTrue(KeyExchange.depositProfileKeyWrap(aliceId, aliceVault, bobId, bobPub, d))
        assertEquals(2, mailbox.postBatchSizes.size)
        assertTrue(
            KeyExchange.depositProfileKeyWrap(aliceId, aliceVault, bobId, bobPub, d, force = true),
        )
        assertEquals(3, mailbox.postBatchSizes.size)
        // Clearing peer state (unfriend handler) removes marker + pin, and
        // only that peer's: another peer's marker/pin survive.
        stores.markers["profile-key|test-account-carol||$bobPub"] = stores.now
        stores.pins["test-account-carol"] = bobPub
        KeyExchange.clearKeyExchangeStateForPeer(bobId, d)
        assertEquals(setOf("profile-key|test-account-carol||$bobPub"), stores.markers.keys)
        assertNull(stores.pins[bobId])
        assertEquals(bobPub, stores.pins["test-account-carol"])
        assertEquals(1, run(listOf(bobFriend())).deposited)
    }

    @Test fun prunesGroupMarkersForNonCoMembersOnly() = runBlocking {
        val stores = FakeStores()
        val mailbox = FakeMailbox()
        stores.groupKeys["test-group-1"] = ShareCrypto.newKey()
        val d = deps(stores, mailbox)

        // Friend + co-member: profile and group wraps deposited.
        val first = KeyExchange.runInner(
            aliceId, aliceVault, listOf(bobFriend()), listOf(groupWithBob()), d,
        )
        assertEquals(2, first.deposited)
        // Bob leaves the group but stays a friend: group marker pruned,
        // profile marker kept, nothing re-deposited.
        val second = KeyExchange.runInner(aliceId, aliceVault, listOf(bobFriend()), emptyList(), d)
        assertEquals(0, second.deposited)
        assertEquals(1, stores.markers.size)
        assertTrue(stores.markers.keys.single().startsWith("profile-key|"))
        // Bob rejoins the group within the marker window: only the group
        // wrap is deposited again.
        val third = KeyExchange.runInner(
            aliceId, aliceVault, listOf(bobFriend()), listOf(groupWithBob()), d,
        )
        assertEquals(1, third.deposited)
        assertEquals("group-key", mailbox.posted.last().kind)
    }

    @Test fun sealedProfilePayloadOnlyWhenRecipientPublished() {
        val alice = SignedIn(aliceId, "session", aliceVault)
        val recipient = Accounts.HandleProfile(bobId, "bob", "Bob", identityPub = bobPub)
        val payload = Accounts.sealedProfilePayload(alice, recipient)
        assertTrue(IdentityCrypto.isSealedWire(payload))
        assertEquals(
            ShareCrypto.profileKey(aliceVault),
            IdentityCrypto.openSealed(
                IdentityCrypto.identitySeed(bobVault), payload!!, "profile-key", aliceId, bobId, "",
            ),
        )
        // No identity key published (old client/server): no payload, as before.
        assertNull(Accounts.sealedProfilePayload(alice, recipient.copy(identityPub = null)))
        assertNull(Accounts.sealedProfilePayload(alice, null))
        // Locked vault: nothing sealed.
        assertNull(Accounts.sealedProfilePayload(alice.copy(vaultKey = null), recipient))
    }

    @Test fun publishIdentityNeverRunsWithLockedVault() = runBlocking {
        // Blocked/locked state: returns false without any network call.
        assertFalse(Accounts.publishIdentity(SignedIn(aliceId, "session", null)))
    }

    @Test fun memberDisplayLabelFallbackChain() {
        fun member(entry: Accounts.GroupEntry?, displayName: String? = null, handle: String? = null) =
            Accounts.GroupMember(bobId, entry, handle = handle, displayName = displayName)
        assertEquals("Bobby", member(Accounts.GroupEntry("Bobby"), "Bob", "bob").displayLabel())
        assertEquals("Bob", member(Accounts.GroupEntry("Member"), "Bob", "bob").displayLabel())
        assertEquals("Bob", member(null, "Bob", "bob").displayLabel())
        assertEquals("@bob", member(null, null, "bob").displayLabel())
        assertEquals("Member", member(Accounts.GroupEntry("Member")).displayLabel())
        assertEquals("Member", member(null).displayLabel())
    }
}
