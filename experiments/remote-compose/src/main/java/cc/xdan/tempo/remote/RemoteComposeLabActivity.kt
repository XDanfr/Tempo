package cc.xdan.tempo.remote

import android.annotation.SuppressLint
import android.app.Activity
import android.appwidget.AppWidgetManager
import android.content.ComponentName
import android.graphics.Color
import android.os.Build
import android.os.Bundle
import android.view.ViewGroup
import android.widget.Button
import android.widget.FrameLayout
import android.widget.HorizontalScrollView
import android.widget.LinearLayout
import android.widget.TextView
import androidx.compose.remote.player.view.RemoteComposePlayer
import java.time.LocalDate

/**
 * Isolated in-app Remote Compose PoC lab.
 * Exercises TempoRemoteDocument (wavy progress, Cookie9Sided morph, live countdown, finite confetti)
 * in the local AndroidX player without touching production Glance widgets.
 */
class RemoteComposeLabActivity : Activity() {
    private enum class LabSize(val label: String, val w: Int, val h: Int) {
        COMPACT("Compact 280×88", 280, 88),
        SQUARE("Square 210×210", 210, 210),
        WIDE("Wide 328×176", 328, 176),
    }

    private var phase = DemoPhase.ONGOING
    private var size = LabSize.WIDE
    private var pinStatus: String? = null
    private lateinit var root: LinearLayout
    private lateinit var report: TextView
    private lateinit var playerHost: FrameLayout

    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        root = LinearLayout(this).apply {
            orientation = LinearLayout.VERTICAL
            fitsSystemWindows = true
            setPadding(24, 140, 24, 24)
            setBackgroundColor(0xFF0E140E.toInt())
        }
        setContentView(root)

        report = TextView(this).apply {
            setTextColor(Color.WHITE)
            textSize = 13f
            setPadding(0, 0, 0, 16)
        }
        root.addView(report)

        val sizeRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        LabSize.entries.forEach { s ->
            sizeRow.addView(Button(this).apply {
                text = s.label
                setOnClickListener {
                    size = s
                    render()
                }
            })
        }
        root.addView(HorizontalScrollView(this).apply { addView(sizeRow) })

        val stateRow = LinearLayout(this).apply { orientation = LinearLayout.HORIZONTAL }
        DemoPhase.entries.forEach { p ->
            stateRow.addView(Button(this).apply {
                text = if (p == DemoPhase.DONE_TODAY) "Done + Confetti" else p.label
                setOnClickListener {
                    phase = p
                    if (p == DemoPhase.DONE_TODAY) {
                        ConfettiCelebrationGuard.clearWidget(this@RemoteComposeLabActivity, LAB_WIDGET_ID)
                    }
                    render()
                }
            })
        }
        stateRow.addView(Button(this).apply {
            text = "Done (Replay Guard)"
            setOnClickListener {
                phase = DemoPhase.DONE_TODAY
                render()
            }
        })
        stateRow.addView(Button(this).apply {
            text = "Pin Widget to Home"
            setOnClickListener {
                val manager = AppWidgetManager.getInstance(this@RemoteComposeLabActivity)
                pinStatus = if (!manager.isRequestPinAppWidgetSupported) {
                    "launcher pin unsupported"
                } else {
                    val requested = manager.requestPinAppWidget(
                        ComponentName(this@RemoteComposeLabActivity, RemoteComposeProbeWidget::class.java),
                        null,
                        null,
                    )
                    if (requested) "pin requested (confirm in launcher)" else "pin request rejected"
                }
                render()
            }
        })
        root.addView(HorizontalScrollView(this).apply { addView(stateRow) })

        playerHost = FrameLayout(this).apply {
            setPadding(0, 24, 0, 0)
        }
        root.addView(playerHost, LinearLayout.LayoutParams(ViewGroup.LayoutParams.MATCH_PARENT, ViewGroup.LayoutParams.WRAP_CONTENT))

        render()
    }

    @SuppressLint("RestrictedApi")
    private fun render() {
        val metrics = resources.displayMetrics
        val triggerConfetti = ConfettiCelebrationGuard.shouldTriggerConfetti(
            context = this,
            appWidgetId = LAB_WIDGET_ID,
            dateIso = LocalDate.now().toString(),
            newPhase = phase,
        )

        val spec = RemoteDocumentSpec(
            phase = phase,
            widthDp = size.w,
            heightDp = size.h,
            density = metrics.density,
            densityDpi = metrics.densityDpi,
            progress = 0.42f,
            triggerConfetti = triggerConfetti,
        )
        val bytes = TempoRemoteDocument.encode(spec)

        playerHost.removeAllViews()
        val player = RemoteComposePlayer(this)
        player.setDocument(bytes)
        player.addIdActionListener { _, _ ->
            val nextIdx = (phase.ordinal + 1) % DemoPhase.entries.size
            phase = DemoPhase.entries[nextIdx]
            render()
        }
        val density = resources.displayMetrics.density
        playerHost.addView(
            player,
            FrameLayout.LayoutParams((size.w * density).toInt(), (size.h * density).toInt()),
        )

        report.text = "IN-APP REMOTE COMPOSE POC (alpha25, SDK ${Build.VERSION.SDK_INT}, DrawInstructions v=${drawInstructionsVersion()}) • " +
            "${size.w}×${size.h}dp • ${phase.label} • ${bytes.size} bytes" +
            (if (phase == DemoPhase.DONE_TODAY) " • confetti=${triggerConfetti}" else "") +
            (pinStatus?.let { " • $it" } ?: "")
    }

    private companion object {
        const val LAB_WIDGET_ID = -1
    }
}
