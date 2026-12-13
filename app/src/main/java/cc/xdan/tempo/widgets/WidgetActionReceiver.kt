package cc.xdan.tempo.widgets

import android.content.BroadcastReceiver
import android.content.Context
import android.content.Intent
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.CheckIn
import kotlinx.coroutines.CoroutineScope
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.SupervisorJob
import kotlinx.coroutines.launch

internal suspend fun applyWidgetCheckIn(
    context: Context,
    timetableId: String,
    sessionId: String,
    dateIso: String,
    checkedIn: Boolean,
) {
    TimetableRepository(context.applicationContext).updateTimetable(timetableId) { timetable ->
        val others = timetable.checkIns.filterNot { it.date == dateIso && it.sessionId == sessionId }
        timetable.copy(
            checkIns = if (checkedIn) others + CheckIn(dateIso, sessionId) else others,
        )
    }
}

/** Handles interactive check-in toggles directly from home-screen widgets without opening the app. */
class WidgetActionReceiver : BroadcastReceiver() {
    override fun onReceive(context: Context, intent: Intent) {
        if (intent.action != ACTION_TOGGLE_CHECK_IN) return
        val timetableId = intent.getStringExtra(EXTRA_TIMETABLE_ID)?.takeIf { it.isNotBlank() } ?: return
        val sessionId = intent.getStringExtra(EXTRA_SESSION_ID)?.takeIf { it.isNotBlank() } ?: return
        val dateIso = intent.getStringExtra(EXTRA_DATE_ISO)?.takeIf { it.isNotBlank() } ?: return
        val targetCheckedIn = intent.getBooleanExtra(EXTRA_TARGET_CHECKED_IN, true)

        val pending = goAsync()
        val appContext = context.applicationContext
        scope.launch {
            try {
                applyWidgetCheckIn(appContext, timetableId, sessionId, dateIso, targetCheckedIn)
                WidgetRefresh.refreshNow(appContext) { pending.finish() }
            } catch (_: Exception) {
                pending.finish()
            }
        }
    }

    companion object {
        const val ACTION_TOGGLE_CHECK_IN = "cc.xdan.tempo.widgets.ACTION_TOGGLE_CHECK_IN"
        const val EXTRA_TIMETABLE_ID = "timetableId"
        const val EXTRA_SESSION_ID = "sessionId"
        const val EXTRA_DATE_ISO = "dateIso"
        const val EXTRA_TARGET_CHECKED_IN = "targetCheckedIn"

        private val scope = CoroutineScope(SupervisorJob() + Dispatchers.IO)
    }
}
