@file:Suppress("RestrictedApi")

package cc.xdan.tempo.remote

import android.annotation.SuppressLint
import android.app.Activity
import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.os.SystemClock
import android.util.Log
import android.widget.Button
import android.widget.LinearLayout
import android.widget.RemoteViews
import android.widget.TextView
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.glance.*
import androidx.glance.action.clickable
import androidx.glance.adaptive.appwidget.ui.AppWidgetTemplateRegistry
import androidx.glance.adaptive.appwidget.ui.selection.AppWidgetGlanceSurface
import androidx.glance.adaptive.appwidget.ui.selection.AppWidgetSizeTiers
import androidx.glance.adaptive.appwidget.ui.selection.LocalContainerDimensions
import androidx.glance.adaptive.core.ui.selection.Dimensions
import androidx.glance.adaptive.core.ui.selection.WidthTier
import androidx.glance.adaptive.core.ui.templates.AdaptiveGlanceTemplate
import androidx.glance.appwidget.*
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.layout.*
import androidx.glance.text.Text
import androidx.glance.text.TextStyle
import kotlinx.coroutines.*

/**
 * Isolated Glance + Adaptive + Remote Compose probe.
 *
 * Platform API vs launcher distinction:
 * - [android.widget.RemoteViews.DrawInstructions] was added in Android 15 (API 35).
 * - Glance `BACKEND_REMOTE_COMPOSE` / `adaptive-appwidget` host integration targets Android 16+ (API 36+)
 *   and still depends on OEM launcher support (not guaranteed by API level alone).
 */
@SuppressLint("RestrictedApi")
internal data class ProbeData(val current: Boolean) : AdaptiveGlanceTemplate

@SuppressLint("RestrictedApi")
internal class AdaptiveProbe(private val width: Int, private val height: Int, private val current: Boolean) : GlanceAppWidget() {
    override suspend fun provideGlance(context: Context, id: GlanceId) {
        AppWidgetTemplateRegistry.register(ProbeData::class.java,
            selectArchetype = { _, surface, dimensions -> AppWidgetSizeTiers.from(dimensions, surface as AppWidgetGlanceSurface).width },
            renderArchetype = { data, tier -> ProbeContent(context, data, tier) })
        provideContent {
            CompositionLocalProvider(LocalContainerDimensions provides Dimensions(width, height)) {
                AppWidgetTemplateRegistry.render(ProbeData(current), AppWidgetGlanceSurface.HOME_SCREEN)
            }
        }
    }
}

@Composable
@SuppressLint("RestrictedApi")
private fun ProbeContent(context: Context, data: ProbeData, tier: WidthTier) {
    // The native countdown is deliberately absent: Glance's RC translator doesn't support it.
    Column(GlanceModifier.fillMaxSize().background(Color(0xFFDAECCF)).padding(16.dp)
        .clickable(actionStartActivity(Intent(context, AdaptiveProbeActivity::class.java)))) {
        Text("${if (data.current) "Now" else "Up next"} · Adaptive $tier", style = TextStyle(fontSize = 12.sp))
        Text("Physics", style = TextStyle(fontSize = 26.sp))
        Text("24:00 · sample time", style = TextStyle(fontSize = 20.sp))
        if (tier == WidthTier.W4) Text("Next · Art & Design", style = TextStyle(fontSize = 16.sp))
    }
}

@SuppressLint("RestrictedApi")
internal suspend fun adaptiveProbeViews(context: Context, width: Int, height: Int, current: Boolean, remote: Boolean): RemoteViews {
    val options = Bundle()
    if (remote) options.putInt(GLANCE_OPTION_APPWIDGET_FORCE_BACKEND, BACKEND_REMOTE_COMPOSE)
    return AdaptiveProbe(width, height, current).compose(context, options = options, size = DpSize(width.dp, height.dp))
}

class AdaptiveProbeActivity : Activity() {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Main)
    private var renderJob: Job? = null
    private var expanded = false
    private var current = true
    private var remote = false
    private lateinit var content: LinearLayout
    private lateinit var report: TextView
    override fun onCreate(savedInstanceState: Bundle?) {
        super.onCreate(savedInstanceState)
        val root = LinearLayout(this).apply { orientation = LinearLayout.VERTICAL; setPadding(16, 32, 16, 16) }
        setContentView(root)
        report = TextView(this)
        root.addView(report)
        for ((label, action) in listOf<Pair<String, () -> Unit>>(
            "Resize" to { expanded = !expanded }, "Change event state" to { current = !current },
            "Switch RV / Remote Compose (Android 16+)" to { remote = !remote })) {
            root.addView(Button(this).apply { text = label; setOnClickListener { action(); render() } })
        }
        content = LinearLayout(this)
        root.addView(content)
        render()
    }
    private fun render() {
        renderJob?.cancel()
        renderJob = scope.launch {
            val width = if (expanded) 360 else 200
            val height = if (expanded) 180 else 220
            if (remote && Build.VERSION.SDK_INT < 36) {
                report.text = "Remote Compose override needs Android 16+. RV template test is available."
                return@launch
            }
            try {
                val views = adaptiveProbeViews(this@AdaptiveProbeActivity, width, height, current, remote)
                content.removeAllViews()
                val scale = resources.displayMetrics.density
                content.addView(views.apply(this@AdaptiveProbeActivity, content), LinearLayout.LayoutParams((width * scale).toInt(), (height * scale).toInt()))
                report.text = "IN-APP TEST ONLY · ${if (remote) "Remote Compose" else "RemoteViews"}\nGlance alpha02 / Adaptive alpha03 · DrawInstructions v=${drawInstructionsVersion()} (API 35+, RC launcher host 36+)\nUse RemoteComposeProbeWidget for actual launcher host verification."
            } catch (cancelled: CancellationException) { throw cancelled }
            catch (error: Exception) { report.text = "Experiment failed: ${error.javaClass.simpleName}: ${error.message}" }
        }
    }
    override fun onDestroy() { scope.cancel(); super.onDestroy() }
}

/**
 * Experimental home-screen widget provider for collecting actual launcher evidence.
 * [android.widget.RemoteViews.DrawInstructions] exists from API 35, while Glance/Remote Compose
 * launcher hosting targets API 36+ and still requires validation on the active OEM launcher.
 */
class RemoteComposeProbeWidget : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) = refresh(context, manager, ids)
    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) = refresh(context, manager, intArrayOf(id))

    override fun onDeleted(context: Context, appWidgetIds: IntArray) {
        super.onDeleted(context, appWidgetIds)
        for (id in appWidgetIds) {
            ConfettiCelebrationGuard.clearWidget(context, id)
        }
    }

    override fun onReceive(context: Context, intent: Intent) {
        super.onReceive(context, intent)
        when (intent.action) {
            ACTION_CYCLE_STATE -> {
                val prefs = context.getSharedPreferences(PROBE_PREFS, Context.MODE_PRIVATE)
                val next = (prefs.getInt(KEY_PHASE_INDEX, 0) + 1) % DemoPhase.entries.size
                prefs.edit().putInt(KEY_PHASE_INDEX, next).apply()
                val manager = AppWidgetManager.getInstance(context)
                val ids = manager.getAppWidgetIds(ComponentName(context, RemoteComposeProbeWidget::class.java))
                refresh(context, manager, ids)
            }
            ACTION_FINISH_CONFETTI -> {
                val id = intent.getIntExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, AppWidgetManager.INVALID_APPWIDGET_ID)
                if (id != AppWidgetManager.INVALID_APPWIDGET_ID) {
                    val manager = AppWidgetManager.getInstance(context)
                    publishWidget(context, manager, id, forceStaticConfetti = true)
                }
            }
        }
    }

    private fun refresh(context: Context, manager: AppWidgetManager, ids: IntArray) {
        for (id in ids) {
            publishWidget(context, manager, id, forceStaticConfetti = false)
        }
    }

    private fun publishWidget(
        context: Context,
        manager: AppWidgetManager,
        id: Int,
        forceStaticConfetti: Boolean,
    ) {
        val prefs = context.getSharedPreferences(PROBE_PREFS, Context.MODE_PRIVATE)
        val phase = DemoPhase.entries[prefs.getInt(KEY_PHASE_INDEX, 0) % DemoPhase.entries.size]
        val triggerConfetti = if (forceStaticConfetti) {
            false
        } else {
            ConfettiCelebrationGuard.shouldTriggerConfetti(
                context = context,
                appWidgetId = id,
                dateIso = java.time.LocalDate.now().toString(),
                newPhase = phase,
            )
        }
        try {
            val options = manager.getAppWidgetOptions(id)
            val width = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 320).coerceIn(140, 600)
            val height = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, 184).coerceIn(56, 480)
            val metrics = context.resources.displayMetrics
            val views = if (Build.VERSION.SDK_INT >= 35) {
                val bytes = TempoRemoteDocument.encode(
                    RemoteDocumentSpec(
                        phase = phase,
                        widthDp = width,
                        heightDp = height,
                        density = metrics.density,
                        densityDpi = metrics.densityDpi,
                        progress = 0.42f,
                        triggerConfetti = triggerConfetti,
                    ),
                )
                RemoteViews(RemoteViews.DrawInstructions.Builder(listOf(bytes)).build()).apply {
                    val tapIntent = Intent(context, RemoteComposeProbeWidget::class.java).apply {
                        action = ACTION_CYCLE_STATE
                    }
                    val pending = PendingIntent.getBroadcast(
                        context,
                        id,
                        tapIntent,
                        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
                    )
                    setOnClickPendingIntent(1, pending)
                }
            } else {
                RemoteViews(context.packageName, R.layout.probe_unavailable)
            }
            Log.i(
                "TempoRemoteProbe",
                "Published widget $id (${width}x$height, phase=${phase.name}, confetti=$triggerConfetti, " +
                    "forceStatic=$forceStaticConfetti, drawInstructionsVer=${drawInstructionsVersion()})",
            )
            manager.updateAppWidget(id, views)
            if (triggerConfetti && phase == DemoPhase.DONE_TODAY) {
                scheduleConfettiHandoff(context, id)
            }
        } catch (error: Exception) {
            Log.e("TempoRemoteProbe", "Remote Compose generation failed", error)
            manager.updateAppWidget(id, RemoteViews(context.packageName, R.layout.probe_unavailable))
        }
    }

    private fun scheduleConfettiHandoff(context: Context, id: Int) {
        val alarmManager = context.getSystemService(AlarmManager::class.java) ?: return
        val finishIntent = Intent(context, RemoteComposeProbeWidget::class.java).apply {
            action = ACTION_FINISH_CONFETTI
            putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, id)
        }
        val pending = PendingIntent.getBroadcast(
            context,
            10_000 + id,
            finishIntent,
            PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
        )
        alarmManager.set(AlarmManager.ELAPSED_REALTIME, SystemClock.elapsedRealtime() + 4_000L, pending)
    }

    companion object {
        const val ACTION_CYCLE_STATE = "cc.xdan.tempo.remote.ACTION_CYCLE_STATE"
        const val ACTION_FINISH_CONFETTI = "cc.xdan.tempo.remote.ACTION_FINISH_CONFETTI"
        private const val PROBE_PREFS = "tempo_remote_probe"
        private const val KEY_PHASE_INDEX = "phase_idx"
    }
}

internal fun drawInstructionsVersion(): String =
    if (Build.VERSION.SDK_INT >= 35) RemoteViews.DrawInstructions.getSupportedVersion().toString() else "unsupported"
