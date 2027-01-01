package cc.xdan.tempo.account

import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.util.Base64

class ChatModelsTest {
    private val json = Json {
        ignoreUnknownKeys = true
        encodeDefaults = true
        explicitNulls = false
    }

    private fun msg(id: String, sender: String, ts: Long, payload: ChatPayload) =
        ChatMessage(id = id, threadId = "dm:a:b", senderId = sender, createdAt = ts, payload = payload)

    @Test
    fun payloadRoundTripPreservesAllNewAndLegacyFields() {
        val cases = listOf(
            ChatPayload(
                type = "text",
                text = "See you soon!",
                replyToMessageId = "m1",
                replyToSenderId = "u1",
                replyToPreview = "Coffee?",
            ),
            ChatPayload(
                type = "pin",
                pin = MeetupPin(id = "p1", name = "Library", latitude = 51.5, longitude = -0.1, kind = "meetup"),
            ),
            ChatPayload(type = "rsvp", replyToPinId = "p1", rsvp = "going"),
            ChatPayload(type = "pin_clear", replyToPinId = "p1"),
            ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "🔥", reactionAction = "add"),
            ChatPayload(
                type = "voice",
                audioB64 = "AAAA",
                audioMime = "audio/mp4",
                audioDurationMs = 4200L,
                waveform = listOf(10, 45, 90, 30),
            ),
            ChatPayload(
                type = "image",
                text = "Sunset",
                mediaId = "med-123",
                mediaKey = "key-abc",
                mediaMime = "image/webp",
                mediaWidth = 960,
                mediaHeight = 720,
                mediaSize = 123456,
                mediaSha256 = "deadbeef",
                transferMode = "ephemeral",
            ),
            ChatPayload(
                type = "rtc_signal",
                signalId = "sig-1",
                signalTargetId = "u2",
                signalKind = "offer",
                signalData = "sdp",
            ),
            ChatPayload(
                type = "poll",
                poll = ChatPoll(id = "poll-1", question = "Lunch?", options = listOf("Tacos", "Ramen"), multi = true),
            ),
            ChatPayload(type = "poll_vote", replyToPollId = "poll-1", pollOptionIndex = 1),
            ChatPayload(
                type = "free_slot",
                freeSlot = FreeSlotInvite(dateIso = "2026-12-31", startMin = 720, endMin = 780, note = "Free for coffee"),
            ),
        )

        cases.forEach { original ->
            val encoded = json.encodeToString(original)
            val decoded = json.decodeFromString<ChatPayload>(encoded)
            assertEquals(original, decoded)
            assertEquals(1, decoded.v)
        }
    }

    @Test
    fun ignoresUnknownForwardCompatibleFields() {
        val raw = """{"v":1,"type":"text","text":"hello","futureField":42,"nested":{"x":true}}"""
        val decoded = json.decodeFromString<ChatPayload>(raw)
        assertEquals("text", decoded.type)
        assertEquals("hello", decoded.text)
    }

    @Test
    fun compactEncodingOmitsNullOptionalFields() {
        val encoded = json.encodeToString(ChatPayload(type = "text", text = "hi"))
        assertFalse(encoded.contains("audioB64"))
        assertFalse(encoded.contains("signalId"))
        assertFalse(encoded.contains("pollOptionIndex"))
    }

    @Test
    fun hiddenPayloadTypesFilterControlAndSignalingFrames() {
        val hidden = listOf("rsvp", "pin_clear", "reaction", "poll_vote", "rtc_signal")
        hidden.forEach {
            assertTrue("Expected $it to be hidden", isHiddenPayloadType(it))
            assertTrue("Expected ChatClient.isHiddenPayloadType($it)", ChatClient.isHiddenPayloadType(it))
        }
        val visible = listOf("text", "pin", "voice", "image", "poll", "free_slot")
        visible.forEach {
            assertFalse("Expected $it to be visible", isHiddenPayloadType(it))
            assertFalse("Expected ChatClient.isHiddenPayloadType($it)", ChatClient.isHiddenPayloadType(it))
        }
    }

    @Test
    fun resolveReactionsFoldsAddRemoveAndReAddChronologically() {
        val messages = listOf(
            // Deliberately out of chronological order
            msg("r4", "u1", 40L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "👍", reactionAction = "add")),
            msg("r3", "u1", 30L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "👍", reactionAction = "remove")),
            msg("r2", "u2", 20L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "👍", reactionAction = "add")),
            msg("r1", "u1", 10L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "👍", reactionAction = "add")),
            msg("r5", "u2", 50L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "❤️", reactionAction = "add")),
            msg("r6", "u2", 60L, ChatPayload(type = "reaction", targetMessageId = "m1", emoji = "❤️", reactionAction = "remove")),
            msg("r7", "u2", 70L, ChatPayload(type = "reaction", targetMessageId = "m2", emoji = "😂", reactionAction = "add")),
            msg("m1", "u1", 1L, ChatPayload(type = "text", text = "hi")),
        )

        val resolved = ChatClient.resolveReactions(messages)
        assertEquals(listOf("u2", "u1"), resolved["m1"]?.get("👍"))
        assertFalse(resolved["m1"]?.containsKey("❤️") == true)
        assertEquals(listOf("u2"), resolved["m2"]?.get("😂"))
    }

    @Test
    fun resolvePollsHandlesSingleAndMultiChoiceAndIgnoresInvalidOptions() {
        val singlePoll = ChatPoll(id = "p-single", question = "Cafe?", options = listOf("A", "B", "C"), multi = false)
        val multiPoll = ChatPoll(id = "p-multi", question = "Days?", options = listOf("Mon", "Tue", "Wed"), multi = true)
        val messages = listOf(
            msg("m1", "u1", 1L, ChatPayload(type = "poll", poll = singlePoll)),
            msg("m2", "u1", 2L, ChatPayload(type = "poll", poll = multiPoll)),
            // Single choice: u1 switches 0 -> 2, u2 picks 2, invalid index 9 ignored
            msg("v1", "u1", 10L, ChatPayload(type = "poll_vote", replyToPollId = "p-single", pollOptionIndex = 0)),
            msg("v2", "u1", 20L, ChatPayload(type = "poll_vote", replyToPollId = "p-single", pollOptionIndex = 2)),
            msg("v3", "u2", 30L, ChatPayload(type = "poll_vote", replyToPollId = "p-single", pollOptionIndex = 2)),
            msg("v4", "u3", 40L, ChatPayload(type = "poll_vote", replyToPollId = "p-single", pollOptionIndex = 9)),
            // Multi choice: u1 adds 0 and 1, then toggles 0 off
            msg("v5", "u1", 50L, ChatPayload(type = "poll_vote", replyToPollId = "p-multi", pollOptionIndex = 0)),
            msg("v6", "u1", 60L, ChatPayload(type = "poll_vote", replyToPollId = "p-multi", pollOptionIndex = 1)),
            msg("v7", "u1", 70L, ChatPayload(type = "poll_vote", replyToPollId = "p-multi", pollOptionIndex = 0)),
            msg("v8", "u2", 80L, ChatPayload(type = "poll_vote", replyToPollId = "p-multi", pollOptionIndex = 0)),
        )

        val resolved = ChatClient.resolvePolls(messages)
        val single = resolved.getValue("p-single")
        assertEquals(emptyList<String>(), single.votesByOption[0])
        assertEquals(emptyList<String>(), single.votesByOption[1])
        assertEquals(listOf("u1", "u2"), single.votesByOption[2])
        assertEquals(2, single.totalVoters)

        val multi = resolved.getValue("p-multi")
        assertEquals(listOf("u2"), multi.votesByOption[0])
        assertEquals(listOf("u1"), multi.votesByOption[1])
        assertEquals(emptyList<String>(), multi.votesByOption[2])
        assertEquals(2, multi.totalVoters)
    }

    @Test
    fun replyPreviewTruncatesCleanly() {
        val longText = "a".repeat(200)
        val preview = replyPreviewFor(ChatPayload(type = "text", text = longText))
        assertEquals(120, preview.length)
        assertTrue(preview.endsWith("…"))
        assertEquals("Voice note (0:05)", replyPreviewFor(ChatPayload(type = "voice", audioDurationMs = 5_200L)))
        assertEquals("Photo: Beach", replyPreviewFor(ChatPayload(type = "image", text = "Beach")))
        assertEquals("Poll: Food?", replyPreviewFor(ChatPayload(type = "poll", poll = ChatPoll("1", "Food?", listOf("X", "Y")))))
        assertEquals("Free slot: 12:30–13:45", replyPreviewFor(ChatPayload(type = "free_slot", freeSlot = FreeSlotInvite("2026-12-31", 750, 825))))
    }

    @Test
    fun chatMediaWaveformAndSha256HelpersWork() {
        val bars = ChatMedia.normalizeWaveform(listOf(0, 5000, 10000, 20000), barCount = 28)
        assertEquals(28, bars.size)
        assertTrue(bars.all { it in 10..100 })
        assertEquals(100, bars.last())

        val data = "hello tempo e2ee".toByteArray()
        val hex = ChatMedia.sha256Hex(data)
        assertTrue(ChatMedia.matchesSha256(data, hex))
        assertTrue(ChatMedia.matchesSha256(data, hex.uppercase()))
        val b64 = Base64.getUrlEncoder().withoutPadding().encodeToString(
            java.security.MessageDigest.getInstance("SHA-256").digest(data),
        )
        assertTrue(ChatMedia.matchesSha256(data, b64))
        assertFalse(ChatMedia.matchesSha256(data, "0000"))
    }
}
