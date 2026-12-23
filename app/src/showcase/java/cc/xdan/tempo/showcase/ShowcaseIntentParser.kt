package cc.xdan.tempo.showcase

import android.content.Intent
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.OffsetDateTime
import java.time.ZoneId
import java.util.Locale

/** Parsed debug/qa showcase launch configuration from [Intent] extras. */
data class ShowcaseConfig(
    val enabled: Boolean,
    val fixedTime: LocalDateTime = ShowcaseFixtures.DEFAULT_HERO_TIME,
    val themePreset: ThemePreset? = null,
    val themeMode: ThemeMode? = null,
    val openDestination: String? = null,
    val weekView: Boolean? = null,
    val openScheduleDate: String? = null,
)

object ShowcaseIntentParser {
    const val EXTRA_SHOWCASE = "showcase"
    const val EXTRA_FIXED_TIME = "fixedTime"
    const val EXTRA_THEME = "theme"
    const val EXTRA_DARK_MODE = "darkMode"
    const val EXTRA_OPEN_DESTINATION = "openDestination"
    const val EXTRA_WEEK_VIEW = "weekView"
    const val EXTRA_OPEN_SCHEDULE_DATE = "openScheduleDate"

    private val VALID_DESTINATIONS = setOf(
        "NOW", "TIMETABLE", "MEETUPS", "FRIENDS", "YOU", "LIBRARY", "SETTINGS",
    )

    fun parse(intent: Intent?): ShowcaseConfig? {
        intent ?: return null
        val rawShowcase = readBooleanExtra(intent, EXTRA_SHOWCASE) ?: return null
        if (!rawShowcase) {
            return ShowcaseConfig(enabled = false)
        }
        val fixedTime = parseDateTime(intent.getStringExtra(EXTRA_FIXED_TIME))
            ?: ShowcaseFixtures.DEFAULT_HERO_TIME
        val themePreset = parseThemePreset(intent.getStringExtra(EXTRA_THEME))
        val themeMode = parseThemeMode(intent)
        val openDestination = parseDestination(intent.getStringExtra(EXTRA_OPEN_DESTINATION))
        val weekView = readBooleanExtra(intent, EXTRA_WEEK_VIEW)
        val openScheduleDate = parseScheduleDate(intent.getStringExtra(EXTRA_OPEN_SCHEDULE_DATE))
            ?: fixedTime.toLocalDate().toString()
        return ShowcaseConfig(
            enabled = true,
            fixedTime = fixedTime,
            themePreset = themePreset,
            themeMode = themeMode,
            openDestination = openDestination,
            weekView = weekView,
            openScheduleDate = openScheduleDate,
        )
    }

    internal fun parseDateTime(raw: String?, zone: ZoneId = ZoneId.systemDefault()): LocalDateTime? {
        val text = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { LocalDateTime.parse(text) }.getOrNull()
            ?: runCatching { OffsetDateTime.parse(text).atZoneSameInstant(zone).toLocalDateTime() }.getOrNull()
            ?: runCatching { Instant.parse(text).atZone(zone).toLocalDateTime() }.getOrNull()
    }

    internal fun parseThemePreset(raw: String?): ThemePreset? {
        val normalized = raw?.trim()?.takeIf { it.isNotEmpty() }
            ?.uppercase(Locale.ROOT)
            ?.replace('-', '_')
            ?.replace(' ', '_')
            ?: return null
        return ThemePreset.entries.firstOrNull { it.name == normalized }
    }

    internal fun parseDestination(raw: String?): String? {
        val normalized = raw?.trim()?.takeIf { it.isNotEmpty() }
            ?.uppercase(Locale.ROOT)
            ?.replace('-', '_')
            ?: return null
        return when (normalized) {
            "MEET_UPS" -> "MEETUPS"
            "PROFILE" -> "YOU"
            "WEEK" -> "TIMETABLE"
            in VALID_DESTINATIONS -> normalized
            else -> null
        }
    }

    internal fun parseScheduleDate(raw: String?): String? {
        val text = raw?.trim()?.takeIf { it.isNotEmpty() } ?: return null
        return runCatching { LocalDate.parse(text).toString() }.getOrNull()
    }

    private fun parseThemeMode(intent: Intent): ThemeMode? {
        val boolValue = readBooleanExtra(intent, EXTRA_DARK_MODE)
        if (boolValue != null) {
            return if (boolValue) ThemeMode.DARK else ThemeMode.LIGHT
        }
        val raw = intent.getStringExtra(EXTRA_DARK_MODE)?.trim()?.uppercase(Locale.ROOT) ?: return null
        return when (raw) {
            "DARK" -> ThemeMode.DARK
            "LIGHT" -> ThemeMode.LIGHT
            "SYSTEM", "AUTO" -> ThemeMode.SYSTEM
            else -> null
        }
    }

    private fun readBooleanExtra(intent: Intent, key: String): Boolean? {
        val extras = intent.extras ?: return null
        if (!extras.containsKey(key)) return null
        @Suppress("DEPRECATION")
        return when (val value = extras.get(key)) {
            is Boolean -> value
            is String -> when (value.trim().lowercase(Locale.ROOT)) {
                "true", "1", "yes" -> true
                "false", "0", "no" -> false
                else -> null
            }
            is Int -> value != 0
            else -> null
        }
    }
}
