package cc.xdan.tempo.remote

import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.LinearLayout
import android.widget.TextView
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
class RemoteComposeLabTest {
    @Test
    fun launchesAndDrawsTempoRemoteComposeLabLocally() {
        val controller = Robolectric.buildActivity(RemoteComposeLabActivity::class.java).setup()
        try {
            val activity = controller.get()
            val root = activity.findViewById<android.widget.FrameLayout>(android.R.id.content).getChildAt(0) as LinearLayout
            root.measure(
                View.MeasureSpec.makeMeasureSpec(420, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(600, View.MeasureSpec.EXACTLY),
            )
            root.layout(0, 0, 420, 600)
            val report = (root.getChildAt(0) as TextView).text.toString()
            assertTrue(report.contains("IN-APP REMOTE COMPOSE POC"))
            val bitmap = Bitmap.createBitmap(420, 600, Bitmap.Config.ARGB_8888)
            root.draw(Canvas(bitmap))
        } finally {
            controller.pause().stop().destroy()
        }
    }
}
