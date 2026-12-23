package cc.xdan.tempo.model

import org.junit.After
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Test
import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

class TempoClockTest {

    @After
    fun tearDown() {
        TempoClock.reset()
    }

    @Test
    fun defaultsToLiveUnfrozenClock() {
        TempoClock.reset()
        assertFalse(TempoClock.isFrozen)
        val systemToday = LocalDate.now()
        assertEquals(systemToday, TempoClock.localDate())
    }

    @Test
    fun setFixedFreezesDateDateTimeZonedDateTimeAndIncrementsRevision() {
        val initialRevision = TempoClock.revision
        val hero = LocalDateTime.of(2026, 10, 14, 10, 25, 0)
        val zone = ZoneId.of("UTC")

        TempoClock.setFixed(hero, zone)

        assertTrue(TempoClock.isFrozen)
        assertEquals(initialRevision + 1, TempoClock.revision)
        assertEquals(LocalDate.of(2026, 10, 14), TempoClock.localDate())
        assertEquals(hero, TempoClock.localDateTime())
        assertEquals(hero.atZone(zone), TempoClock.zonedDateTime())
        assertEquals(hero.atZone(zone).toInstant().toEpochMilli(), TempoClock.millis())
    }

    @Test
    fun setClockAndResetRestoreLiveBehavior() {
        val fixedInstant = Instant.parse("2026-10-14T10:25:00Z")
        TempoClock.setClock(Clock.fixed(fixedInstant, ZoneId.of("UTC")), frozen = true)
        assertTrue(TempoClock.isFrozen)
        assertEquals(fixedInstant, TempoClock.instant())

        val revBeforeReset = TempoClock.revision
        TempoClock.reset()
        assertFalse(TempoClock.isFrozen)
        assertEquals(revBeforeReset + 1, TempoClock.revision)
    }
}
