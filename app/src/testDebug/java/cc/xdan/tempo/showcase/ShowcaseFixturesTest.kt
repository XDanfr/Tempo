package cc.xdan.tempo.showcase

import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.sharedFrees
import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

class ShowcaseFixturesTest {

    @After
    fun tearDown() {
        ShowcaseHooks.reset()
        TempoClock.reset()
    }

    @Test
    fun canonicalWednesdayHeroTimelineMatchesSpec() {
        val hero = LocalDateTime.of(2026, 10, 14, 10, 25, 0)
        val bundle = ShowcaseFixtures.build(heroTime = hero, zone = ZoneId.of("UTC"))
        val timetable = bundle.session.collection.active
        val wednesday = LocalDate.of(2026, 10, 14)

        assertEquals("University — Autumn", timetable.name)
        assertTrue(timetable.onboarded)
        assertEquals(2, timetable.cycle.weeks)
        assertEquals("2026-09-21", timetable.cycle.anchorDate)
        assertEquals(5, timetable.subjects.size)
        assertEquals(ProgressMode.STREAKS, bundle.session.collection.progress)
        assertEquals("Nadia Lin", bundle.session.collection.profileName)
        assertEquals("nadia", bundle.session.handle)

        val blocks = ScheduleResolver.resolve(timetable, wednesday)
        val currentAt1025 = ScheduleResolver.current(blocks, 10 * 60 + 25)
        assertTrue("Expected active lesson at 10:25", currentAt1025 is ScheduleBlock.Lesson)
        val activeLesson = currentAt1025 as ScheduleBlock.Lesson
        assertTrue(activeLesson.subject.name.startsWith("CS 201"))
        assertEquals(TimeSpan(600, 660), activeLesson.time)

        val lessons = blocks.filterIsInstance<ScheduleBlock.Lesson>()
        assertEquals(4, lessons.size)
        assertEquals(TimeSpan(540, 590), lessons[0].time)
        assertTrue(lessons[0].subject.name.startsWith("MATH 240"))
        assertEquals(TimeSpan(600, 660), lessons[1].time)
        assertTrue(lessons[1].subject.name.startsWith("CS 201"))
        assertEquals(TimeSpan(680, 750), lessons[2].time)
        assertTrue(lessons[2].subject.name.startsWith("DES 110"))
        assertEquals(TimeSpan(840, 915), lessons[3].time)
        assertTrue(lessons[3].subject.name.startsWith("BIO 105"))

        val breaks = blocks.filterIsInstance<ScheduleBlock.Break>()
        assertTrue(breaks.any { it.time == TimeSpan(660, 680) })

        val frees = blocks.filterIsInstance<ScheduleBlock.Free>()
        assertTrue(frees.any { it.time == TimeSpan(750, 840) })

        // Mon, Tue, Thu, Fri populated with 3–4 sessions each.
        for (day in listOf(1, 2, 4, 5)) {
            val count = timetable.sessions.count { it.day == day }
            assertTrue("Expected 3..4 sessions on day $day but got $count", count in 3..4)
        }
    }

    @Test
    fun streakCheckInsAndAchievementsArePopulated() {
        val hero = LocalDateTime.of(2026, 10, 14, 10, 25, 0)
        val bundle = ShowcaseFixtures.build(heroTime = hero)
        val timetable = bundle.session.collection.active
        val summary = Progress.summary(timetable, hero.toLocalDate())

        assertEquals(12, summary.streak)
        assertEquals(12, summary.bestStreak)
        assertEquals(1, summary.checkedInToday)
        assertTrue(summary.level >= 3)
        assertTrue(bundle.session.unlockedAchievements.size >= 8)
    }

    @Test
    fun socialFixturesProvideSharedFreesAndActivePins() {
        val hero = LocalDateTime.of(2026, 10, 14, 10, 25, 0)
        val zone = ZoneId.of("UTC")
        TempoClock.setFixed(hero, zone)
        val bundle = ShowcaseFixtures.build(heroTime = hero, zone = zone)
        val collection = bundle.session.collection
        val nadia = collection.active
        val people = collection.timetables
            .filter { it.timetable.person != null }
            .map { it.timetable.person!! to it.timetable }

        assertEquals(2, people.size)
        val wednesday = hero.toLocalDate()
        val samira = people.first { it.first == "Samira Patel" }
        val leo = people.first { it.first == "Leo Chen" }

        val samiraShared = sharedFrees(nadia, listOf(samira), wednesday)
        assertTrue(samiraShared.any { it.time == TimeSpan(750, 840) })

        val leoShared = sharedFrees(nadia, listOf(leo), wednesday)
        assertTrue(leoShared.any { it.time == TimeSpan(750, 810) })

        val groupMessages = bundle.threads[ShowcaseFixtures.GROUP_ID].orEmpty()
        assertTrue(groupMessages.size >= 4)
        val activePins = ChatClient.activePins(groupMessages, TempoClock.millis())
        assertTrue(activePins.any { it.pin.name == "Campus Coffee Lab" })
        assertTrue(activePins.any { it.pin.name == "Main Quad Lawn" })
        assertNotNull(bundle.session.socialSnapshot.groups.firstOrNull { it.name == "Studio Squad" })
    }

    @Test
    fun fixturesContainZeroPersonalIdentifiableInformation() {
        val bundle = ShowcaseFixtures.build()
        val corpus = buildString {
            append(bundle.session.collection.profileName).append(' ')
            append(bundle.session.handle).append(' ')
            bundle.session.collection.timetables.forEach { saved ->
                append(saved.timetable.name).append(' ')
                saved.timetable.subjects.forEach { append(it.name).append(' ').append(it.location).append(' ') }
                saved.timetable.sessions.forEach { append(it.location).append(' ').append(it.notes).append(' ') }
            }
            bundle.threads.values.flatten().forEach { msg ->
                append(msg.payload.text).append(' ')
                msg.payload.pin?.let { append(it.name).append(' ').append(it.detail.orEmpty()).append(' ').append(it.note) }
            }
        }
        assertFalse(corpus.contains("@gmail.com", ignoreCase = true))
        assertFalse(corpus.contains("@outlook.com", ignoreCase = true))
        assertFalse(Regex("\\+?\\d{10,}").containsMatchIn(corpus))
    }
}
