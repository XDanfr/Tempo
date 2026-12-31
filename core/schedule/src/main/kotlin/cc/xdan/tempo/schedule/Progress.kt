package cc.xdan.tempo.schedule

import cc.xdan.tempo.model.*
import java.time.LocalDate

/**
 * Opt-in progression from explicit check-ins only.
 *
 * XP: 10 per attended session, plus 5 when every session that day is checked in, multiplied by a
 * streak bonus of +10% per streak day going into that day (up to ×2 at 10 days). Missing a day
 * resets the bonus straight away, even though the streak itself only pauses; frozen days (illness,
 * a day you couldn't make) count as if nothing was scheduled, so they protect both. Levels are
 * cosmetic and need 100, 150, 200 … XP each. Streaks count *scheduled* days (days with at least
 * one session) that have a check-in; days without sessions never break a streak. One missed
 * scheduled day pauses the streak; a second missed day in a row ends it. Today never breaks it.
 */
object Progress {
    const val XP_PER_CHECK_IN = 10
    const val FULL_DAY_BONUS = 5

    data class Summary(val xp: Int, val level: Int, val levelXp: Int, val levelGoal: Int,
        val streak: Int, val bestStreak: Int, val paused: Boolean, val checkedInToday: Int, val xpToday: Int,
        /** Today's streak bonus, e.g. 1.4 for a 4-day streak going into today. */
        val multiplier: Float = 1f)

    const val MAX_BONUS_DAYS = 10
    private const val MAX_LOOKBACK_YEARS = 5L
    fun multiplierFor(streakBefore: Int) = 1f + 0.1f * streakBefore.coerceIn(0, MAX_BONUS_DAYS)

    fun levelGoal(level: Int) = 100 + 50 * (level - 1)

    fun xpForDay(timetable: Timetable, date: LocalDate, checkIns: Collection<CheckIn> = timetable.checkIns): Int {
        val ids = checkIns.filter { it.date == date.toString() }.map { it.sessionId }.toSet()
        if (ids.isEmpty()) return 0
        val lessons = ScheduleResolver.resolve(timetable, date).filterIsInstance<ScheduleBlock.Lesson>().map { it.session.id }
        val attended = lessons.count { it in ids }
        return attended * XP_PER_CHECK_IN + if (lessons.isNotEmpty() && attended == lessons.size) FULL_DAY_BONUS else 0
    }

    private data class DayStats(val hasLessons: Boolean, val attended: Int, val baseXp: Int)

    private fun resolveDayStats(
        timetable: Timetable,
        date: LocalDate,
        dayCheckIns: List<CheckIn>?,
        cachedLessonIds: Set<String>? = null,
    ): DayStats {
        if (cachedLessonIds != null) {
            if (cachedLessonIds.isEmpty()) return DayStats(false, 0, 0)
            if (dayCheckIns.isNullOrEmpty()) return DayStats(true, 0, 0)
            val ids = HashSet<String>(dayCheckIns.size * 2)
            for (checkIn in dayCheckIns) ids.add(checkIn.sessionId)
            var attended = 0
            for (id in cachedLessonIds) if (id in ids) attended++
            val base = if (attended == 0) 0 else attended * XP_PER_CHECK_IN + if (attended == cachedLessonIds.size) FULL_DAY_BONUS else 0
            return DayStats(true, attended, base)
        }
        val blocks = ScheduleResolver.resolve(timetable, date)
        if (dayCheckIns.isNullOrEmpty()) {
            for (block in blocks) {
                if (block is ScheduleBlock.Lesson) return DayStats(true, 0, 0)
            }
            return DayStats(false, 0, 0)
        }
        val ids = HashSet<String>(dayCheckIns.size * 2)
        for (checkIn in dayCheckIns) ids.add(checkIn.sessionId)
        var lessonCount = 0
        var attended = 0
        for (block in blocks) {
            if (block is ScheduleBlock.Lesson) {
                lessonCount++
                if (block.session.id in ids) attended++
            }
        }
        val base = if (attended == 0) 0 else attended * XP_PER_CHECK_IN + if (lessonCount > 0 && attended == lessonCount) FULL_DAY_BONUS else 0
        return DayStats(lessonCount > 0, attended, base)
    }

    private fun earliestCheckInDate(byDate: Map<String, List<CheckIn>>, endDate: LocalDate): LocalDate? {
        val lowerBound = endDate.minusYears(MAX_LOOKBACK_YEARS)
        var earliest: LocalDate? = null
        for (key in byDate.keys) {
            val parsed = runCatching { LocalDate.parse(key) }.getOrNull() ?: continue
            if (!parsed.isBefore(lowerBound) && !parsed.isAfter(endDate)) {
                if (earliest == null || parsed.isBefore(earliest)) earliest = parsed
            }
        }
        return earliest
    }

    fun summary(timetable: Timetable, today: LocalDate): Summary {
        val byDate = timetable.checkIns.groupBy { it.date }
        val earliest = earliestCheckInDate(byDate, today)
        var xp = 0
        var running = 0
        var todayMultiplier = 1f
        var xpToday = 0
        var checkedInToday = 0
        var run = 0
        var gap = 0
        var best = 0

        if (earliest != null) {
            val frozen = timetable.frozenDays.toSet()
            var walk: LocalDate = earliest
            while (!walk.isAfter(today)) {
                val walkStr = walk.toString()
                val dayCheckIns = byDate[walkStr]
                if (walkStr in frozen) {
                    if (walk == today) {
                        checkedInToday = resolveDayStats(timetable, walk, dayCheckIns).attended
                    }
                } else {
                    val stats = resolveDayStats(timetable, walk, dayCheckIns)
                    if (walk == today) checkedInToday = stats.attended
                    if (stats.hasLessons) {
                        val multiplier = multiplierFor(running)
                        if (walk == today) todayMultiplier = multiplier
                        if (stats.baseXp > 0) {
                            val earned = kotlin.math.round(stats.baseXp * multiplier).toInt()
                            xp += earned
                            if (walk == today) xpToday = earned
                            running++
                            run++
                            gap = 0
                            if (run > best) best = run
                        } else if (walk != today) {
                            running = 0
                            gap++
                            if (gap >= 2) {
                                run = 0
                                gap = 0
                            }
                        }
                    }
                }
                walk = walk.plusDays(1)
            }
        }

        xp += timetable.bonusXp
        var level = 1
        var remaining = xp
        while (remaining >= levelGoal(level)) {
            remaining -= levelGoal(level)
            level++
        }
        val streak = run
        val paused = streak > 0 && gap == 1
        return Summary(
            xp = xp,
            level = level,
            levelXp = remaining,
            levelGoal = levelGoal(level),
            streak = streak,
            bestStreak = best,
            paused = paused,
            checkedInToday = checkedInToday,
            xpToday = xpToday,
            multiplier = if (earliest == null) 1f else todayMultiplier,
        )
    }

    /** A finished week at a glance: check-ins out of scheduled sessions, XP earned, and the day with the most check-ins. */
    data class WeekRecap(val attended: Int, val scheduled: Int, val xp: Int, val bestDay: LocalDate?)

    fun weekRecap(timetable: Timetable, monday: LocalDate): WeekRecap {
        val days = (0L..6L).map { monday.plusDays(it) }
        val sunday = days.last()
        val dayBeforeMonday = monday.minusDays(1)
        val byDate = timetable.checkIns.groupBy { it.date }
        val weekLessons = HashMap<LocalDate, Set<String>>(14)

        var attendedTotal = 0
        var scheduledTotal = 0
        var bestDay: LocalDate? = null
        var bestDayCount = 0

        for (day in days) {
            val lessonIds = HashSet<String>()
            for (block in ScheduleResolver.resolve(timetable, day)) {
                if (block is ScheduleBlock.Lesson) lessonIds.add(block.session.id)
            }
            weekLessons[day] = lessonIds
            scheduledTotal += lessonIds.size
            val dayCheckIns = byDate[day.toString()]
            if (!dayCheckIns.isNullOrEmpty()) {
                val count = dayCheckIns.count { it.sessionId in lessonIds }
                attendedTotal += count
                if (count > bestDayCount) {
                    bestDayCount = count
                    bestDay = day
                }
            }
        }

        val earliest = earliestCheckInDate(byDate, sunday)
        var weekXp = 0
        if (earliest != null) {
            val frozen = timetable.frozenDays.toSet()
            var xp = 0
            var xpBeforeWeek = 0
            var running = 0
            var walk: LocalDate = earliest
            while (!walk.isAfter(sunday)) {
                val walkStr = walk.toString()
                if (walkStr !in frozen) {
                    val stats = resolveDayStats(timetable, walk, byDate[walkStr], weekLessons[walk])
                    if (stats.hasLessons) {
                        val multiplier = multiplierFor(running)
                        if (stats.baseXp > 0) {
                            xp += kotlin.math.round(stats.baseXp * multiplier).toInt()
                            running++
                        } else if (walk != sunday) {
                            running = 0
                        }
                    }
                }
                if (walk == dayBeforeMonday) xpBeforeWeek = xp
                walk = walk.plusDays(1)
            }
            weekXp = xp - xpBeforeWeek
        }
        return WeekRecap(attendedTotal, scheduledTotal, weekXp, bestDay)
    }
}
