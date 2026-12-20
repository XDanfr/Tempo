package cc.xdan.tempo.model

import java.time.Clock
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.ZonedDateTime
import java.util.concurrent.atomic.AtomicInteger

/**
 * Shared injectable clock for Tempo screens, schedule calculations, and Glance widgets.
 *
 * Defaults to [Clock.systemDefaultZone]. Debug/QA showcase mode and tests can freeze time via
 * [setFixed] or [setClock] so frames and widget snapshots remain deterministic.
 */
object TempoClock {
    @Volatile
    private var backingClock: Clock = Clock.systemDefaultZone()

    @Volatile
    private var frozen: Boolean = false

    private val revisionCounter = AtomicInteger(0)

    /** True when the clock has been frozen to a deterministic timestamp. */
    val isFrozen: Boolean
        get() = frozen

    /** Monotonically incremented whenever the clock override is changed or reset. */
    val revision: Int
        get() = revisionCounter.get()

    fun currentClock(): Clock = backingClock

    fun zone(): ZoneId = backingClock.zone

    fun instant(): Instant = backingClock.instant()

    fun millis(): Long = backingClock.millis()

    fun localDate(): LocalDate = LocalDate.now(backingClock)

    fun localDateTime(): LocalDateTime = LocalDateTime.now(backingClock)

    fun zonedDateTime(): ZonedDateTime = ZonedDateTime.now(backingClock)

    /** Freezes [TempoClock] to [dateTime] in [zone]. */
    fun setFixed(dateTime: LocalDateTime, zone: ZoneId = ZoneId.systemDefault()) {
        backingClock = Clock.fixed(dateTime.atZone(zone).toInstant(), zone)
        frozen = true
        revisionCounter.incrementAndGet()
    }

    /** Installs a custom [Clock]. Pass [frozen] = true to pause live UI tickers. */
    fun setClock(clock: Clock, frozen: Boolean = true) {
        backingClock = clock
        this.frozen = frozen
        revisionCounter.incrementAndGet()
    }

    /** Restores live system time. */
    fun reset() {
        backingClock = Clock.systemDefaultZone()
        frozen = false
        revisionCounter.incrementAndGet()
    }
}
