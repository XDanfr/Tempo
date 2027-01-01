package cc.xdan.tempo.ui

import android.content.Context
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Devices
import androidx.compose.material.icons.outlined.Key
import androidx.compose.material.icons.outlined.NewReleases
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.setValue
import androidx.compose.ui.test.assertIsDisplayed
import androidx.compose.ui.test.junit4.createComposeRule
import androidx.compose.ui.test.onNodeWithText
import androidx.compose.ui.test.performClick
import androidx.compose.ui.test.performScrollTo
import androidx.test.core.app.ApplicationProvider
import cc.xdan.tempo.model.SavedTimetable
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Before
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class WhatsNewTest {
    @get:Rule val rule = createComposeRule()

    private lateinit var context: Context

    @Before
    fun setUp() {
        context = ApplicationProvider.getApplicationContext()
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().clear().commit()
    }

    private fun collection(onboarded: Boolean): TimetableCollection = TimetableCollection(
        activeId = "t1",
        timetables = listOf(SavedTimetable("t1", Timetable(name = "School", onboarded = onboarded))),
    )

    @Test
    fun bundlesAndParsesReleasesJsonFromAndroidAssets() {
        val manifest = loadReleasesManifest(context)
        assertEquals(listOf("0.9.3", "0.9.2", "0.9.1", "0.9.0", "0.8.2", "0.8.1", "0.8.0"), manifest.releases.map { it.versionName })
        assertEquals(20, latestAndroidVersionCode(manifest))
        assertTrue(manifest.releases.first().highlightsForAndroid().isNotEmpty())
    }

    @Test
    fun filtersHighlightsForAndroidAndMapsUnknownIconsSafely() {
        val entry = ReleaseEntry(
            versionName = "0.9.0",
            androidVersionCode = 16,
            date = "2027-01-15",
            headline = "Sample",
            highlights = listOf(
                ReleaseHighlight("key", "Shared", "Both", "all"),
                ReleaseHighlight("devices", "Android only", "Widget", "android"),
                ReleaseHighlight("link", "Web only", "PWA", "web"),
            ),
        )
        assertEquals(listOf("Shared", "Android only"), entry.highlightsForAndroid().map { it.title })
        assertEquals(Icons.Outlined.Key, whatsNewIcon("key"))
        assertEquals(Icons.Outlined.Devices, whatsNewIcon("devices"))
        assertEquals(Icons.Outlined.NewReleases, whatsNewIcon("unknown_icon_key"))
        assertEquals("December 2026", formatReleaseMonthYear("2026-12-18"))
    }

    @Test
    fun suppressesAutoShowOnNewInstallButMarksSeen() {
        rule.setContent {
            WhatsNewOnUpdate(collection = collection(onboarded = false))
        }
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.3").assertDoesNotExist()
        val seen = context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).getInt("whatsNewSeen", 0)
        assertEquals(20, seen)
    }

    @Test
    fun autoShowsOnUpgradeAndPersistsSeenVersionOnDismiss() {
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().putInt("whatsNewSeen", 13).commit()

        rule.setContent {
            WhatsNewOnUpdate(collection = collection(onboarded = true))
        }
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.3").assertIsDisplayed()
        rule.onNodeWithText("Fix crash during update downloads").assertIsDisplayed()

        // Switch to 0.9.2 via version chip
        rule.onNodeWithText("0.9.2").performScrollTo().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.2").assertIsDisplayed()
        rule.onNodeWithText("Smoother expressive shapes & morphing").assertIsDisplayed()
        rule.onNodeWithText("Period-scoped Seasonal Touches").assertExists()

        // Switch to 0.8.1 via version chip
        rule.onNodeWithText("0.8.1").performScrollTo().performClick()
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.8.1").assertIsDisplayed()
        rule.onNodeWithText("Short /@handle friend links").assertIsDisplayed()

        // Dismiss via Got it button
        rule.onNodeWithText("Got it").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.8.1").assertDoesNotExist()
        val seen = context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).getInt("whatsNewSeen", 0)
        assertEquals(20, seen)
    }

    @Test
    fun reopensWhenForceOpenIsTrueEvenAfterSeen() {
        context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE).edit().putInt("whatsNewSeen", 20).commit()
        var forceOpen by mutableStateOf(false)

        rule.setContent {
            WhatsNewOnUpdate(
                collection = collection(onboarded = false),
                forceOpen = forceOpen,
                onDismiss = { forceOpen = false },
            )
        }
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.3").assertDoesNotExist()

        forceOpen = true
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.3").assertIsDisplayed()

        rule.onNodeWithText("Got it").performClick()
        rule.waitForIdle()
        rule.onNodeWithText("What's new in Tempo 0.9.3").assertDoesNotExist()
    }
}
