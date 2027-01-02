package cc.xdan.tempo.model

import kotlinx.serialization.Serializable
import java.time.LocalDate

@Serializable
data class TimeSpan(val start: Int, val end: Int) {
    init { require(start in 0..1439 && end in 1..1440 && end > start) { "Times must form a positive interval within one day" } }
    val minutes: Int get() = end - start
}

@Serializable
enum class SubjectIcon {
    NONE, CODE, SCIENCE, MUSIC, PERSON, WORK, BOOK, MATHS, ART, HISTORY, LANGUAGES, GEOGRAPHY, BIOLOGY, PHYSICS, LITERATURE, WRITING, ECONOMICS, BUSINESS, LAW, MEDICINE, PSYCHOLOGY, SPORT, FITNESS, DANCE, DRAMA, FILM, PHOTOGRAPHY, DESIGN, ENGINEERING, ROBOTICS, ELECTRONICS, GAMING, NETWORKING, SECURITY, TRAVEL, CAR, BUS, BIKE, WALK, COFFEE, LUNCH, BREAK, CHANGEOVER, REST, SHOPPING, VOLUNTEER, MEETING, CALL, EMAIL, HOME, OFFICE, LIBRARY, CALENDAR, TIME, STAR, HEART, IDEA, CHECK, FOLDER, TOOLS, NATURE, PETS, ACCESSIBILITY
}

@Serializable
data class Subject(
    val id: String,
    val name: String,
    val colour: Long = 0xFFB7F397,
    val icon: SubjectIcon = SubjectIcon.NONE,
    val location: String = "",
) { init { require(id.isNotBlank() && name.isNotBlank()) } }

@Serializable
data class Session(
    val id: String,
    val subjectId: String,
    val day: Int,
    val time: TimeSpan,
    val location: String = "",
    val notes: String = "",
    val cycleWeek: Int? = null,
) { init { require(id.isNotBlank() && subjectId.isNotBlank() && day in 1..7); require(cycleWeek == null || cycleWeek >= 1) } }

@Serializable
data class DayHours(val day: Int, val time: TimeSpan) { init { require(day in 1..7) } }

@Serializable
data class PeriodTemplate(val id: String, val name: String, val time: TimeSpan, val location: String = "", val colour: Long? = null) {
    init { require(id.isNotBlank() && name.isNotBlank()) }
}

@Serializable
enum class ThemePreset { FOREST, OCEAN, AMBER, MATERIAL_YOU, RED, VIOLET, ROSE }
@Serializable
enum class ThemeMode { SYSTEM, LIGHT, DARK }
@Serializable
enum class ExpressiveFeel { EXPRESSIVE, CALM }
@Serializable
enum class SeasonalTheme {
    AUTO, NEW_YEARS, VALENTINES, ST_PATRICKS, EASTER, HALLOWEEN, BONFIRE, CHRISTMAS, WINTER, BLOSSOM, SOLSTICE;

    fun normalized(): SeasonalTheme = when (this) {
        WINTER -> CHRISTMAS
        BLOSSOM -> EASTER
        SOLSTICE -> AUTO
        else -> this
    }

    companion object {
        val selectableSeasons: List<SeasonalTheme> = listOf(
            AUTO, NEW_YEARS, VALENTINES, ST_PATRICKS, EASTER, HALLOWEEN, BONFIRE, CHRISTMAS,
        )
    }
}

@Serializable
data class Assignment(
    val id: String,
    val title: String,
    val subjectId: String? = null,
    val dueDate: String,
    val dueMinute: Int? = null,
    val notes: String = "",
    val completed: Boolean = false,
) {
    init {
        require(id.isNotBlank() && title.isNotBlank())
        LocalDate.parse(dueDate)
        require(dueMinute == null || dueMinute in 0..1439)
    }
}
@Serializable
enum class ProfileAvatarShape { COOKIE_9, SOFT_BURST, CLOVER_4, SUNNY, ARCH, CIRCLE }

@Serializable
data class Appearance(
    val preset: ThemePreset = ThemePreset.FOREST,
    val mode: ThemeMode = ThemeMode.SYSTEM,
    val dynamicColour: Boolean = false,
    val showIcons: Boolean = true,
    val blockStyle: BlockStyle = BlockStyle.FILLED,
    val breakStyle: BlockStyle? = null,
    val showLocations: Boolean = true,
    val feel: ExpressiveFeel = ExpressiveFeel.EXPRESSIVE,
    val customThemeSeed: Long? = null,
    val seasonalTheme: SeasonalTheme = SeasonalTheme.AUTO,
    val profileThemePreset: ThemePreset? = null,
    val profileThemeSeed: Long? = null,
    val profileAvatarShape: ProfileAvatarShape? = null,
) {
    // Keep the first milestone's wallpaper switch readable when migrating saved state.
    val effectiveBreakStyle: BlockStyle get() = breakStyle ?: blockStyle
    val selectedPreset: ThemePreset get() = if (dynamicColour) ThemePreset.MATERIAL_YOU else preset
}

@Serializable
enum class BlockStyle { FILLED, OUTLINED }

@Serializable
enum class BreakKind { BREAK, LUNCH, CHANGEOVER, CUSTOM }

@Serializable
data class ScheduledBreak(
    val id: String,
    val name: String,
    val days: List<Int>,
    val time: TimeSpan,
    val kind: BreakKind = BreakKind.BREAK,
    val cycleWeek: Int? = null,
) {
    init {
        require(id.isNotBlank() && name.isNotBlank())
        require(days.isNotEmpty() && days.all { it in 1..7 } && days.distinct().size == days.size)
        require(cycleWeek == null || cycleWeek >= 1)
    }
}

@Serializable
data class WeekCycle(val weeks: Int = 1, val anchorDate: String = "2026-01-05") {
    init { require(weeks in 1..52); LocalDate.parse(anchorDate) }
}

@Serializable
data class Holiday(val id: String, val name: String, val startDate: String, val endDate: String) {
    init {
        require(id.isNotBlank() && name.isNotBlank())
        require(!LocalDate.parse(endDate).isBefore(LocalDate.parse(startDate)))
    }
}

/** A complete replacement day takes precedence over holidays and recurring weeks. */
@Serializable
data class DatedException(val date: String, val name: String = "", val closed: Boolean = false,
    val sessions: List<Session> = emptyList(), val breaks: List<ScheduledBreak> = emptyList()) {
    init {
        val day = LocalDate.parse(date).dayOfWeek.value
        require(sessions.all { it.day == day && it.cycleWeek == null })
        require(breaks.all { it.days == listOf(day) && it.cycleWeek == null })
        require(sessions.map { it.id }.distinct().size == sessions.size)
        require(breaks.map { it.id }.distinct().size == breaks.size)
        require(!closed || (sessions.isEmpty() && breaks.isEmpty()))
    }
}

/** What a timetable is for. */
@Serializable
enum class TimetablePurpose(val label: String, val sessionWord: String, val subjectWord: String) {
    SCHOOL("School", "lesson", "subject"),
    COLLEGE("College or university", "session", "module"),
    WORK("Work or shifts", "shift", "activity"),
    PERSONAL("Personal", "activity", "activity"),
}

/** A session the person said they attended on a date. Elapsed time alone never counts. */
@Serializable
data class CheckIn(val date: String, val sessionId: String)

/** How much celebration and progression a person wants. */
@Serializable
enum class ProgressMode { OFF, CELEBRATIONS, STREAKS }

/** Number of screens in the setup flow. */
const val SETUP_STEPS = 11

@Serializable
data class Timetable(
    val schemaVersion: Int = 3,
    val name: String = "My timetable",
    val onboarded: Boolean = false,
    val onboardingStep: Int = 0,
    val subjects: List<Subject> = emptyList(),
    val sessions: List<Session> = emptyList(),
    val breaks: List<ScheduledBreak> = emptyList(),
    val days: List<DayHours> = (1..5).map { DayHours(it, TimeSpan(540, 990)) },
    val periods: List<PeriodTemplate> = listOf(
        PeriodTemplate("p1", "Period 1", TimeSpan(540, 630)),
        PeriodTemplate("p2", "Period 2", TimeSpan(645, 735)),
        PeriodTemplate("p3", "Period 3", TimeSpan(780, 870)),
        PeriodTemplate("p4", "Period 4", TimeSpan(885, 975)),
    ),
    val appearance: Appearance = Appearance(),
    val cycle: WeekCycle = WeekCycle(),
    val holidays: List<Holiday> = emptyList(),
    val exceptions: List<DatedException> = emptyList(),
    /** What the timetable is for; tailors wording and defaults, never hides features. */
    val purpose: TimetablePurpose? = null,
    /** Legacy per-timetable copy of the app-wide setting; read [TimetableCollection.progressMode] instead. */
    val progress: ProgressMode = ProgressMode.CELEBRATIONS,
    /** Step in the current setup flow; null for timetables from older versions, see [currentSetupStep]. */
    val setupStep: Int? = null,
    /** Sessions the person marked as attended; only used when [progress] is STREAKS. */
    val checkIns: List<CheckIn> = emptyList(),
    /** Days the person froze their streak (illness, a day they couldn't make); treated as if nothing was scheduled. */
    val frozenDays: List<String> = emptyList(),
    /** Set when this is someone else's timetable saved on this device, e.g. "Alex". */
    val person: String? = null,
    /** Homework & assignment items attached to this timetable. */
    val assignments: List<Assignment> = emptyList(),
    /** XP earned app-wide outside check-ins (achievements); filled in at runtime, never saved or shared. */
    @kotlinx.serialization.Transient val bonusXp: Int = 0,
) {
    init {
        require(onboardingStep in 0..3)
        require(setupStep == null || setupStep in 0 until SETUP_STEPS)
        require(schemaVersion in 2..3) { "Unsupported timetable version" }
        require(name.isNotBlank())
        val subjectIds = HashSet<String>(subjects.size * 2 + 1)
        for (s in subjects) require(subjectIds.add(s.id))
        val sessionIds = HashSet<String>(sessions.size * 2 + 1)
        for (s in sessions) require(sessionIds.add(s.id))
        val breakIds = HashSet<String>(breaks.size * 2 + 1)
        for (b in breaks) require(breakIds.add(b.id))
        val dayNumbers = HashSet<Int>(days.size * 2 + 1)
        for (d in days) require(dayNumbers.add(d.day))
        val periodIds = HashSet<String>(periods.size * 2 + 1)
        for (p in periods) require(periodIds.add(p.id))
        for (s in sessions) require(s.subjectId in subjectIds) { "Unknown session subject" }
        require(sessions.all { it.cycleWeek == null || it.cycleWeek <= cycle.weeks })
        require(breaks.all { it.cycleWeek == null || it.cycleWeek <= cycle.weeks })
        val holidayIds = HashSet<String>(holidays.size * 2 + 1)
        for (h in holidays) require(holidayIds.add(h.id))
        val exceptionDates = HashSet<String>(exceptions.size * 2 + 1)
        for (e in exceptions) require(exceptionDates.add(e.date))
        for (e in exceptions) {
            for (s in e.sessions) require(s.subjectId in subjectIds) { "Unknown exception subject" }
        }
        require(schemaVersion == 3 || (cycle.weeks == 1 && holidays.isEmpty() && exceptions.isEmpty() && sessions.all { it.cycleWeek == null } && breaks.all { it.cycleWeek == null }))
    }
}

fun minuteLabel(minutes: Int): String = "%02d:%02d".format(minutes / 60, minutes % 60)
fun parseMinute(text: String): Int? {
    if (!Regex("[0-9]{1,2}:[0-9]{2}").matches(text)) return null
    val parts = text.split(":").map { it.toInt() }
    return if (parts[0] in 0..23 && parts[1] in 0..59) parts[0] * 60 + parts[1]
    else if (parts[0] == 24 && parts[1] == 0) 1440 else null
}

@Serializable
data class SavedTimetable(val id: String, val timetable: Timetable, val updatedAt: Long = 0L) {
    init { require(id.isNotBlank()) }
}

@Serializable
data class TimetableCollection(
    val format: String = "cc.xdan.tempo.library",
    val formatVersion: Int = 1,
    val activeId: String = "local",
    val timetables: List<SavedTimetable> = listOf(SavedTimetable("local", Timetable())),
    /** Your display name, shown to others when you share. Stored on this device. */
    val profileName: String = "",
    /** App-wide celebrations, XP and streaks; null on collections from before this was app-wide. */
    val progress: ProgressMode? = null,
    /** App-wide: whether achievement notices appear. */
    val achievements: Boolean = true,
    /** Deleted timetable IDs -> deletion epoch millis, so cloud sync does not resurrect deleted timetables. */
    val tombstones: Map<String, Long> = emptyMap(),
) {
    init {
        require(format == "cc.xdan.tempo.library" && formatVersion == 1) { "Unsupported timetable collection" }
        require(timetables.isNotEmpty()) { "Keep at least one timetable" }
        require(timetables.map { it.id }.distinct().size == timetables.size) { "Duplicate timetable IDs" }
        require(timetables.any { it.id == activeId }) { "Active timetable not found" }
    }
    val active: Timetable get() = timetables.first { it.id == activeId }.timetable
    fun update(id: String, transform: (Timetable) -> Timetable): TimetableCollection {
        require(timetables.any { it.id == id }) { "Timetable no longer exists" }
        val now = System.currentTimeMillis()
        return copy(
            timetables = timetables.map { if (it.id == id) it.copy(timetable = transform(it.timetable), updatedAt = now) else it },
            tombstones = tombstones - id,
        )
    }
    fun add(id: String, timetable: Timetable): TimetableCollection {
        val now = System.currentTimeMillis()
        return copy(
            activeId = id,
            timetables = timetables + SavedTimetable(id, timetable, updatedAt = now),
            tombstones = tombstones - id,
        )
    }
    fun select(id: String): TimetableCollection = copy(activeId = id)
    fun remove(id: String): TimetableCollection {
        require(timetables.any { it.id == id }) { "Timetable no longer exists" }
        require(timetables.size > 1) { "Keep at least one timetable" }
        val now = System.currentTimeMillis()
        val cutoff = now - 90L * 86_400_000L
        val nextTombstones = (tombstones + (id to now)).filterValues { it >= cutoff }
        val remaining = timetables.filterNot { it.id == id }
        val remainingOwn = remaining.filter { it.timetable.person == null }
        if (remainingOwn.isEmpty()) {
            val freshId = java.util.UUID.randomUUID().toString()
            return copy(activeId = freshId, timetables = remaining + SavedTimetable(freshId, Timetable()), tombstones = nextTombstones)
        }
        val nextActive = if (activeId == id || remaining.firstOrNull { it.id == activeId }?.timetable?.person != null) {
            remainingOwn.first().id
        } else {
            activeId
        }
        return copy(activeId = nextActive, timetables = remaining, tombstones = nextTombstones)
    }
}

/** Setup position, mapping setups interrupted in older versions (4 steps) onto the current flow. */
val Timetable.currentSetupStep: Int get() = setupStep ?: when (onboardingStep) { 1 -> 4; 2 -> 6; 3 -> 8; else -> 0 }

/** "lesson", "shift", … for this timetable's purpose. */
val Timetable.sessionWord: String get() = purpose?.sessionWord ?: "session"

/** "subject", "module", "activity", … for this timetable's purpose. */
val Timetable.subjectWord: String get() = purpose?.subjectWord ?: "subject"

/** The app-wide progress setting, falling back to your first timetable's older per-timetable choice. */
val TimetableCollection.progressMode: ProgressMode get() = progress
    ?: timetables.firstOrNull { it.timetable.onboarded && it.timetable.person == null }?.timetable?.progress ?: ProgressMode.CELEBRATIONS

/** Your own theme for the app; someone else's timetable never recolours it. */
val TimetableCollection.ownAppearance: Appearance get() =
    if (active.person == null) active.appearance else timetables.firstOrNull { it.timetable.person == null }?.timetable?.appearance ?: Appearance()
