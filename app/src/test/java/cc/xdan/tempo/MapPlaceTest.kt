package cc.xdan.tempo

import androidx.compose.ui.test.junit4.createComposeRule
import cc.xdan.tempo.design.LocalIsDarkTheme
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.SAMPLE_PLACES
import cc.xdan.tempo.ui.map.TempoMapStyle
import cc.xdan.tempo.ui.map.distanceMetres
import cc.xdan.tempo.ui.map.findPlaceById
import cc.xdan.tempo.ui.map.formatDistance
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNull
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
class MapPlaceTest {

    @get:Rule
    val composeRule = createComposeRule()

    @Test
    fun distanceAcrossOneHundredthOfADegree() {
        val metres = distanceMetres(0.0, 0.0, 0.0, 0.01)
        assertEquals(1_111.9, metres, 1.0)
    }

    @Test
    fun formatsAsMilesAndWalkingMinutes() {
        val from = MapPlace("a", "A", 0.0, 0.0)
        val to = MapPlace("b", "B", 0.0, 0.01)
        assertEquals("0.7 mi · 13 min", formatDistance(from, to))
    }

    @Test
    fun findPlaceByIdResolvesAgainstUpdatedPlaceLists() {
        val searchResult = MapPlace(
            id = "search-soho-coffee",
            name = "Soho Coffee",
            latitude = 51.5136,
            longitude = -0.1365,
            detail = "Café",
        )
        assertNull(findPlaceById(SAMPLE_PLACES, searchResult.id))
        assertNull(findPlaceById(SAMPLE_PLACES, null))

        val updatedPlaces = SAMPLE_PLACES + searchResult
        assertEquals(searchResult, findPlaceById(updatedPlaces, searchResult.id))
        assertNull(findPlaceById(updatedPlaces, "non-existent-pin"))
    }

    @Test
    fun styleUrlSelectsLightAndDarkStyles() {
        assertEquals(
            "https://tiles.openfreemap.org/styles/liberty",
            TempoMapStyle.styleUrl(isDark = false),
        )
        assertEquals(
            "https://tiles.openfreemap.org/styles/fiord",
            TempoMapStyle.styleUrl(isDark = true),
        )
    }

    @Test
    @Config(sdk = [35], qualifiers = "notnight")
    fun localIsDarkThemeResolvesDarkLightAndSystemInLightSystemMode() {
        var darkResult: Boolean? = null
        var lightResult: Boolean? = null
        var systemResult: Boolean? = null

        composeRule.setContent {
            TempoTheme(Appearance(mode = ThemeMode.DARK)) {
                darkResult = LocalIsDarkTheme.current
            }
            TempoTheme(Appearance(mode = ThemeMode.LIGHT)) {
                lightResult = LocalIsDarkTheme.current
            }
            TempoTheme(Appearance(mode = ThemeMode.SYSTEM)) {
                systemResult = LocalIsDarkTheme.current
            }
        }
        composeRule.waitForIdle()

        assertEquals(true, darkResult)
        assertEquals(false, lightResult)
        assertEquals(false, systemResult)
    }

    @Test
    @Config(sdk = [35], qualifiers = "night")
    fun localIsDarkThemeResolvesDarkLightAndSystemInNightSystemMode() {
        var darkResult: Boolean? = null
        var lightResult: Boolean? = null
        var systemResult: Boolean? = null

        composeRule.setContent {
            TempoTheme(Appearance(mode = ThemeMode.DARK)) {
                darkResult = LocalIsDarkTheme.current
            }
            TempoTheme(Appearance(mode = ThemeMode.LIGHT)) {
                lightResult = LocalIsDarkTheme.current
            }
            TempoTheme(Appearance(mode = ThemeMode.SYSTEM)) {
                systemResult = LocalIsDarkTheme.current
            }
        }
        composeRule.waitForIdle()

        assertEquals(true, darkResult)
        assertEquals(false, lightResult)
        assertEquals(true, systemResult)
    }
}
