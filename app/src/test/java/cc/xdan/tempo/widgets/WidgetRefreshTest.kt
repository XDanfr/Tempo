package cc.xdan.tempo.widgets

import android.app.AlarmManager
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProviderInfo
import android.content.ComponentName
import android.content.Intent
import android.content.res.Configuration
import android.os.Looper
import androidx.work.Configuration as WorkConfiguration
import androidx.work.WorkManager
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertSame
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 35])
class WidgetRefreshTest {
    @Test
    fun interactiveRefreshOnlyRendersRequestedWidgetAndPreservesGlobalAlarmAndConfig() = runBlocking {
        val context = RuntimeEnvironment.getApplication()
        val manager = shadowOf(AppWidgetManager.getInstance(context))
        for (id in listOf(301, 302)) {
            manager.addBoundWidget(
                id,
                AppWidgetProviderInfo().apply {
                    provider = ComponentName(context, AdaptiveTempoWidget::class.java)
                },
            )
            WidgetConfigStore.save(context, id, WidgetConfig(preset = ThemePreset.FOREST, showLocation = false))
        }
        val before = WidgetConfigStore.read(context, 301)
        val alarm = shadowOf(context.getSystemService(AlarmManager::class.java))
        val scheduled = alarm.scheduledAlarms.toList()
        val other = manager.getViewFor(302)
        refreshWidgets(context, intArrayOf(301), schedule = false)
        assertNotNull(manager.getViewFor(301))
        assertSame(other, manager.getViewFor(302))
        assertEquals(scheduled, alarm.scheduledAlarms.toList())
        assertEquals(before, WidgetConfigStore.read(context, 301))
    }

    @Test
    fun darkModeToggleBroadcastTriggersImmediateWidgetRefresh() = runBlocking {
        val context = RuntimeEnvironment.getApplication()
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(context, WorkConfiguration.Builder().build())
        }
        val app = shadowOf(context)
        app.grantPermissions("${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION")
        val manager = shadowOf(AppWidgetManager.getInstance(context))
        val widgetId = 401
        manager.addBoundWidget(
            widgetId,
            AppWidgetProviderInfo().apply {
                provider = ComponentName(context, AdaptiveTempoWidget::class.java)
            },
        )
        WidgetConfigStore.save(context, widgetId, WidgetConfig(preset = ThemePreset.FOREST, mode = ThemeMode.SYSTEM))

        val originalUiMode = context.resources.configuration.uiMode
        val originalFontScale = context.resources.configuration.fontScale
        try {
            context.resources.configuration.uiMode =
                (originalUiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_NO
            context.resources.configuration.fontScale = 1.0f

            refreshWidgets(context, schedule = false)
            val lightView = manager.getViewFor(widgetId)
            assertNotNull(lightView)

            val receiver = WidgetClockReceiver()
            val alarm = shadowOf(context.getSystemService(AlarmManager::class.java))
            val alarmsBefore = alarm.scheduledAlarms.size

            // Non-theme configuration broadcast should not trigger a refresh.
            assertEquals(false, WidgetClockObserver.hasConfigChanged(context))
            receiver.onReceive(context, Intent(Intent.ACTION_CONFIGURATION_CHANGED))
            shadowOf(Looper.getMainLooper()).idle()
            assertEquals(alarmsBefore, alarm.scheduledAlarms.size)

            // Switching to dark mode should trigger an immediate refresh and record the new config.
            context.resources.configuration.uiMode =
                (originalUiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_YES
            assertEquals(true, WidgetClockObserver.hasConfigChanged(context))
            receiver.onReceive(context, Intent(Intent.ACTION_CONFIGURATION_CHANGED))

            val deadline = System.currentTimeMillis() + 10_000L
            while (WidgetClockObserver.hasConfigChanged(context) && System.currentTimeMillis() < deadline) {
                shadowOf(Looper.getMainLooper()).idle()
                Thread.sleep(25)
            }
            assertEquals("Expected dark-mode toggle to re-render widget", false, WidgetClockObserver.hasConfigChanged(context))
            assertNotNull(manager.getViewFor(widgetId))
        } finally {
            context.resources.configuration.uiMode = originalUiMode
            context.resources.configuration.fontScale = originalFontScale
            WidgetClockObserver.update(context, false)
        }
    }

    @Test
    fun timeTickRecoversFromFontScaleDriftEvenBeforeNextRefreshDue() = runBlocking {
        val context = RuntimeEnvironment.getApplication()
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(context, WorkConfiguration.Builder().build())
        }
        val app = shadowOf(context)
        app.grantPermissions("${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION")
        val manager = shadowOf(AppWidgetManager.getInstance(context))
        val widgetId = 402
        manager.addBoundWidget(
            widgetId,
            AppWidgetProviderInfo().apply {
                provider = ComponentName(context, AdaptiveTempoWidget::class.java)
            },
        )
        WidgetConfigStore.save(context, widgetId, WidgetConfig(preset = ThemePreset.FOREST, mode = ThemeMode.SYSTEM))

        val originalUiMode = context.resources.configuration.uiMode
        val originalFontScale = context.resources.configuration.fontScale
        try {
            context.resources.configuration.uiMode =
                (originalUiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_NO
            context.resources.configuration.fontScale = 1.0f

            refreshWidgets(context, schedule = false)
            WidgetClockObserver.refreshedUntil(System.currentTimeMillis() + 600_000L)

            val receiver = WidgetClockReceiver()
            context.resources.configuration.fontScale = 1.15f
            assertEquals(true, WidgetClockObserver.hasConfigChanged(context))
            receiver.onReceive(context, Intent(Intent.ACTION_TIME_TICK))

            val fontDeadline = System.currentTimeMillis() + 10_000L
            while (WidgetClockObserver.hasConfigChanged(context) && System.currentTimeMillis() < fontDeadline) {
                shadowOf(Looper.getMainLooper()).idle()
                Thread.sleep(25)
            }
            assertEquals(
                "Expected ACTION_TIME_TICK to recover from fontScale drift",
                false,
                WidgetClockObserver.hasConfigChanged(context),
            )
        } finally {
            context.resources.configuration.uiMode = originalUiMode
            context.resources.configuration.fontScale = originalFontScale
            WidgetClockObserver.update(context, false)
        }
    }
}
