package cc.xdan.tempo.showcase

import android.content.Intent
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import java.time.LocalDateTime

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class ShowcaseIntentParserTest {

    @Test
    fun returnsNullWhenShowcaseExtraIsAbsent() {
        val intent = Intent().putExtra("openDestination", "TIMETABLE")
        assertNull(ShowcaseIntentParser.parse(intent))
    }

    @Test
    fun parsesDisabledShowcaseExtra() {
        val intent = Intent().putExtra("showcase", false)
        val parsed = ShowcaseIntentParser.parse(intent)
        assertNotNull(parsed)
        assertFalse(parsed!!.enabled)
    }

    @Test
    fun parsesTypedShowcaseExtras() {
        val intent = Intent().apply {
            putExtra("showcase", true)
            putExtra("fixedTime", "2026-10-14T10:25:00")
            putExtra("theme", "OCEAN")
            putExtra("darkMode", true)
            putExtra("openDestination", "MEETUPS")
            putExtra("weekView", true)
            putExtra("openScheduleDate", "2026-10-14")
        }

        val parsed = ShowcaseIntentParser.parse(intent)
        assertNotNull(parsed)
        assertTrue(parsed!!.enabled)
        assertEquals(LocalDateTime.of(2026, 10, 14, 10, 25, 0), parsed.fixedTime)
        assertEquals(ThemePreset.OCEAN, parsed.themePreset)
        assertEquals(ThemeMode.DARK, parsed.themeMode)
        assertEquals("MEETUPS", parsed.openDestination)
        assertEquals(true, parsed.weekView)
        assertEquals("2026-10-14", parsed.openScheduleDate)
    }

    @Test
    fun parsesStringExtrasForAdbConvenienceAndDefaultsHeroTimestamp() {
        val intent = Intent().apply {
            putExtra("showcase", "true")
            putExtra("theme", "material-you")
            putExtra("darkMode", "false")
            putExtra("openDestination", "you")
            putExtra("weekView", "false")
        }

        val parsed = ShowcaseIntentParser.parse(intent)
        assertNotNull(parsed)
        assertTrue(parsed!!.enabled)
        assertEquals(ShowcaseFixtures.DEFAULT_HERO_TIME, parsed.fixedTime)
        assertEquals(ThemePreset.MATERIAL_YOU, parsed.themePreset)
        assertEquals(ThemeMode.LIGHT, parsed.themeMode)
        assertEquals("YOU", parsed.openDestination)
        assertEquals(false, parsed.weekView)
        assertEquals("2026-10-14", parsed.openScheduleDate)
    }
}
