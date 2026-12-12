package cc.xdan.tempo.ui.map

import kotlinx.serialization.Serializable
import kotlin.math.PI
import kotlin.math.atan2
import kotlin.math.cos
import kotlin.math.sin
import kotlin.math.sqrt

@Serializable
data class MapPlace(
    val id: String,
    val name: String,
    val latitude: Double,
    val longitude: Double,
    val detail: String? = null,
    val isFavourite: Boolean = false,
    val iconKey: String = "place",
)

/** Central London, used as the map's starting camera and as the
 *  distance reference point until real user location is wired in. */
val LONDON_CENTRE = MapPlace(
    id = "london-centre",
    name = "London",
    latitude = 51.5072,
    longitude = -0.1276,
)

/** Favourites / nearby places, generic sample data.
 *  Replace with your real saved places when the data layer lands. */
val SAMPLE_PLACES = listOf(
    MapPlace(
        id = "central-cafe",
        name = "Central Café",
        latitude = 51.5080,
        longitude = -0.1280,
        detail = "Café",
        isFavourite = true,
    ),
    MapPlace(
        id = "city-supermarket",
        name = "City Supermarket",
        latitude = 51.5065,
        longitude = -0.1260,
        detail = "Supermarket",
        isFavourite = true,
    ),
)

private const val EARTH_RADIUS_METRES = 6_371_000.0
private const val METRES_PER_MILE = 1_609.344
private const val WALKING_METRES_PER_MINUTE = 5_000.0 / 60.0 // 5 km/h

/** Straight-line distance in metres (haversine). */
fun distanceMetres(fromLat: Double, fromLng: Double, toLat: Double, toLng: Double): Double {
    val lat1 = fromLat * PI / 180.0
    val lat2 = toLat * PI / 180.0
    val dLat = (toLat - fromLat) * PI / 180.0
    val dLng = (toLng - fromLng) * PI / 180.0
    val a = sin(dLat / 2) * sin(dLat / 2) +
        cos(lat1) * cos(lat2) * sin(dLng / 2) * sin(dLng / 2)
    return EARTH_RADIUS_METRES * 2 * atan2(sqrt(a), sqrt(1 - a))
}

/** "0.3 mi · 5 min" — miles with one decimal, walking time at 5 km/h. */
fun formatDistance(from: MapPlace, to: MapPlace): String {
    val metres = distanceMetres(from.latitude, from.longitude, to.latitude, to.longitude)
    val miles = metres / METRES_PER_MILE
    val minutes = (metres / WALKING_METRES_PER_MINUTE).toInt()
    val milesText = "%.1f mi".format(miles)
    val timeText = if (minutes < 60) {
        "$minutes min"
    } else {
        "${minutes / 60} h ${minutes % 60} min"
    }
    return "$milesText · $timeText"
}
