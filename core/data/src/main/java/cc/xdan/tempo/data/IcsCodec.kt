package cc.xdan.tempo.data

import cc.xdan.tempo.model.Assignment
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import java.time.DayOfWeek
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneOffset
import java.time.format.DateTimeFormatter
import java.util.UUID

/**
 * Pure Kotlin RFC 5545 `.ics` (iCalendar) exporter and importer for Tempo timetables & assignments.
 */
object IcsCodec {
    private val DATE_FMT = DateTimeFormatter.ofPattern("yyyyMMdd")
    private val DATE_TIME_FMT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss")
    private val DATE_TIME_UTC_FMT = DateTimeFormatter.ofPattern("yyyyMMdd'T'HHmmss'Z'").withZone(ZoneOffset.UTC)

    private val importedSubjectColours = listOf(
        0xFFB7F397L, 0xFFD3BCFFL, 0xFFA2DFFFL, 0xFFFFD59BL,
        0xFFFFB6C6L, 0xFFACE0D3L, 0xFFE57373L, 0xFFFFB870L,
        0xFFF1E48AL, 0xFF77D5CAL, 0xFF91B8F8L, 0xFFF0A5DFL,
    )

    private fun dayToByDay(day: Int): String = when (day) {
        1 -> "MO"
        2 -> "TU"
        3 -> "WE"
        4 -> "TH"
        5 -> "FR"
        6 -> "SA"
        7 -> "SU"
        else -> "MO"
    }

    private fun byDayToInt(token: String): Int? = when (token.trim().uppercase().takeLast(2)) {
        "MO" -> 1
        "TU" -> 2
        "WE" -> 3
        "TH" -> 4
        "FR" -> 5
        "SA" -> 6
        "SU" -> 7
        else -> null
    }

    private fun escapeText(value: String): String = value
        .replace("\\", "\\\\")
        .replace("\r\n", "\\n")
        .replace("\n", "\\n")
        .replace("\r", "\\n")
        .replace(";", "\\;")
        .replace(",", "\\,")

    private fun unescapeText(value: String): String {
        val out = StringBuilder(value.length)
        var i = 0
        while (i < value.length) {
            val ch = value[i]
            if (ch == '\\' && i + 1 < value.length) {
                when (value[i + 1]) {
                    'n', 'N' -> out.append('\n')
                    '\\' -> out.append('\\')
                    ';' -> out.append(';')
                    ',' -> out.append(',')
                    else -> out.append(value[i + 1])
                }
                i += 2
            } else {
                out.append(ch)
                i++
            }
        }
        return out.toString()
    }

    private fun foldLine(line: String): String {
        if (line.length <= 75) return line
        val sb = StringBuilder()
        var idx = 0
        var first = true
        while (idx < line.length) {
            val chunk = if (first) 75 else 74
            val end = minOf(idx + chunk, line.length)
            if (!first) sb.append("\r\n ")
            sb.append(line, idx, end)
            idx = end
            first = false
        }
        return sb.toString()
    }

    private fun unfoldLines(raw: String): List<String> {
        val normalized = raw.replace("\r\n", "\n").replace('\r', '\n')
        val result = mutableListOf<String>()
        for (line in normalized.split('\n')) {
            if ((line.startsWith(' ') || line.startsWith('\t')) && result.isNotEmpty()) {
                result[result.lastIndex] = result.last() + line.substring(1)
            } else if (line.isNotEmpty()) {
                result += line
            }
        }
        return result
    }

    private fun firstDateForSession(referenceDate: LocalDate, session: Session, cycleWeeks: Int, anchorDate: LocalDate): LocalDate {
        val baseWeekStart = if (cycleWeeks > 1) {
            anchorDate.minusDays((anchorDate.dayOfWeek.value - 1).toLong())
        } else {
            referenceDate.minusDays((referenceDate.dayOfWeek.value - 1).toLong())
        }
        val weekOffset = if (cycleWeeks > 1 && session.cycleWeek != null) (session.cycleWeek!! - 1).toLong() * 7L else 0L
        return baseWeekStart.plusDays(weekOffset + (session.day - 1).toLong())
    }

    /**
     * Exports a [Timetable] (recurring sessions + incomplete assignments) to an RFC 5545 `.ics` string.
     */
    fun exportTimetableToIcs(
        timetable: Timetable,
        referenceDate: LocalDate = TempoClock.localDate(),
    ): String {
        val lines = mutableListOf<String>()
        val dtStamp = DATE_TIME_UTC_FMT.format(Instant.EPOCH.plusSeconds(referenceDate.toEpochDay() * 86400L))
        val subjectsById = timetable.subjects.associateBy { it.id }
        val anchorDate = runCatching { LocalDate.parse(timetable.cycle.anchorDate) }.getOrDefault(referenceDate)

        lines += "BEGIN:VCALENDAR"
        lines += "VERSION:2.0"
        lines += "PRODID:-//Tempo//Timetable//EN"
        lines += "CALSCALE:GREGORIAN"
        lines += "X-WR-CALNAME:${escapeText(timetable.name)}"

        for (session in timetable.sessions) {
            val subject = subjectsById[session.subjectId] ?: continue
            val startDate = firstDateForSession(referenceDate, session, timetable.cycle.weeks, anchorDate)
            val startDateTime = startDate.atTime(session.time.start / 60, session.time.start % 60)
            val endDateTime = if (session.time.end == 1440) {
                startDate.plusDays(1).atStartOfDay()
            } else {
                startDate.atTime(session.time.end / 60, session.time.end % 60)
            }
            val location = session.location.ifBlank { subject.location }
            val rrule = buildString {
                append("FREQ=WEEKLY;BYDAY=").append(dayToByDay(session.day))
                if (timetable.cycle.weeks > 1) {
                    append(";INTERVAL=").append(timetable.cycle.weeks)
                }
            }

            lines += "BEGIN:VEVENT"
            lines += "UID:tempo-session-${escapeText(session.id)}@tempo.local"
            lines += "DTSTAMP:$dtStamp"
            lines += "DTSTART:${DATE_TIME_FMT.format(startDateTime)}"
            lines += "DTEND:${DATE_TIME_FMT.format(endDateTime)}"
            lines += "RRULE:$rrule"
            lines += "SUMMARY:${escapeText(subject.name)}"
            if (location.isNotBlank()) lines += "LOCATION:${escapeText(location)}"
            if (session.notes.isNotBlank()) lines += "DESCRIPTION:${escapeText(session.notes)}"
            lines += "END:VEVENT"
        }

        for (assignment in timetable.assignments.filterNot { it.completed }) {
            val due = runCatching { LocalDate.parse(assignment.dueDate) }.getOrNull() ?: continue
            val subjectName = assignment.subjectId?.let { subjectsById[it]?.name }
            val summary = if (!subjectName.isNullOrBlank()) "$subjectName: ${assignment.title}" else assignment.title

            lines += "BEGIN:VEVENT"
            lines += "UID:tempo-assignment-${escapeText(assignment.id)}@tempo.local"
            lines += "DTSTAMP:$dtStamp"
            val dueMin = assignment.dueMinute
            if (dueMin != null) {
                val startDt = due.atTime(dueMin / 60, dueMin % 60)
                val endDt = startDt.plusMinutes(30)
                lines += "DTSTART:${DATE_TIME_FMT.format(startDt)}"
                lines += "DTEND:${DATE_TIME_FMT.format(endDt)}"
            } else {
                lines += "DTSTART;VALUE=DATE:${DATE_FMT.format(due)}"
                lines += "DTEND;VALUE=DATE:${DATE_FMT.format(due.plusDays(1))}"
            }
            lines += "CATEGORIES:ASSIGNMENT"
            lines += "SUMMARY:${escapeText(summary)}"
            if (assignment.notes.isNotBlank()) lines += "DESCRIPTION:${escapeText(assignment.notes)}"
            lines += "END:VEVENT"
        }

        lines += "END:VCALENDAR"
        return lines.joinToString("\r\n", postfix = "\r\n") { foldLine(it) }
    }

    private data class ParsedDateValue(val date: LocalDate, val minute: Int?, val isDateOnly: Boolean)

    private fun parseDateValue(params: String, rawValue: String): ParsedDateValue? {
        val value = rawValue.trim()
        val isDateOnly = params.contains("VALUE=DATE", ignoreCase = true) || Regex("^\\d{8}$").matches(value)
        if (isDateOnly) {
            return runCatching {
                ParsedDateValue(LocalDate.parse(value.take(8), DATE_FMT), null, true)
            }.getOrNull()
        }
        return runCatching {
            val clean = value.uppercase()
            val dt = if (clean.endsWith("Z")) {
                LocalDateTime.parse(clean.removeSuffix("Z"), DATE_TIME_FMT)
                    .atZone(ZoneOffset.UTC)
                    .withZoneSameInstant(ZoneOffset.systemDefault())
                    .toLocalDateTime()
            } else {
                LocalDateTime.parse(clean.take(15), DATE_TIME_FMT)
            }
            ParsedDateValue(dt.toLocalDate(), dt.hour * 60 + dt.minute, false)
        }.getOrNull()
    }

    private fun parseProperty(line: String): Triple<String, String, String>? {
        val colon = line.indexOf(':')
        if (colon <= 0) return null
        val left = line.substring(0, colon)
        val value = line.substring(colon + 1)
        val semi = left.indexOf(';')
        val name = (if (semi >= 0) left.substring(0, semi) else left).trim().uppercase()
        val params = if (semi >= 0) left.substring(semi + 1) else ""
        return Triple(name, params, value)
    }

    /**
     * Parses RFC 5545 `VEVENT` blocks into a Tempo [Timetable] with auto-coloured subjects,
     * recurring sessions, and optional all-day/categorized assignments.
     */
    fun importIcsToTimetable(icsText: String, timetableName: String): Timetable {
        val lines = unfoldLines(icsText)
        val subjects = linkedMapOf<String, Subject>()
        val sessions = mutableListOf<Session>()
        val assignments = mutableListOf<Assignment>()

        var inEvent = false
        var summary = ""
        var location = ""
        var description = ""
        var rrule = ""
        var categories = ""
        var dtStart: ParsedDateValue? = null
        var dtEnd: ParsedDateValue? = null

        fun flushEvent() {
            val start = dtStart ?: return
            val title = summary.trim().ifBlank { "Imported event" }
            val isAssignment = categories.contains("ASSIGNMENT", ignoreCase = true) || (start.isDateOnly && rrule.isBlank())
            if (isAssignment) {
                assignments += Assignment(
                    id = UUID.randomUUID().toString(),
                    title = title,
                    dueDate = start.date.toString(),
                    dueMinute = if (start.isDateOnly) null else start.minute,
                    notes = description.trim(),
                    completed = false,
                )
                return
            }

            val startMin = (start.minute ?: 540).coerceIn(0, 1438)
            val rawEndMin = when {
                dtEnd == null -> (startMin + 60).coerceAtMost(1440)
                dtEnd!!.date.isAfter(start.date) && (dtEnd!!.minute ?: 0) == 0 -> 1440
                dtEnd!!.date.isAfter(start.date) -> (startMin + 60).coerceAtMost(1440)
                else -> dtEnd!!.minute ?: (startMin + 60)
            }
            val endMin = rawEndMin.coerceIn(startMin + 1, 1440)
            val span = TimeSpan(startMin, endMin)

            val byDayValues = rrule.split(';')
                .firstOrNull { it.startsWith("BYDAY=", ignoreCase = true) }
                ?.substringAfter('=')
                ?.split(',')
                ?.mapNotNull(::byDayToInt)
                ?.distinct()
                .orEmpty()
            val days = if (byDayValues.isNotEmpty()) byDayValues else listOf(start.date.dayOfWeek.value)

            val subjectKey = title.lowercase()
            val subject = subjects.getOrPut(subjectKey) {
                val colour = importedSubjectColours[subjects.size % importedSubjectColours.size]
                Subject(
                    id = "ics-sub-${subjects.size + 1}",
                    name = title,
                    colour = colour,
                    location = location.trim(),
                )
            }

            for (day in days) {
                sessions += Session(
                    id = UUID.randomUUID().toString(),
                    subjectId = subject.id,
                    day = day,
                    time = span,
                    location = location.trim(),
                    notes = description.trim(),
                )
            }
        }

        for (line in lines) {
            val upper = line.trim().uppercase()
            if (upper == "BEGIN:VEVENT") {
                inEvent = true
                summary = ""
                location = ""
                description = ""
                rrule = ""
                categories = ""
                dtStart = null
                dtEnd = null
                continue
            }
            if (upper == "END:VEVENT") {
                if (inEvent) flushEvent()
                inEvent = false
                continue
            }
            if (!inEvent) continue
            val (name, params, value) = parseProperty(line) ?: continue
            when (name) {
                "SUMMARY" -> summary = unescapeText(value)
                "LOCATION" -> location = unescapeText(value)
                "DESCRIPTION" -> description = unescapeText(value)
                "RRULE" -> rrule = value
                "CATEGORIES" -> categories = value
                "DTSTART" -> dtStart = parseDateValue(params, value)
                "DTEND" -> dtEnd = parseDateValue(params, value)
            }
        }

        val activeDays = sessions.map { it.day }.distinct().sorted().ifEmpty { (1..5).toList() }
        val dayHours = activeDays.map { day ->
            val daySessions = sessions.filter { it.day == day }
            val start = (daySessions.minOfOrNull { it.time.start } ?: 540).coerceAtMost(540)
            val end = (daySessions.maxOfOrNull { it.time.end } ?: 990).coerceAtLeast(start + 60).coerceAtMost(1440)
            DayHours(day, TimeSpan(start, end))
        }

        return Timetable(
            name = timetableName.trim().ifBlank { "Imported calendar" },
            onboarded = true,
            subjects = subjects.values.toList(),
            sessions = sessions,
            days = dayHours,
            assignments = assignments,
        )
    }
}

fun exportTimetableToIcs(timetable: Timetable, referenceDate: LocalDate = TempoClock.localDate()): String =
    IcsCodec.exportTimetableToIcs(timetable, referenceDate)

fun importIcsToTimetable(icsText: String, timetableName: String): Timetable =
    IcsCodec.importIcsToTimetable(icsText, timetableName)
