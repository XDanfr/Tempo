package cc.xdan.tempo.i18n

import android.app.Activity
import android.app.LocaleManager
import android.content.Context
import android.content.res.Configuration
import android.os.Build
import android.os.LocaleList
import java.util.Locale

data class LanguageOption(val tag: String, val nativeLabel: String)

/**
 * Persists and applies the user's preferred app language.
 *
 * On Android 13+ (API 33), delegates to the system [LocaleManager] so the choice stays in sync
 * with Android's per-app language settings. On older versions, persists the tag in
 * SharedPreferences and applies it via [wrapContext] in `attachBaseContext`.
 */
object LocaleStore {
    private const val PREFS_NAME = "tempo_prefs"
    private const val KEY_LOCALE = "locale_tag"

    val supportedOptions: List<LanguageOption> = listOf(
        LanguageOption(tag = "", nativeLabel = ""),
        LanguageOption(tag = "en", nativeLabel = "English"),
        LanguageOption(tag = "zh", nativeLabel = "中文"),
    )

    val supportedTags: Set<String> = supportedOptions.map { it.tag }.filter { it.isNotEmpty() }.toSet()

    fun getSelectedTag(context: Context): String {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val locales = context.getSystemService(LocaleManager::class.java)?.applicationLocales
            if (locales != null && !locales.isEmpty) {
                return normalizeTag(locales[0].toLanguageTag())
            }
            return ""
        }
        val raw = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .getString(KEY_LOCALE, "") ?: ""
        return normalizeTag(raw)
    }

    fun setSelectedTag(context: Context, tag: String) {
        val normalized = normalizeTag(tag)
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) {
            val manager = context.getSystemService(LocaleManager::class.java)
            manager?.applicationLocales = if (normalized.isEmpty()) {
                LocaleList.getEmptyLocaleList()
            } else {
                LocaleList.forLanguageTags(normalized)
            }
            return
        }
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
            .edit()
            .putString(KEY_LOCALE, normalized)
            .apply()
        if (context is Activity) {
            context.recreate()
        }
    }

    fun wrapContext(base: Context): Context {
        if (Build.VERSION.SDK_INT >= Build.VERSION_CODES.TIRAMISU) return base
        val tag = getSelectedTag(base)
        if (tag.isEmpty()) return base
        val locale = Locale.forLanguageTag(tag)
        val config = Configuration(base.resources.configuration)
        config.setLocales(LocaleList(locale))
        return base.createConfigurationContext(config)
    }

    internal fun normalizeTag(raw: String): String {
        val cleaned = raw.trim()
        if (cleaned.isEmpty()) return ""
        val lang = cleaned.substringBefore('-').substringBefore('_').lowercase(Locale.ROOT)
        return if (lang in supportedTags) lang else ""
    }
}
