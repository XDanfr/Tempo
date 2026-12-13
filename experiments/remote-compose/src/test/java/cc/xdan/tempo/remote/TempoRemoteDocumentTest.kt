package cc.xdan.tempo.remote

import android.os.Parcel
import android.widget.RemoteViews
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [37])
class TempoRemoteDocumentTest {
    @Test
    fun encodesCompactRemoteComposeDocumentsForAllStatesAndSizes() {
        val sizes = listOf(280 to 88, 210 to 210, 360 to 184)
        for (phase in DemoPhase.entries) {
            for ((w, h) in sizes) {
                val bytes = TempoRemoteDocument.encode(
                    RemoteDocumentSpec(
                        phase = phase,
                        widthDp = w,
                        heightDp = h,
                        density = 2.625f,
                        densityDpi = 420,
                        progress = 0.45f,
                        triggerConfetti = phase == DemoPhase.DONE_TODAY,
                    ),
                )
                assertTrue("$phase ${w}x$h empty", bytes.size > 80)
                val views = RemoteViews(RemoteViews.DrawInstructions.Builder(listOf(bytes)).build())
                assertEquals(0, views.layoutId)
                val parcel = Parcel.obtain()
                try {
                    views.writeToParcel(parcel, 0)
                    assertTrue(parcel.dataSize() > bytes.size)
                } finally {
                    parcel.recycle()
                }
            }
        }
    }

    @Test
    fun confettiGuardTriggersPerWidgetAndBlocksReplaysAcrossRecreationAndChurn() {
        val context = RuntimeEnvironment.getApplication()
        ConfettiCelebrationGuard.reset(context)

        // Widget 101 transitions into DONE_TODAY -> celebrates once.
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-13", DemoPhase.ONGOING))
        assertTrue(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-13", DemoPhase.DONE_TODAY))

        // Widget 101 celebrating MUST NOT suppress independent widget 202 on the same day.
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-13", DemoPhase.UPCOMING))
        assertTrue(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-13", DemoPhase.DONE_TODAY))

        // Repeated refresh / wakeup / process recreation on the same day must NOT replay confetti.
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-13", DemoPhase.DONE_TODAY))
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-13", DemoPhase.DONE_TODAY))

        // Same-day state churn back out and into DONE_TODAY still respects alreadyCelebratedToday.
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-13", DemoPhase.UPCOMING))
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-13", DemoPhase.DONE_TODAY))

        // Deleting widget 101 clears only widget 101, leaving widget 202 intact.
        ConfettiCelebrationGuard.clearWidget(context, 101)
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-13", DemoPhase.DONE_TODAY))

        // New day transition can celebrate again cleanly on both widgets.
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-14", DemoPhase.UPCOMING))
        assertTrue(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 101, "2026-12-14", DemoPhase.DONE_TODAY))
        assertFalse(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-14", DemoPhase.UPCOMING))
        assertTrue(ConfettiCelebrationGuard.shouldTriggerConfetti(context, 202, "2026-12-14", DemoPhase.DONE_TODAY))
    }
}
