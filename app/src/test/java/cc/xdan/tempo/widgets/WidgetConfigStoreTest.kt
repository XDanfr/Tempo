package cc.xdan.tempo.widgets

import android.content.Context
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 35])
class WidgetConfigStoreTest {
    @Test
    fun saveReadAndDeleteRoundTrip() {
        val context = RuntimeEnvironment.getApplication()
        val config = WidgetConfig(
            timetableId = "college",
            preset = ThemePreset.OCEAN,
            mode = ThemeMode.DARK,
            useSubjectAccents = false,
            showLocation = false,
            showFreePeriods = false,
            pauseAfterLastLesson = true,
        )
        WidgetConfigStore.save(context, 101, config)
        assertEquals(config, WidgetConfigStore.read(context, 101))

        WidgetConfigStore.delete(context, 101)
        assertEquals(WidgetConfig(), WidgetConfigStore.read(context, 101))
    }

    @Test
    fun migratesLegacyPreferencesAndCleansObsoleteKeysOnSave() {
        val context = RuntimeEnvironment.getApplication()
        val prefs = context.getSharedPreferences("widgets", Context.MODE_PRIVATE)
        prefs.edit()
            .putString("202.table", "work")
            .putString("202.theme", ThemePreset.VIOLET.name)
            .putString("202.mode", ThemeMode.LIGHT.name)
            .putBoolean("202.themedLessons", true) // legacy inverted flag -> useSubjectAccents = false
            .putBoolean("202.location", false)
            .putBoolean("202.doneForDay", true)
            .putBoolean("202.outerOutline", true)
            .putBoolean("202.lessonBackground", true)
            .putString("202.empty", "Old custom empty text")
            .apply()

        val migrated = WidgetConfigStore.read(context, 202)
        assertEquals("work", migrated.timetableId)
        assertEquals(ThemePreset.VIOLET, migrated.preset)
        assertEquals(ThemeMode.LIGHT, migrated.mode)
        assertFalse(migrated.useSubjectAccents)
        assertFalse(migrated.showLocation)
        assertTrue(migrated.pauseAfterLastLesson)

        WidgetConfigStore.save(context, 202, migrated.copy(useSubjectAccents = true))
        assertFalse(prefs.contains("202.themedLessons"))
        assertFalse(prefs.contains("202.outerOutline"))
        assertFalse(prefs.contains("202.lessonBackground"))
        assertFalse(prefs.contains("202.empty"))
        assertTrue(WidgetConfigStore.read(context, 202).useSubjectAccents)

        WidgetConfigStore.save(context, 202, WidgetConfig())
        assertNull(WidgetConfigStore.read(context, 202).timetableId)
        assertNull(WidgetConfigStore.read(context, 202).preset)
    }
}
