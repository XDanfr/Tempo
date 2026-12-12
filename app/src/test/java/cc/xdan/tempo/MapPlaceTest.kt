package cc.xdan.tempo

import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.distanceMetres
import cc.xdan.tempo.ui.map.formatDistance
import org.junit.Assert.assertEquals
import org.junit.Test

class MapPlaceTest {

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
}
