package cc.xdan.tempo.account

import kotlinx.serialization.Serializable

@Serializable
data class MeetupPin(
    val id: String,
    val name: String,
    val detail: String? = null,
    val latitude: Double? = null,
    val longitude: Double? = null,
    val iconKey: String = "place",
    val untilEpochMs: Long = 0L,
    val note: String = "",
    val spanStartMin: Int? = null,
    val spanEndMin: Int? = null,
    val kind: String = "meetup", // "meetup" or "spot"
)

@Serializable
data class ChatPoll(
    val id: String,
    val question: String,
    val options: List<String>,
    val multi: Boolean = false,
)

@Serializable
data class FreeSlotInvite(
    val dateIso: String,
    val startMin: Int,
    val endMin: Int,
    val note: String = "",
)

@Serializable
data class ChatPayload(
    val v: Int = 1,
    val type: String = "text", // "text", "pin", "rsvp", "pin_clear", "reaction", "voice", "image", "rtc_signal", "poll", "poll_vote", "free_slot"
    val text: String = "",
    val pin: MeetupPin? = null,
    val replyToPinId: String? = null,
    val rsvp: String? = null, // "going", "maybe", "cant_go", "on_my_way"
    // Reply metadata on any visible message
    val replyToMessageId: String? = null,
    val replyToSenderId: String? = null,
    val replyToPreview: String? = null,
    // Reaction payload ("reaction")
    val targetMessageId: String? = null,
    val emoji: String? = null,
    val reactionAction: String? = null, // "add" or "remove"
    // Voice note payload ("voice")
    val audioB64: String? = null,
    val audioMime: String? = null,
    val audioDurationMs: Long? = null,
    val waveform: List<Int>? = null,
    // Encrypted image payload ("image")
    val mediaId: String? = null,
    val mediaKey: String? = null,
    val mediaMime: String? = null,
    val mediaWidth: Int? = null,
    val mediaHeight: Int? = null,
    val mediaSize: Int? = null,
    val mediaSha256: String? = null,
    val transferMode: String? = null, // "p2p" or "ephemeral"
    // WebRTC signaling frames ("rtc_signal" — ignored gracefully on Android)
    val signalId: String? = null,
    val signalTargetId: String? = null,
    val signalKind: String? = null,
    val signalData: String? = null,
    // Quick poll payloads ("poll", "poll_vote")
    val poll: ChatPoll? = null,
    val replyToPollId: String? = null,
    val pollOptionIndex: Int? = null,
    // Shared timetable free slot ("free_slot")
    val freeSlot: FreeSlotInvite? = null,
)

data class ChatMessage(
    val id: String,
    val threadId: String,
    val senderId: String,
    val createdAt: Long,
    val payload: ChatPayload,
)

/** Live meet-up pin resolved from a thread's decrypted message stream with RSVPs folded in. */
data class ActivePin(
    val pin: MeetupPin,
    val threadId: String,
    val creatorId: String,
    val createdAt: Long,
    val goingIds: List<String>,
    val maybeIds: List<String>,
    val cantGoIds: List<String>,
)

/** Aggregated reactions for a single emoji on a message. */
data class ReactionSummary(
    val emoji: String,
    val senderIds: List<String>,
)

/** Live poll state resolved by folding `poll_vote` messages chronologically. */
data class PollResult(
    val poll: ChatPoll,
    val messageId: String,
    val creatorId: String,
    val votesByOption: Map<Int, List<String>>,
    val totalVoters: Int,
)

val HIDDEN_PAYLOAD_TYPES: Set<String> = setOf("rsvp", "pin_clear", "reaction", "poll_vote", "rtc_signal")

/** Returns true for control/folded payload types that should not appear as timeline bubbles. */
fun isHiddenPayloadType(type: String): Boolean = type in HIDDEN_PAYLOAD_TYPES

/** Builds a concise (<= 120 char) quoted-reply preview for any visible [ChatPayload]. */
fun replyPreviewFor(payload: ChatPayload): String {
    val raw = when (payload.type) {
        "voice" -> {
            val secs = ((payload.audioDurationMs ?: 0L) / 1000L).coerceAtLeast(1L)
            "Voice note (0:${secs.toString().padStart(2, '0')})"
        }
        "image" -> payload.text.takeIf { it.isNotBlank() }?.let { "Photo: $it" } ?: "Photo"
        "poll" -> payload.poll?.question?.let { "Poll: $it" } ?: "Poll"
        "free_slot" -> payload.freeSlot?.let { slot ->
            val start = "${(slot.startMin / 60).toString().padStart(2, '0')}:${(slot.startMin % 60).toString().padStart(2, '0')}"
            val end = "${(slot.endMin / 60).toString().padStart(2, '0')}:${(slot.endMin % 60).toString().padStart(2, '0')}"
            "Free slot: $start–$end"
        } ?: "Free slot"
        "pin" -> payload.pin?.name?.let { "Pin: $it" } ?: payload.text
        else -> payload.text.ifBlank { payload.pin?.name.orEmpty() }
    }.trim()
    return if (raw.length <= 120) raw else raw.take(119).trimEnd() + "…"
}
