package cc.xdan.tempo.schedule

import cc.xdan.tempo.model.*
import java.time.LocalDate
import java.time.temporal.ChronoUnit

sealed interface ScheduleBlock {
    val time: TimeSpan
    data class Lesson(val session: Session, val subject: Subject) : ScheduleBlock {
        override val time get() = session.time
        val location get() = session.location.ifBlank { subject.location }
    }
    data class Break(val scheduled: ScheduledBreak) : ScheduleBlock { override val time get() = scheduled.time }
    data class Free(override val time: TimeSpan) : ScheduleBlock
}

data class SessionConflict(val first: Session, val second: Session)

object ScheduleResolver {
    fun cycleWeek(timetable: Timetable, date: LocalDate): Int {
        if (timetable.cycle.weeks == 1) return 1
        val anchor = LocalDate.parse(timetable.cycle.anchorDate)
        val monday = anchor.minusDays((anchor.dayOfWeek.value - 1).toLong())
        val weeks = Math.floorDiv(ChronoUnit.DAYS.between(monday, date), 7L)
        return Math.floorMod(weeks, timetable.cycle.weeks.toLong()).toInt() + 1
    }

    private fun isHoliday(holidays: List<Holiday>, date: LocalDate): Boolean {
        if (holidays.isEmpty()) return false
        for (holiday in holidays) {
            if (!date.isBefore(LocalDate.parse(holiday.startDate)) && !date.isAfter(LocalDate.parse(holiday.endDate))) {
                return true
            }
        }
        return false
    }

    fun resolvedTemplate(timetable: Timetable, date: LocalDate): Timetable {
        val exception = if (timetable.exceptions.isEmpty()) null else {
            val dateText = date.toString()
            timetable.exceptions.firstOrNull { it.date == dateText }
        }
        val closed = exception?.closed ?: isHoliday(timetable.holidays, date)
        val week = if (closed || exception != null || timetable.cycle.weeks == 1) 1 else cycleWeek(timetable, date)
        return timetable.copy(schemaVersion = 3,
            sessions = if (closed) emptyList() else exception?.sessions ?: if (timetable.cycle.weeks == 1) timetable.sessions else timetable.sessions.filter { it.cycleWeek == null || it.cycleWeek == week },
            breaks = if (closed) emptyList() else exception?.breaks ?: if (timetable.cycle.weeks == 1) timetable.breaks else timetable.breaks.filter { it.cycleWeek == null || it.cycleWeek == week },
            days = if (closed) emptyList() else timetable.days,
            exceptions = emptyList(), holidays = emptyList())
    }

    fun resolve(timetable: Timetable, date: LocalDate): List<ScheduleBlock> {
        val exception = if (timetable.exceptions.isEmpty()) null else {
            val dateText = date.toString()
            timetable.exceptions.firstOrNull { it.date == dateText }
        }
        val closed = exception?.closed ?: isHoliday(timetable.holidays, date)
        if (closed) return emptyList()
        val week = if (exception != null || timetable.cycle.weeks == 1) 1 else cycleWeek(timetable, date)
        val sessions = when {
            exception != null -> exception.sessions
            timetable.cycle.weeks == 1 -> timetable.sessions
            else -> timetable.sessions.filter { it.cycleWeek == null || it.cycleWeek == week }
        }
        val breaks = when {
            exception != null -> exception.breaks
            timetable.cycle.weeks == 1 -> timetable.breaks
            else -> timetable.breaks.filter { it.cycleWeek == null || it.cycleWeek == week }
        }
        return resolveDay(timetable.subjects, sessions, breaks, timetable.days, timetable.periods, date.dayOfWeek.value)
    }

    /** Frees occupy the configured day only. Sessions outside it remain visible. */
    fun resolve(timetable: Timetable, day: Int): List<ScheduleBlock> {
        require(day in 1..7)
        return resolveDay(timetable.subjects, timetable.sessions, timetable.breaks, timetable.days, timetable.periods, day)
    }

    private fun resolveDay(
        subjects: List<Subject>,
        sessions: List<Session>,
        breaks: List<ScheduledBreak>,
        days: List<DayHours>,
        periods: List<PeriodTemplate>,
        day: Int,
    ): List<ScheduleBlock> {
        val daySessions = sessions.filter { it.day == day }
        val dayBreaks = breaks.filter { day in it.days }
        val hours = days.firstOrNull { it.day == day }?.time
        if (daySessions.isEmpty() && dayBreaks.isEmpty()) {
            return if (hours == null) emptyList() else freeBlocks(hours, periods, emptyList())
        }
        val subjectsById = if (daySessions.isEmpty()) emptyMap() else subjects.associateBy { it.id }
        val lessons = daySessions
            .sortedWith(compareBy<Session> { it.time.start }.thenBy { it.time.end })
            .map { ScheduleBlock.Lesson(it, subjectsById.getValue(it.subjectId)) }
        val breakBlocks = dayBreaks.map { ScheduleBlock.Break(it) }
        val occupied: List<ScheduleBlock> = (lessons + breakBlocks).sortedBy { it.time.start }
        if (hours == null) return occupied
        val frees = freeBlocks(hours, periods, occupied)
        if (frees.isEmpty()) return occupied
        return (occupied + frees).sortedBy { it.time.start }
    }

    private fun freeBlocks(
        hours: TimeSpan,
        periods: List<PeriodTemplate>,
        occupied: List<ScheduleBlock>,
    ): List<ScheduleBlock.Free> {
        val boundaries = periods.flatMap { listOf(it.time.start, it.time.end) }
            .filter { it > hours.start && it < hours.end }.distinct().sorted()
        val frees = mutableListOf<ScheduleBlock.Free>()
        fun addFree(start: Int, end: Int) {
            if (end <= start) return
            val points = listOf(start) + boundaries.filter { it > start && it < end } + end
            points.zipWithNext().forEach { (a, b) -> frees += ScheduleBlock.Free(TimeSpan(a, b)) }
        }
        var cursor = hours.start
        for (lesson in occupied) {
            val start = lesson.time.start.coerceIn(hours.start, hours.end)
            val end = lesson.time.end.coerceIn(hours.start, hours.end)
            addFree(cursor, start)
            cursor = maxOf(cursor, end)
        }
        addFree(cursor, hours.end)
        return frees
    }

    fun conflicts(sessions: List<Session>): List<SessionConflict> = buildList {
        for (i in sessions.indices) for (j in i + 1 until sessions.size) {
            val a = sessions[i]; val b = sessions[j]
            if (a.day == b.day && (a.cycleWeek == null || b.cycleWeek == null || a.cycleWeek == b.cycleWeek) && a.time.start < b.time.end && b.time.start < a.time.end) {
                add(SessionConflict(a, b))
            }
        }
    }

    fun blockConflicts(timetable: Timetable, day: Int): List<Pair<ScheduleBlock, ScheduleBlock>> {
        val blocks = resolve(timetable, day).filterNot { it is ScheduleBlock.Free }
        return buildList {
            for (i in blocks.indices) for (j in i + 1 until blocks.size) {
                val a = blocks[i]; val b = blocks[j]
                if (a.time.start < b.time.end && b.time.start < a.time.end) add(a to b)
            }
        }
    }

    fun current(blocks: List<ScheduleBlock>, minute: Int): ScheduleBlock? =
        blocks.firstOrNull { minute >= it.time.start && minute < it.time.end }

    fun nextLesson(blocks: List<ScheduleBlock>, minute: Int): ScheduleBlock.Lesson? =
        blocks.filterIsInstance<ScheduleBlock.Lesson>().firstOrNull { it.time.start > minute }
}
