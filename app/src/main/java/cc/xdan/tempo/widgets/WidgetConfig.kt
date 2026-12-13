package cc.xdan.tempo.widgets

import android.content.Context
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset

/**
 * Per-widget configuration.
 *
 * Keeps only meaningful user choices: which timetable to display, optional theme override
 * (including Material You wallpaper colour), whether subject accents tint countdowns/rows,
 * room visibility, free-period visibility, and end-of-day rest behaviour.
 */
data class WidgetConfig(
    val timetableId: String? = null,
    val preset: ThemePreset? = null,
    val mode: ThemeMode = ThemeMode.SYSTEM,
    val useSubjectAccents: Boolean = true,
    val showLocation: Boolean = true,
    val showFreePeriods: Boolean = true,
    val pauseAfterLastLesson: Boolean = false,
)

internal object WidgetConfigStore {
    private const val PREFS_NAME = "widgets"

    private val legacyKeys = listOf(
        "icons",
        "outlined",
        "lessonBackground",
        "outline",
        "outerOutline",
        "followLocations",
        "themedLessons",
        "empty",
    )

    private val currentKeys = listOf(
        "table",
        "theme",
        "mode",
        "subjectAccents",
        "location",
        "freePeriods",
        "doneForDay",
    )

    fun read(context: Context, id: Int): WidgetConfig {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val timetableId = prefs.getString("$id.table", null)?.takeIf { it.isNotBlank() }
        val preset = prefs.getString("$id.theme", null)?.let { saved ->
            ThemePreset.entries.firstOrNull { it.name == saved }
        }
        val mode = prefs.getString("$id.mode", null)?.let { saved ->
            ThemeMode.entries.firstOrNull { it.name == saved }
        } ?: ThemeMode.SYSTEM
        val useSubjectAccents = if (prefs.contains("$id.subjectAccents")) {
            prefs.getBoolean("$id.subjectAccents", true)
        } else {
            !prefs.getBoolean("$id.themedLessons", false)
        }
        val showLocation = prefs.getBoolean("$id.location", true)
        val showFreePeriods = prefs.getBoolean("$id.freePeriods", true)
        val pauseAfterLastLesson = prefs.getBoolean("$id.doneForDay", false)
        return WidgetConfig(
            timetableId = timetableId,
            preset = preset,
            mode = mode,
            useSubjectAccents = useSubjectAccents,
            showLocation = showLocation,
            showFreePeriods = showFreePeriods,
            pauseAfterLastLesson = pauseAfterLastLesson,
        )
    }

    fun save(context: Context, id: Int, config: WidgetConfig) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().apply {
            if (config.timetableId.isNullOrBlank()) remove("$id.table") else putString("$id.table", config.timetableId)
            if (config.preset == null) remove("$id.theme") else putString("$id.theme", config.preset.name)
            putString("$id.mode", config.mode.name)
            putBoolean("$id.subjectAccents", config.useSubjectAccents)
            putBoolean("$id.location", config.showLocation)
            putBoolean("$id.freePeriods", config.showFreePeriods)
            putBoolean("$id.doneForDay", config.pauseAfterLastLesson)
            legacyKeys.forEach { remove("$id.$it") }
        }.apply()
    }

    fun delete(context: Context, id: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().apply {
            (currentKeys + legacyKeys).forEach { remove("$id.$it") }
        }.apply()
    }
}
