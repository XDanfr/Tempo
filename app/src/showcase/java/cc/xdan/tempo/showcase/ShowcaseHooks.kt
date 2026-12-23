package cc.xdan.tempo.showcase

import android.content.Context
import android.content.Intent
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.model.TempoClock

/**
 * Debug/QA-only showcase runtime controller.
 * Compiled into debug and qa builds via `src/showcase/java`; release builds use a no-op stub.
 */
object ShowcaseHooks {
    var session by mutableStateOf<ShowcaseSession?>(null)
        private set

    val isActive: Boolean
        get() = session != null

    fun handleIntent(@Suppress("UNUSED_PARAMETER") context: Context, intent: Intent?): ShowcaseLaunchRequest? {
        val config = ShowcaseIntentParser.parse(intent) ?: return null
        if (!config.enabled) {
            reset()
            return null
        }
        activate(config)
        return ShowcaseLaunchRequest(
            openDestination = config.openDestination,
            weekView = config.weekView,
            openScheduleDate = config.openScheduleDate,
        )
    }

    fun activate(config: ShowcaseConfig) {
        TempoClock.setFixed(config.fixedTime)
        val bundle = ShowcaseFixtures.build(
            heroTime = config.fixedTime,
            themePreset = config.themePreset,
            themeMode = config.themeMode,
        )
        session = bundle.session
        ChatClient.clear()
        bundle.threads.forEach { (threadId, messages) ->
            ChatClient.threads[threadId] = messages
        }
    }

    fun reset() {
        if (session != null) {
            ChatClient.clear()
        }
        session = null
        TempoClock.reset()
    }
}
