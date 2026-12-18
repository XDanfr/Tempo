package cc.xdan.tempo.i18n

import androidx.annotation.StringRes
import androidx.compose.runtime.Composable
import androidx.compose.ui.res.stringResource
import cc.xdan.tempo.R
import cc.xdan.tempo.model.BlockStyle
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimetablePurpose
import cc.xdan.tempo.ui.Destination
import cc.xdan.tempo.ui.SettingsPage

@StringRes
fun Destination.labelRes(): Int = when (this) {
    Destination.NOW -> R.string.nav_now
    Destination.TIMETABLE -> R.string.nav_timetable
    Destination.MEETUPS -> R.string.nav_meetups
    Destination.FRIENDS -> R.string.nav_friends
    Destination.YOU -> R.string.nav_you
    Destination.LIBRARY -> R.string.nav_library
    Destination.SETTINGS -> R.string.nav_settings
}

@StringRes
fun SettingsPage.labelRes(): Int = when (this) {
    SettingsPage.APPEARANCE -> R.string.settings_appearance
    SettingsPage.CELEBRATIONS -> R.string.settings_progress
    SettingsPage.LANGUAGE -> R.string.settings_language
    SettingsPage.UPDATES -> R.string.settings_updates
    SettingsPage.SCHEDULE -> R.string.settings_schedule
    SettingsPage.HOURS -> R.string.settings_hours
    SettingsPage.PERIODS -> R.string.settings_periods
}

@StringRes
fun ProgressMode.labelRes(): Int = when (this) {
    ProgressMode.OFF -> R.string.progress_off
    ProgressMode.CELEBRATIONS -> R.string.progress_celebrations
    ProgressMode.STREAKS -> R.string.progress_streaks
}

@StringRes
fun TimetablePurpose.labelRes(): Int = when (this) {
    TimetablePurpose.SCHOOL -> R.string.purpose_school
    TimetablePurpose.COLLEGE -> R.string.purpose_college
    TimetablePurpose.WORK -> R.string.purpose_work
    TimetablePurpose.PERSONAL -> R.string.purpose_personal
}

@StringRes
fun ThemePreset.labelRes(): Int = when (this) {
    ThemePreset.FOREST -> R.string.theme_preset_forest
    ThemePreset.OCEAN -> R.string.theme_preset_ocean
    ThemePreset.AMBER -> R.string.theme_preset_amber
    ThemePreset.MATERIAL_YOU -> R.string.theme_preset_material_you
    ThemePreset.RED -> R.string.theme_preset_red
    ThemePreset.VIOLET -> R.string.theme_preset_violet
    ThemePreset.ROSE -> R.string.theme_preset_rose
}

@StringRes
fun ThemeMode.labelRes(): Int = when (this) {
    ThemeMode.SYSTEM -> R.string.theme_mode_system
    ThemeMode.LIGHT -> R.string.theme_mode_light
    ThemeMode.DARK -> R.string.theme_mode_dark
}

@StringRes
fun BlockStyle.labelRes(): Int = when (this) {
    BlockStyle.FILLED -> R.string.appearance_filled
    BlockStyle.OUTLINED -> R.string.appearance_outlined
}

@StringRes
fun ExpressiveFeel.labelRes(): Int = when (this) {
    ExpressiveFeel.EXPRESSIVE -> R.string.feel_expressive
    ExpressiveFeel.CALM -> R.string.feel_calm
}

@StringRes
fun weekdayNameRes(day: Int): Int = when (day) {
    1 -> R.string.weekday_mon
    2 -> R.string.weekday_tue
    3 -> R.string.weekday_wed
    4 -> R.string.weekday_thu
    5 -> R.string.weekday_fri
    6 -> R.string.weekday_sat
    7 -> R.string.weekday_sun
    else -> R.string.weekday_mon
}

@StringRes
fun weekdayShortRes(day: Int): Int = when (day) {
    1 -> R.string.weekday_short_mon
    2 -> R.string.weekday_short_tue
    3 -> R.string.weekday_short_wed
    4 -> R.string.weekday_short_thu
    5 -> R.string.weekday_short_fri
    6 -> R.string.weekday_short_sat
    7 -> R.string.weekday_short_sun
    else -> R.string.weekday_short_mon
}

@Composable
fun languageOptionLabel(tag: String): String = when (tag) {
    "" -> stringResource(R.string.language_system)
    "en" -> stringResource(R.string.language_en)
    "zh" -> stringResource(R.string.language_zh)
    else -> tag
}
