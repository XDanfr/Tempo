package cc.xdan.tempo.schedule

import cc.xdan.tempo.model.*
import java.time.LocalDateTime
import java.time.LocalDate

data class UpcomingLesson(val lesson: ScheduleBlock.Lesson, val starts: LocalDateTime)
data class ScheduleOverview(val current: ScheduleBlock?, val next: UpcomingLesson?, val boundary: LocalDateTime?)

fun overview(timetable: Timetable, now: LocalDateTime): ScheduleOverview {
    val minute = now.hour * 60 + now.minute
    val todayDate = now.toLocalDate()
    val today = ScheduleResolver.resolve(timetable, todayDate)
    val current = ScheduleResolver.current(today, minute)
    val next = if (timetable.sessions.isEmpty() && timetable.exceptions.none { it.sessions.isNotEmpty() }) {
        null
    } else {
        (0..366).firstNotNullOfOrNull { offset ->
            val date = todayDate.plusDays(offset.toLong())
            val blocks = if (offset == 0) today else ScheduleResolver.resolve(timetable, date)
            blocks.filterIsInstance<ScheduleBlock.Lesson>()
                .firstOrNull { offset > 0 || it.time.start > minute }
                ?.let { UpcomingLesson(it, date.atStartOfDay().plusMinutes(it.time.start.toLong())) }
        }
    }
    val boundaryMinute = today.flatMap { listOf(it.time.start, it.time.end) }.filter { it > minute }.minOrNull()
    val boundary = boundaryMinute?.let { todayDate.atStartOfDay().plusMinutes(it.toLong()) }
        ?: todayDate.plusDays(1).atStartOfDay()
    return ScheduleOverview(current, next, boundary)
}

data class ComparisonSlice(val time: TimeSpan, val blocks: List<List<ScheduleBlock>>) {
    val sharedFree: Boolean get() = blocks.all { it.isNotEmpty() && it.all { block -> block is ScheduleBlock.Free } }
    val occupiedCount: Int get() = blocks.count { row -> row.any { it !is ScheduleBlock.Free } }
}

/** Split on every boundary so overlaps and shared gaps describe the same interval. */
fun compareTimetables(timetables: List<Timetable>, day: Int): List<ComparisonSlice> {
    require(timetables.size >= 2)
    val schedules = timetables.map { ScheduleResolver.resolve(it, day) }
    val points = schedules.flatten().flatMap { listOf(it.time.start, it.time.end) }.distinct().sorted()
    return points.zipWithNext().map { (a, b) ->
        ComparisonSlice(TimeSpan(a, b), schedules.map { blocks -> blocks.filter { it.time.start < b && it.time.end > a } })
    }.filter { it.blocks.any { row -> row.isNotEmpty() } }
}

fun compareTimetables(timetables: List<Timetable>, date: LocalDate): List<ComparisonSlice> =
    compareTimetables(timetables.map { ScheduleResolver.resolvedTemplate(it, date) }, date.dayOfWeek.value)

enum class WeekStatus { CURRENT, UPCOMING, DONE, EMPTY }
data class WeekOverview(val status: WeekStatus, val block: ScheduleBlock?, val next: UpcomingLesson?, val boundary: LocalDateTime?)

/** Widgets stop at Sunday; next week's lessons reappear when Monday begins. */
fun weekOverview(timetable: Timetable, now: LocalDateTime): WeekOverview {
    val result = overview(timetable, now)
    val end = now.toLocalDate().plusDays((7 - now.dayOfWeek.value).toLong())
    val next = result.next?.takeIf { !it.starts.toLocalDate().isAfter(end) }
    val current = result.current
    val status = when {
        current is ScheduleBlock.Lesson -> WeekStatus.CURRENT
        next != null && current is ScheduleBlock.Break -> WeekStatus.CURRENT
        next != null -> WeekStatus.UPCOMING
        timetable.sessions.isNotEmpty() || timetable.exceptions.any { it.sessions.isNotEmpty() } -> WeekStatus.DONE
        else -> WeekStatus.EMPTY
    }
    return WeekOverview(status, if (status == WeekStatus.CURRENT) current else next?.lesson, next, result.boundary)
}

data class LaneBlock(val block: ScheduleBlock, val lane: Int, val laneCount: Int)
fun scheduleLanes(blocks: List<ScheduleBlock>): List<LaneBlock> {
    val ends = mutableListOf<Int>()
    val assigned = blocks.filterNot { it is ScheduleBlock.Free }.sortedBy { it.time.start }.map { block ->
        val available = ends.indexOfFirst { it <= block.time.start }
        val lane = if (available >= 0) available else ends.size.also { ends.add(0) }
        ends[lane] = block.time.end
        block to lane
    }
    return assigned.map { LaneBlock(it.first, it.second, ends.size.coerceAtLeast(1)) }
}

/** Greedy lanes for overlapping blocks: returns each block with its lane and the lane count of its cluster. */
fun clusteredScheduleLanes(blocks: List<ScheduleBlock>): List<LaneBlock> {
    val sorted = blocks.filterNot { it is ScheduleBlock.Free }.sortedBy { it.time.start }
    if (sorted.isEmpty()) return emptyList()
    val result = ArrayList<LaneBlock>(sorted.size)
    val cluster = mutableListOf<Pair<ScheduleBlock, Int>>()
    var clusterEnd = -1
    fun flush() {
        if (cluster.isEmpty()) return
        val count = (cluster.maxOfOrNull { it.second } ?: 0) + 1
        for ((block, lane) in cluster) result += LaneBlock(block, lane, count)
        cluster.clear()
    }
    val laneEnds = mutableListOf<Int>()
    for (block in sorted) {
        if (block.time.start >= clusterEnd) {
            flush()
            laneEnds.clear()
        }
        val available = laneEnds.indexOfFirst { it <= block.time.start }
        val lane = if (available == -1) {
            laneEnds += 0
            laneEnds.lastIndex
        } else {
            available
        }
        laneEnds[lane] = block.time.end
        cluster += block to lane
        clusterEnd = maxOf(clusterEnd, block.time.end)
    }
    flush()
    return result
}

/** An interval where you and [people] are all free. */
data class SharedFree(val time: TimeSpan, val people: List<String>)

/**
 * Free intervals you share with each person on [date], merged where adjacent. Only calculated
 * frees inside everyone's day hours count, never time outside them.
 */
fun sharedFrees(me: Timetable, people: List<Pair<String, Timetable>>, date: LocalDate): List<SharedFree> {
    val perPerson = people.flatMap { (name, timetable) ->
        val slices = compareTimetables(listOf(me, timetable), date).filter { it.sharedFree }.map { it.time }
        mergeSpans(slices).map { name to it }
    }
    // Group identical intervals so "Alex and Sam" read together.
    return perPerson.groupBy({ it.second }, { it.first }).map { (time, names) -> SharedFree(time, names.distinct()) }.sortedBy { it.time.start }
}

/**
 * People in the same lesson as you on [date]: same subject name and same room at overlapping times.
 * Lessons without a room never match, since the same subject alone doesn't mean the same class.
 */
fun sharedLessons(me: Timetable, people: List<Pair<String, Timetable>>, date: LocalDate): Map<String, List<String>> {
    fun key(lesson: ScheduleBlock.Lesson) = lesson.subject.name.trim().lowercase() to lesson.location.trim().lowercase()
    val mine = ScheduleResolver.resolve(me, date).filterIsInstance<ScheduleBlock.Lesson>().filter { it.location.isNotBlank() }
    if (mine.isEmpty()) return emptyMap()
    val theirs = people.flatMap { (name, timetable) ->
        ScheduleResolver.resolve(timetable, date).filterIsInstance<ScheduleBlock.Lesson>().filter { it.location.isNotBlank() }.map { name to it }
    }
    return mine.associate { lesson ->
        lesson.session.id to theirs.filter { (_, other) -> key(other) == key(lesson) && other.time.start < lesson.time.end && lesson.time.start < other.time.end }
            .map { it.first }.distinct()
    }.filterValues { it.isNotEmpty() }
}

/** Intervals where everyone (you plus all [people]) is free. */
fun everyoneFree(me: Timetable, people: List<Timetable>, date: LocalDate): List<TimeSpan> =
    if (people.isEmpty()) emptyList() else mergeSpans(compareTimetables(listOf(me) + people, date).filter { it.sharedFree }.map { it.time })

/** An interval where you and at least one member of a group are free. */
data class GroupFree(val time: TimeSpan, val freePeople: List<String>, val totalMembers: Int) {
    val everyoneFree: Boolean get() = totalMembers > 0 && freePeople.size == totalMembers
}

/**
 * Intervals on [date] where you and one or more group [members] are free, merged where the same
 * set of free members continues across adjacent slices.
 */
fun groupFrees(me: Timetable, members: List<Pair<String, Timetable>>, date: LocalDate): List<GroupFree> {
    if (members.isEmpty()) return emptyList()
    val raw = compareTimetables(listOf(me) + members.map { it.second }, date).mapNotNull { slice ->
        val myBlocks = slice.blocks[0]
        if (myBlocks.isEmpty() || myBlocks.any { it !is ScheduleBlock.Free }) return@mapNotNull null
        val free = members.indices
            .filter { i -> val b = slice.blocks[i + 1]; b.isNotEmpty() && b.all { it is ScheduleBlock.Free } }
            .map { members[it].first }
            .distinct()
        if (free.isEmpty()) null else GroupFree(slice.time, free, members.size)
    }
    return raw.fold(mutableListOf()) { acc, next ->
        val last = acc.lastOrNull()
        if (last != null && last.time.end == next.time.start && last.freePeople == next.freePeople) {
            acc[acc.lastIndex] = last.copy(time = TimeSpan(last.time.start, next.time.end))
        } else {
            acc += next
        }
        acc
    }
}

private fun mergeSpans(spans: List<TimeSpan>): List<TimeSpan> = spans.sortedBy { it.start }.fold(mutableListOf()) { acc, span ->
    val last = acc.lastOrNull()
    if (last != null && last.end >= span.start) acc[acc.lastIndex] = TimeSpan(last.start, maxOf(last.end, span.end)) else acc += span
    acc
}

/**
 * Names a span by its periods when it lines up exactly with one ("Period 2") or a run of them
 * ("Periods 2–3", or "Registration – Period 1" for custom names). Returns null otherwise.
 */
fun periodLabel(periods: List<PeriodTemplate>, span: TimeSpan): String? {
    val sorted = periods.sortedBy { it.time.start }
    val first = sorted.indexOfFirst { it.time.start == span.start }
    val last = sorted.indexOfLast { it.time.end == span.end }
    if (first == -1 || last == -1 || last < first) return null
    if (first == last) return sorted[first].name
    val numbered = Regex("^Period (\\d+)$")
    val a = numbered.find(sorted[first].name)?.groupValues?.get(1)
    val b = numbered.find(sorted[last].name)?.groupValues?.get(1)
    return if (a != null && b != null) "Periods $a–$b" else "${sorted[first].name} – ${sorted[last].name}"
}
