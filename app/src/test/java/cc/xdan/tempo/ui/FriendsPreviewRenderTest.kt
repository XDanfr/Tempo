package cc.xdan.tempo.ui

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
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
import cc.xdan.tempo.design.TempoTheme
import cc.xdan.tempo.design.presetColorScheme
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
import cc.xdan.tempo.showcase.ShowcaseConfig
import cc.xdan.tempo.showcase.ShowcaseFixtures
import cc.xdan.tempo.showcase.ShowcaseHooks
import cc.xdan.tempo.ui.map.LONDON_CENTRE
import cc.xdan.tempo.ui.map.MapPickerScreen
import cc.xdan.tempo.ui.map.SAMPLE_PLACES
import cc.xdan.tempo.widgets.WidgetConfig
import cc.xdan.tempo.widgets.WidgetSizeSpec
import cc.xdan.tempo.widgets.buildWidgetSnapshot
import cc.xdan.tempo.widgets.mapToRenderModel
import cc.xdan.tempo.widgets.renderWidgetRemoteViews
import cc.xdan.tempo.widgets.resolveWidgetPalette
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertTrue
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.time.LocalDateTime
import java.time.ZoneId

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w360dp-h1080dp-xxhdpi")
class FriendsPreviewRenderTest {
    @get:Rule val rule = createComposeRule()

    @After
    fun tearDownShowcase() {
        ShowcaseHooks.reset()
    }

    private fun previewOutputFile(fileName: String): File {
        val dir = System.getProperty("tempo.preview.outputDir")
            ?.takeIf { it.isNotBlank() }
            ?: "build/compose-preview"
        return File(dir, fileName).apply { parentFile?.mkdirs() }
    }

    private fun saveRootCapture(fileName: String) {
        val out = previewOutputFile(fileName)
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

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

        val out = previewOutputFile("map_picker.png")
        val bitmap = rule.onRoot().captureToImage().asAndroidBitmap()
        out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
    }

    @Test
    @Config(qualifiers = "w360dp-h840dp-xxhdpi")
    fun rendersEncryptedChatForestDark() {
        renderShowcaseChat(ThemePreset.FOREST, ThemeMode.DARK, "chat_thread_forest_dark.png")
    }

    @Test
    @Config(qualifiers = "w360dp-h840dp-xxhdpi")
    fun rendersEncryptedChatOceanDark() {
        renderShowcaseChat(ThemePreset.OCEAN, ThemeMode.DARK, "chat_thread_ocean_dark.png")
    }

    @Test
    @Config(qualifiers = "w360dp-h840dp-xxhdpi")
    fun rendersMeetupPinPickerVioletDark() {
        rule.setContent {
            TempoTheme(Appearance(preset = ThemePreset.VIOLET, mode = ThemeMode.DARK)) {
                MapPickerScreen(
                    favourites = SAMPLE_PLACES + listOf(LONDON_CENTRE.copy(name = "Campus Coffee Lab", isFavourite = true)),
                    onPlacePicked = {},
                    onDismiss = {},
                )
            }
        }
        rule.waitForIdle()
        rule.onNodeWithText("Pick a spot").assertExists()
        saveRootCapture("map_picker_violet_dark.png")
    }

    @Test
    @Config(qualifiers = "w360dp-h880dp-xxhdpi")
    fun rendersGroupDetailForestDark() {
        renderShowcaseGroup(ThemePreset.FOREST, ThemeMode.DARK, "group_detail_forest_dark.png")
    }

    @Test
    @Config(qualifiers = "w360dp-h880dp-xxhdpi")
    fun rendersGroupDetailAmberLight() {
        renderShowcaseGroup(ThemePreset.AMBER, ThemeMode.LIGHT, "group_detail_amber_light.png")
    }

    @Test
    fun rendersGlanceWidgetsAcrossSizesAndPresets() = runBlocking {
        val bundle = ShowcaseFixtures.build(
            heroTime = ShowcaseFixtures.DEFAULT_HERO_TIME,
            themePreset = ThemePreset.FOREST,
            themeMode = ThemeMode.DARK,
        )
        val timetable = bundle.session.collection.timetables.first().timetable
        val zone = ZoneId.of("Europe/London")
        val heroZoned = ShowcaseFixtures.DEFAULT_HERO_TIME.atZone(zone)
        val snapshot = buildWidgetSnapshot(
            timetable = timetable,
            config = WidgetConfig(showLocation = true),
            now = heroZoned,
            appWidgetId = 1,
            timetableId = ShowcaseFixtures.PRIMARY_TIMETABLE_ID,
            streaksEnabled = true,
        )

        data class WidgetCaptureSpec(
            val fileName: String,
            val widthDp: Int,
            val heightDp: Int,
            val preset: ThemePreset,
            val dark: Boolean,
        )

        val specs = listOf(
            WidgetCaptureSpec("widget_expanded_forest_dark.png", 360, 340, ThemePreset.FOREST, true),
            WidgetCaptureSpec("widget_wide_ocean_dark.png", 360, 184, ThemePreset.OCEAN, true),
            WidgetCaptureSpec("widget_square_violet_dark.png", 200, 210, ThemePreset.VIOLET, true),
            WidgetCaptureSpec("widget_compact_amber_light.png", 280, 84, ThemePreset.AMBER, false),
        )

        val scale = 3
        val baseContext = RuntimeEnvironment.getApplication().createConfigurationContext(
            Configuration().apply {
                densityDpi = 160 * scale
                fontScale = 1f
            },
        )

        for (spec in specs) {
            val scheme = presetColorScheme(spec.preset, spec.dark)
            val palette = resolveWidgetPalette(
                scheme = scheme,
                dark = spec.dark,
                subjectArgb = snapshot.accent.subjectArgb,
                useSubjectAccents = true,
                isTerminal = snapshot.isTerminal,
            )
            val model = mapToRenderModel(
                snapshot = snapshot,
                sizeSpec = WidgetSizeSpec(spec.widthDp.toFloat(), spec.heightDp.toFloat(), 1f),
            )
            val remoteViews = renderWidgetRemoteViews(
                context = baseContext,
                model = model,
                palette = palette,
                scheme = scheme,
                dark = spec.dark,
                useSubjectAccents = true,
                interactive = false,
            )
            val root = remoteViews.apply(baseContext, FrameLayout(baseContext))
            Robolectric.buildActivity(Activity::class.java).setup().get().setContentView(root)
            val widthPx = spec.widthDp * scale
            val heightPx = spec.heightDp * scale
            root.measure(
                View.MeasureSpec.makeMeasureSpec(widthPx, View.MeasureSpec.EXACTLY),
                View.MeasureSpec.makeMeasureSpec(heightPx, View.MeasureSpec.EXACTLY),
            )
            root.layout(0, 0, widthPx, heightPx)
            val bitmap = Bitmap.createBitmap(widthPx, heightPx, Bitmap.Config.ARGB_8888)
            root.draw(Canvas(bitmap))

            val out = previewOutputFile(spec.fileName)
            out.outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
            assertTrue("Expected non-empty widget capture ${spec.fileName}", out.length() > 0L)
        }
    }

    private fun renderShowcaseChat(preset: ThemePreset, mode: ThemeMode, fileName: String) {
        ShowcaseHooks.activate(
            ShowcaseConfig(
                enabled = true,
                fixedTime = ShowcaseFixtures.DEFAULT_HERO_TIME,
                themePreset = preset,
                themeMode = mode,
            ),
        )
        val session = requireNotNull(ShowcaseHooks.session)
        val primary = session.collection.timetables.first().timetable
        val group = session.socialSnapshot.groups.first()
        val memberNames = group.members.associate { it.accountId to (it.displayName ?: it.entry.name) }
        val memberTimetables = session.groupSnapshots.first().members

        rule.setContent {
            TempoTheme(Appearance(preset = preset, mode = mode)) {
                MeetupThreadDialog(
                    threadId = group.id,
                    title = group.name,
                    subtitle = "${group.members.size} members · Encrypted",
                    account = session.account,
                    memberNames = memberNames,
                    memberTimetables = memberTimetables,
                    timetable = primary,
                    snapshot = session.socialSnapshot,
                    asDialog = false,
                    onDismiss = {},
                )
            }
        }
        rule.waitForIdle()
        rule.onAllNodesWithText(ShowcaseFixtures.GROUP_NAME).onFirst().assertExists()
        saveRootCapture(fileName)
    }

    private fun renderShowcaseGroup(preset: ThemePreset, mode: ThemeMode, fileName: String) {
        ShowcaseHooks.activate(
            ShowcaseConfig(
                enabled = true,
                fixedTime = ShowcaseFixtures.DEFAULT_HERO_TIME,
                themePreset = preset,
                themeMode = mode,
            ),
        )
        val session = requireNotNull(ShowcaseHooks.session)
        val primary = session.collection.timetables.first().timetable
        val group = session.socialSnapshot.groups.first()

        rule.setContent {
            TempoTheme(Appearance(preset = preset, mode = mode)) {
                GroupDetailDialog(
                    group = group,
                    account = session.account,
                    timetable = primary,
                    collection = session.collection,
                    profileName = ShowcaseFixtures.OWNER_NAME,
                    snapshot = session.socialSnapshot,
                    onOpenThread = {},
                    onOpenMemberTimetable = {},
                    onDropPin = {},
                    onGroupChanged = {},
                    asDialog = false,
                    onDismiss = {},
                )
            }
        }
        rule.waitForIdle()
        rule.onAllNodesWithText(ShowcaseFixtures.GROUP_NAME).onFirst().assertExists()
        saveRootCapture(fileName)
    }
}
