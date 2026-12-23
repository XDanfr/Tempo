package cc.xdan.tempo.schedule

import cc.xdan.tempo.model.*
import java.time.LocalDate
import org.junit.Assert.*
import org.junit.Test

class ScheduleImagePlanTest {
    private val date = LocalDate.parse("2026-10-12")
    private val table = Timetable(name = "Private title", subjects = listOf(Subject("s", "Private subject", location = "Private room")),
        sessions = listOf(Session("a", "s", 1, TimeSpan(540, 600), notes = "Private notes")))
    @Test fun privacyRemovesContentBeforeRenderingIncludingInheritedLocations() {
        val plan = scheduleImagePlan(table, date, false, 1080, ImagePrivacy(false, false))
        assertEquals("Timetable", plan.title)
        val lesson = plan.days.single().rows.first { it.title == "Session" }
        assertEquals("", lesson.location); assertEquals("", lesson.notes)
        assertFalse(plan.toString().contains("Private"))
        val visible = scheduleImagePlan(table, date, false, 1080, ImagePrivacy(locations = true, notes = true)).days.single().rows.first()
        assertEquals("Private room", visible.location); assertEquals("Private notes", visible.notes)
    }
    @Test fun weekUsesMondayAndResolvedDatedOverrides() {
        val changed = table.copy(exceptions = listOf(DatedException(date.toString(), closed = true)))
        val plan = scheduleImagePlan(changed, date.plusDays(3), true, 720, ImagePrivacy())
        assertEquals(date, plan.days.first().date)
        assertEquals(date.plusDays(6), plan.days.last().date)
        assertTrue(plan.days.first().rows.isEmpty())
    }
    @Test(expected = IllegalArgumentException::class) fun rejectsUnboundedImageWidth() {
        scheduleImagePlan(table, date, true, 100000, ImagePrivacy())
    }
    @Test fun adjacentAutomaticFreePeriodsBecomeOneReadableExportRow() {
        val plan = scheduleImagePlan(table, date, false, 720, ImagePrivacy())
        val frees = plan.days.single().rows.filter { it.title == "Free" }
        assertEquals(listOf(TimeSpan(600, 990)), frees.map { it.time })
        assertEquals(2, plan.days.single().rows.size)
    }
    @Test fun lessonAndBreakIconsAndPastelBreakAccentsArePopulated() {
        val withBreaks = Timetable(
            name = "My Week",
            subjects = listOf(Subject("m", "Maths", colour = 0xFFB7F397, icon = SubjectIcon.MATHS)),
            sessions = listOf(Session("s1", "m", 1, TimeSpan(540, 600))),
            breaks = listOf(
                ScheduledBreak("b1", "Morning break", listOf(1), TimeSpan(600, 620), BreakKind.BREAK),
                ScheduledBreak("b2", "Lunch", listOf(1), TimeSpan(720, 765), BreakKind.LUNCH),
                ScheduledBreak("b3", "Walk", listOf(1), TimeSpan(765, 780), BreakKind.CHANGEOVER),
                ScheduledBreak("b4", "Quiet", listOf(1), TimeSpan(780, 795), BreakKind.CUSTOM),
            ),
        )
        val plan = scheduleImagePlan(withBreaks, date, false, 1080, ImagePrivacy(), ExportAspectPreset.POST_4_5)
        assertEquals(1080, plan.width)
        assertEquals(ExportAspectPreset.POST_4_5, plan.aspectPreset)
        assertTrue(plan.showFooter)
        val rows = plan.days.single().rows
        val maths = rows.first { it.title == "Maths" }
        assertEquals(SubjectIcon.MATHS, maths.icon)
        val brk = rows.first { it.title == "Morning break" }
        assertEquals(breakAccentArgb(BreakKind.BREAK), brk.colour)
        assertEquals(SubjectIcon.BREAK, brk.icon)
        val lunch = rows.first { it.title == "Lunch" }
        assertEquals(breakAccentArgb(BreakKind.LUNCH), lunch.colour)
        assertEquals(SubjectIcon.LUNCH, lunch.icon)
        val change = rows.first { it.title == "Walk" }
        assertEquals(breakAccentArgb(BreakKind.CHANGEOVER), change.colour)
        assertEquals(SubjectIcon.CHANGEOVER, change.icon)
        val custom = rows.first { it.title == "Quiet" }
        assertEquals(breakAccentArgb(BreakKind.CUSTOM), custom.colour)
        assertEquals(SubjectIcon.TIME, custom.icon)
    }
}
