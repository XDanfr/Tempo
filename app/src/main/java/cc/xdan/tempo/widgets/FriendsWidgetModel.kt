package cc.xdan.tempo.widgets

import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.overview
import cc.xdan.tempo.schedule.sharedFrees
import cc.xdan.tempo.schedule.sharedLessons
import cc.xdan.tempo.ui.durationLabel
import cc.xdan.tempo.model.minuteLabel
import java.time.ZonedDateTime

internal enum class FriendsHeroMode {
    TOGETHER_NOW,
    FREE_NOW,
    NEXT_TOGETHER,
    EMPTY,
}

internal data class FriendLiveRow(
    val name: String,
    val initial: String,
    val statusText: String,
    val detailText: String?,
    val badgeTintArgb: Long,
    val isWithYou: Boolean,
    val isFree: Boolean,
    val sortOrder: Int,
)

internal data class SharedMoment(
    val title: String,
    val timeLabel: String,
    val peopleSummary: String,
    val isFree: Boolean,
    val startMinute: Int,
)

internal data class FriendsWidgetSnapshot(
    val mode: FriendsHeroMode,
    val eyebrow: String,
    val headline: String,
    val subtitle: String,
    val countLabel: String,
    val countSublabel: String,
    val heroSeed: String,
    val featuredInitials: List<Pair<String, Long>>,
    val nextShared: SharedMoment?,
    val rows: List<FriendLiveRow>,
    val nextRefreshEpochMillis: Long?,
)

private val friendBadgePalette = listOf(
    0xFFF4B6D2L, // soft blush pink
    0xFFF6DC7BL, // warm butter yellow
    0xFFB3D9FFL, // soft sky blue
    0xFFD4BBFFL, // soft lavender
    0xFF9EE6CFL, // mint teal
    0xFFFFC8A2L, // peach
)

private fun friendBadgeTint(name: String): Long =
    friendBadgePalette[Math.floorMod(name.lowercase().hashCode(), friendBadgePalette.size)]

private fun firstName(full: String): String =
    full.trim().substringBefore(' ').ifBlank { full.trim() }

private fun namesSummary(names: List<String>): String = when (names.size) {
    0 -> ""
    1 -> firstName(names[0])
    2 -> "${firstName(names[0])} & ${firstName(names[1])}"
    else -> "${firstName(names[0])}, ${firstName(names[1])} +${names.size - 2}"
}

internal fun buildFriendsWidgetSnapshot(
    collection: TimetableCollection?,
    now: ZonedDateTime,
    config: WidgetConfig = WidgetConfig(),
): FriendsWidgetSnapshot {
    val me = collection?.active
    val friends = collection?.timetables
        ?.filter { it.id != collection.activeId && !it.timetable.person.isNullOrBlank() }
        ?.map { it.timetable.person!!.trim() to it.timetable }
        .orEmpty()

    if (me == null || friends.isEmpty()) {
        return FriendsWidgetSnapshot(
            mode = FriendsHeroMode.EMPTY,
            eyebrow = "Friends",
            headline = if (me == null) "Open Tempo" else "Add a friend",
            subtitle = if (me == null) "Set up your timetable first" else "See who shares your classes & frees",
            countLabel = "0",
            countSublabel = "Friends",
            heroSeed = "friends-empty",
            featuredInitials = emptyList(),
            nextShared = null,
            rows = emptyList(),
            nextRefreshEpochMillis = now.plusHours(1).toInstant().toEpochMilli(),
        )
    }

    val localNow = now.toLocalDateTime()
    val today = localNow.toLocalDate()
    val minute = localNow.hour * 60 + localNow.minute
    val myOverview = overview(me, localNow)
    val myCurrentLesson = myOverview.current as? ScheduleBlock.Lesson
    val iAmFreeNow = myOverview.current is ScheduleBlock.Free

    val sharedLessonMap = sharedLessons(me, friends, today)
    val togetherNowNames = myCurrentLesson?.let { sharedLessonMap[it.session.id] }.orEmpty()
    val sharedFreeList = sharedFrees(me, friends, today)

    var nextRefresh = myOverview.boundary?.atZone(now.zone)?.toInstant()?.toEpochMilli()
        ?: now.plusHours(1).toInstant().toEpochMilli()

    val rows = friends.map { (name, tt) ->
        val ov = overview(tt, localNow)
        ov.boundary?.atZone(now.zone)?.toInstant()?.toEpochMilli()?.let { b ->
            nextRefresh = minOf(nextRefresh, b)
        }
        val current = ov.current
        val withYou = name in togetherNowNames
        val isFree = current is ScheduleBlock.Free
        val (status, detail, order) = when {
            withYou && myCurrentLesson != null -> {
                val minsLeft = (myCurrentLesson.time.end - minute).coerceAtLeast(0)
                Triple("With you · ${myCurrentLesson.subject.name}", "${durationLabel(minsLeft)} left", 0)
            }
            isFree -> {
                val minsLeft = (current.time.end - minute).coerceAtLeast(0)
                val suffix = if (iAmFreeNow) "Free with you" else "Free now"
                Triple("$suffix · until ${minuteLabel(current.time.end)}", durationLabel(minsLeft), 1)
            }
            current is ScheduleBlock.Lesson -> {
                val minsLeft = (current.time.end - minute).coerceAtLeast(0)
                Triple("In ${current.subject.name}", "${durationLabel(minsLeft)} left", 2)
            }
            current is ScheduleBlock.Break -> {
                val title = current.scheduled.name.ifBlank { "Break" }
                Triple(title, "until ${minuteLabel(current.time.end)}", 2)
            }
            else -> Triple("Done for today", null, 3)
        }
        FriendLiveRow(
            name = name,
            initial = name.trim().take(1).uppercase().ifBlank { "?" },
            statusText = status,
            detailText = detail,
            badgeTintArgb = friendBadgeTint(name),
            isWithYou = withYou,
            isFree = isFree,
            sortOrder = order,
        )
    }.filter { !config.pauseAfterLastLesson || it.sortOrder < 3 }
        .filter { !(config.friendsOnlyFree && AccountStatusStore.isPlusEntitled.value) || it.isFree }
        .sortedWith(compareBy({ it.sortOrder }, { it.name.lowercase() }))

    val freeNowRows = if (config.showFreePeriods) rows.filter { it.isFree } else emptyList()

    // Find next upcoming shared lesson or shared free today.
    val myUpcomingLessons = cc.xdan.tempo.schedule.ScheduleResolver.resolve(me, today)
        .filterIsInstance<ScheduleBlock.Lesson>()
        .filter { it.time.start > minute && sharedLessonMap.containsKey(it.session.id) }
        .map { lesson ->
            val who = sharedLessonMap.getValue(lesson.session.id)
            SharedMoment(
                title = lesson.subject.name,
                timeLabel = minuteLabel(lesson.time.start),
                peopleSummary = namesSummary(who),
                isFree = false,
                startMinute = lesson.time.start,
            )
        }

    val upcomingSharedFrees = if (!config.showFreePeriods) emptyList() else sharedFreeList
        .filter { it.time.start > minute }
        .map { sf ->
            SharedMoment(
                title = "${durationLabel(sf.time.minutes)} free",
                timeLabel = minuteLabel(sf.time.start),
                peopleSummary = namesSummary(sf.people),
                isFree = true,
                startMinute = sf.time.start,
            )
        }

    val nextShared = (myUpcomingLessons + upcomingSharedFrees).minByOrNull { it.startMinute }

    val (mode, eyebrow, headline, subtitle, countLabel, countSublabel, featured) = when {
        togetherNowNames.isNotEmpty() && myCurrentLesson != null -> {
            val minsLeft = (myCurrentLesson.time.end - minute).coerceAtLeast(0)
            val who = namesSummary(togetherNowNames)
            val head = if (togetherNowNames.size == 1) "$who is with you" else "$who with you"
            Tuple7(
                FriendsHeroMode.TOGETHER_NOW,
                "With you now",
                head,
                "${myCurrentLesson.subject.name} · ${durationLabel(minsLeft)} left",
                togetherNowNames.size.toString(),
                if (togetherNowNames.size == 1) "Friend" else "Together",
                togetherNowNames.take(3).map { it.take(1).uppercase() to friendBadgeTint(it) },
            )
        }
        freeNowRows.isNotEmpty() -> {
            val who = namesSummary(freeNowRows.map { it.name })
            val head = if (iAmFreeNow) "$who free too" else if (freeNowRows.size == 1) "$who is free" else "${freeNowRows.size} friends free"
            val sub = if (iAmFreeNow) "You're both free right now" else freeNowRows.first().statusText
            Tuple7(
                FriendsHeroMode.FREE_NOW,
                if (iAmFreeNow) "Free together" else "Free right now",
                head,
                sub,
                freeNowRows.size.toString(),
                if (freeNowRows.size == 1) "Free now" else "Free",
                freeNowRows.take(3).map { it.initial to it.badgeTintArgb },
            )
        }
        nextShared != null -> Tuple7(
            FriendsHeroMode.NEXT_TOGETHER,
            "Next together",
            "${nextShared.timeLabel} · ${nextShared.title}",
            "with ${nextShared.peopleSummary}",
            nextShared.timeLabel,
            if (nextShared.isFree) "Shared free" else "Same class",
            rows.take(3).map { it.initial to it.badgeTintArgb },
        )
        else -> Tuple7(
            FriendsHeroMode.EMPTY,
            "Friends",
            if (rows.size == 1) firstName(rows.first().name) else "${rows.size} friends",
            rows.firstOrNull()?.statusText ?: "Nothing shared right now",
            rows.size.toString(),
            "Friends",
            rows.take(3).map { it.initial to it.badgeTintArgb },
        )
    }

    return FriendsWidgetSnapshot(
        mode = mode,
        eyebrow = eyebrow,
        headline = headline,
        subtitle = subtitle,
        countLabel = countLabel,
        countSublabel = countSublabel,
        heroSeed = "friends-${mode.name.lowercase()}-${headline.lowercase()}",
        featuredInitials = featured,
        nextShared = nextShared,
        rows = rows,
        nextRefreshEpochMillis = nextRefresh,
    )
}

private data class Tuple7<A, B, C, D, E, F, G>(
    val a: A, val b: B, val c: C, val d: D, val e: E, val f: F, val g: G,
)
