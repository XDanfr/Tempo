package cc.xdan.tempo.widgets

import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.model.sessionWord
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.WeekOverview
import cc.xdan.tempo.schedule.WeekStatus
import cc.xdan.tempo.schedule.weekOverview
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZonedDateTime
import java.time.format.TextStyle
import java.util.Locale

internal enum class WidgetPhase {
    CURRENT_LESSON,
    BREAK,
    FREE_PERIOD,
    UPCOMING,
    DONE_TODAY,
    WEEK_DONE,
    EMPTY,
    SETUP_REQUIRED,
    TIMETABLE_MISSING,
}

internal enum class CountdownVisualStyle {
    SOLID_ACTIVE,
    OUTLINED_UPCOMING,
    CALM_FREE,
}

internal enum class AgendaItemKind {
    LESSON,
    BREAK,
    LUNCH,
    FREE,
}

internal enum class WidgetDestination {
    NOW,
    TIMETABLE,
}

internal sealed interface WidgetAction {
    data class OpenApp(
        val timetableId: String?,
        val destination: WidgetDestination = WidgetDestination.NOW,
        val dateIso: String? = null,
    ) : WidgetAction

    data class OpenConfigure(val appWidgetId: Int) : WidgetAction

    data class ToggleCheckIn(
        val timetableId: String,
        val sessionId: String,
        val dateIso: String,
        val targetCheckedIn: Boolean,
    ) : WidgetAction
}

internal enum class WidgetSymbolKind {
    SUBJECT_ICON,
    BREAK_ICON,
    FREE_PERIOD,
    DONE_CHECK,
    CALENDAR,
    CONFIGURE,
}

internal data class WidgetAccent(
    val subjectArgb: Long?,
    val symbolKind: WidgetSymbolKind,
    val subjectIcon: SubjectIcon? = null,
    val breakKind: BreakKind? = null,
)

internal data class WidgetCountdown(
    val formatted: String,
    val unitLabel: String,
    val inlineText: String,
    val targetEpochMillis: Long,
    val progress: Float?,
    val visualStyle: CountdownVisualStyle,
    val accessibilityDescription: String,
)

internal data class WidgetAgendaItem(
    val id: String,
    val kind: AgendaItemKind,
    val title: String,
    val startLabel: String,
    val timeRange: String,
    val durationLabel: String?,
    val location: String?,
    val isBreak: Boolean,
    val accentArgb: Long?,
    val subjectIcon: SubjectIcon?,
    val breakKind: BreakKind?,
    val tapAction: WidgetAction,
)

internal data class WidgetCheckInState(
    val checkedIn: Boolean,
    val action: WidgetAction.ToggleCheckIn,
)

internal data class WidgetStreakBadge(
    val days: Int,
    val multiplier: Float,
    val checkedToday: Boolean,
    val paused: Boolean,
)

internal data class WidgetDayPlan(
    val date: LocalDate,
    val later: List<ScheduleBlock>,
    val lessonsLeft: Int,
    val finishMinute: Int,
)

/**
 * Complete renderer-independent domain snapshot for a widget at a point in time.
 * Contains zero Android/Compose/Glance dependencies so Glance or Remote Compose renderers
 * can consume it directly without re-implementing schedule logic.
 */
internal data class WidgetSnapshot(
    val phase: WidgetPhase,
    val statusLabel: String,
    val title: String,
    val subtitle: String,
    val timeRange: String?,
    val location: String?,
    val countdown: WidgetCountdown?,
    val accent: WidgetAccent,
    val showIcons: Boolean,
    val nextEvent: WidgetAgendaItem?,
    val agenda: List<WidgetAgendaItem>,
    val dayFinishLabel: String?,
    val dayDateLabel: String?,
    val emptyAgendaHint: String,
    val checkIn: WidgetCheckInState?,
    val streak: WidgetStreakBadge?,
    val primaryAction: WidgetAction,
    val nextRefreshEpochMillis: Long?,
    val progressAccessibilityLabel: String? = null,
) {
    val isTerminal: Boolean
        get() = phase in setOf(
            WidgetPhase.DONE_TODAY,
            WidgetPhase.WEEK_DONE,
            WidgetPhase.EMPTY,
            WidgetPhase.SETUP_REQUIRED,
            WidgetPhase.TIMETABLE_MISSING,
        )

    val isActive: Boolean
        get() = phase == WidgetPhase.CURRENT_LESSON || phase == WidgetPhase.BREAK || phase == WidgetPhase.FREE_PERIOD
}

internal sealed interface WideFooter {
    data class NextEvent(val item: WidgetAgendaItem) : WideFooter
    data class DayFinish(val label: String, val detail: String, val tapAction: WidgetAction) : WideFooter
}

/** Size-specific presentation tree ready to be drawn by any widget renderer. */
internal sealed interface WidgetRenderModel {
    val snapshot: WidgetSnapshot
    val sizeSpec: WidgetSizeSpec

    data class Compact(
        override val snapshot: WidgetSnapshot,
        override val sizeSpec: WidgetSizeSpec,
        val splitMode: Boolean,
        val showStatus: Boolean,
        val showLocation: Boolean,
        val showProgress: Boolean,
        val showStreak: Boolean,
        val maxTitleLines: Int,
        val fallbackDetail: String?,
    ) : WidgetRenderModel

    data class Square(
        override val snapshot: WidgetSnapshot,
        override val sizeSpec: WidgetSizeSpec,
        val cookieSizeDp: Int,
        val labelInsideCookie: Boolean,
        val showHeaderIcon: Boolean,
        val showFooter: Boolean,
        val footerText: String?,
        val showStreak: Boolean,
        val maxTitleLines: Int,
    ) : WidgetRenderModel

    data class Wide(
        override val snapshot: WidgetSnapshot,
        override val sizeSpec: WidgetSizeSpec,
        val showHeroIcon: Boolean,
        val showHeroMetadata: Boolean,
        val showHeroProgress: Boolean,
        val showCheckIn: Boolean,
        val footer: WideFooter?,
        val showStreakInHero: Boolean,
        val showStreakInFooter: Boolean,
    ) : WidgetRenderModel

    data class Expanded(
        override val snapshot: WidgetSnapshot,
        override val sizeSpec: WidgetSizeSpec,
        val stackedHero: Boolean,
        val heroHeightDp: Int,
        val showHeroIcon: Boolean,
        val showHeroMetadata: Boolean,
        val showHeroProgress: Boolean,
        val showCheckIn: Boolean,
        val sectionHeader: String,
        val visibleAgenda: List<WidgetAgendaItem>,
        val overflowCount: Int,
        val emptyAgendaMessage: String?,
        val showStreak: Boolean,
    ) : WidgetRenderModel
}

/** Rounds up so a live or upcoming event never renders "0m" before it ends/starts. */
internal fun formatWidgetDuration(targetEpochMillis: Long, nowEpochMillis: Long): String {
    val minutes = ((targetEpochMillis - nowEpochMillis).coerceAtLeast(0L) + 59_999L) / 60_000L
    val days = minutes / 1440L
    val hours = (minutes / 60L) % 24L
    return when {
        days > 0L -> "${days}d ${hours}h"
        hours > 0L -> "${hours}h ${minutes % 60L}m"
        else -> "${minutes}m"
    }
}

private fun formatMinutesLabel(totalMinutes: Int): String {
    val hours = totalMinutes / 60
    val mins = totalMinutes % 60
    return when {
        hours > 0 && mins > 0 -> "${hours}h ${mins}m"
        hours > 0 -> "${hours}h"
        else -> "${mins}m"
    }
}

private fun formatAccessibleDuration(targetEpochMillis: Long, nowEpochMillis: Long): String {
    val minutes = ((targetEpochMillis - nowEpochMillis).coerceAtLeast(0L) + 59_999L) / 60_000L
    val days = minutes / 1440L
    val hours = (minutes / 60L) % 24L
    val remMins = minutes % 60L
    return when {
        days > 0L -> "$days ${if (days == 1L) "day" else "days"} $hours ${if (hours == 1L) "hour" else "hours"}"
        hours > 0L -> "$hours ${if (hours == 1L) "hour" else "hours"}" +
            if (remMins > 0L) " $remMins ${if (remMins == 1L) "minute" else "minutes"}" else ""
        else -> "$minutes ${if (minutes == 1L) "minute" else "minutes"}"
    }
}

/** Earliest epoch millis when either the schedule boundary or the formatted duration changes. */
internal fun computeNextRefreshMillis(
    targetEpochMillis: Long?,
    boundaryEpochMillis: Long?,
    nowEpochMillis: Long,
): Long? {
    val labelChange = if (targetEpochMillis != null && targetEpochMillis > nowEpochMillis) {
        val minutes = (targetEpochMillis - nowEpochMillis + 59_999L) / 60_000L
        val nextMinutes = if (minutes >= 1440L) (minutes / 60L) * 60L - 1L else minutes - 1L
        targetEpochMillis - nextMinutes * 60_000L
    } else {
        null
    }
    return listOfNotNull(boundaryEpochMillis, labelChange).minOrNull()
}

internal fun computeWidgetDayPlan(
    timetable: Timetable,
    local: LocalDateTime,
    summary: WeekOverview,
    activeFreeBlock: ScheduleBlock.Free? = null,
    includeFreePeriods: Boolean = false,
): WidgetDayPlan? {
    val primary: ScheduleBlock = activeFreeBlock ?: summary.block ?: return null
    val isActiveNow = activeFreeBlock != null || summary.status == WeekStatus.CURRENT
    val date = if (isActiveNow) {
        local.toLocalDate()
    } else {
        summary.next?.starts?.toLocalDate() ?: return null
    }
    val minute = if (isActiveNow) {
        local.hour * 60 + local.minute
    } else {
        primary.time.start
    }

    val resolved = ScheduleResolver.resolve(timetable, date)
    val occupiedRemaining = resolved.filter { it !is ScheduleBlock.Free && it.time.end > minute }
    val lessons = occupiedRemaining.filterIsInstance<ScheduleBlock.Lesson>()
    val finish = lessons.maxOfOrNull { it.time.end } ?: primary.time.end

    val occupiedLater = occupiedRemaining.filter { it != primary && it.time.start < finish }
    val combined = if (!includeFreePeriods) {
        occupiedLater
    } else {
        val freeCutStart = if (activeFreeBlock != null) activeFreeBlock.time.end else minute
        val mergedFrees = resolved
            .filterIsInstance<ScheduleBlock.Free>()
            .filter { it != primary && it.time.end > freeCutStart && it.time.start < finish }
            .map { free ->
                val clampedStart = maxOf(free.time.start, freeCutStart)
                val clampedEnd = minOf(free.time.end, finish)
                if (clampedEnd > clampedStart) TimeSpan(clampedStart, clampedEnd) else null
            }
            .filterNotNull()
            .fold(mutableListOf<TimeSpan>()) { acc, span ->
                val last = acc.lastOrNull()
                if (last != null && last.end >= span.start) {
                    acc[acc.lastIndex] = TimeSpan(last.start, maxOf(last.end, span.end))
                } else {
                    acc += span
                }
                acc
            }
            .map { ScheduleBlock.Free(it) }
        (occupiedLater + mergedFrees).sortedBy { it.time.start }
    }

    return WidgetDayPlan(
        date = date,
        later = combined,
        lessonsLeft = lessons.size,
        finishMinute = finish,
    )
}

internal fun isWidgetDayComplete(
    timetable: Timetable,
    local: LocalDateTime,
    summary: WeekOverview,
): Boolean {
    if (summary.status != WeekStatus.UPCOMING) return false
    if (summary.next?.starts?.toLocalDate()?.isAfter(local.toLocalDate()) != true) return false
    val minute = local.hour * 60 + local.minute
    return ScheduleResolver.resolve(timetable, local.toLocalDate())
        .filterIsInstance<ScheduleBlock.Lesson>()
        .none { it.time.end > minute }
}

/** Resolves a pure [WidgetSnapshot] once per widget update before mapping to each reported size. */
internal fun buildWidgetSnapshot(
    timetable: Timetable?,
    config: WidgetConfig,
    now: ZonedDateTime,
    appWidgetId: Int,
    timetableId: String? = config.timetableId,
    streaksEnabled: Boolean = false,
    showIcons: Boolean = timetable?.appearance?.showIcons ?: true,
): WidgetSnapshot {
    val local = now.toLocalDateTime()
    val nowMillis = now.toInstant().toEpochMilli()
    val minute = local.hour * 60 + local.minute
    val summary = timetable?.takeIf { it.onboarded }?.let { weekOverview(it, local) }
    val dayComplete = timetable != null && summary != null && isWidgetDayComplete(timetable, local, summary)
    val todayBlocks = timetable?.takeIf { it.onboarded }?.let { ScheduleResolver.resolve(it, local.toLocalDate()) }.orEmpty()
    val currentTodayBlock = ScheduleResolver.current(todayBlocks, minute)
    val activeFreeBlock = (currentTodayBlock as? ScheduleBlock.Free)?.takeIf {
        config.showFreePeriods && summary?.status == WeekStatus.UPCOMING && !dayComplete
    }?.let { coalesceActiveFreeBlock(todayBlocks, it) }

    val current = summary?.status == WeekStatus.CURRENT
    val block = activeFreeBlock ?: summary?.block

    val phase = when {
        timetable == null -> WidgetPhase.TIMETABLE_MISSING
        !timetable.onboarded -> WidgetPhase.SETUP_REQUIRED
        summary?.status == WeekStatus.DONE -> WidgetPhase.WEEK_DONE
        summary?.status == WeekStatus.EMPTY -> WidgetPhase.EMPTY
        dayComplete && config.pauseAfterLastLesson -> WidgetPhase.DONE_TODAY
        activeFreeBlock != null -> WidgetPhase.FREE_PERIOD
        current && block is ScheduleBlock.Break -> WidgetPhase.BREAK
        current -> WidgetPhase.CURRENT_LESSON
        else -> WidgetPhase.UPCOMING
    }

    val statusLabel = when (phase) {
        WidgetPhase.CURRENT_LESSON -> "Now"
        WidgetPhase.BREAK -> when ((block as? ScheduleBlock.Break)?.scheduled?.kind) {
            BreakKind.LUNCH -> "Lunch"
            BreakKind.CHANGEOVER -> "Changeover"
            BreakKind.BREAK, BreakKind.CUSTOM, null -> "Break"
        }
        WidgetPhase.FREE_PERIOD -> "Free period"
        WidgetPhase.UPCOMING -> if (dayComplete) "Next day" else "Up next"
        WidgetPhase.DONE_TODAY -> "Day complete"
        WidgetPhase.WEEK_DONE -> "Week complete"
        WidgetPhase.EMPTY -> "All clear"
        WidgetPhase.SETUP_REQUIRED -> "Welcome"
        WidgetPhase.TIMETABLE_MISSING -> "Setup"
    }

    val title = when (phase) {
        WidgetPhase.TIMETABLE_MISSING -> "Choose a timetable"
        WidgetPhase.SETUP_REQUIRED -> "Finish setup"
        WidgetPhase.WEEK_DONE -> "All done"
        WidgetPhase.DONE_TODAY -> "Done for today"
        WidgetPhase.EMPTY -> "Nothing scheduled"
        WidgetPhase.FREE_PERIOD -> "Free right now"
        else -> block.blockTitle()
    }

    val timeRange = if (
        phase in setOf(WidgetPhase.CURRENT_LESSON, WidgetPhase.BREAK, WidgetPhase.FREE_PERIOD, WidgetPhase.UPCOMING) &&
        block != null
    ) {
        "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)}"
    } else {
        null
    }

    val location = if (phase in setOf(WidgetPhase.CURRENT_LESSON, WidgetPhase.UPCOMING) && config.showLocation) {
        (block as? ScheduleBlock.Lesson)?.location?.takeIf { it.isNotBlank() }
    } else {
        null
    }

    val subtitle = when (phase) {
        WidgetPhase.TIMETABLE_MISSING -> "Tap to select a timetable"
        WidgetPhase.SETUP_REQUIRED -> "Open Tempo to finish setup"
        WidgetPhase.WEEK_DONE -> "Nothing else scheduled this week"
        WidgetPhase.EMPTY -> "Your week is clear"
        WidgetPhase.DONE_TODAY -> {
            val next = summary?.next
            if (next != null) {
                val day = next.starts.dayOfWeek.getDisplayName(TextStyle.SHORT, Locale.getDefault())
                "Next: ${next.lesson.subject.name} · $day"
            } else {
                "Rest up for tomorrow"
            }
        }
        WidgetPhase.FREE_PERIOD -> {
            val nextToday = ScheduleResolver.nextLesson(todayBlocks, minute)
            nextToday?.let { "Next: ${it.subject.name} · ${minuteLabel(it.time.start)}" } ?: timeRange.orEmpty()
        }
        else -> listOfNotNull(timeRange, location).joinToString(" · ")
    }

    val terminal = phase in setOf(
        WidgetPhase.DONE_TODAY,
        WidgetPhase.WEEK_DONE,
        WidgetPhase.EMPTY,
        WidgetPhase.SETUP_REQUIRED,
        WidgetPhase.TIMETABLE_MISSING,
    )

    val targetMillis = if (!terminal) {
        val targetLocal = when {
            phase == WidgetPhase.FREE_PERIOD && activeFreeBlock != null ->
                local.toLocalDate().atStartOfDay().plusMinutes(activeFreeBlock.time.end.toLong())
            current && block != null ->
                local.toLocalDate().atStartOfDay().plusMinutes(block.time.end.toLong())
            else -> summary?.next?.starts
        }
        targetLocal?.atZone(now.zone)?.toInstant()?.toEpochMilli()
    } else {
        null
    }

    val boundaryMillis = summary?.boundary?.atZone(now.zone)?.toInstant()?.toEpochMilli()
    val progress = if ((current || phase == WidgetPhase.FREE_PERIOD) && block != null) {
        val elapsed = local.hour * 60 + local.minute + local.second / 60f - block.time.start
        (elapsed / block.time.minutes).coerceIn(0f, 1f)
    } else {
        null
    }

    val visualStyle = when (phase) {
        WidgetPhase.CURRENT_LESSON, WidgetPhase.BREAK -> CountdownVisualStyle.SOLID_ACTIVE
        WidgetPhase.FREE_PERIOD -> CountdownVisualStyle.CALM_FREE
        else -> CountdownVisualStyle.OUTLINED_UPCOMING
    }

    val countdown = targetMillis?.let { target ->
        val formatted = formatWidgetDuration(target, nowMillis)
        val accessibleDuration = formatAccessibleDuration(target, nowMillis)
        val (unitLabel, inlineText, a11y) = when (phase) {
            WidgetPhase.FREE_PERIOD -> Triple(
                "Free left",
                "$formatted free",
                "$accessibleDuration left in free period",
            )
            WidgetPhase.CURRENT_LESSON, WidgetPhase.BREAK -> Triple(
                "Time left",
                "$formatted left",
                "$accessibleDuration left in $title",
            )
            else -> Triple(
                "Starts in",
                "Starts in $formatted",
                "$accessibleDuration until $title starts",
            )
        }
        WidgetCountdown(
            formatted = formatted,
            unitLabel = unitLabel,
            inlineText = inlineText,
            targetEpochMillis = target,
            progress = progress,
            visualStyle = visualStyle,
            accessibilityDescription = a11y,
        )
    }

    val accent = when (phase) {
        WidgetPhase.TIMETABLE_MISSING -> WidgetAccent(null, WidgetSymbolKind.CONFIGURE)
        WidgetPhase.SETUP_REQUIRED, WidgetPhase.EMPTY -> WidgetAccent(null, WidgetSymbolKind.CALENDAR)
        WidgetPhase.DONE_TODAY, WidgetPhase.WEEK_DONE -> WidgetAccent(null, WidgetSymbolKind.DONE_CHECK)
        WidgetPhase.FREE_PERIOD -> WidgetAccent(null, WidgetSymbolKind.FREE_PERIOD)
        else -> when (block) {
            is ScheduleBlock.Lesson -> WidgetAccent(
                subjectArgb = block.subject.colour,
                symbolKind = WidgetSymbolKind.SUBJECT_ICON,
                subjectIcon = block.subject.icon,
            )
            is ScheduleBlock.Break -> WidgetAccent(
                subjectArgb = breakAccentArgb(block.scheduled.kind),
                symbolKind = WidgetSymbolKind.BREAK_ICON,
                breakKind = block.scheduled.kind,
            )
            else -> WidgetAccent(null, WidgetSymbolKind.CALENDAR)
        }
    }

    val dayPlan = if (!terminal && !dayComplete && timetable != null && summary != null) {
        computeWidgetDayPlan(
            timetable = timetable,
            local = local,
            summary = summary,
            activeFreeBlock = activeFreeBlock,
            includeFreePeriods = config.showFreePeriods,
        )
    } else {
        null
    }

    val agenda = dayPlan?.later.orEmpty().mapIndexed { index, item ->
        val itemDateIso = dayPlan!!.date.toString()
        val itemId = when (item) {
            is ScheduleBlock.Lesson -> "lesson-${item.session.id}-$index"
            is ScheduleBlock.Break -> "break-${item.scheduled.id}-$index"
            is ScheduleBlock.Free -> "free-${item.time.start}-$index"
        }
        val kind = when (item) {
            is ScheduleBlock.Lesson -> AgendaItemKind.LESSON
            is ScheduleBlock.Break -> if (item.scheduled.kind == BreakKind.LUNCH) AgendaItemKind.LUNCH else AgendaItemKind.BREAK
            is ScheduleBlock.Free -> AgendaItemKind.FREE
        }
        val durationLabel = if (item is ScheduleBlock.Free) formatMinutesLabel(item.time.minutes) else null
        val itemTitle = if (item is ScheduleBlock.Free) "$durationLabel free" else item.blockTitle()
        WidgetAgendaItem(
            id = itemId,
            kind = kind,
            title = itemTitle,
            startLabel = minuteLabel(item.time.start),
            timeRange = "${minuteLabel(item.time.start)}–${minuteLabel(item.time.end)}",
            durationLabel = durationLabel,
            location = (item as? ScheduleBlock.Lesson)?.location?.takeIf { config.showLocation && it.isNotBlank() },
            isBreak = item is ScheduleBlock.Break,
            accentArgb = when (item) {
                is ScheduleBlock.Lesson -> item.subject.colour
                is ScheduleBlock.Break -> breakAccentArgb(item.scheduled.kind)
                is ScheduleBlock.Free -> null
            },
            subjectIcon = (item as? ScheduleBlock.Lesson)?.subject?.icon,
            breakKind = (item as? ScheduleBlock.Break)?.scheduled?.kind,
            tapAction = WidgetAction.OpenApp(
                timetableId = timetableId,
                destination = WidgetDestination.TIMETABLE,
                dateIso = itemDateIso,
            ),
        )
    }

    val dayDateLabel = dayPlan?.date?.let { planDate ->
        when {
            planDate == local.toLocalDate() -> "Later today"
            planDate == local.toLocalDate().plusDays(1) -> "Tomorrow"
            else -> planDate.dayOfWeek.getDisplayName(TextStyle.FULL, Locale.getDefault())
        }
    }

    val checkIn = if (
        phase == WidgetPhase.CURRENT_LESSON &&
        streaksEnabled &&
        timetable != null &&
        timetable.person == null &&
        timetableId != null &&
        block is ScheduleBlock.Lesson
    ) {
        val todayIso = local.toLocalDate().toString()
        val alreadyChecked = timetable.checkIns.any { it.date == todayIso && it.sessionId == block.session.id }
        WidgetCheckInState(
            checkedIn = alreadyChecked,
            action = WidgetAction.ToggleCheckIn(
                timetableId = timetableId,
                sessionId = block.session.id,
                dateIso = todayIso,
                targetCheckedIn = !alreadyChecked,
            ),
        )
    } else {
        null
    }

    val streak = timetable
        ?.takeIf { streaksEnabled && it.onboarded && it.person == null }
        ?.let { Progress.summary(it, local.toLocalDate()) }
        ?.takeIf { it.streak > 0 }
        ?.let { WidgetStreakBadge(it.streak, it.multiplier, it.checkedInToday > 0, it.paused) }

    val primaryAction = when (phase) {
        WidgetPhase.TIMETABLE_MISSING -> WidgetAction.OpenConfigure(appWidgetId)
        else -> WidgetAction.OpenApp(
            timetableId = timetableId,
            destination = WidgetDestination.NOW,
            dateIso = dayPlan?.date?.toString() ?: local.toLocalDate().toString(),
        )
    }

    val sessionNoun = timetable?.sessionWord ?: "session"
    val emptyAgendaHint = if (terminal) subtitle else "Last $sessionNoun for this day"

    return WidgetSnapshot(
        phase = phase,
        statusLabel = statusLabel,
        title = title,
        subtitle = subtitle,
        timeRange = timeRange,
        location = location,
        countdown = countdown,
        accent = accent,
        showIcons = showIcons,
        nextEvent = agenda.firstOrNull(),
        agenda = agenda,
        dayFinishLabel = dayPlan?.let { minuteLabel(it.finishMinute) },
        dayDateLabel = dayDateLabel,
        emptyAgendaHint = emptyAgendaHint,
        checkIn = checkIn,
        streak = streak,
        primaryAction = primaryAction,
        nextRefreshEpochMillis = computeNextRefreshMillis(targetMillis, boundaryMillis, nowMillis),
        progressAccessibilityLabel = progress?.let { "${(it * 100).toInt()}% complete" },
    )
}

/** Maps a [WidgetSnapshot] onto a specific [WidgetSizeSpec] without touching any UI toolkit. */
internal fun mapToRenderModel(snapshot: WidgetSnapshot, sizeSpec: WidgetSizeSpec): WidgetRenderModel {
    val countdown = snapshot.countdown
    return when (sizeSpec.sizeClass) {
        WidgetSizeClass.COMPACT -> WidgetRenderModel.Compact(
            snapshot = snapshot,
            sizeSpec = sizeSpec,
            splitMode = sizeSpec.compactSplit && countdown != null,
            showStatus = sizeSpec.effectiveHeight >= 60,
            showLocation = sizeSpec.effectiveHeight >= 96 && snapshot.location != null,
            showProgress = countdown?.progress != null && sizeSpec.effectiveHeight >= 76,
            showStreak = snapshot.streak != null && sizeSpec.effectiveWidth >= 170,
            maxTitleLines = if (sizeSpec.effectiveHeight >= 76) 2 else 1,
            fallbackDetail = if (countdown == null && sizeSpec.effectiveHeight >= 76) snapshot.subtitle else null,
        )

        WidgetSizeClass.SQUARE -> {
            val footerText = snapshot.subtitle.takeIf { it.isNotBlank() }
            val showFooter = sizeSpec.showSquareFooter && countdown != null
            val showStreak = snapshot.streak != null && sizeSpec.effectiveHeight >= 190
            val maxTitleLines = if (sizeSpec.effectiveHeight >= 185) 2 else 1
            val budget = sizeSpec.squareCookieBudget(
                maxTitleLines = maxTitleLines,
                hasCountdown = countdown != null,
                showFooter = showFooter && footerText != null,
                showStreak = showStreak,
            )
            WidgetRenderModel.Square(
                snapshot = snapshot,
                sizeSpec = sizeSpec,
                cookieSizeDp = budget.cookieSizeDp,
                labelInsideCookie = budget.labelInsideCookie,
                showHeaderIcon = snapshot.showIcons && sizeSpec.effectiveHeight >= 150 && snapshot.accent.symbolKind in setOf(
                    WidgetSymbolKind.SUBJECT_ICON,
                    WidgetSymbolKind.BREAK_ICON,
                    WidgetSymbolKind.FREE_PERIOD,
                ),
                showFooter = showFooter,
                footerText = footerText,
                showStreak = showStreak,
                maxTitleLines = maxTitleLines,
            )
        }

        WidgetSizeClass.WIDE -> {
            val footer = when {
                !sizeSpec.showWideFooter || snapshot.isTerminal -> null
                snapshot.nextEvent != null -> WideFooter.NextEvent(snapshot.nextEvent)
                snapshot.dayFinishLabel != null -> WideFooter.DayFinish(
                    label = "Finishes",
                    detail = snapshot.dayFinishLabel,
                    tapAction = snapshot.primaryAction,
                )
                else -> null
            }
            WidgetRenderModel.Wide(
                snapshot = snapshot,
                sizeSpec = sizeSpec,
                showHeroIcon = snapshot.showIcons && sizeSpec.effectiveWidth >= 256 && sizeSpec.showHeroMetadata,
                showHeroMetadata = sizeSpec.showHeroMetadata,
                showHeroProgress = countdown?.progress != null && sizeSpec.showHeroMetadata,
                showCheckIn = sizeSpec.showCheckInAction && snapshot.checkIn != null,
                footer = footer,
                showStreakInHero = snapshot.streak != null && footer == null,
                showStreakInFooter = snapshot.streak != null && footer != null,
            )
        }

        WidgetSizeClass.EXPANDED -> {
            val visibleAgenda = snapshot.agenda.take(sizeSpec.maxAgendaRows)
            val overflowCount = (snapshot.agenda.size - visibleAgenda.size).coerceAtLeast(0)
            val unusedRows = if (visibleAgenda.isEmpty()) 0 else (sizeSpec.maxAgendaRows - visibleAgenda.size).coerceAtLeast(0)
            val adjustedHeroHeight = sizeSpec.heroHeightDp + unusedRows * 56
            val sectionHeader = when {
                snapshot.isTerminal -> snapshot.statusLabel
                snapshot.dayDateLabel != null && snapshot.dayFinishLabel != null ->
                    "${snapshot.dayDateLabel} · Finishes ${snapshot.dayFinishLabel}"
                snapshot.dayFinishLabel != null -> "Finishes ${snapshot.dayFinishLabel}"
                else -> snapshot.statusLabel
            }
            WidgetRenderModel.Expanded(
                snapshot = snapshot,
                sizeSpec = sizeSpec,
                stackedHero = sizeSpec.stackedHero,
                heroHeightDp = adjustedHeroHeight,
                showHeroIcon = snapshot.showIcons && !sizeSpec.stackedHero && adjustedHeroHeight >= 104,
                showHeroMetadata = adjustedHeroHeight >= 104,
                showHeroProgress = !sizeSpec.stackedHero && adjustedHeroHeight >= 104 && countdown?.progress != null,
                showCheckIn = !sizeSpec.stackedHero && sizeSpec.effectiveWidth >= 290 && adjustedHeroHeight >= 116 && snapshot.checkIn != null,
                sectionHeader = sectionHeader,
                visibleAgenda = visibleAgenda,
                overflowCount = overflowCount,
                emptyAgendaMessage = if (visibleAgenda.isEmpty()) snapshot.emptyAgendaHint else null,
                showStreak = snapshot.streak != null,
            )
        }
    }
}

private fun coalesceActiveFreeBlock(
    blocks: List<ScheduleBlock>,
    active: ScheduleBlock.Free,
): ScheduleBlock.Free {
    val frees = blocks.filterIsInstance<ScheduleBlock.Free>().sortedBy { it.time.start }
    var start = active.time.start
    var end = active.time.end
    var expanded = true
    while (expanded) {
        expanded = false
        for (free in frees) {
            if (free.time.start < start && free.time.end >= start) {
                start = free.time.start
                expanded = true
            }
            if (free.time.end > end && free.time.start <= end) {
                end = free.time.end
                expanded = true
            }
        }
    }
    return ScheduleBlock.Free(TimeSpan(start, end))
}

private fun ScheduleBlock?.blockTitle(): String = when (this) {
    is ScheduleBlock.Lesson -> subject.name
    is ScheduleBlock.Break -> scheduled.name
    is ScheduleBlock.Free -> "Free period"
    null -> "Nothing scheduled"
}

private fun breakAccentArgb(kind: BreakKind): Long? = when (kind) {
    BreakKind.LUNCH -> 0xFFFFD59B
    BreakKind.CHANGEOVER -> 0xFFACE0D3
    BreakKind.BREAK -> 0xFFFFB6C6
    BreakKind.CUSTOM -> null
}
