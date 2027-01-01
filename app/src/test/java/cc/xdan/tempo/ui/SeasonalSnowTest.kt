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
    fun seasonalTouchesDefaultsBySeasonAndRespectsPeriodScopedOverrides() {
        val dec2026 = java.time.LocalDate.of(2026, 12, 27)
        val dec2026Late = java.time.LocalDate.of(2026, 12, 31)
        val jan2027 = java.time.LocalDate.of(2027, 1, 1)
        val mar2027 = java.time.LocalDate.of(2027, 3, 15)
        val nov2027 = java.time.LocalDate.of(2027, 11, 30)
        val dec2027 = java.time.LocalDate.of(2027, 12, 1)
        val jan2028 = java.time.LocalDate.of(2028, 1, 1)

        // Defaults: ON in December, OFF from Jan 1 through Nov 30, ON again next December.
        assertTrue(SeasonalPrefs.isSeason(dec2026))
        assertFalse(SeasonalPrefs.isSeason(jan2027))
        assertFalse(SeasonalPrefs.isSeason(nov2027))
        assertTrue(SeasonalPrefs.isSeason(dec2027))

        assertTrue(SeasonalPrefs.isEnabled(context, dec2026))
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027))
        assertFalse(SeasonalPrefs.isEnabled(context, nov2027))
        assertTrue(SeasonalPrefs.isEnabled(context, dec2027))

        // Manual toggle OFF in Dec stays OFF for that December, even across syncForLaunch.
        SeasonalPrefs.setEnabled(context, false, dec2026)
        assertFalse(SeasonalPrefs.isEnabled(context, dec2026))
        SeasonalPrefs.syncForLaunch(context, dec2026Late)
        assertFalse(SeasonalPrefs.isEnabled(context, dec2026Late))

        // Stays OFF on Jan 1, then auto-re-enables when next December starts!
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027))
        assertTrue(SeasonalPrefs.isEnabled(context, dec2027))

        // Manual toggle ON in Jan stays ON for the entire off-season (Jan–Nov), even across launches.
        SeasonalPrefs.setEnabled(context, true, jan2027)
        assertTrue(SeasonalPrefs.isEnabled(context, jan2027))
        SeasonalPrefs.syncForLaunch(context, mar2027)
        assertTrue(SeasonalPrefs.isEnabled(context, mar2027))
        assertTrue(SeasonalPrefs.isEnabled(context, nov2027))

        // Auto-re-enables in December and auto-disables again on Jan 1 of the following year.
        SeasonalPrefs.syncForLaunch(context, dec2027)
        assertTrue(SeasonalPrefs.isEnabled(context, dec2027))
        SeasonalPrefs.syncForLaunch(context, jan2028)
        assertFalse(SeasonalPrefs.isEnabled(context, jan2028))
    }

    @Test
    fun legacyUnscopedPrefAutoDisablesOnJan1AndReEnablesInDecember() {
        val jan2027 = java.time.LocalDate.of(2027, 1, 1)
        val dec2027 = java.time.LocalDate.of(2027, 12, 1)

        // Legacy install had seasonal_touches = true saved without an override period.
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("seasonal_touches", true)
            .commit()
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027))

        // Legacy install had seasonal_touches = false saved on Jan rollover without an override period.
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE)
            .edit()
            .putBoolean("seasonal_touches", false)
            .commit()
        assertTrue(SeasonalPrefs.isEnabled(context, dec2027))
    }

    @Test
    fun januaryRolloverDisablesSnowShowsNoticeOnlyIfUsedInDecemberAndReEnablesNextDec() {
        val dec2026 = java.time.LocalDate.of(2026, 12, 27)
        val jan2027 = java.time.LocalDate.of(2027, 1, 1)
        val dec2027 = java.time.LocalDate.of(2027, 12, 1)

        // Fresh install in January without December usage: disabled, no popup.
        SeasonalPrefs.syncForLaunch(context, jan2027)
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027))
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan2027))

        // Reset prefs and simulate December usage followed by January 1 rollover.
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().clear().commit()
        SeasonalPrefs.syncForLaunch(context, dec2026)
        assertTrue(SeasonalPrefs.isEnabled(context, dec2026))
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, dec2026))

        SeasonalPrefs.syncForLaunch(context, jan2027)
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027))
        assertTrue(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan2027))

        SeasonalPrefs.dismissPostDecemberNotice(context)
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, jan2027))

        // Re-enabling in January is respected on subsequent off-season launches.
        SeasonalPrefs.setEnabled(context, true, jan2027)
        SeasonalPrefs.syncForLaunch(context, jan2027.plusDays(1))
        assertTrue(SeasonalPrefs.isEnabled(context, jan2027.plusDays(1)))

        // Even if user turns it OFF in January, December of that year auto-re-enables it!
        SeasonalPrefs.setEnabled(context, false, jan2027.plusDays(2))
        assertFalse(SeasonalPrefs.isEnabled(context, jan2027.plusDays(2)))
        SeasonalPrefs.syncForLaunch(context, dec2027)
        assertTrue(SeasonalPrefs.isEnabled(context, dec2027))
        assertFalse(SeasonalPrefs.shouldShowPostDecemberNotice(context, dec2027))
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

    @Test
    fun layerStackAndTabSwitchingIsolateSurfacesAndClearTransients() {
        val state = SeasonalSnowState(enabled = true, reducedMotion = false, calm = false)
        val rootChrome = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 1, layerId = "root")
        val meetupsCard = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 2, layerId = "tab:MEETUPS")
        val nowCard = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 3, layerId = "tab:NOW")
        val threadBtn = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 4, layerId = "overlay:thread-1")

        state.updateBounds(
            surface = rootChrome,
            left = 100f,
            top = 1900f,
            right = 500f,
            bottom = 1960f,
            rootW = 1080f,
            rootH = 2200f,
            visible = true,
            density = 1f,
            clipLeft = 100f,
            clipTop = 1900f,
            clipRight = 500f,
            clipBottom = 1960f,
        )
        listOf(meetupsCard, nowCard, threadBtn).forEach { s ->
            state.updateBounds(
                surface = s,
                left = 100f,
                top = 300f,
                right = 500f,
                bottom = 360f,
                rootW = 1080f,
                rootH = 2200f,
                visible = true,
                density = 1f,
                clipLeft = 100f,
                clipTop = 300f,
                clipRight = 500f,
                clipBottom = 360f,
            )
        }

        // On tab:MEETUPS, both meetupsCard and rootChrome belong to the active layer, while nowCard and threadBtn do not.
        state.setActiveTab("tab:MEETUPS")
        assertTrue(state.isSurfaceInActiveLayer(meetupsCard))
        assertTrue(state.isSurfaceInActiveLayer(rootChrome))
        assertFalse(state.isSurfaceInActiveLayer(nowCard))
        assertFalse(state.isSurfaceInActiveLayer(threadBtn))

        // Land snow on meetupsCard -> creates sink puffs and enough mass to shed clumps on shake.
        repeat(6) {
            assertTrue(state.tryLandFlake(200f, 294f, 302f, 4f, 0, 1080f, 2200f, 1f))
        }
        assertEquals(0f, nowCard.totalMass, 0.001f)
        assertTrue(meetupsCard.totalMass > 0f)
        assertTrue(state.sinkActive.any { it })
        state.shakeSurface(meetupsCard, density = 1f, strength = 0.5f)
        assertTrue(state.shedActive.any { it })

        // Pushing an overlay layer hides meetupsCard AND rootChrome, and clears transient sinks/sheds.
        val token = state.pushLayer("overlay:thread-1")
        assertEquals("overlay:thread-1", state.activeLayerId())
        assertTrue(state.isSurfaceInActiveLayer(threadBtn))
        assertFalse(state.isSurfaceInActiveLayer(meetupsCard))
        assertFalse(state.isSurfaceInActiveLayer(rootChrome))
        assertFalse(state.sinkActive.any { it })
        assertFalse(state.shedActive.any { it })

        // Landing a flake while the overlay is open lands ONLY on threadBtn, never meetupsCard underneath.
        val beforeOverlayLand = meetupsCard.totalMass
        assertTrue(state.tryLandFlake(200f, 294f, 302f, 4f, 1, 1080f, 2200f, 1f))
        assertEquals(beforeOverlayLand, meetupsCard.totalMass, 0.001f)
        assertTrue(threadBtn.totalMass > 0f)

        // Popping the overlay layer clears overlay transients and restores tab:MEETUPS + rootChrome.
        assertTrue(state.sinkActive.any { it })
        state.popLayer(token)
        assertEquals("tab:MEETUPS", state.activeLayerId())
        assertFalse(state.sinkActive.any { it })
        assertTrue(state.isSurfaceInActiveLayer(meetupsCard))
        assertTrue(state.isSurfaceInActiveLayer(rootChrome))
        assertFalse(state.isSurfaceInActiveLayer(threadBtn))

        // Switching tabs clears transient puffs/clumps and swaps visible surfaces.
        assertTrue(state.tryLandFlake(200f, 294f, 302f, 4f, 0, 1080f, 2200f, 1f))
        assertTrue(state.sinkActive.any { it })
        state.setActiveTab("tab:NOW")
        assertEquals("tab:NOW", state.activeLayerId())
        assertFalse(state.sinkActive.any { it })
        assertTrue(state.isSurfaceInActiveLayer(nowCard))
        assertTrue(state.isSurfaceInActiveLayer(rootChrome))
        assertFalse(state.isSurfaceInActiveLayer(meetupsCard))
    }

    @Test
    fun clipBoundsAndOverlayOriginAreStoredOnUpdateBounds() {
        val state = SeasonalSnowState(enabled = true, reducedMotion = false, calm = false)
        val surface = state.registerSurface(insetPx = 10f, maxDepthPx = 10f, catchChance = 1f, seed = 9)
        state.updateBounds(
            surface = surface,
            left = 40f,
            top = 200f,
            right = 340f,
            bottom = 260f,
            rootW = 1080f,
            rootH = 2200f,
            visible = true,
            density = 1f,
            clipLeft = 80f,
            clipTop = 190f,
            clipRight = 300f,
            clipBottom = 250f,
        )
        assertEquals(80f, surface.clipLeftPx, 0.001f)
        assertEquals(190f, surface.clipTopPx, 0.001f)
        assertEquals(300f, surface.clipRightPx, 0.001f)
        assertEquals(250f, surface.clipBottomPx, 0.001f)
    }
}
