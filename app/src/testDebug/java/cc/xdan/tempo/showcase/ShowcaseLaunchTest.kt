package cc.xdan.tempo.showcase

import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.ui.graphics.asAndroidBitmap
import androidx.compose.ui.test.captureToImage
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onFirst
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.onRoot
import androidx.work.Configuration as WorkConfiguration
import androidx.work.WorkManager
import cc.xdan.tempo.MainActivity
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.TempoClock
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.After
import org.junit.Assert.assertFalse
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35], qualifiers = "w390dp-h844dp-xxhdpi")
class ShowcaseLaunchTest {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    @Before
    fun setUp() {
        val context = RuntimeEnvironment.getApplication()
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(context, WorkConfiguration.Builder().build())
        }
    }

    @After
    fun tearDown() {
        ShowcaseHooks.reset()
        TempoClock.reset()
    }

    private fun launchShowcase(destination: String, weekView: Boolean = false) =
        Robolectric.buildActivity(
            MainActivity::class.java,
            Intent(RuntimeEnvironment.getApplication(), MainActivity::class.java).apply {
                putExtra("showcase", true)
                putExtra("fixedTime", "2026-10-14T10:25:00")
                putExtra("theme", "FOREST")
                putExtra("darkMode", true)
                putExtra("openDestination", destination)
                putExtra("weekView", weekView)
            },
        ).setup()

    private fun captureIfDirAvailable(filename: String) {
        val dir = File("/tmp")
        if (dir.exists() && dir.canWrite()) {
            val bitmap = composeRule.onRoot().captureToImage().asAndroidBitmap()
            File(dir, filename).outputStream().use { bitmap.compress(Bitmap.CompressFormat.PNG, 100, it) }
        }
    }

    @Test
    fun launchesTimetableWithActiveLessonWithoutMutatingDataStore() {
        val context = RuntimeEnvironment.getApplication()
        val persistedBefore = runBlocking { TimetableRepository(context).collection.first() }
        val controller = launchShowcase("TIMETABLE")
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("University — Autumn").fetchSemanticsNodes().isNotEmpty() &&
                    composeRule.onAllNodesWithText("CS 201", substring = true).fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onNodeWithText("University — Autumn").assertExists()
            assertTrue(TempoClock.isFrozen)
            captureIfDirAvailable("showcase_timetable_day.png")

            // Persisted DataStore must remain untouched (not overwritten by showcase timetable).
            val persistedAfter = runBlocking { TimetableRepository(context).collection.first() }
            org.junit.Assert.assertEquals(persistedBefore, persistedAfter)
            assertFalse(persistedAfter.active.name == "University — Autumn")
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun launchesNowTabWithHeroGreetingAndActiveLesson() {
        val controller = launchShowcase("NOW")
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("Nadia Lin", substring = true).fetchSemanticsNodes().isNotEmpty() ||
                    composeRule.onAllNodesWithText("CS 201", substring = true).fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onAllNodesWithText("CS 201", substring = true).onFirst().assertExists()
            captureIfDirAvailable("showcase_now.png")
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun launchesMeetupsTabWithStudioSquadAndActivePins() {
        val controller = launchShowcase("MEETUPS")
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("Studio Squad", substring = true).fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onAllNodesWithText("Studio Squad", substring = true).onFirst().assertExists()
            captureIfDirAvailable("showcase_meetups.png")
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun launchesFriendsTabWithPopulatedFriendsInsteadOfSignInPrompt() {
        val controller = launchShowcase("FRIENDS")
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("Samira Patel").fetchSemanticsNodes().isNotEmpty() &&
                    composeRule.onAllNodesWithText("Leo Chen").fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onNodeWithText("Samira Patel").assertExists()
            composeRule.onNodeWithText("Leo Chen").assertExists()
            captureIfDirAvailable("showcase_friends.png")
        } finally {
            controller.pause().stop().destroy()
        }
    }

    @Test
    fun launchesYouTabWithPopulatedProfileHandleAndStreak() {
        val controller = launchShowcase("YOU")
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("Nadia Lin").fetchSemanticsNodes().isNotEmpty() &&
                    composeRule.onAllNodesWithText("@nadia", substring = true).fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onNodeWithText("Nadia Lin").assertExists()
            composeRule.onAllNodesWithText("@nadia", substring = true).onFirst().assertExists()
            captureIfDirAvailable("showcase_you.png")
        } finally {
            controller.pause().stop().destroy()
        }
    }
}
