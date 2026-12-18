package cc.xdan.tempo.widgets

import android.content.Context
import android.content.Intent
import android.content.IntentFilter
import android.content.res.Configuration
import androidx.core.content.ContextCompat

/** Opportunistic freshness while the process survives; never a keep-alive service. */
internal object WidgetClockObserver {
    private var receiver: WidgetClockReceiver? = null
    @Volatile private var nextRefresh = Long.MAX_VALUE
    @Volatile private var lastNightMask: Int? = null
    @Volatile private var lastFontScale: Float? = null

    fun isDue(now: Long): Boolean = now >= nextRefresh
    fun refreshedUntil(deadline: Long) { nextRefresh = deadline }

    fun recordRenderedConfig(context: Context) {
        val config = context.resources.configuration
        lastNightMask = config.uiMode and Configuration.UI_MODE_NIGHT_MASK
        lastFontScale = config.fontScale
    }

    fun hasConfigChanged(context: Context): Boolean {
        val config = context.resources.configuration
        val currentNightMask = config.uiMode and Configuration.UI_MODE_NIGHT_MASK
        val currentFontScale = config.fontScale
        val prevNightMask = lastNightMask
        val prevFontScale = lastFontScale
        if (prevNightMask == null || prevFontScale == null) return true
        return currentNightMask != prevNightMask || currentFontScale != prevFontScale
    }

    @Synchronized
    fun update(context: Context, hasWidgets: Boolean) {
        val app = context.applicationContext
        if (!hasWidgets) {
            receiver?.let { app.unregisterReceiver(it) }
            receiver = null
            nextRefresh = Long.MAX_VALUE
            lastNightMask = null
            lastFontScale = null
        } else if (receiver == null) {
            val clock = WidgetClockReceiver()
            ContextCompat.registerReceiver(app, clock, IntentFilter().apply {
                addAction(Intent.ACTION_TIME_TICK)
                addAction(Intent.ACTION_SCREEN_ON)
                addAction(Intent.ACTION_USER_PRESENT)
                addAction(Intent.ACTION_CONFIGURATION_CHANGED)
            }, ContextCompat.RECEIVER_NOT_EXPORTED)
            receiver = clock
        }
    }
}
