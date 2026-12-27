package cc.xdan.tempo.account

import android.net.Uri
import cc.xdan.tempo.parseFriendInviteUri
import cc.xdan.tempo.parseGroupInviteUri
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class GroupInviteTest {
    private val groupId = "AbCdEfGhIjKlMnOpQrStUv"
    private val groupKey = "1234567890123456789012345678901234567890123"
    private val inviteToken = "ZyXwVuTsRqPoNmLkJiHgFe"

    @Test
    fun groupInviteLinkIncludesTokenWhenPresent() {
        val withToken = Accounts.groupInviteLink(groupId, groupKey, inviteToken)
        assertEquals("https://tempo.xdan.cc/g/$groupId#k=$groupKey&t=$inviteToken", withToken)

        val withoutToken = Accounts.groupInviteLink(groupId, groupKey)
        assertEquals("https://tempo.xdan.cc/g/$groupId#k=$groupKey", withoutToken)
    }

    @Test
    fun parseGroupInviteUriExtractsFragmentKeyAndToken() {
        val uri = Uri.parse(Accounts.groupInviteLink(groupId, groupKey, inviteToken))
        val parsed = parseGroupInviteUri(uri)
        assertEquals(groupId, parsed?.groupId)
        assertEquals(groupKey, parsed?.groupKey)
        assertEquals(inviteToken, parsed?.inviteToken)
    }

    @Test
    fun parseGroupInviteUriSupportsLegacyLinksAndQueryFallback() {
        val legacy = parseGroupInviteUri(Uri.parse("https://tempo.xdan.cc/g/$groupId#k=$groupKey"))
        assertEquals(groupId, legacy?.groupId)
        assertEquals(groupKey, legacy?.groupKey)
        assertNull(legacy?.inviteToken)

        val queryToken = parseGroupInviteUri(Uri.parse("https://tempo.xdan.cc/g/$groupId?t=$inviteToken#k=$groupKey"))
        assertEquals(inviteToken, queryToken?.inviteToken)
    }

    @Test
    fun parseFriendInviteUriSupportsExtraFragmentParams() {
        val plain = parseFriendInviteUri(Uri.parse("https://tempo.xdan.cc/f/$groupId#k=$groupKey"))
        assertEquals(groupId to groupKey, plain)

        val withExtra = parseFriendInviteUri(Uri.parse("https://tempo.xdan.cc/f/$groupId#k=$groupKey&v=2"))
        assertEquals(groupId to groupKey, withExtra)

        val reordered = parseFriendInviteUri(Uri.parse("https://tempo.xdan.cc/f/$groupId#src=qr&k=$groupKey"))
        assertEquals(groupId to groupKey, reordered)
    }
}
