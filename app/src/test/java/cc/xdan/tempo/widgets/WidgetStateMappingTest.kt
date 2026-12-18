package cc.xdan.tempo.widgets

import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.CheckIn
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.PeriodTemplate
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.ZoneId
import java.time.ZonedDateTime

class WidgetStateMappingTest {
    private val zone = ZoneId.of("Europe/London")
    private fun at(day: Int, hour: Int, minute: Int = 0) =
        ZonedDateTime.of(2026, 10, day, hour, minute, 0, 0, zone) // 2026-10-12 is Monday

    private val maths = Subject("maths", "Mathematics", colour = 0xFFB7F397, icon = SubjectIcon.MATHS, location = "Room 101")
    private val physics = Subject("physics", "Physics", colour = 0xFFA2DFFF, icon = SubjectIcon.PHYSICS, location = "Lab 2")
    private val chemistry = Subject("chem", "Chemistry", colour = 0xFFD3BCFF, icon = SubjectIcon.SCIENCE, location = "Lab 4")
    private val art = Subject("art", "Art & Design", colour = 0xFFFFB6C6, icon = SubjectIcon.ART, location = "Studio")

    private val richTable = Timetable(
        onboarded = true,
        subjects = listOf(maths, physics, chemistry, art),
        sessions = listOf(
            Session("s1", "maths", 1, TimeSpan(540, 600)),   // 09:00-10:00
            Session("s2", "physics", 1, TimeSpan(615, 675)), // 10:15-11:15
            Session("s3", "chem", 1, TimeSpan(720, 780)),    // 12:00-13:00
            Session("s4", "art", 1, TimeSpan(800, 860)),     // 13:20-14:20
            Session("s5", "maths", 2, TimeSpan(540, 600)),   // Tue 09:00-10:00
        ),
        breaks = listOf(
            ScheduledBreak("b1", "Morning Break", listOf(1), TimeSpan(600, 615), BreakKind.BREAK),
            ScheduledBreak("b2", "Lunch", listOf(1), TimeSpan(675, 720), BreakKind.LUNCH),
        ),
        days = listOf(DayHours(1, TimeSpan(540, 900)), DayHours(2, TimeSpan(540, 900))),
    )

    private val compactSize = WidgetSizeSpec(280f, 84f, 1f)
    private val squareSize = WidgetSizeSpec(200f, 210f, 1f)
    private val wideSize = WidgetSizeSpec(360f, 184f, 1f)
    private val expandedSize = WidgetSizeSpec(360f, 340f, 1f)
    private val allSizes = listOf(compactSize, squareSize, wideSize, expandedSize)

    @Test
    fun activeLessonMapsAllFourSizesWithCountdownAgendaAndCheckIn() {
        val snap = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(),
            now = at(12, 9, 30), // halfway through s1 Maths
            appWidgetId = 42,
            timetableId = "local",
            streaksEnabled = true,
        )

        assertEquals(WidgetPhase.CURRENT_LESSON, snap.phase)
        assertEquals("Now", snap.statusLabel)
        assertEquals("Mathematics", snap.title)
        assertEquals("09:00–10:00", snap.timeRange)
        assertEquals("Room 101", snap.location)
        assertNotNull(snap.countdown)
        assertEquals("30m", snap.countdown!!.formatted)
        assertEquals("Time left", snap.countdown!!.unitLabel)
        assertEquals("30m left", snap.countdown!!.inlineText)
        assertEquals(CountdownVisualStyle.SOLID_ACTIVE, snap.countdown!!.visualStyle)
        assertTrue(snap.countdown!!.accessibilityDescription.contains("Mathematics"))
        assertEquals("50% complete", snap.progressAccessibilityLabel)
        assertEquals(0.5f, snap.countdown!!.progress!!, 0.01f)
        assertNotNull(snap.checkIn)
        assertFalse(snap.checkIn!!.checkedIn)
        assertEquals("s1", snap.checkIn!!.action.sessionId)
        assertEquals(6, snap.agenda.size) // b1, s2, b2, s3, 20m free, s4

        val compact = mapToRenderModel(snap, compactSize) as WidgetRenderModel.Compact
        assertTrue(compact.splitMode)
        assertTrue(compact.showStatus)

        val square = mapToRenderModel(snap, squareSize) as WidgetRenderModel.Square
        assertTrue(square.cookieSizeDp >= 48)
        assertTrue(square.showHeaderIcon)

        val wide = mapToRenderModel(snap, wideSize) as WidgetRenderModel.Wide
        assertTrue(wide.showCheckIn)
        assertTrue(wide.footer is WideFooter.NextEvent)
        assertEquals("Morning Break", (wide.footer as WideFooter.NextEvent).item.title)

        val expanded = mapToRenderModel(snap, expandedSize) as WidgetRenderModel.Expanded
        assertFalse(expanded.stackedHero)
        assertTrue(expanded.showCheckIn)
        assertEquals("Later today · Finishes 14:20", expanded.sectionHeader)
        assertEquals(3, expanded.visibleAgenda.size)
        assertEquals(3, expanded.overflowCount)
        assertNull(expanded.emptyAgendaMessage)
    }

    @Test
    fun checkedInSessionFlipsToggleTarget() {
        val checkedTable = richTable.copy(checkIns = listOf(CheckIn("2026-10-12", "s1")))
        val snap = buildWidgetSnapshot(
            timetable = checkedTable,
            config = WidgetConfig(),
            now = at(12, 9, 15),
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        )
        assertTrue(snap.checkIn!!.checkedIn)
        assertFalse(snap.checkIn!!.action.targetCheckedIn)
        assertNotNull(snap.streak)
        assertTrue(snap.streak!!.checkedToday)
    }

    @Test
    fun scheduledBreakAndLunchAreDistinguishedWithoutCheckIn() {
        val breakSnap = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(),
            now = at(12, 10, 5), // during b1 Morning Break
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        )
        assertEquals(WidgetPhase.BREAK, breakSnap.phase)
        assertEquals("Break", breakSnap.statusLabel)
        assertEquals("Morning Break", breakSnap.title)
        assertEquals("10m", breakSnap.countdown!!.formatted)
        assertEquals(CountdownVisualStyle.SOLID_ACTIVE, breakSnap.countdown!!.visualStyle)
        assertNull(breakSnap.checkIn)

        val lunchSnap = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(),
            now = at(12, 11, 30), // during b2 Lunch
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        )
        assertEquals(WidgetPhase.BREAK, lunchSnap.phase)
        assertEquals("Lunch", lunchSnap.statusLabel)
        assertEquals("Lunch", lunchSnap.title)
        assertEquals(CountdownVisualStyle.SOLID_ACTIVE, lunchSnap.countdown!!.visualStyle)

        for (size in allSizes) {
            val model = mapToRenderModel(breakSnap, size)
            if (model is WidgetRenderModel.Wide) assertFalse(model.showCheckIn)
            if (model is WidgetRenderModel.Expanded) assertFalse(model.showCheckIn)
        }
    }

    @Test
    fun freePeriodBetweenLessonsMapsDedicatedStateOrUpcomingWhenDisabled() {
        val noLunchTable = richTable.copy(breaks = emptyList())
        val freeSnap = buildWidgetSnapshot(
            timetable = noLunchTable,
            config = WidgetConfig(showFreePeriods = true),
            now = at(12, 11, 30), // free between 11:15 and 12:00
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.FREE_PERIOD, freeSnap.phase)
        assertEquals("Free period", freeSnap.statusLabel)
        assertEquals("Free right now", freeSnap.title)
        assertEquals("Free left", freeSnap.countdown!!.unitLabel)
        assertEquals("30m", freeSnap.countdown!!.formatted)
        assertEquals(CountdownVisualStyle.CALM_FREE, freeSnap.countdown!!.visualStyle)
        assertNotNull(freeSnap.countdown!!.progress)
        assertNull(freeSnap.checkIn)

        val upcomingSnap = buildWidgetSnapshot(
            timetable = noLunchTable,
            config = WidgetConfig(showFreePeriods = false),
            now = at(12, 11, 30),
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.UPCOMING, upcomingSnap.phase)
        assertEquals("Up next", upcomingSnap.statusLabel)
        assertEquals("Chemistry", upcomingSnap.title)
        assertEquals("Starts in", upcomingSnap.countdown!!.unitLabel)
        assertEquals("30m", upcomingSnap.countdown!!.formatted)
        assertEquals(CountdownVisualStyle.OUTLINED_UPCOMING, upcomingSnap.countdown!!.visualStyle)
        assertNull(upcomingSnap.countdown!!.progress)
        assertNull(upcomingSnap.checkIn)
    }

    @Test
    fun expandedAgendaIncludesFreePeriodsWhenEnabled() {
        val noLunchTable = richTable.copy(breaks = emptyList())
        val snap = buildWidgetSnapshot(
            timetable = noLunchTable,
            config = WidgetConfig(showFreePeriods = true),
            now = at(12, 9, 30), // during s1 Maths; 11:15-12:00 is a 45m free gap
            appWidgetId = 1,
            timetableId = "local",
        )
        val freeTitles = snap.agenda.filter { it.kind == AgendaItemKind.FREE }.map { it.title }
        assertTrue(freeTitles.contains("15m free"))
        assertTrue(freeTitles.contains("45m free"))
    }

    @Test
    fun lastLessonOfDayShowsDayFinishFooterInWideAndCalmMessageInExpanded() {
        val snap = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(),
            now = at(12, 13, 40), // s4 Art is the last event on Monday
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.CURRENT_LESSON, snap.phase)
        assertTrue(snap.agenda.isEmpty())

        val wide = mapToRenderModel(snap, wideSize) as WidgetRenderModel.Wide
        assertTrue(wide.footer is WideFooter.DayFinish)
        assertEquals("14:20", (wide.footer as WideFooter.DayFinish).detail)

        val expanded = mapToRenderModel(snap, expandedSize) as WidgetRenderModel.Expanded
        assertTrue(expanded.visibleAgenda.isEmpty())
        assertEquals(0, expanded.overflowCount)
        assertEquals("Last session for this day", expanded.emptyAgendaMessage)
    }

    @Test
    fun endOfDayPauseShowsDoneTodayVsNextDayCountdownAcrossAllSizes() {
        val paused = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(pauseAfterLastLesson = true),
            now = at(12, 16, 0), // after Art ended at 14:20; Tuesday has Mathematics
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.DONE_TODAY, paused.phase)
        assertTrue(paused.isTerminal)
        assertNull(paused.countdown)
        assertTrue(paused.subtitle.contains("Mathematics"))

            for (size in allSizes) {
                val rendered = mapToRenderModel(paused, size)
                assertNull(rendered.snapshot.countdown)
                if (rendered is WidgetRenderModel.Compact) assertFalse(rendered.splitMode)
                if (rendered is WidgetRenderModel.Wide) assertNull(rendered.footer)
                if (rendered is WidgetRenderModel.Expanded) {
                    assertTrue(rendered.visibleAgenda.isEmpty())
                    assertNotNull(rendered.emptyAgendaMessage)
                }
            }

        val unpaused = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(pauseAfterLastLesson = false),
            now = at(12, 16, 0),
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.UPCOMING, unpaused.phase)
        assertEquals("Next day", unpaused.statusLabel)
        assertEquals("Mathematics", unpaused.title)
        assertNotNull(unpaused.countdown)
        assertEquals("17h 0m", unpaused.countdown!!.formatted)
    }

    @Test
    fun emptyScheduleWeekDoneSetupAndMissingStatesMapCleanlyAcrossAllFourSizes() {
        val emptyTable = richTable.copy(sessions = emptyList(), breaks = emptyList())
        val weekDoneTable = richTable.copy(sessions = listOf(Session("s1", "maths", 1, TimeSpan(540, 600))))
        val setupTable = richTable.copy(onboarded = false)

        val cases = listOf(
            Triple(emptyTable, at(12, 10, 0), WidgetPhase.EMPTY),
            Triple(weekDoneTable, at(14, 12, 0), WidgetPhase.WEEK_DONE), // Wednesday, no more lessons this week
            Triple(setupTable, at(12, 10, 0), WidgetPhase.SETUP_REQUIRED),
            Triple(null, at(12, 10, 0), WidgetPhase.TIMETABLE_MISSING),
        )

        for ((table, time, expectedPhase) in cases) {
            val snap = buildWidgetSnapshot(
                timetable = table,
                config = WidgetConfig(),
                now = time,
                appWidgetId = 77,
                timetableId = "local",
            )
            assertEquals(expectedPhase, snap.phase)
            assertTrue(snap.isTerminal)
            assertNull(snap.countdown)
            assertTrue(snap.agenda.isEmpty())
            if (expectedPhase == WidgetPhase.TIMETABLE_MISSING) {
                assertEquals(WidgetAction.OpenConfigure(77), snap.primaryAction)
            } else {
                assertTrue(snap.primaryAction is WidgetAction.OpenApp)
            }

            for (size in allSizes) {
                val rendered = mapToRenderModel(snap, size)
                when (rendered) {
                    is WidgetRenderModel.Compact -> assertFalse(rendered.splitMode)
                    is WidgetRenderModel.Square -> assertFalse(rendered.showFooter)
                    is WidgetRenderModel.Wide -> assertNull(rendered.footer)
                    is WidgetRenderModel.Expanded -> {
                        assertTrue(rendered.visibleAgenda.isEmpty())
                        assertNotNull(rendered.emptyAgendaMessage)
                    }
                }
            }
        }
    }

    @Test
    fun locationPrivacyStripsLocationsFromHeroAndAgenda() {
        val snap = buildWidgetSnapshot(
            timetable = richTable,
            config = WidgetConfig(showLocation = false),
            now = at(12, 9, 30),
            appWidgetId = 1,
            timetableId = "local",
        )
        assertNull(snap.location)
        assertTrue(snap.agenda.all { it.location == null })
    }

    @Test
    fun narrowTallAndLargeFontScaleAdaptSizeClassesGracefully() {
        val narrowTall = WidgetSizeSpec(180f, 420f, 1f)
        assertEquals(WidgetSizeClass.EXPANDED, narrowTall.sizeClass)
        assertTrue(narrowTall.stackedHero)

        val largeTextCompact = WidgetSizeSpec(280f, 84f, 1.5f)
        assertEquals(WidgetSizeClass.COMPACT, largeTextCompact.sizeClass)
        assertFalse(largeTextCompact.compactSplit)

        val largeTextWide = WidgetSizeSpec(360f, 184f, 1.5f)
        assertEquals(WidgetSizeClass.COMPACT, largeTextWide.sizeClass)
    }

    @Test
    fun durationFormattingRoundsUpAndNextRefreshTracksMinuteAndHourTransitions() {
        val base = 1_000_000_000L
        assertEquals("1m", formatWidgetDuration(base + 1L, base))
        assertEquals("59m", formatWidgetDuration(base + 59 * 60_000L, base))
        assertEquals("1h 0m", formatWidgetDuration(base + 60 * 60_000L, base))
        assertEquals("1d 0h", formatWidgetDuration(base + 24 * 60 * 60_000L, base))

        val next = computeNextRefreshMillis(
            targetEpochMillis = base + 90_000L, // 1m 30s -> shows 2m, switches to 1m in 30s
            boundaryEpochMillis = base + 300_000L,
            nowEpochMillis = base,
        )
        assertEquals(base + 30_000L, next)
    }

    @Test
    fun contiguousActiveFreeBlocksAcrossPeriodBoundaryMergeIntoOneCountdownAndAgenda() {
        val periodTable = Timetable(
            onboarded = true,
            subjects = listOf(maths, chemistry),
            sessions = listOf(
                Session("s1", "maths", 1, TimeSpan(540, 600)), // 09:00-10:00
                Session("s2", "chem", 1, TimeSpan(720, 780)),  // 12:00-13:00
            ),
            periods = listOf(
                PeriodTemplate("p1", "P1", TimeSpan(540, 600)),
                PeriodTemplate("p2", "P2", TimeSpan(600, 660)),
                PeriodTemplate("p3", "P3", TimeSpan(660, 720)),
                PeriodTemplate("p4", "P4", TimeSpan(720, 780)),
            ),
            days = listOf(DayHours(1, TimeSpan(540, 780))),
        )

        // ScheduleResolver.resolve must remain period-aligned (two adjacent Free blocks: 10:00-11:00 and 11:00-12:00).
        val resolvedFrees = ScheduleResolver.resolve(periodTable, at(12, 10, 30).toLocalDate())
            .filterIsInstance<ScheduleBlock.Free>()
        assertEquals(listOf(TimeSpan(600, 660), TimeSpan(660, 720)), resolvedFrees.map { it.time })

        val snap = buildWidgetSnapshot(
            timetable = periodTable,
            config = WidgetConfig(showFreePeriods = true),
            now = at(12, 10, 30), // 30m into a 2h continuous free window (10:00-12:00)
            appWidgetId = 1,
            timetableId = "local",
        )
        assertEquals(WidgetPhase.FREE_PERIOD, snap.phase)
        assertEquals("10:00–12:00", snap.timeRange)
        assertNotNull(snap.countdown)
        assertEquals("1h 30m", snap.countdown!!.formatted)
        assertEquals(0.25f, snap.countdown!!.progress!!, 0.01f)
        assertEquals("Next: Chemistry · 12:00", snap.subtitle)
        assertTrue(
            "Expected no duplicate free agenda row for the active free window, got: ${snap.agenda}",
            snap.agenda.none { it.kind == AgendaItemKind.FREE },
        )
        assertEquals(listOf("Chemistry"), snap.agenda.map { it.title })
    }
}
