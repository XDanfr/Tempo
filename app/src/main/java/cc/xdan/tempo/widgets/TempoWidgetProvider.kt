package cc.xdan.tempo.widgets

import android.app.AlarmManager
import android.app.PendingIntent
import android.appwidget.AppWidgetManager
import android.appwidget.AppWidgetProvider
import android.content.BroadcastReceiver
import android.content.ComponentName
import android.content.Context
import android.content.Intent
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import android.widget.RemoteViews
import androidx.work.CoroutineWorker
import androidx.work.ExistingPeriodicWorkPolicy
import androidx.work.ExistingWorkPolicy
import androidx.work.OneTimeWorkRequestBuilder
import androidx.work.PeriodicWorkRequestBuilder
import androidx.work.WorkManager
import androidx.work.WorkerParameters
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.progressMode
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.CoroutineStart
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.ExperimentalCoroutinesApi
import kotlinx.coroutines.Job
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.TimeoutCancellationException
import kotlinx.coroutines.coroutineScope
import kotlinx.coroutines.ensureActive
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.launch
import kotlinx.coroutines.sync.Mutex
import kotlinx.coroutines.sync.withLock
import kotlinx.coroutines.withTimeout
import java.time.ZonedDateTime
import java.util.concurrent.ConcurrentHashMap
import java.util.concurrent.TimeUnit

open class TempoWidgetProvider : AppWidgetProvider() {
    override fun onUpdate(context: Context, manager: AppWidgetManager, ids: IntArray) {
        WidgetRefresh.enqueue(context)
    }

    override fun onAppWidgetOptionsChanged(context: Context, manager: AppWidgetManager, id: Int, options: Bundle) {
        val pending = goAsync()
        WidgetRefresh.resize(context.applicationContext, id) { pending.finish() }
    }

    override fun onEnabled(context: Context) {
        WidgetRefresh.start(context)
    }

    override fun onDeleted(context: Context, ids: IntArray) {
        ids.forEach { WidgetConfigStore.delete(context, it) }
        WidgetRefresh.enqueue(context)
    }

    override fun onDisabled(context: Context) {
        WidgetRefresh.enqueue(context)
    }
}

class AdaptiveTempoWidget : TempoWidgetProvider()
class PillWidget : TempoWidgetProvider()
class SquareWidget : TempoWidgetProvider()
class WideWidget : TempoWidgetProvider()

class WidgetClockReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action !in setOf(
                null,
                Intent.ACTION_BOOT_COMPLETED,
                Intent.ACTION_TIME_CHANGED,
                Intent.ACTION_TIMEZONE_CHANGED,
                Intent.ACTION_MY_PACKAGE_REPLACED,
                Intent.ACTION_SCREEN_ON,
                Intent.ACTION_USER_PRESENT,
                Intent.ACTION_TIME_TICK,
                Intent.ACTION_CONFIGURATION_CHANGED,
                AlarmManager.ACTION_SCHEDULE_EXACT_ALARM_PERMISSION_STATE_CHANGED,
            )
        ) return
        if (intent.action == Intent.ACTION_CONFIGURATION_CHANGED && !WidgetClockObserver.hasConfigChanged(context)) return
        if (intent.action == Intent.ACTION_TIME_TICK &&
            !WidgetClockObserver.isDue(System.currentTimeMillis()) &&
            !WidgetClockObserver.hasConfigChanged(context)
        ) return
        val pending = goAsync()
        WidgetRefresh.refreshNow(context.applicationContext) { pending?.finish() }
    }
}

object WidgetRefresh {
    private val scope = CoroutineScope(SupervisorJob() + Dispatchers.Default)
    private val resizeJobs = mutableMapOf<Int, Job>()
    private val renderLocks = ConcurrentHashMap<Int, Mutex>()
    private var immediateJob: Job? = null

    /** A delivered clock/unlock/action broadcast must not wait behind WorkManager jobs. */
    @Synchronized
    fun refreshNow(context: Context, finished: () -> Unit = {}) {
        immediateJob?.cancel()
        @OptIn(ExperimentalCoroutinesApi::class)
        val job = scope.launch(start = CoroutineStart.ATOMIC) {
            try {
                withTimeout(8_000) { refreshWidgets(context.applicationContext) }
            } catch (_: TimeoutCancellationException) {
                enqueue(context)
            } catch (_: CancellationException) {
                // Superseded by a newer refresh.
            } catch (_: Exception) {
                enqueue(context)
            } finally {
                finished()
            }
        }
        immediateJob = job
    }

    /** Interactive resizing bypasses WorkManager and updates only this widget instance. */
    internal fun resize(context: Context, id: Int, finished: () -> Unit) {
        synchronized(resizeJobs) {
            resizeJobs.remove(id)?.cancel()
            @OptIn(ExperimentalCoroutinesApi::class)
            val job = scope.launch(start = CoroutineStart.ATOMIC) {
                try {
                    withTimeout(8_000) { refreshWidgets(context, intArrayOf(id), schedule = false) }
                } catch (_: TimeoutCancellationException) {
                    enqueue(context)
                } catch (_: CancellationException) {
                    // Coalesce superseded resize gestures.
                } catch (_: Exception) {
                    enqueue(context)
                } finally {
                    finished()
                }
            }
            resizeJobs[id] = job
            job.invokeOnCompletion {
                synchronized(resizeJobs) {
                    if (resizeJobs[id] === job) resizeJobs.remove(id)
                }
            }
        }
    }

    internal suspend fun <T> withRenderLock(id: Int, block: suspend CoroutineScope.() -> T): T =
        renderLocks.getOrPut(id) { Mutex() }.withLock { coroutineScope { block() } }

    fun ids(context: Context): IntArray {
        val manager = AppWidgetManager.getInstance(context)
        return listOf(
            AdaptiveTempoWidget::class.java,
            FriendsWidget::class.java,
            PillWidget::class.java,
            SquareWidget::class.java,
            WideWidget::class.java,
        ).flatMap { manager.getAppWidgetIds(ComponentName(context, it)).toList() }.toIntArray()
    }

    fun start(context: Context) {
        if (ids(context).isEmpty()) return
        WorkManager.getInstance(context).enqueueUniquePeriodicWork(
            "tempo-widgets-periodic",
            ExistingPeriodicWorkPolicy.KEEP,
            PeriodicWorkRequestBuilder<WidgetRefreshWorker>(15, TimeUnit.MINUTES).build(),
        )
        enqueue(context)
    }

    fun enqueue(context: Context) {
        WorkManager.getInstance(context).enqueueUniqueWork(
            "tempo-widgets-refresh",
            ExistingWorkPolicy.APPEND_OR_REPLACE,
            OneTimeWorkRequestBuilder<WidgetRefreshWorker>().build(),
        )
    }
}

class WidgetRefreshWorker(context: Context, params: WorkerParameters) : CoroutineWorker(context, params) {
    override suspend fun doWork(): Result = try {
        refreshWidgets(applicationContext)
        Result.success()
    } catch (cancelled: CancellationException) {
        throw cancelled
    } catch (_: Exception) {
        Result.retry()
    }
}

internal suspend fun refreshWidgets(
    context: Context,
    requestedIds: IntArray? = null,
    schedule: Boolean = true,
) {
    val manager = AppWidgetManager.getInstance(context)
    val ids = requestedIds ?: WidgetRefresh.ids(context)
    if (requestedIds == null) WidgetClockObserver.update(context, ids.isNotEmpty())
    val alarm = context.getSystemService(AlarmManager::class.java)
    val refreshIntent = PendingIntent.getBroadcast(
        context,
        0,
        Intent(context, WidgetClockReceiver::class.java),
        PendingIntent.FLAG_UPDATE_CURRENT or PendingIntent.FLAG_IMMUTABLE,
    )
    if (ids.isEmpty()) {
        WorkManager.getInstance(context).cancelUniqueWork("tempo-widgets-periodic")
        alarm.cancel(refreshIntent)
        return
    }

    val collection = cc.xdan.tempo.showcase.ShowcaseHooks.session?.collection
        ?: TimetableRepository(context).collection.first()
    val now = cc.xdan.tempo.model.TempoClock.zonedDateTime()
    val fontScale = context.resources.configuration.fontScale
    var nextRefresh = now.plusDays(1).toInstant().toEpochMilli()

    ids.forEach { id ->
        WidgetRefresh.withRenderLock(id) {
            val config = WidgetConfigStore.read(context, id)
            val resolvedTimetableId = config.timetableId ?: collection.activeId
            val timetable = if (config.timetableId == null) {
                collection.active
            } else {
                collection.timetables.firstOrNull { it.id == config.timetableId }?.timetable
            }
            val provider = manager.getAppWidgetInfo(id)?.provider?.className
            if (provider == FriendsWidget::class.java.name) {
                val appearance = collection.active?.appearance ?: Appearance()
                val (scheme, dark) = resolveColorScheme(context, config, appearance)
                val friendsSnap = buildFriendsWidgetSnapshot(collection, now, config)
                friendsSnap.nextRefreshEpochMillis?.let { nextRefresh = minOf(nextRefresh, it) }
                val options = manager.getAppWidgetOptions(id)
                val sizes = resolveWidgetSizes(options, defaultCompact = false)
                suspend fun renderFriendsSize(size: SizeF): RemoteViews = renderFriendsWidgetRemoteViews(
                    context = context,
                    snapshot = friendsSnap,
                    sizeSpec = WidgetSizeSpec(size.width, size.height, fontScale),
                    scheme = scheme,
                    dark = dark,
                )
                val views = if (Build.VERSION.SDK_INT >= 31) {
                    RemoteViews(sizes.associateWith { renderFriendsSize(it) })
                } else {
                    RemoteViews(renderFriendsSize(sizes.last()), renderFriendsSize(sizes.first()))
                }
                ensureActive()
                manager.updateAppWidget(id, views)
                return@withRenderLock
            }
            val defaultCompact = provider == PillWidget::class.java.name
            val appearance = timetable?.appearance ?: Appearance()
            val (scheme, dark) = resolveColorScheme(context, config, appearance)

            val snapshot = buildWidgetSnapshot(
                timetable = timetable,
                config = config,
                now = now,
                appWidgetId = id,
                timetableId = resolvedTimetableId,
                streaksEnabled = collection.progressMode == ProgressMode.STREAKS,
                showIcons = appearance.showIcons,
            )
            snapshot.nextRefreshEpochMillis?.let { nextRefresh = minOf(nextRefresh, it) }

            val palette = resolveWidgetPalette(
                scheme = scheme,
                dark = dark,
                accentArgb = snapshot.accent.subjectArgb,
                useSubjectAccents = config.useSubjectAccents,
                isTerminal = snapshot.isTerminal,
            )

            val options = manager.getAppWidgetOptions(id)
            val sizes = resolveWidgetSizes(options, defaultCompact)

            suspend fun renderSize(size: SizeF): RemoteViews {
                val renderModel = mapToRenderModel(
                    snapshot = snapshot,
                    sizeSpec = WidgetSizeSpec(size.width, size.height, fontScale),
                )
                return renderWidgetRemoteViews(
                    context = context,
                    model = renderModel,
                    palette = palette,
                    scheme = scheme,
                    dark = dark,
                    useSubjectAccents = config.useSubjectAccents,
                    interactive = true,
                )
            }

            val views = if (Build.VERSION.SDK_INT >= 31) {
                RemoteViews(sizes.associateWith { renderSize(it) })
            } else {
                RemoteViews(renderSize(sizes.last()), renderSize(sizes.first()))
            }
            ensureActive()
            manager.updateAppWidget(id, views)
        }
    }

    if (requestedIds == null) {
        WidgetClockObserver.recordRenderedConfig(context)
    }

    if (schedule) {
        WidgetClockObserver.refreshedUntil(nextRefresh)
        WidgetAlarmScheduler.schedule(
            context = context,
            at = nextRefresh.coerceAtLeast(System.currentTimeMillis() + 1000L),
            refresh = refreshIntent,
        )
    }
}
