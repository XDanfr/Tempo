package cc.xdan.tempo.plus

import cc.xdan.tempo.BuildConfig

/**
 * Resolves the optional private Play Plus plugin via reflection strictly when
 * `BuildConfig.PLUS_PLUGIN_ENABLED` is true. Falls back cleanly to [OssPlusPlugin].
 */
object PlusRegistry {
    private const val PLAY_PLUGIN_CLASS = "cc.xdan.tempo.plus.play.PlayPlusPlugin"

    val plugin: TempoPlusPlugin by lazy {
        if (!BuildConfig.PLUS_PLUGIN_ENABLED) {
            OssPlusPlugin
        } else {
            runCatching {
                val clazz = Class.forName(PLAY_PLUGIN_CLASS)
                clazz.getDeclaredConstructor().newInstance() as TempoPlusPlugin
            }.getOrDefault(OssPlusPlugin)
        }
    }
}
