package cc.xdan.tempo.ui.map

import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withContext
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.net.HttpURLConnection
import java.net.URL
import java.net.URLEncoder

@Serializable
private data class NominatimResult(
    val display_name: String,
    val lat: String,
    val lon: String,
    val type: String = "",
)

private val nominatimJson = Json { ignoreUnknownKeys = true }

private val nominatimThrottle = Mutex()

/** Last search time, for the client-side throttle. Nominatim allows at most
 *  1 request/second in aggregate, so never call this per keystroke. */
private var lastSearchAtMs = 0L

/**
 * Search for a place near [nearby]. Call only when the user submits a
 * search — not on every keystroke. Returns at most [limit] results.
 * Throws on network failure; the caller shows the error state.
 */
suspend fun searchPlaces(
    query: String,
    nearby: MapPlace = LONDON_CENTRE,
    limit: Int = 5,
): List<MapPlace> = withContext(Dispatchers.IO) {
    nominatimThrottle.withLock {
        val now = System.currentTimeMillis()
        val waitMs = 1_100L - (now - lastSearchAtMs)
        if (waitMs > 0) delay(waitMs)
        lastSearchAtMs = System.currentTimeMillis()
    }

    val encoded = URLEncoder.encode(query, Charsets.UTF_8.name())
    val url = URL(
        "https://nominatim.openstreetmap.org/search" +
            "?format=jsonv2&limit=$limit&q=$encoded" +
            "&lat=${nearby.latitude}&lon=${nearby.longitude}",
    )
    val connection = url.openConnection() as HttpURLConnection
    try {
        connection.requestMethod = "GET"
        // Nominatim usage policy: identify the application.
        connection.setRequestProperty(
            "User-Agent",
            "Tempo/0.7.0 (cc.xdan.tempo; https://xdan.cc)",
        )
        connection.setRequestProperty("Accept-Language", "en-GB")
        connection.connectTimeout = 10_000
        connection.readTimeout = 10_000
        if (connection.responseCode != HttpURLConnection.HTTP_OK) {
            throw IllegalStateException("Nominatim returned ${connection.responseCode}")
        }
        val body = connection.inputStream.bufferedReader().use { it.readText() }
        val results = nominatimJson.decodeFromString<List<NominatimResult>>(body)
        results.map { result ->
            MapPlace(
                id = "nominatim:${result.lat},${result.lon}",
                name = result.display_name.substringBefore(","),
                latitude = result.lat.toDouble(),
                longitude = result.lon.toDouble(),
                detail = result.display_name,
            )
        }
    } finally {
        connection.disconnect()
    }
}
