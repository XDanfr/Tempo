package cc.xdan.tempo.data

import cc.xdan.tempo.model.Assignment
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.WeekCycle
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate

class IcsCodecTest {

    @Test
    fun exportIncludesRecurringSessionsAndIncompleteAssignments() {
        val table = Timetable(
            name = "Autumn Term",
            onboarded = true,
            subjects = listOf(
                Subject("math", "Maths; Pure", 0xFFB7F397L, location = "Room 101"),
            ),
            sessions = listOf(
                Session("s1", "math", 1, TimeSpan(540, 600), notes = "Bring ruler,\ncalculator"),
            ),
            cycle = WeekCycle(weeks = 2, anchorDate = "2026-01-05"),
            assignments = listOf(
                Assignment("a1", "Worksheet 4", subjectId = "math", dueDate = "2026-01-12", notes = "Q1-Q10", completed = false),
                Assignment("a2", "Old task", dueDate = "2026-01-01", completed = true),
            ),
        )

        val ics = exportTimetableToIcs(table, LocalDate.of(2026, 1, 5))

        assertTrue(ics.contains("BEGIN:VCALENDAR"))
        assertTrue(ics.contains("RRULE:FREQ=WEEKLY;BYDAY=MO;INTERVAL=2"))
        assertTrue(ics.contains("SUMMARY:Maths\\; Pure"))
        assertTrue(ics.contains("LOCATION:Room 101"))
        assertTrue(ics.contains("DESCRIPTION:Bring ruler\\,\\ncalculator"))
        assertTrue(ics.contains("CATEGORIES:ASSIGNMENT"))
        assertTrue(ics.contains("Worksheet 4"))
        assertTrue(!ics.contains("Old task"))
        assertTrue(ics.contains("END:VCALENDAR"))
    }

    @Test
    fun roundTripImportParsesFoldedLinesEscapedCharsAndByDay() {
        val ics = """
            BEGIN:VCALENDAR
            VERSION:2.0
            PRODID:-//Test//Test//EN
            BEGIN:VEVENT
            UID:evt-1
            DTSTART:20260105T090000
            DTEND:20260105T103000
            RRULE:FREQ=WEEKLY;BYDAY=MO,WE
            SUMMARY:Computer Sci
             ence\, Intro
            LOCATION:Lab\; B
            DESCRIPTION:First line\nSecond line
            END:VEVENT
            BEGIN:VEVENT
            UID:evt-2
            DTSTART;VALUE=DATE:20260115
            DTEND;VALUE=DATE:20260116
            CATEGORIES:ASSIGNMENT
            SUMMARY:Problem Set 1
            END:VEVENT
            END:VCALENDAR
        """.trimIndent()

        val imported = importIcsToTimetable(ics, "My ICS")
        assertEquals("My ICS", imported.name)
        assertEquals(1, imported.subjects.size)
        assertEquals("Computer Science, Intro", imported.subjects.first().name)
        assertEquals(2, imported.sessions.size)
        assertEquals(listOf(1, 3), imported.sessions.map { it.day }.sorted())
        assertEquals("Lab; B", imported.sessions.first().location)
        assertEquals("First line\nSecond line", imported.sessions.first().notes)
        assertEquals(TimeSpan(540, 630), imported.sessions.first().time)
        assertEquals(1, imported.assignments.size)
        assertEquals("Problem Set 1", imported.assignments.first().title)
        assertEquals("2026-01-15", imported.assignments.first().dueDate)
    }

    @Test
    fun exportAndImportHandlesUtcAndMultiSessionRoundTrip() {
        val original = Timetable(
            name = "Spring",
            onboarded = true,
            subjects = listOf(
                Subject("phy", "Physics", 0xFFA2DFFFL),
                Subject("art", "Art History", 0xFFFFB6C6L),
            ),
            sessions = listOf(
                Session("p1", "phy", 2, TimeSpan(600, 660), location = "Hall 2"),
                Session("a1", "art", 4, TimeSpan(780, 840), location = "Studio"),
            ),
            assignments = listOf(
                Assignment("hw1", "Essay draft", dueDate = "2026-02-10", dueMinute = 1020),
            ),
        )
        val ics = exportTimetableToIcs(original, LocalDate.of(2026, 2, 2))
        val parsed = importIcsToTimetable(ics, "Spring Copy")
        assertEquals(2, parsed.subjects.size)
        assertEquals(2, parsed.sessions.size)
        assertEquals(1, parsed.assignments.size)
        assertEquals(1020, parsed.assignments.first().dueMinute)
    }
}
