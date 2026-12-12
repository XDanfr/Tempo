package cc.xdan.tempo.ui

import android.graphics.Bitmap
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.padding
import androidx.compose.material3.Scaffold
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.ChatMessage
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.MeetupPin
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.ui.map.LONDON_CENTRE
import cc.xdan.tempo.ui.map.MapPickerScreen
import cc.xdan.tempo.ui.map.SAMPLE_PLACES
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDateTime

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h1080dp-xxhdpi")
class FriendsPreviewRenderTest {
    @get:Rule val rule = createComposeRule()

    @Test
    fun rendersPopulatedFriendsAndGroups() {
        rule.setContent { FriendsPopulatedPreview() }
        rule.waitForIdle()
        rule.onAllNodesWithText("Meet-ups").onFirst().assertExists()
        rule.onNodeWithText("Leo").assertExists()
        rule.onNodeWithText("Sam").assertExists()
        rule.onNodeWithText("Study group").assertExists()

        val out = File("build/compose-preview/friends_populated.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(qualifiers = "w360dp-h820dp-xxhdpi")
    fun rendersFriendProfile() {
        rule.setContent { FriendProfilePreview() }
        rule.waitForIdle()
        rule.onNodeWithText("Sam").assertExists()
        rule.onNodeWithText("View timetable").assertExists()

        val out = File("build/compose-preview/friend_profile.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(qualifiers = "w360dp-h880dp-xxhdpi")
    fun rendersNowHomeRedesign() {
        val physics = Subject("s1", "Physics", 0xFFD4C4FF, SubjectIcon.SCIENCE, "S11")
        val music = Subject("s2", "Music Production", 0xFFFFB4C8, SubjectIcon.MUSIC, "M21")
        val timetable = Timetable(
            name = "Dan College",
            onboarded = true,
            progress = ProgressMode.STREAKS,
            days = listOf(DayHours(4, TimeSpan(540, 1000))),
            subjects = listOf(physics, music),
            sessions = listOf(
                Session("p1", "s1", 4, TimeSpan(650, 740), "S11"),
                Session("p2", "s2", 4, TimeSpan(890, 980), "M21"),
            ),
        )
        val samTt = timetable.copy(person = "Sam", sessions = listOf(Session("p3", "s2", 4, TimeSpan(650, 740), "M21")))
        val now = LocalDateTime.of(2026, 12, 10, 11, 24)
        ChatClient.threads["g1"] = listOf(
            ChatMessage(
                id = "m1",
                threadId = "g1",
                senderId = "1",
                createdAt = System.currentTimeMillis() - 120_000L,
                payload = ChatPayload(
                    type = "pin",
                    text = "Window table before Physics!",
                    pin = MeetupPin(
                        id = "pin1",
                        name = "Library Café 3F",
                        untilEpochMs = System.currentTimeMillis() + 5_400_000L,
                        note = "Window table before Physics!",
                    ),
                ),
            ),
        )
        rule.setContent {
            TempoTheme(Appearance(preset = ThemePreset.FOREST, mode = ThemeMode.DARK)) {
                Scaffold { padding ->
                    Box(Modifier.padding(padding).fillMaxSize()) {
                        HomeScreen(
                            timetable = timetable,
                            now = now,
                            profileName = "Dan",
                            people = listOf("Sam" to samTt),
                            openSchedule = {},
                            openWeek = {},
                            openProfile = {},
                            openFriends = {},
                            edit = {},
                            editFree = {},
                            editBreak = {},
                        )
                        FloatingNavBar(Destination.NOW, {}, Modifier.align(Alignment.BottomCenter))
                    }
                }
            }
        }
        rule.waitForIdle()
        rule.onNodeWithText("Morning, Dan").assertExists()
        rule.onNodeWithText("Today's rhythm").assertExists()

        val out = File("build/compose-preview/now_home.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(qualifiers = "w360dp-h840dp-xxhdpi")
    fun rendersMapPickerRedesign() {
        rule.setContent {
            TempoTheme(Appearance(preset = ThemePreset.FOREST, mode = ThemeMode.DARK)) {
                MapPickerScreen(
                    favourites = SAMPLE_PLACES + listOf(LONDON_CENTRE.copy(name = "Student Union", isFavourite = true)),
                    onPlacePicked = {},
                    onDismiss = {},
                )
            }
        }
        rule.waitForIdle()
        rule.onNodeWithText("Pick a spot").assertExists()
        rule.onNodeWithText("Favourite spots").assertExists()

        val out = File("build/compose-preview/map_picker.png").apply { parentFile?.mkdirs() }
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }
}
