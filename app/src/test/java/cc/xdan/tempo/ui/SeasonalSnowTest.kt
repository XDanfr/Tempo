package cc.xdan.tempo.ui

import android.content.Context
import androidx.test.core.app.ApplicationProvider
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class SeasonalSnowTest {
    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().clear().commit()
    }

    @Test
    fun seasonalTouchesDefaultsToDisabledOutsideDecemberAndPersistsChanges() {
        val dec = java.time.LocalDate.of(2026, 12, 27)
        val jan = java.time.LocalDate.of(2027, 1, 5)
        assertTrue(SeasonalPrefs.isEnabled(context, dec))
        assertFalse(SeasonalPrefs.isEnabled(context, jan))
        SeasonalPrefs.setEnabled(context, false)
        assertFalse(SeasonalPrefs.isEnabled(context, dec))
        SeasonalPrefs.setEnabled(context, true)
        assertTrue(SeasonalPrefs.isEnabled(context, jan))
    }

    @Test
    fun januaryRolloverDisablesSnowAndShowsNoticeOnlyIfUsedInDecember() {
        val dec = java.time.LocalDate.of(2026, 12, 27)
        val jan = java.time.LocalDate.of(2027, 1, 2)

        // Fresh install in January without December usage: disabled, no popup.
        SeasonalPrefs.syncForLaunch(context, jan)
        assertFalse(SeasonalPrefs.isEnabled(context, jan))
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan))

        // Reset prefs and simulate December usage followed by January rollover.
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().clear().commit()
        SeasonalPrefs.syncForLaunch(context, dec)
        assertTrue(SeasonalPrefs.isEnabled(context, dec))
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, dec))

        SeasonalPrefs.syncForLaunch(context, jan)
        assertFalse(SeasonalPrefs.isEnabled(context, jan))
        assertTrue(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan))

        SeasonalPrefs.dismissPostDecemberNotice(context)
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan))

        // Re-enabling in January is respected on subsequent launches.
        SeasonalPrefs.setEnabled(context, true)
        SeasonalPrefs.syncForLaunch(context, jan.plusDays(1))
        assertTrue(SeasonalPrefs.isEnabled(context, jan.plusDays(1)))
    }

    @Test
    fun snowStartsEmptyBuildsWhereFlakesLandOverflowsAndShakesOnTapAndScroll() {
        val state = SeasonalSnowState(enabled = true, reducedMotion = false, calm = false)
        val surface = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 7)
        state.updateBounds(
            surface = surface,
            left = 100f,
            top = 300f,
            right = 500f,
            bottom = 360f,
            rootW = 1080f,
            rootH = 2200f,
            visible = true,
            density = 1f,
        )

        // Starts completely bare everywhere snow hasn't reached yet.
        assertEquals(0f, surface.totalMass, 0.001f)
        assertTrue(surface.bins.all { it == 0f })

        // Flake landing on the left side smoothly builds snow ONLY on the left, leaving the right side bare!
        val landed = state.tryLandFlake(
            cx = 160f,
            prevY = 294f,
            curY = 302f,
            radiusPx = 4f,
            colorSlot = 0,
            canvasW = 1080f,
            canvasH = 2200f,
            density = 1f,
        )
        assertTrue(landed)
        repeat(6) { state.stepPhysics(0.05f, 1080f, 2200f, 1f) }
        assertTrue(surface.totalMass > 0f)
        assertTrue(surface.bins[2] > 0f)
        assertEquals(0f, surface.bins.last(), 0.001f)

        // Heavy accumulation on one spot triggers dynamic overflow / avalanche into falling clumps.
        repeat(45) {
            state.tryLandFlake(
                cx = 160f,
                prevY = 280f,
                curY = 301f,
                radiusPx = 5f,
                colorSlot = 1,
                canvasW = 1080f,
                canvasH = 2200f,
                density = 1f,
            )
        }
        repeat(6) { state.stepPhysics(0.016f, 1080f, 2200f, 1f) }
        assertTrue("Overflow should spawn falling snow clumps", state.shedActive.any { it })

        // Tapping the button shakes off part of the snow (not erasing everything silently).
        val beforeTap = surface.totalMass
        state.shakeSurface(surface, density = 1f, strength = 0.5f)
        assertTrue(surface.totalMass < beforeTap)
        assertTrue(surface.totalMass > 0f)

        // Rapid scrolling shakes additional snow loose.
        val beforeScroll = surface.totalMass
        state.updateBounds(
            surface = surface,
            left = 100f,
            top = 240f,
            right = 500f,
            bottom = 300f,
            rootW = 1080f,
            rootH = 2200f,
            visible = true,
            density = 1f,
        )
        assertTrue(surface.totalMass < beforeScroll)
    }
}
