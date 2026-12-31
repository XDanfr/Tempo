package cc.xdan.tempo.data

import cc.xdan.tempo.model.*
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.*

object TimetableCollectionCodec {
    private val json = Json { encodeDefaults = true; ignoreUnknownKeys = false }
    fun encode(collection: TimetableCollection): String = json.encodeToString(collection)
    fun decode(text: String): TimetableCollection {
        val root = json.parseToJsonElement(text).jsonObject
        return if (root["format"] == null) {
            TimetableCollection(timetables = listOf(SavedTimetable("local", TimetableCodec.decodeElement(root))))
        } else {
            require(root["format"]?.jsonPrimitive?.content == "cc.xdan.tempo.library") { "Unsupported saved format" }
            val originalArray = root.getValue("timetables").jsonArray
            var changed = false
            val migratedArray = ArrayList<JsonElement>(originalArray.size)
            for (entry in originalArray) {
                val entryObj = entry.jsonObject
                val timetableObj = entryObj.getValue("timetable").jsonObject
                val migratedTimetable = TimetableCodec.migrateElement(timetableObj)
                if (migratedTimetable === timetableObj) {
                    migratedArray.add(entryObj)
                } else {
                    changed = true
                    migratedArray.add(JsonObject(entryObj.toMutableMap().apply { this["timetable"] = migratedTimetable }))
                }
            }
            val migrated = if (!changed) root else JsonObject(root.toMutableMap().apply {
                this["timetables"] = JsonArray(migratedArray)
            })
            json.decodeFromJsonElement<TimetableCollection>(migrated)
        }
    }
}
