package cc.xdan.tempo.remote

import android.content.Context

/**
 * Ensures Done-for-Today confetti plays only on a fresh transition into [DemoPhase.DONE_TODAY]
 * for a given widget instance and calendar date, surviving process recreation and routine widget
 * updates without suppressing other placed widgets.
 */
internal object ConfettiCelebrationGuard {
    private const val PREFS_NAME = "tempo_remote_confetti_guard"
    private const val KEY_LAST_PHASE_PREFIX = "last_phase_"
    private const val KEY_CELEBRATED_DATE_PREFIX = "celebrated_date_"

    fun shouldTriggerConfetti(
        context: Context,
        appWidgetId: Int,
        dateIso: String,
        newPhase: DemoPhase,
    ): Boolean {
        val prefs = context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)
        val phaseKey = "$KEY_LAST_PHASE_PREFIX$appWidgetId"
        val dateKey = "$KEY_CELEBRATED_DATE_PREFIX$appWidgetId"
        val previousPhase = prefs.getString(phaseKey, null)
        val celebratedDate = prefs.getString(dateKey, null)

        val transitionedIntoDone = newPhase == DemoPhase.DONE_TODAY && previousPhase != DemoPhase.DONE_TODAY.name
        val alreadyCelebratedToday = celebratedDate == dateIso

        prefs.edit().apply {
            putString(phaseKey, newPhase.name)
            if (newPhase != DemoPhase.DONE_TODAY && celebratedDate != null && celebratedDate != dateIso) {
                remove(dateKey)
            }
            if (transitionedIntoDone && !alreadyCelebratedToday) {
                putString(dateKey, dateIso)
            }
        }.apply()

        return transitionedIntoDone && !alreadyCelebratedToday
    }

    fun clearWidget(context: Context, appWidgetId: Int) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit()
            .remove("$KEY_LAST_PHASE_PREFIX$appWidgetId")
            .remove("$KEY_CELEBRATED_DATE_PREFIX$appWidgetId")
            .apply()
    }

    fun reset(context: Context) {
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE).edit().clear().apply()
    }
}
