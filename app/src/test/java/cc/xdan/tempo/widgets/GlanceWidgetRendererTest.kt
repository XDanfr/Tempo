package cc.xdan.tempo.widgets

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.view.ViewGroup
import android.widget.Chronometer
import android.widget.FrameLayout
import android.widget.TextView
import cc.xdan.tempo.R
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import kotlinx.coroutines.flow.first
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotNull
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.LooperMode
import java.time.ZoneId
import java.time.ZonedDateTime

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [26, 35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@LooperMode(LooperMode.Mode.LEGACY)
class GlanceWidgetRendererTest {
    private val zone = ZoneId.of("Europe/London")
    private val now = ZonedDateTime.of(2026, 10, 12, 10, 15, 0, 0, zone)

    private val table = Timetable(
        onboarded = true,
        subjects = listOf(
            Subject("physics", "Physics", icon = SubjectIcon.PHYSICS, colour = 0xFFE5E9A8, location = "Room 301"),
            Subject("art", "Art & Design", icon = SubjectIcon.ART, colour = 0xFFF2C4B2, location = "Studio B"),
            Subject("cs", "Computer Science", icon = SubjectIcon.CODE, colour = 0xFFA2DFFF, location = "Lab 1"),
        ),
        sessions = listOf(
            Session("a", "physics", 1, TimeSpan(600, 660)), // 10:00-11:00
            Session("b", "art", 1, TimeSpan(675, 735)),     // 11:15-12:15
            Session("c", "cs", 1, TimeSpan(750, 810)),      // 12:30-13:30
            Session("d", "art", 2, TimeSpan(600, 660)),
        ),
        breaks = listOf(ScheduledBreak("pause", "Short break", listOf(1), TimeSpan(660, 675), BreakKind.BREAK)),
        days = listOf(DayHours(1, TimeSpan(540, 900)), DayHours(2, TimeSpan(540, 900))),
    )

    private fun flattenViews(view: View): List<View> = listOf(view) + if (view is ViewGroup) {
        (0 until view.childCount).flatMap { flattenViews(view.getChildAt(it)) }
    } else {
        emptyList()
    }

    private suspend fun inflateAndMeasure(
        snapshot: WidgetSnapshot,
        widthDp: Int,
        heightDp: Int,
        fontScale: Float = 1f,
        dark: Boolean = false,
        useSubjectAccents: Boolean = true,
    ): List<View> {
        val context = RuntimeEnvironment.getApplication().createConfigurationContext(
            Configuration().apply {
                densityDpi = 160
                this.fontScale = fontScale
            },
        )
        val scheme = presetColorScheme(ThemePreset.FOREST, dark)
        val palette = resolveWidgetPalette(scheme, dark, snapshot.accent.subjectArgb, useSubjectAccents, snapshot.isTerminal)
        val model = mapToRenderModel(snapshot, WidgetSizeSpec(widthDp.toFloat(), heightDp.toFloat(), fontScale))
        val remoteViews = renderWidgetRemoteViews(
            context = context,
            model = model,
            palette = palette,
            scheme = scheme,
            dark = dark,
            useSubjectAccents = useSubjectAccents,
            interactive = true,
        )
        val root = remoteViews.apply(context, FrameLayout(context))
        Robolectric.buildActivity(Activity::class.java).setup().get().setContentView(root)
        root.measure(
            View.MeasureSpec.makeMeasureSpec(widthDp, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(heightDp, View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, widthDp, heightDp)
        root.draw(Canvas(Bitmap.createBitmap(widthDp, heightDp, Bitmap.Config.ARGB_8888)))
        return flattenViews(root)
    }

    @Test
    fun rendersAllCanonicalSizesWithFittedDurationCheckInAndPrivacy() = runBlocking {
        val config = WidgetConfig(showLocation = false)
        val snapshot = buildWidgetSnapshot(table, config, now, appWidgetId = 1, timetableId = "local", streaksEnabled = true)

        val sizes = listOf(140 to 56, 280 to 84, 200 to 210, 360 to 184, 360 to 340, 180 to 420)
        for ((w, h) in sizes) {
            val views = inflateAndMeasure(snapshot, w, h)
            val texts = views.filterIsInstance<TextView>().map { it.text.toString() }
            assertTrue("$w×$h missing Physics: $texts", texts.contains("Physics"))
            assertFalse("$w×$h leaked hidden room: $texts", texts.any { it.contains("Room 301") })
            assertTrue("$w×$h must not use Chronometer", views.filterIsInstance<Chronometer>().isEmpty())

            val timer = views.filterIsInstance<TextView>().firstOrNull { it.text.toString().contains("45m") }
            assertNotNull("$w×$h missing fitted 45m timer: $texts", timer)
            assertTrue("$w×$h clipped timer bounds", timer!!.width > 0 && timer.height > 0)

            if (w == 360 && h >= 184) {
                assertTrue("$w×$h missing Check in button: $texts", texts.contains("Check in"))
            }
            if (w == 360 && h == 340) {
                assertTrue("$w×$h missing agenda entries: $texts", texts.contains("Short break") && texts.contains("Art & Design"))
            }
        }
    }

    @Test
    fun rendersAllEdgeAndTerminalStatesAtLargeFontScaleWithoutErrors() = runBlocking {
        val emptyTable = table.copy(sessions = emptyList(), breaks = emptyList())
        val weekDoneTable = table.copy(sessions = listOf(Session("a", "physics", 1, TimeSpan(600, 660))))
        val cases = listOf(
            buildWidgetSnapshot(table, WidgetConfig(), now.withHour(8).withMinute(30), 1, "local"),
            buildWidgetSnapshot(table, WidgetConfig(), now.withHour(11).withMinute(5), 1, "local"),
            buildWidgetSnapshot(table.copy(breaks = emptyList()), WidgetConfig(showFreePeriods = true), now.withHour(11).withMinute(5), 1, "local"),
            buildWidgetSnapshot(table, WidgetConfig(pauseAfterLastLesson = true), now.withHour(18), 1, "local"),
            buildWidgetSnapshot(weekDoneTable, WidgetConfig(), now.plusDays(2), 1, "local"),
            buildWidgetSnapshot(emptyTable, WidgetConfig(), now, 1, "local"),
            buildWidgetSnapshot(table.copy(onboarded = false), WidgetConfig(), now, 1, "local"),
            buildWidgetSnapshot(null, WidgetConfig(), now, 1, "local"),
        )
        for (snapshot in cases) {
            for ((w, h) in listOf(140 to 56, 200 to 210, 360 to 184, 360 to 340)) {
                val views = inflateAndMeasure(snapshot, w, h, fontScale = 1.5f, dark = true)
                val texts = views.filterIsInstance<TextView>().map { it.text.toString() }
                assertTrue("${snapshot.phase} $w×$h missing title ${snapshot.title}: $texts", texts.contains(snapshot.title))
                val timers = views.filterIsInstance<TextView>().filter {
                    val t = it.text.toString()
                    t == snapshot.countdown?.formatted || t == snapshot.countdown?.inlineText
                }
                if (snapshot.countdown != null) {
                    assertTrue("${snapshot.phase} $w×$h missing countdown text", timers.isNotEmpty())
                    assertTrue(timers.all { it.width > 0 && it.height > 0 })
                }
            }
        }
    }

    @Test
    fun applyWidgetCheckInUpdatesRepositoryState() = runBlocking {
        val context = RuntimeEnvironment.getApplication()
        val repo = TimetableRepository(context)
        repo.updateCollection { TimetableCollection(activeId = "local", timetables = listOf(cc.xdan.tempo.model.SavedTimetable("local", table))) }

        applyWidgetCheckIn(context, "local", "a", "2026-10-12", checkedIn = true)
        val afterCheck = repo.collection.first().active.checkIns
        assertEquals(1, afterCheck.size)
        assertEquals("a", afterCheck.single().sessionId)

        applyWidgetCheckIn(context, "local", "a", "2026-10-12", checkedIn = false)
        val afterUncheck = repo.collection.first().active.checkIns
        assertTrue(afterUncheck.isEmpty())
    }
}
