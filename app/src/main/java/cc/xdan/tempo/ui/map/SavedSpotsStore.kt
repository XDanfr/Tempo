package cc.xdan.tempo.ui.map

import android.content.Context
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.MenuBook
import androidx.compose.material.icons.outlined.LocalCafe
import androidx.compose.material.icons.outlined.Park
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.School
import androidx.compose.material.icons.outlined.Storefront
import androidx.compose.material.icons.outlined.Train
import androidx.compose.ui.graphics.vector.ImageVector
import kotlinx.serialization.encodeToString
import kotlinx.serialization.json.Json
import java.util.UUID

/** Icon choices shown in Saved Favourites popup matching Stitch's 7 spot categories. */
enum class SpotIcon(val key: String, val label: String, val vector: ImageVector) {
    CAFE("local_cafe", "Café", Icons.Outlined.LocalCafe),
    STORE("storefront", "Shop", Icons.Outlined.Storefront),
    TRAIN("train", "Station", Icons.Outlined.Train),
    SCHOOL("school", "Campus", Icons.Outlined.School),
    FOOD("restaurant", "Food", Icons.Outlined.Restaurant),
    STUDY("menu_book", "Study", Icons.AutoMirrored.Outlined.MenuBook),
    PARK("park", "Park", Icons.Outlined.Park),
    PLACE("place", "Pin", Icons.Outlined.Place);

    companion object {
        val pickable: List<SpotIcon> = listOf(CAFE, STORE, TRAIN, SCHOOL, FOOD, STUDY, PARK)
        fun fromKey(key: String?): SpotIcon = entries.firstOrNull { it.key == key } ?: PLACE
    }
}

/** Local persistence for the user's favourite meet-up spots (order, label, icon, coordinates). */
object SavedSpotsStore {
    private val json = Json { ignoreUnknownKeys = true }
    private const val PREF = "saved_spots"
    private const val KEY = "spots_v1"

    private data class CachedSpots(val rawJson: String, val spots: List<MapPlace>)

    @Volatile
    private var cache: CachedSpots? = null

    private fun prefs(context: Context) = context.getSharedPreferences(PREF, Context.MODE_PRIVATE)

    fun all(context: Context): List<MapPlace> {
        val raw = prefs(context).getString(KEY, null) ?: return emptyList()
        val cached = cache
        if (cached != null && cached.rawJson == raw) return cached.spots
        val decoded = runCatching { json.decodeFromString<List<MapPlace>>(raw) }.getOrDefault(emptyList())
        cache = CachedSpots(raw, decoded)
        return decoded
    }

    private fun save(context: Context, spots: List<MapPlace>) {
        val snapshot = spots.toList()
        val encoded = json.encodeToString(snapshot)
        prefs(context).edit().putString(KEY, encoded).apply()
        cache = CachedSpots(encoded, snapshot)
    }

    fun isSaved(context: Context, id: String): Boolean = all(context).any { it.id == id }

    fun toggle(context: Context, place: MapPlace): List<MapPlace> {
        val current = all(context)
        val next = if (current.any { it.id == place.id }) {
            current.filterNot { it.id == place.id }
        } else {
            current + place.copy(isFavourite = true, iconKey = place.iconKey.ifBlank { guessIcon(place).key })
        }
        save(context, next)
        return next
    }

    fun upsert(context: Context, place: MapPlace): List<MapPlace> {
        val clean = place.copy(
            id = place.id.ifBlank { "custom:${UUID.randomUUID()}" },
            isFavourite = true,
            iconKey = place.iconKey.ifBlank { guessIcon(place).key },
        )
        val current = all(context)
        val next = if (current.any { it.id == clean.id }) current.map { if (it.id == clean.id) clean else it }
        else current + clean
        save(context, next)
        return next
    }

    fun rename(context: Context, id: String, newName: String): List<MapPlace> {
        val trimmed = newName.trim().take(48)
        if (trimmed.isEmpty()) return all(context)
        val next = all(context).map { if (it.id == id) it.copy(name = trimmed) else it }
        save(context, next)
        return next
    }

    fun setIcon(context: Context, id: String, icon: SpotIcon): List<MapPlace> {
        val next = all(context).map { if (it.id == id) it.copy(iconKey = icon.key) else it }
        save(context, next)
        return next
    }

    fun move(context: Context, id: String, delta: Int): List<MapPlace> {
        val list = all(context).toMutableList()
        val index = list.indexOfFirst { it.id == id }
        val target = (index + delta).coerceIn(0, list.lastIndex.coerceAtLeast(0))
        if (index >= 0 && index != target) {
            val item = list.removeAt(index)
            list.add(target, item)
            save(context, list)
        }
        return list
    }

    fun remove(context: Context, id: String): List<MapPlace> {
        val next = all(context).filterNot { it.id == id }
        save(context, next)
        return next
    }

    fun guessIcon(place: MapPlace): SpotIcon {
        val text = "${place.name} ${place.detail.orEmpty()}".lowercase()
        return when {
            "cafe" in text || "café" in text || "coffee" in text -> SpotIcon.CAFE
            "tesco" in text || "shop" in text || "supermarket" in text || "co-op" in text || "sainsbury" in text -> SpotIcon.STORE
            "station" in text || "rail" in text || "train" in text -> SpotIcon.TRAIN
            "library" in text || "study" in text -> SpotIcon.STUDY
            "union" in text || "college" in text || "uni" in text || "school" in text -> SpotIcon.SCHOOL
            "quad" in text || "park" in text || "lawn" in text || "green" in text -> SpotIcon.PARK
            "food" in text || "kitchen" in text || "dining" in text || "pizza" in text -> SpotIcon.FOOD
            else -> SpotIcon.PLACE
        }
    }
}
