package cc.xdan.tempo.ui

import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onRoot
import androidx.compose.ui.test.captureToImage
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.showcase.ShowcaseConfig
import cc.xdan.tempo.showcase.ShowcaseFixtures
import cc.xdan.tempo.showcase.ShowcaseHooks
import cc.xdan.tempo.showcase.ShowcaseSession
import org.junit.After
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w344dp-h882dp-xxhdpi")
class ExpressiveMakeoverPreviewTest {
    @get:Rule val rule = createComposeRule()

    private lateinit var session: ShowcaseSession

    @Before
    fun setUp() {
        ShowcaseHooks.activate(
            ShowcaseConfig(
                enabled = true,
                fixedTime = ShowcaseFixtures.DEFAULT_HERO_TIME,
                themePreset = ThemePreset.FOREST,
                themeMode = ThemeMode.DARK,
            ),
        )
        session = ShowcaseHooks.session!!
    }

    @After
    fun tearDown() {
        ShowcaseHooks.reset()
        TempoClock.reset()
    }

    private fun save(name: String, mode: ThemeMode = ThemeMode.DARK, content: @Composable () -> Unit) {
        val appearance = Appearance(preset = ThemePreset.FOREST, mode = mode)
        rule.setContent {
            TempoTheme(appearance) {
                content()
            }
        }
        rule.waitForIdle()
        val out = File("build/compose-preview/$name.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    private fun people() = session.collection.timetables
        .filter { it.id != session.collection.activeId && it.timetable.person != null }
        .map { it.timetable.person!! to it.timetable }

    @Test
    fun renderNowDark() = save("now_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                HomeScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    profileName = session.collection.profileName,
                    people = people(),
                    openSchedule = {},
                    openWeek = {},
                    openProfile = {},
                    openFriends = {},
                    edit = {},
                    editFree = {},
                    editBreak = {},
                    groups = session.groupSnapshots,
                    collection = session.collection,
                )
                FloatingNavBar(Destination.NOW, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderNowLight() = save("now_light", ThemeMode.LIGHT) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                HomeScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    profileName = session.collection.profileName,
                    people = people(),
                    openSchedule = {},
                    openWeek = {},
                    openProfile = {},
                    openFriends = {},
                    edit = {},
                    editFree = {},
                    editBreak = {},
                    groups = session.groupSnapshots,
                    collection = session.collection,
                )
                FloatingNavBar(Destination.NOW, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderScheduleDayDark() = save("schedule_day_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                TimetableHubScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    selectedDate = ShowcaseFixtures.DEFAULT_HERO_TIME.toLocalDate(),
                    selectDate = {},
                    isWeekView = false,
                    setIsWeekView = {},
                    people = people(),
                    groups = session.groupSnapshots,
                    editSession = {},
                    editFree = { _, _ -> },
                    editBreak = {},
                    checkIn = { _, _, _ -> },
                    onTopChanged = {},
                    openSubjects = {},
                )
                FloatingNavBar(Destination.TIMETABLE, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderScheduleDayLight() = save("schedule_day_light", ThemeMode.LIGHT) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                TimetableHubScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    selectedDate = ShowcaseFixtures.DEFAULT_HERO_TIME.toLocalDate(),
                    selectDate = {},
                    isWeekView = false,
                    setIsWeekView = {},
                    people = people(),
                    groups = session.groupSnapshots,
                    editSession = {},
                    editFree = { _, _ -> },
                    editBreak = {},
                    checkIn = { _, _, _ -> },
                    onTopChanged = {},
                    openSubjects = {},
                )
                FloatingNavBar(Destination.TIMETABLE, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderWeekOverviewDark() = save("week_overview_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                TimetableHubScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    selectedDate = ShowcaseFixtures.DEFAULT_HERO_TIME.toLocalDate(),
                    selectDate = {},
                    isWeekView = true,
                    setIsWeekView = {},
                    people = people(),
                    groups = session.groupSnapshots,
                    editSession = {},
                    editFree = { _, _ -> },
                    editBreak = {},
                    checkIn = { _, _, _ -> },
                    onTopChanged = {},
                    openSubjects = {},
                )
                FloatingNavBar(Destination.TIMETABLE, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderLibraryDark() = save("library_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                LibraryScreen(session.collection.active, readOnly = false) { _, _ -> }
                FloatingNavBar(Destination.LIBRARY, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderProfileDark() = save("profile_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                ProfileScreen(
                    timetable = session.collection.active,
                    profileName = session.collection.profileName,
                    setProfileName = {},
                    collection = session.collection,
                    openSettings = {},
                )
                FloatingNavBar(Destination.YOU, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    fun renderSettingsDark() = save("settings_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                SettingsScreen(
                    timetable = session.collection.active,
                    update = {},
                    profileName = session.collection.profileName,
                )
            }
        }
    }

    @Test
    fun renderMeetupsDark() = save("meetups_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                FriendsScreen(
                    timetable = session.collection.active,
                    collection = session.collection,
                    profileName = session.collection.profileName,
                    openTimetable = {},
                    openProfile = {},
                    mode = SocialTabMode.MEETUPS,
                    previewAccount = session.account,
                    previewSnapshot = session.socialSnapshot,
                    previewShared = true,
                )
                FloatingNavBar(Destination.MEETUPS, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    @Config(qualifiers = "w680dp-h820dp-xxhdpi")
    fun renderLibraryUnfoldedDark() = save("library_unfolded_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                LibraryScreen(session.collection.active, readOnly = false) { _, _ -> }
                FloatingNavBar(Destination.LIBRARY, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }

    @Test
    @Config(qualifiers = "w680dp-h820dp-xxhdpi")
    fun renderNowUnfoldedDark() = save("now_unfolded_dark", ThemeMode.DARK) {
        Scaffold { padding ->
            Box(Modifier.padding(padding).fillMaxSize()) {
                HomeScreen(
                    timetable = session.collection.active,
                    now = ShowcaseFixtures.DEFAULT_HERO_TIME,
                    profileName = session.collection.profileName,
                    people = people(),
                    openSchedule = {},
                    openWeek = {},
                    openProfile = {},
                    openFriends = {},
                    edit = {},
                    editFree = {},
                    editBreak = {},
                    groups = session.groupSnapshots,
                    collection = session.collection,
                )
                FloatingNavBar(Destination.NOW, {}, Modifier.align(Alignment.BottomCenter))
            }
        }
    }
}
