package cc.xdan.tempo.widgets

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.view.View
import android.widget.FrameLayout
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.DayHours
import cc.xdan.tempo.model.SavedTimetable
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import kotlinx.coroutines.runBlocking
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.Robolectric
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import org.robolectric.annotation.LooperMode
import java.io.File
import java.io.FileOutputStream
import java.time.ZoneId
import java.time.ZonedDateTime

@RunWith(RobolectricTestRunner::class)
@Config(sdk = [35])
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@LooperMode(LooperMode.Mode.LEGACY)
class FriendsWidgetRendererTest {
    private val zone = ZoneId.of("Europe/London")
    private val now = ZonedDateTime.of(2026, 10, 14, 10, 25, 0, 0, zone) // Wednesday 10:25

    private fun sampleCollection(): TimetableCollection {
        val cs = Subject("cs", "CS 201 · Algorithms", icon = SubjectIcon.CODE, colour = 0xFFBCEE95, location = "Gates 104")
        val des = Subject("des", "DES 110 · Studio", icon = SubjectIcon.ART, colour = 0xFFF4B8C9, location = "Studio 3B")
        val bio = Subject("bio", "BIO 105 · Neuroscience", icon = SubjectIcon.BIOLOGY, colour = 0xFFCDB8FF, location = "Hall B2")
        val days = listOf(DayHours(3, TimeSpan(540, 960)))

        val me = Timetable(
            onboarded = true,
            name = "University — Autumn",
            subjects = listOf(cs, des, bio),
            sessions = listOf(
                Session("m1", "cs", 3, TimeSpan(600, 660), location = "Gates 104"),
                Session("m2", "des", 3, TimeSpan(750, 810), location = "Studio 3B"),
            ),
            days = days,
        )
        val samira = Timetable(
            onboarded = true,
            name = "Samira",
            person = "Samira Patel",
            subjects = listOf(cs, des),
            sessions = listOf(
                Session("s1", "cs", 3, TimeSpan(600, 660), location = "Gates 104"),
                Session("s2", "des", 3, TimeSpan(750, 810), location = "Studio 3B"),
            ),
            days = days,
        )
        val leo = Timetable(
            onboarded = true,
            name = "Leo",
            person = "Leo Chen",
            subjects = listOf(bio),
            sessions = listOf(
                Session("l1", "bio", 3, TimeSpan(750, 810), location = "Hall B2"),
            ),
            days = days,
        )
        val maya = Timetable(
            onboarded = true,
            name = "Maya",
            person = "Maya Brooks",
            subjects = listOf(bio),
            sessions = listOf(
                Session("y1", "bio", 3, TimeSpan(600, 690), location = "Hall B2"),
            ),
            days = days,
        )
        return TimetableCollection(
            activeId = "me",
            timetables = listOf(
                SavedTimetable("me", me),
                SavedTimetable("samira", samira),
                SavedTimetable("leo", leo),
                SavedTimetable("maya", maya),
            ),
        )
    }

    private suspend fun renderAndDump(
        snapshot: FriendsWidgetSnapshot,
        widthDp: Int,
        heightDp: Int,
        dark: Boolean,
    ) {
        val context = RuntimeEnvironment.getApplication().createConfigurationContext(
            Configuration().apply {
                densityDpi = 160
                fontScale = 1f
            },
        )
        val scheme = presetColorScheme(ThemePreset.FOREST, dark)
        val rv = renderFriendsWidgetRemoteViews(
            context = context,
            snapshot = snapshot,
            sizeSpec = WidgetSizeSpec(widthDp.toFloat(), heightDp.toFloat(), 1f),
            scheme = scheme,
            dark = dark,
        )
        val root = rv.apply(context, FrameLayout(context))
        Robolectric.buildActivity(Activity::class.java).setup().get().setContentView(root)
        root.measure(
            View.MeasureSpec.makeMeasureSpec(widthDp, View.MeasureSpec.EXACTLY),
            View.MeasureSpec.makeMeasureSpec(heightDp, View.MeasureSpec.EXACTLY),
        )
        root.layout(0, 0, widthDp, heightDp)
        val bmp = Bitmap.createBitmap(widthDp, heightDp, Bitmap.Config.ARGB_8888)
        root.draw(Canvas(bmp))
        System.getenv("TEMPO_DUMP_WIDGET_DIR")?.takeIf { it.isNotBlank() }?.let { dirPath ->
            val dir = File(dirPath).apply { mkdirs() }
            val tag = "${widthDp}x${heightDp}_${if (dark) "dark" else "light"}"
            FileOutputStream(File(dir, "friends_widget_$tag.png")).use { out ->
                bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            }
        }
    }

    @Test
    fun rendersAllFourSizesAndDetectsSharedLessonAndFreeFriends() = runBlocking {
        val snap = buildFriendsWidgetSnapshot(sampleCollection(), now)
        assertEquals(FriendsHeroMode.TOGETHER_NOW, snap.mode)
        assertTrue(snap.headline.contains("Samira"))
        assertEquals(3, snap.rows.size)
        assertTrue(snap.rows.first().isWithYou)
        assertTrue(snap.rows.any { it.isFree && it.name == "Leo Chen" })

        val sizes = listOf(280 to 84, 200 to 210, 360 to 184, 360 to 340)
        for ((w, h) in sizes) {
            renderAndDump(snap, w, h, dark = true)
        }
        renderAndDump(snap, 360, 340, dark = false)
    }
}
