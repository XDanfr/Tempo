package cc.xdan.tempo.showcase

import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.ChatMessage
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.MeetupPin
import cc.xdan.tempo.account.Profile
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.data.ShareLink
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.CheckIn
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.PeriodTemplate
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.SavedTimetable
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.TimetablePurpose
import cc.xdan.tempo.model.WeekCycle
import cc.xdan.tempo.ui.Achievement
import cc.xdan.tempo.ui.GroupSnapshot
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId

/**
 * Canonical synthetic showcase fixtures shared with Tempo Web for visual asset parity.
 * Contains zero personally identifiable information and is compiled only into debug and qa builds.
 */
object ShowcaseFixtures {
    val DEFAULT_HERO_TIME: LocalDateTime = LocalDateTime.of(2026, 10, 14, 10, 25, 0)
    const val TERM_START = "2026-09-21"
    const val TERM_END = "2026-12-18"

    const val OWNER_ACCOUNT_ID = "showcase_nadia"
    const val OWNER_NAME = "Nadia Lin"
    const val OWNER_HANDLE = "nadia"
    const val PRIMARY_TIMETABLE_ID = "showcase_uni_autumn"
    const val PRIMARY_TIMETABLE_NAME = "University — Autumn"

    const val SAMIRA_ACCOUNT_ID = "showcase_samira"
    const val SAMIRA_NAME = "Samira Patel"
    const val SAMIRA_HANDLE = "samira"
    const val SAMIRA_TIMETABLE_ID = "showcase_friend_samira"

    const val LEO_ACCOUNT_ID = "showcase_leo"
    const val LEO_NAME = "Leo Chen"
    const val LEO_HANDLE = "leo"
    const val LEO_TIMETABLE_ID = "showcase_friend_leo"

    const val GROUP_ID = "showcase_studio_squad"
    const val GROUP_NAME = "Studio Squad"

    private val DAY_HOURS = (1..5).map { DayHours(it, TimeSpan(480, 1200)) }

    private val SUBJECT_CS201 = Subject(
        id = "cs201",
        name = "CS 201 · Algorithms & Data Structures",
        colour = 0xFFB7F397,
        icon = SubjectIcon.CODE,
        location = "Gates 104",
    )
    private val SUBJECT_DES110 = Subject(
        id = "des110",
        name = "DES 110 · Interaction Design Studio",
        colour = 0xFFFFB4C8,
        icon = SubjectIcon.DESIGN,
        location = "Studio 3B",
    )
    private val SUBJECT_MATH240 = Subject(
        id = "math240",
        name = "MATH 240 · Linear Algebra",
        colour = 0xFFA2DFFF,
        icon = SubjectIcon.MATHS,
        location = "Euler 212",
    )
    private val SUBJECT_BIO105 = Subject(
        id = "bio105",
        name = "BIO 105 · Cognitive Neuroscience",
        colour = 0xFFD3BCFF,
        icon = SubjectIcon.BIOLOGY,
        location = "Hall B2",
    )
    private val SUBJECT_WRIT150 = Subject(
        id = "writ150",
        name = "WRIT 150 · Technical Writing",
        colour = 0xFFFFD59B,
        icon = SubjectIcon.WRITING,
        location = "Lib 204",
    )

    val SUBJECTS: List<Subject> = listOf(
        SUBJECT_CS201,
        SUBJECT_DES110,
        SUBJECT_MATH240,
        SUBJECT_BIO105,
        SUBJECT_WRIT150,
    )

    data class ShowcaseBundle(
        val session: ShowcaseSession,
        val threads: Map<String, List<ChatMessage>>,
    )

    fun build(
        heroTime: LocalDateTime = DEFAULT_HERO_TIME,
        themePreset: ThemePreset? = null,
        themeMode: ThemeMode? = null,
        zone: ZoneId = ZoneId.systemDefault(),
    ): ShowcaseBundle {
        val appearance = Appearance(
            preset = themePreset ?: ThemePreset.FOREST,
            mode = themeMode ?: ThemeMode.DARK,
            dynamicColour = themePreset == ThemePreset.MATERIAL_YOU,
            showIcons = true,
            showLocations = true,
        )
        val primary = buildPrimaryTimetable(appearance, heroTime.toLocalDate())
        val samiraTimetable = buildSamiraTimetable(appearance)
        val leoTimetable = buildLeoTimetable(appearance)

        val collection = TimetableCollection(
            activeId = PRIMARY_TIMETABLE_ID,
            timetables = listOf(
                SavedTimetable(PRIMARY_TIMETABLE_ID, primary),
                SavedTimetable(SAMIRA_TIMETABLE_ID, samiraTimetable),
                SavedTimetable(LEO_TIMETABLE_ID, leoTimetable),
            ),
            profileName = OWNER_NAME,
            progress = ProgressMode.STREAKS,
            achievements = true,
        )

        val account = SignedIn(
            accountId = OWNER_ACCOUNT_ID,
            session = "showcase-session",
            vaultKey = "showcase-vault-key",
        )

        val dummyShare = ShareLink("showcase_share_link_01", "showcase_share_key_000000000000000000000000")
        val samiraPerson = Accounts.Person(
            accountId = SAMIRA_ACCOUNT_ID,
            profile = Profile(SAMIRA_NAME, level = 4, achievements = 8, link = dummyShare),
            handle = SAMIRA_HANDLE,
            displayName = SAMIRA_NAME,
        )
        val leoPerson = Accounts.Person(
            accountId = LEO_ACCOUNT_ID,
            profile = Profile(LEO_NAME, level = 3, achievements = 6, link = dummyShare),
            handle = LEO_HANDLE,
            displayName = LEO_NAME,
        )
        val studioSquad = Accounts.Group(
            id = GROUP_ID,
            name = GROUP_NAME,
            ownerId = OWNER_ACCOUNT_ID,
            isOwner = true,
            rev = 4L,
            members = listOf(
                Accounts.GroupMember(
                    accountId = OWNER_ACCOUNT_ID,
                    entry = Accounts.GroupEntry(OWNER_NAME, dummyShare),
                    handle = OWNER_HANDLE,
                    displayName = OWNER_NAME,
                ),
                Accounts.GroupMember(
                    accountId = SAMIRA_ACCOUNT_ID,
                    entry = Accounts.GroupEntry(SAMIRA_NAME, dummyShare),
                    handle = SAMIRA_HANDLE,
                    displayName = SAMIRA_NAME,
                ),
                Accounts.GroupMember(
                    accountId = LEO_ACCOUNT_ID,
                    entry = Accounts.GroupEntry(LEO_NAME, dummyShare),
                    handle = LEO_HANDLE,
                    displayName = LEO_NAME,
                ),
            ),
        )

        val socialSnapshot = SocialSnapshot(
            accountId = OWNER_ACCOUNT_ID,
            friends = Accounts.Friends(
                friends = listOf(samiraPerson, leoPerson),
                incoming = emptyList(),
                outgoing = emptySet(),
            ),
            groups = listOf(studioSquad),
        )

        val groupSnapshots = listOf(
            GroupSnapshot(
                id = GROUP_ID,
                name = GROUP_NAME,
                members = listOf(
                    SAMIRA_NAME to samiraTimetable,
                    LEO_NAME to leoTimetable,
                ),
            ),
        )

        val heroEpochMs = heroTime.atZone(zone).toInstant().toEpochMilli()
        val unlockedAchievements = linkedMapOf(
            Achievement.FIRST_TIMETABLE to heroEpochMs - 20L * 86_400_000L,
            Achievement.FIRST_SESSION to heroEpochMs - 20L * 86_400_000L,
            Achievement.FULL_LIBRARY to heroEpochMs - 18L * 86_400_000L,
            Achievement.MAKE_IT_YOURS to heroEpochMs - 17L * 86_400_000L,
            Achievement.WEEK_AT_A_GLANCE to heroEpochMs - 15L * 86_400_000L,
            Achievement.IN_ROTATION to heroEpochMs - 14L * 86_400_000L,
            Achievement.FRIEND_ADDED to heroEpochMs - 12L * 86_400_000L,
            Achievement.FREE_TOGETHER to heroEpochMs - 10L * 86_400_000L,
            Achievement.FIRST_CHECK_IN to heroEpochMs - 12L * 86_400_000L,
            Achievement.ON_A_ROLL to heroEpochMs - 5L * 86_400_000L,
            Achievement.LEVEL_THREE to heroEpochMs - 2L * 86_400_000L,
        )

        val threads = buildThreads(heroTime, zone)
        val session = ShowcaseSession(
            collection = collection,
            account = account,
            handle = OWNER_HANDLE,
            socialSnapshot = socialSnapshot,
            groupSnapshots = groupSnapshots,
            friendTimetableIds = mapOf(
                SAMIRA_ACCOUNT_ID to SAMIRA_TIMETABLE_ID,
                LEO_ACCOUNT_ID to LEO_TIMETABLE_ID,
            ),
            groupMemberTimetableIds = mapOf(
                GROUP_ID to mapOf(
                    SAMIRA_ACCOUNT_ID to SAMIRA_TIMETABLE_ID,
                    LEO_ACCOUNT_ID to LEO_TIMETABLE_ID,
                ),
            ),
            unlockedAchievements = unlockedAchievements,
        )
        return ShowcaseBundle(session = session, threads = threads)
    }

    private fun buildPrimaryTimetable(appearance: Appearance, heroDate: LocalDate): Timetable {
        val sessions = listOf(
            // Monday (1) - 4 sessions
            Session("mon_1", SUBJECT_CS201.id, 1, TimeSpan(540, 630), "Gates 104", "Dr. Patel · Graph traversal lab"),
            Session("mon_2", SUBJECT_MATH240.id, 1, TimeSpan(660, 720), "Euler 212", "Dr. Kim · Eigenvalues"),
            Session("mon_3", SUBJECT_DES110.id, 1, TimeSpan(810, 900), "Studio 3B", "Prof. Chen · Wireframe critique"),
            Session("mon_4", SUBJECT_WRIT150.id, 1, TimeSpan(930, 1005), "Lib 204", "M. Okafor · Design spec workshop"),

            // Tuesday (2) - 3 sessions
            Session("tue_1", SUBJECT_BIO105.id, 2, TimeSpan(570, 660), "Hall B2", "Prof. Alvarez · Memory systems"),
            Session("tue_2", SUBJECT_DES110.id, 2, TimeSpan(720, 810), "Studio 3B", "Prof. Chen · Prototype sprint"),
            Session("tue_3", SUBJECT_CS201.id, 2, TimeSpan(870, 945), "Gates 104", "Dr. Patel · Recitation"),

            // Wednesday (3) - Canonical hero day (2026-10-14)
            Session("wed_1", SUBJECT_MATH240.id, 3, TimeSpan(540, 590), "Euler 212", "Dr. Kim · Orthogonality"),
            Session("wed_2", SUBJECT_CS201.id, 3, TimeSpan(600, 660), "Gates 104", "Dr. Patel · Dynamic programming"),
            // 11:00–11:20 break (660..680)
            Session("wed_3", SUBJECT_DES110.id, 3, TimeSpan(680, 750), "Studio 3B", "Prof. Chen · Motion micro-interactions"),
            // 12:30–14:00 free window (750..840)
            Session("wed_4", SUBJECT_BIO105.id, 3, TimeSpan(840, 915), "Hall B2", "Prof. Alvarez · Attention networks"),

            // Thursday (4) - 4 sessions
            Session("thu_1", SUBJECT_WRIT150.id, 4, TimeSpan(540, 615), "Lib 204", "M. Okafor · Peer review"),
            Session("thu_2", SUBJECT_MATH240.id, 4, TimeSpan(645, 720), "Euler 212", "Dr. Kim · Problem session"),
            Session("thu_3", SUBJECT_BIO105.id, 4, TimeSpan(810, 885), "Hall B2", "Prof. Alvarez · Lab seminar"),
            Session("thu_4", SUBJECT_CS201.id, 4, TimeSpan(915, 990), "Gates 104", "Dr. Patel · Office hours"),

            // Friday (5) - 3 sessions
            Session("fri_1", SUBJECT_DES110.id, 5, TimeSpan(570, 660), "Studio 3B", "Prof. Chen · Weekly pin-up"),
            Session("fri_2", SUBJECT_CS201.id, 5, TimeSpan(690, 765), "Gates 104", "Dr. Patel · Algorithm seminar"),
            Session("fri_3", SUBJECT_WRIT150.id, 5, TimeSpan(840, 915), "Lib 204", "M. Okafor · Editing clinic"),
        )

        val breaks = listOf(
            ScheduledBreak(
                id = "wed_break",
                name = "Coffee break",
                days = listOf(3),
                time = TimeSpan(660, 680),
                kind = BreakKind.BREAK,
            ),
        )

        val checkIns = buildStreakCheckIns(sessions, heroDate)

        return Timetable(
            name = PRIMARY_TIMETABLE_NAME,
            onboarded = true,
            onboardingStep = 3,
            subjects = SUBJECTS,
            sessions = sessions,
            breaks = breaks,
            days = DAY_HOURS,
            periods = listOf(
                PeriodTemplate("p1", "Morning 1", TimeSpan(540, 590)),
                PeriodTemplate("p2", "Morning 2", TimeSpan(600, 660)),
                PeriodTemplate("p3", "Midday", TimeSpan(680, 750)),
                PeriodTemplate("p4", "Afternoon", TimeSpan(840, 915)),
            ),
            appearance = appearance,
            cycle = WeekCycle(weeks = 2, anchorDate = TERM_START),
            purpose = TimetablePurpose.COLLEGE,
            progress = ProgressMode.STREAKS,
            checkIns = checkIns,
        )
    }

    /**
     * Generates check-ins across the 11 scheduled weekdays before [heroDate] plus the completed
     * 09:00–09:50 MATH 240 session on [heroDate], yielding an exact 12-day streak.
     */
    private fun buildStreakCheckIns(sessions: List<Session>, heroDate: LocalDate): List<CheckIn> {
        val byDay = sessions.groupBy { it.day }
        val result = mutableListOf<CheckIn>()
        var cursor = heroDate.minusDays(1)
        var priorDaysCollected = 0
        while (priorDaysCollected < 11) {
            if (cursor.dayOfWeek != DayOfWeek.SATURDAY && cursor.dayOfWeek != DayOfWeek.SUNDAY) {
                val daySessions = byDay[cursor.dayOfWeek.value].orEmpty()
                if (daySessions.isNotEmpty()) {
                    daySessions.forEach { session ->
                        result += CheckIn(cursor.toString(), session.id)
                    }
                    priorDaysCollected++
                }
            }
            cursor = cursor.minusDays(1)
        }
        // On hero Wednesday (2026-10-14 at 10:25), 09:00–09:50 MATH 240 is already checked in.
        val heroFirstSession = byDay[heroDate.dayOfWeek.value]?.minByOrNull { it.time.start }
        if (heroFirstSession != null) {
            result += CheckIn(heroDate.toString(), heroFirstSession.id)
        }
        return result.sortedBy { it.date }
    }

    /** Samira Patel: free 12:30–14:00 on Wednesday (matching Nadia's 12:30–14:00 free window). */
    private fun buildSamiraTimetable(appearance: Appearance): Timetable = Timetable(
        name = "$SAMIRA_NAME · Autumn",
        onboarded = true,
        onboardingStep = 3,
        subjects = listOf(SUBJECT_CS201, SUBJECT_DES110, SUBJECT_WRIT150),
        sessions = listOf(
            Session("sam_mon_1", SUBJECT_DES110.id, 1, TimeSpan(540, 630), "Studio 3B"),
            Session("sam_mon_2", SUBJECT_CS201.id, 1, TimeSpan(810, 900), "Gates 104"),
            Session("sam_tue_1", SUBJECT_WRIT150.id, 2, TimeSpan(600, 690), "Lib 204"),
            Session("sam_wed_1", SUBJECT_CS201.id, 3, TimeSpan(540, 615), "Gates 104"),
            Session("sam_wed_2", SUBJECT_DES110.id, 3, TimeSpan(630, 750), "Studio 3B"),
            // Free 12:30–14:00 (750..840)
            Session("sam_wed_3", SUBJECT_WRIT150.id, 3, TimeSpan(840, 930), "Lib 204"),
            Session("sam_thu_1", SUBJECT_CS201.id, 4, TimeSpan(600, 690), "Gates 104"),
            Session("sam_fri_1", SUBJECT_DES110.id, 5, TimeSpan(570, 660), "Studio 3B"),
        ),
        days = DAY_HOURS,
        appearance = appearance,
        cycle = WeekCycle(weeks = 2, anchorDate = TERM_START),
        purpose = TimetablePurpose.COLLEGE,
        progress = ProgressMode.OFF,
        person = SAMIRA_NAME,
    )

    /** Leo Chen: free 12:30–13:30 on Wednesday (overlapping Nadia & Samira's 12:30–13:30 window). */
    private fun buildLeoTimetable(appearance: Appearance): Timetable = Timetable(
        name = "$LEO_NAME · Autumn",
        onboarded = true,
        onboardingStep = 3,
        subjects = listOf(SUBJECT_MATH240, SUBJECT_BIO105, SUBJECT_DES110),
        sessions = listOf(
            Session("leo_mon_1", SUBJECT_MATH240.id, 1, TimeSpan(600, 690), "Euler 212"),
            Session("leo_tue_1", SUBJECT_BIO105.id, 2, TimeSpan(570, 660), "Hall B2"),
            Session("leo_wed_1", SUBJECT_MATH240.id, 3, TimeSpan(570, 660), "Euler 212"),
            Session("leo_wed_2", SUBJECT_BIO105.id, 3, TimeSpan(675, 750), "Hall B2"),
            // Free 12:30–13:30 (750..810)
            Session("leo_wed_3", SUBJECT_DES110.id, 3, TimeSpan(810, 900), "Studio 3B"),
            Session("leo_thu_1", SUBJECT_BIO105.id, 4, TimeSpan(810, 885), "Hall B2"),
            Session("leo_fri_1", SUBJECT_MATH240.id, 5, TimeSpan(660, 750), "Euler 212"),
        ),
        days = DAY_HOURS,
        appearance = appearance,
        cycle = WeekCycle(weeks = 2, anchorDate = TERM_START),
        purpose = TimetablePurpose.COLLEGE,
        progress = ProgressMode.OFF,
        person = LEO_NAME,
    )

    private fun buildThreads(heroTime: LocalDateTime, zone: ZoneId): Map<String, List<ChatMessage>> {
        val heroDate = heroTime.toLocalDate()
        val heroEpochMs = heroTime.atZone(zone).toInstant().toEpochMilli()
        val until1400Ms = heroDate.atTime(14, 0).atZone(zone).toInstant().toEpochMilli()
        val until1330Ms = heroDate.atTime(13, 30).atZone(zone).toInstant().toEpochMilli()

        val coffeePin = MeetupPin(
            id = "showcase_pin_coffee",
            name = "Campus Coffee Lab",
            detail = "North Courtyard · Window bench",
            iconKey = "coffee",
            untilEpochMs = until1400Ms,
            note = "Grabbing iced matcha after DES 110 — join from 12:30!",
            spanStartMin = 750,
            spanEndMin = 840,
            kind = "meetup",
        )
        val quadPin = MeetupPin(
            id = "showcase_pin_quad",
            name = "Main Quad Lawn",
            detail = "West Steps · Sunny benches",
            iconKey = "park",
            untilEpochMs = until1330Ms,
            note = "Quick prototype sketch review before my 13:30 studio.",
            spanStartMin = 750,
            spanEndMin = 810,
            kind = "meetup",
        )

        val groupMessages = listOf(
            ChatMessage(
                id = "sq_msg_1",
                threadId = GROUP_ID,
                senderId = SAMIRA_ACCOUNT_ID,
                createdAt = heroEpochMs - 22 * 60_000L,
                payload = ChatPayload(
                    type = "pin",
                    text = "Free 12:30–14:00 today — saving a table at Campus Coffee Lab!",
                    pin = coffeePin,
                ),
            ),
            ChatMessage(
                id = "sq_msg_2",
                threadId = GROUP_ID,
                senderId = OWNER_ACCOUNT_ID,
                createdAt = heroEpochMs - 18 * 60_000L,
                payload = ChatPayload(
                    type = "rsvp",
                    replyToPinId = coffeePin.id,
                    rsvp = "going",
                ),
            ),
            ChatMessage(
                id = "sq_msg_3",
                threadId = GROUP_ID,
                senderId = LEO_ACCOUNT_ID,
                createdAt = heroEpochMs - 14 * 60_000L,
                payload = ChatPayload(
                    type = "text",
                    text = "Count me in for the first hour — I have DES 110 at 13:30.",
                ),
            ),
            ChatMessage(
                id = "sq_msg_4",
                threadId = GROUP_ID,
                senderId = LEO_ACCOUNT_ID,
                createdAt = heroEpochMs - 11 * 60_000L,
                payload = ChatPayload(
                    type = "rsvp",
                    replyToPinId = coffeePin.id,
                    rsvp = "going",
                ),
            ),
            ChatMessage(
                id = "sq_msg_5",
                threadId = GROUP_ID,
                senderId = LEO_ACCOUNT_ID,
                createdAt = heroEpochMs - 8 * 60_000L,
                payload = ChatPayload(
                    type = "pin",
                    text = "Or we can sit outside on Main Quad Lawn if the sun holds!",
                    pin = quadPin,
                ),
            ),
            ChatMessage(
                id = "sq_msg_6",
                threadId = GROUP_ID,
                senderId = OWNER_ACCOUNT_ID,
                createdAt = heroEpochMs - 4 * 60_000L,
                payload = ChatPayload(
                    type = "text",
                    text = "See you both at 12:30 right after Prof. Chen wraps up!",
                ),
            ),
        )

        val samiraDmId = cc.xdan.tempo.account.ChatClient.dmThreadId(OWNER_ACCOUNT_ID, SAMIRA_ACCOUNT_ID)
        val leoDmId = cc.xdan.tempo.account.ChatClient.dmThreadId(OWNER_ACCOUNT_ID, LEO_ACCOUNT_ID)

        val samiraDmPin = coffeePin.copy(id = "showcase_pin_coffee_dm")
        val leoDmPin = quadPin.copy(id = "showcase_pin_quad_dm")

        val samiraDmMessages = listOf(
            ChatMessage(
                id = "sam_dm_1",
                threadId = samiraDmId,
                senderId = SAMIRA_ACCOUNT_ID,
                createdAt = heroEpochMs - 20 * 60_000L,
                payload = ChatPayload(
                    type = "pin",
                    text = "Meet at Campus Coffee Lab during our 12:30–14:00 free?",
                    pin = samiraDmPin,
                ),
            ),
            ChatMessage(
                id = "sam_dm_2",
                threadId = samiraDmId,
                senderId = OWNER_ACCOUNT_ID,
                createdAt = heroEpochMs - 15 * 60_000L,
                payload = ChatPayload(
                    type = "rsvp",
                    replyToPinId = samiraDmPin.id,
                    rsvp = "going",
                ),
            ),
        )

        val leoDmMessages = listOf(
            ChatMessage(
                id = "leo_dm_1",
                threadId = leoDmId,
                senderId = LEO_ACCOUNT_ID,
                createdAt = heroEpochMs - 10 * 60_000L,
                payload = ChatPayload(
                    type = "pin",
                    text = "Hanging out on Main Quad Lawn 12:30–13:30!",
                    pin = leoDmPin,
                ),
            ),
        )

        return mapOf(
            GROUP_ID to groupMessages,
            samiraDmId to samiraDmMessages,
            leoDmId to leoDmMessages,
        )
    }
}
