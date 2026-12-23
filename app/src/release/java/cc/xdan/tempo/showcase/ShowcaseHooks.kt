package cc.xdan.tempo.showcase

import android.content.Context
import android.content.Intent

/** Release no-op stub: release builds ship zero showcase fixtures or intent handlers. */
object ShowcaseHooks {
    val isActive: Boolean get() = false
    val session: ShowcaseSession? get() = null

    fun handleIntent(context: Context, intent: Intent?): ShowcaseLaunchRequest? = null

    fun reset() = Unit
}
