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
data class ChatPayload(
    val v: Int = 1,
    val type: String = "text", // "text", "pin", "rsvp", "pin_clear"
    val text: String = "",
    val pin: MeetupPin? = null,
    val replyToPinId: String? = null,
    val rsvp: String? = null, // "going", "maybe", "cant_go", "on_my_way"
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
