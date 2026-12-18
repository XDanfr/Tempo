package cc.xdan.tempo

import android.content.Intent
import androidx.compose.ui.test.junit4.createEmptyComposeRule
import androidx.compose.ui.test.onAllNodesWithText
import androidx.compose.ui.test.onNodeWithText
import androidx.work.Configuration as WorkConfiguration
import androidx.work.WorkManager
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.SavedTimetable
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Rule
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class MainActivityDeepLinkTest {
    @get:Rule
    val composeRule = createEmptyComposeRule()

    @Test
    fun launchingWithNonActiveTimetableAndFutureDateSwitchesTimetableAndKeepsFutureDate() {
        val context = RuntimeEnvironment.getApplication()
        if (!WorkManager.isInitialized()) {
            WorkManager.initialize(context, WorkConfiguration.Builder().build())
        }
        val today = LocalDate.now()
        val futureDate = today.plusDays(2)
        val todayDow = today.dayOfWeek.value
        val futureDow = futureDate.dayOfWeek.value

        val firstTimetable = Timetable(
            name = "Primary Schedule",
            onboarded = true,
            subjects = listOf(Subject("hist", "World History")),
            sessions = listOf(Session("s1", "hist", todayDow, TimeSpan(540, 600))),
            days = listOf(DayHours(todayDow, TimeSpan(540, 900)), DayHours(futureDow, TimeSpan(540, 900))),
        )
        val secondTimetable = Timetable(
            name = "Secondary Schedule",
            onboarded = true,
            subjects = listOf(
                Subject("bio", "Cell Biology"),
                Subject("quantum", "Quantum Computing"),
            ),
            sessions = listOf(
                Session("s2", "bio", todayDow, TimeSpan(540, 600)),
                Session("s3", "quantum", futureDow, TimeSpan(600, 660)),
            ),
            days = listOf(DayHours(todayDow, TimeSpan(540, 900)), DayHours(futureDow, TimeSpan(540, 900))),
        )

        val repo = TimetableRepository(context)
        runBlocking {
            repo.updateCollection {
                TimetableCollection(
                    activeId = "first",
                    timetables = listOf(
                        SavedTimetable("first", firstTimetable),
                        SavedTimetable("second", secondTimetable),
                    ),
                )
            }
        }

        val intent = Intent(context, MainActivity::class.java).apply {
            putExtra("widgetTimetableId", "second")
            putExtra("openDestination", "TIMETABLE")
            putExtra("openScheduleDate", futureDate.toString())
        }

        val controller = Robolectric.buildActivity(MainActivity::class.java, intent).setup()
        try {
            composeRule.waitUntil(timeoutMillis = 10_000L) {
                composeRule.onAllNodesWithText("Secondary Schedule").fetchSemanticsNodes().isNotEmpty() &&
                    composeRule.onAllNodesWithText("Quantum Computing").fetchSemanticsNodes().isNotEmpty()
            }
            composeRule.onNodeWithText("Secondary Schedule").assertExists()
            composeRule.onNodeWithText("Quantum Computing").assertExists()

            val activeId = runBlocking { repo.collection.first().activeId }
            assertEquals("second", activeId)
        } finally {
            controller.pause().stop().destroy()
        }
    }
}
