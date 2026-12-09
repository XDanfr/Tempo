package cc.xdan.tempo.ui.map

/**
 * Map style URLs. OpenFreeMap serves vector tiles built from OpenStreetMap
 * data, free with no key and no usage cap. Keep the URL swappable: if
 * OpenFreeMap ever goes away, point these at another MapLibre-compatible
 * style (for example CARTO basemaps or a self-hosted tileserver) and
 * nothing else in the map code changes.
 *
 * Attribution (© OpenStreetMap contributors) is shown by MapLibre itself.
 */
object TempoMapStyle {

    private const val LIGHT_STYLE_URL = "https://tiles.openfreemap.org/styles/liberty"
    private const val DARK_STYLE_URL = "https://tiles.openfreemap.org/styles/fiord"

    /** Fallback if Fiord is ever retired: OpenFreeMap's plain dark style. */
    private const val DARK_FALLBACK_URL = "https://tiles.openfreemap.org/styles/dark"

    fun styleUrl(isDark: Boolean): String =
        if (isDark) DARK_STYLE_URL else LIGHT_STYLE_URL

    fun darkFallbackUrl(): String = DARK_FALLBACK_URL
}
