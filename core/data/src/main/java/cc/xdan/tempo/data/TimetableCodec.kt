package cc.xdan.tempo.data

import cc.xdan.tempo.model.Timetable
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*

/** Strict decoding keeps unknown versions or malformed references from becoming valid state. */
object TimetableCodec {
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = false }
    fun encode(value: Timetable): String = json.encodeToString(value)
    fun decode(text: String): Timetable = decodeElement(json.parseToJsonElement(text).jsonObject)

    internal fun migrateElement(root: JsonObject): JsonObject {
        val version = root["schemaVersion"]?.jsonPrimitive?.int ?: 1
        require(version in 1..3) { "Unsupported timetable version: $version" }
        return if (version == 1) JsonObject(root.toMutableMap().apply {
            this["schemaVersion"] = JsonPrimitive(3)
            val step = root["onboardingStep"]?.jsonPrimitive?.int ?: 0
            val onboarded = root["onboarded"]?.jsonPrimitive?.boolean ?: false
            this["onboardingStep"] = JsonPrimitive(if (onboarded) step else when (step) { 1 -> 2; 2 -> 3; else -> step })
        }) else if (version == 2) JsonObject(root.toMutableMap().apply { this["schemaVersion"] = JsonPrimitive(3) }) else root
    }

    internal fun decodeElement(root: JsonObject): Timetable =
        json.decodeFromJsonElement<Timetable>(migrateElement(root))
}
