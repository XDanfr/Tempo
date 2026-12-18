package cc.xdan.tempo.widgets

import android.content.Intent
import android.content.res.Configuration
import org.junit.Assert.*
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.Shadows.shadowOf
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 35])
class WidgetClockObserverTest {
    @Test fun clockAndUnlockSignalsAreRegisteredOnceAndRemovedWithLastWidget() {
        val context = RuntimeEnvironment.getApplication()
        val app = shadowOf(context)
        // Installed apps receive their own merged AndroidX signature permission.
        // Robolectric's API26 permission model needs that install-time grant explicitly.
        app.grantPermissions("${context.packageName}.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION")
        WidgetClockObserver.update(context, true)
        WidgetClockObserver.update(context, true)
        val actions = listOf(
            Intent.ACTION_TIME_TICK,
            Intent.ACTION_SCREEN_ON,
            Intent.ACTION_USER_PRESENT,
            Intent.ACTION_CONFIGURATION_CHANGED,
        )
        for (action in actions) {
            assertEquals(1, app.getReceiversForIntent(Intent(action)).filterIsInstance<WidgetClockReceiver>().size)
        }
        WidgetClockObserver.update(context, false)
        for (action in actions) {
            assertTrue(app.getReceiversForIntent(Intent(action)).filterIsInstance<WidgetClockReceiver>().isEmpty())
        }
    }

    @Test fun minuteBroadcastsOnlyRenderWhenTheVisibleLabelOrScheduleNeedsUpdating() {
        WidgetClockObserver.refreshedUntil(120_000)
        assertFalse(WidgetClockObserver.isDue(60_000))
        assertTrue(WidgetClockObserver.isDue(120_000))
        assertTrue(WidgetClockObserver.isDue(180_000))
        WidgetClockObserver.update(RuntimeEnvironment.getApplication(), false)
        assertFalse(WidgetClockObserver.isDue(180_000))
    }

    @Test fun configurationChangeFilterTracksNightModeAndFontScaleOnly() {
        val base = RuntimeEnvironment.getApplication()
        WidgetClockObserver.update(base, false)

        val lightNormal = base.createConfigurationContext(
            Configuration(base.resources.configuration).apply {
                uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_NO
                fontScale = 1.0f
                orientation = Configuration.ORIENTATION_PORTRAIT
            },
        )
        assertTrue(WidgetClockObserver.hasConfigChanged(lightNormal))

        WidgetClockObserver.recordRenderedConfig(lightNormal)
        assertFalse(WidgetClockObserver.hasConfigChanged(lightNormal))

        val landscapeOnly = base.createConfigurationContext(
            Configuration(lightNormal.resources.configuration).apply {
                orientation = Configuration.ORIENTATION_LANDSCAPE
            },
        )
        assertFalse(WidgetClockObserver.hasConfigChanged(landscapeOnly))

        val darkNormal = base.createConfigurationContext(
            Configuration(lightNormal.resources.configuration).apply {
                uiMode = (uiMode and Configuration.UI_MODE_NIGHT_MASK.inv()) or Configuration.UI_MODE_NIGHT_YES
            },
        )
        assertTrue(WidgetClockObserver.hasConfigChanged(darkNormal))

        WidgetClockObserver.recordRenderedConfig(darkNormal)
        assertFalse(WidgetClockObserver.hasConfigChanged(darkNormal))

        val darkLargeFont = base.createConfigurationContext(
            Configuration(darkNormal.resources.configuration).apply {
                fontScale = 1.5f
            },
        )
        assertTrue(WidgetClockObserver.hasConfigChanged(darkLargeFont))

        WidgetClockObserver.update(base, false)
    }
}
