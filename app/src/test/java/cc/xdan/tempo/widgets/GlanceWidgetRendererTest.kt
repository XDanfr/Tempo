package cc.xdan.tempo.widgets

import android.app.Activity
import android.content.res.Configuration
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Rect
import android.graphics.Typeface
import android.text.TextUtils
import android.view.Gravity
import android.view.View
import android.view.ViewGroup
import android.widget.Chronometer
import android.widget.FrameLayout
import android.widget.TextView
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import cc.xdan.tempo.R
import cc.xdan.tempo.data.TimetableRepository
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.CheckIn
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
import org.junit.Assert.assertNotEquals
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
import kotlin.math.abs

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
        val bmp = Bitmap.createBitmap(widthDp, heightDp, Bitmap.Config.ARGB_8888)
        root.draw(Canvas(bmp))
        System.getenv("TEMPO_DUMP_WIDGET_DIR")?.takeIf { it.isNotBlank() }?.let { dirPath ->
            val dir = java.io.File(dirPath).apply { mkdirs() }
            val tag = "${widthDp}x${heightDp}_${if (dark) "dark" else "light"}"
            java.io.FileOutputStream(java.io.File(dir, "widget_$tag.png")).use { out ->
                bmp.compress(Bitmap.CompressFormat.PNG, 100, out)
            }
        }
        return flattenViews(root)
    }

    private fun assertOutfitTypeface(tv: TextView, label: String) {
        val tf = tv.typeface
        assertNotNull("$label typeface must not be null", tf)
        assertNotEquals("$label fell back to Typeface.DEFAULT", Typeface.DEFAULT, tf)
        assertNotEquals("$label fell back to Typeface.DEFAULT_BOLD", Typeface.DEFAULT_BOLD, tf)
        assertNotEquals("$label fell back to Typeface.SANS_SERIF", Typeface.SANS_SERIF, tf)
    }

    @Test
    fun rendersAllCanonicalSizesWithFittedDurationCheckInAndPrivacy() = runBlocking {
        val config = WidgetConfig(showLocation = false)
        val snapshot = buildWidgetSnapshot(table, config, now, appWidgetId = 1, timetableId = "local", streaksEnabled = true)

        val sizes = listOf(140 to 56, 280 to 84, 200 to 210, 360 to 184, 360 to 340, 180 to 420)
        for ((w, h) in sizes) {
            val views = inflateAndMeasure(snapshot, w, h, dark = true)
            views.isNotEmpty()
        }
        for ((w, h) in sizes) {
            val views = inflateAndMeasure(snapshot, w, h)
            val textViews = views.filterIsInstance<TextView>().filter { it.text.isNotEmpty() }
            val texts = textViews.map { it.text.toString() }
            assertTrue("$w×$h missing Physics: $texts", texts.contains("Physics"))
            assertFalse("$w×$h leaked hidden room: $texts", texts.any { it.contains("Room 301") })
            assertTrue("$w×$h must not use Chronometer", views.filterIsInstance<Chronometer>().isEmpty())
            assertTrue("$w×$h expected rendered TextViews", textViews.isNotEmpty())
            textViews.forEach { tv -> assertOutfitTypeface(tv, "$w×$h '${tv.text}'") }

            val timer = textViews.firstOrNull { it.text.toString().contains("45m") }
            assertNotNull("$w×$h missing fitted 45m timer: $texts", timer)
            assertTrue("$w×$h clipped timer bounds", timer!!.width > 0 && timer.height > 0)
            assertEquals("$w×$h timer must preserve tabular figures", "tnum", timer.fontFeatureSettings)

            val isInlineCountdown = (w == 140 && h == 56) || (w == 180 && h == 420)
            val expectedHorizontalGravity = if (isInlineCountdown) Gravity.START else Gravity.CENTER_HORIZONTAL
            assertEquals(
                "$w×$h timer horizontal gravity mismatch",
                expectedHorizontalGravity,
                timer.gravity and Gravity.RELATIVE_HORIZONTAL_GRAVITY_MASK,
            )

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
                val textViews = views.filterIsInstance<TextView>().filter { it.text.isNotEmpty() }
                val texts = textViews.map { it.text.toString() }
                assertTrue("${snapshot.phase} $w×$h missing title ${snapshot.title}: $texts", texts.contains(snapshot.title))
                textViews.forEach { tv -> assertOutfitTypeface(tv, "${snapshot.phase} $w×$h '${tv.text}'") }
                val timers = textViews.filter {
                    val t = it.text.toString().replace('\u00A0', ' ')
                    t == snapshot.countdown?.formatted || t == snapshot.countdown?.inlineText
                }
                if (snapshot.countdown != null) {
                    assertTrue("${snapshot.phase} $w×$h missing countdown text", timers.isNotEmpty())
                    assertTrue(timers.all { it.width > 0 && it.height > 0 })
                    timers.forEach { timer ->
                        assertEquals("${snapshot.phase} $w×$h timer missing tnum", "tnum", timer.fontFeatureSettings)
                    }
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

    @Test
    fun squareWidgetDoesNotOverflowAt190dpWithStreakAnd232dpWithTwoLineTitleFooterAndStreak() = runBlocking {
        val longTitleTable = table.copy(
            subjects = listOf(
                Subject("physics", "Advanced Quantum Mechanics", icon = SubjectIcon.PHYSICS, colour = 0xFFE5E9A8, location = "Room 301"),
            ),
            sessions = listOf(
                Session("a", "physics", 1, TimeSpan(600, 660)),
            ),
            checkIns = listOf(CheckIn("2026-10-12", "a")),
        )
        val snap = buildWidgetSnapshot(
            timetable = longTitleTable,
            config = WidgetConfig(showLocation = true),
            now = now,
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        )
        assertNotNull(snap.streak)

        for ((w, h) in listOf(200 to 190, 200 to 232)) {
            val views = inflateAndMeasure(snap, w, h, fontScale = 1f)
            val root = views.first()
            val textViews = views.filterIsInstance<TextView>()
            val texts = textViews.map { it.text.toString() }
            assertTrue("$w×$h missing title: $texts", texts.contains("Advanced Quantum Mechanics"))
            assertTrue("$w×$h should hide streak badge to preserve cookie size: $texts", !texts.contains("1"))
            if (h == 232) {
                assertTrue("$w×$h missing footer: $texts", texts.any { it.contains("Room 301") })
            }

            // Every visible TextView and child view must fit inside the widget's vertical bounds without overflow.
            for (tv in textViews) {
                if (tv.visibility != View.VISIBLE || tv.text.isNullOrEmpty()) continue
                val bounds = Rect(0, 0, tv.width, tv.height)
                (root as ViewGroup).offsetDescendantRectToMyCoords(tv, bounds)
                assertTrue(
                    "$w×$h TextView '${tv.text}' top=${bounds.top} bottom=${bounds.bottom} overflowed height=$h",
                    bounds.top >= 0 && bounds.bottom <= h,
                )
                assertTrue("$w×$h TextView '${tv.text}' has non-positive size ${tv.width}×${tv.height}", tv.width > 0 && tv.height > 0)
            }
        }
    }

    @Test
    fun streakPillAndCheckInPillMeasureWithoutClippingAtLargeFontScales() = runBlocking {
        val checkedTable = table.copy(checkIns = listOf(CheckIn("2026-10-12", "a")))
        val uncheckedSnap = buildWidgetSnapshot(
            timetable = table,
            config = WidgetConfig(),
            now = now,
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        ).copy(streak = WidgetStreakBadge(days = 14, multiplier = 1.5f, checkedToday = false, paused = false))
        val checkedSnap = buildWidgetSnapshot(
            timetable = checkedTable,
            config = WidgetConfig(),
            now = now,
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        ).copy(streak = WidgetStreakBadge(days = 14, multiplier = 1.5f, checkedToday = true, paused = false))

        for (scale in listOf(1.5f, 2.0f)) {
            // Wide footprint large enough to render both CheckInPill and StreakPill at this fontScale
            val wideW = (320 * scale).toInt()
            val wideH = (190 * scale).toInt()
            for ((snap, expectedCheckIn) in listOf(uncheckedSnap to "Check in", checkedSnap to "Checked in")) {
                val views = inflateAndMeasure(snap, wideW, wideH, fontScale = scale)
                val checkInTv = views.filterIsInstance<TextView>().firstOrNull { it.text.toString() == expectedCheckIn }
                assertNotNull("scale=$scale missing '$expectedCheckIn'", checkInTv)
                val neededW = checkInTv!!.paint.measureText(expectedCheckIn)
                val neededH = checkInTv.paint.fontMetrics.run { descent - ascent }
                assertTrue(
                    "scale=$scale '$expectedCheckIn' truncated horizontally: width=${checkInTv.width} < needed=$neededW",
                    checkInTv.width + 1f >= neededW,
                )
                assertTrue(
                    "scale=$scale '$expectedCheckIn' clipped vertically: height=${checkInTv.height} < needed=$neededH",
                    checkInTv.height + 1f >= neededH,
                )

                val streakTv = views.filterIsInstance<TextView>().firstOrNull { it.text.toString().startsWith("14") }
                assertNotNull("scale=$scale missing streak label", streakTv)
                val streakNeededW = streakTv!!.paint.measureText(streakTv.text.toString())
                val streakNeededH = streakTv.paint.fontMetrics.run { descent - ascent }
                assertTrue(
                    "scale=$scale streak '${streakTv.text}' truncated horizontally: width=${streakTv.width} < needed=$streakNeededW",
                    streakTv.width + 1f >= streakNeededW,
                )
                assertTrue(
                    "scale=$scale streak '${streakTv.text}' clipped vertically: height=${streakTv.height} < needed=$streakNeededH",
                    streakTv.height + 1f >= streakNeededH,
                )
            }
        }
    }

    @Test
    fun wavyLinearProgressPreservesAspectRatioAndCircularEndStopAtHighDensity() {
        val activeColor = Color(0xFF1B5E20)
        val trackColor = Color(0xFFDCE5DD)
        val density = 3.0f

        // 300dp x 10dp at 3.0x density = 900px x 30px
        val bar = WidgetGraphics.wavyLinearProgress(
            widthPx = (300 * density).toInt(),
            heightPx = (10 * density).toInt(),
            progress = 0.4f,
            activeColor = activeColor,
            trackColor = trackColor,
            strokeWidthPx = 2.8f * density,
            wavelengthPx = 14f * density,
            amplitudePx = 1.8f * density,
        )
        assertEquals(900, bar.width)
        assertEquals(30, bar.height)

        // Inspect the end-stop dot near the right edge to verify it is circular (not stretched horizontally).
        val activeArgb = activeColor.toArgb()
        var minX = Int.MAX_VALUE
        var maxX = Int.MIN_VALUE
        var minY = Int.MAX_VALUE
        var maxY = Int.MIN_VALUE
        for (x in (bar.width - 20) until bar.width) {
            for (y in 0 until bar.height) {
                val pixel = bar.getPixel(x, y)
                if (pixel == activeArgb) {
                    if (x < minX) minX = x
                    if (x > maxX) maxX = x
                    if (y < minY) minY = y
                    if (y > maxY) maxY = y
                }
            }
        }
        assertTrue("Expected end-stop circle pixels near right edge", maxX >= minX && maxY >= minY)
        val dotW = maxX - minX + 1
        val dotH = maxY - minY + 1
        assertTrue("Expected circular end-stop dot, got ${dotW}×${dotH}", abs(dotW - dotH) <= 2)

        // Width exceeding 960px cap must scale width and height uniformly to preserve aspect ratio.
        val scaledBar = WidgetGraphics.wavyLinearProgress(
            widthPx = 1920,
            heightPx = 60,
            progress = 0.4f,
            activeColor = activeColor,
            trackColor = trackColor,
            strokeWidthPx = 11.2f,
            wavelengthPx = 56f,
            amplitudePx = 7.2f,
        )
        assertEquals(960, scaledBar.width)
        assertEquals(30, scaledBar.height)
    }

    @Test
    fun terminalWidgetsKeepStreakPillCompactAndAvoidDuplicateEmptyAgenda() = runBlocking {
        val weekDoneTable = table.copy(
            sessions = listOf(Session("a", "physics", 1, TimeSpan(600, 660))),
            checkIns = listOf(CheckIn("2026-10-12", "a")),
        )
        val snap = buildWidgetSnapshot(
            timetable = weekDoneTable,
            config = WidgetConfig(),
            now = now.plusDays(2),
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        ).copy(streak = WidgetStreakBadge(days = 4, multiplier = 1f, checkedToday = false, paused = false))

        for ((w, h) in listOf(140 to 56, 200 to 210, 360 to 184, 180 to 360, 360 to 480)) {
            val views = inflateAndMeasure(snap, w, h, fontScale = 1f, dark = true)
            val textViews = views.filterIsInstance<TextView>()
            val texts = textViews.map { it.text.toString() }
            assertTrue("$w×$h missing All done: $texts", texts.contains(snap.title))
            val titleTv = textViews.first { it.text.toString() == snap.title }
            assertTrue("$w×$h title collapsed to width ${titleTv.width}", titleTv.width > 0 && titleTv.height > 0)

            val streakTv = textViews.firstOrNull { it.text.toString() == "4" }
            if (streakTv != null) {
                val pillParent = (streakTv.parent as? View)?.parent as? View
                if (pillParent != null) {
                    assertTrue(
                        "$w×$h streak pill stretched to ${pillParent.width}dp (widget width ${w}dp)",
                        pillParent.width < w * 0.6f,
                    )
                }
            }

            // Expanded terminal state must not duplicate the subtitle inside an extra empty agenda card.
            if (w >= 360 && h >= 360) {
                val subtitleCount = texts.count { it == snap.subtitle }
                assertEquals("$w×$h duplicated terminal subtitle: $texts", 1, subtitleCount)
            }
        }
    }

    @Test
    fun expandedFiveRowWidgetAndWeightedRowsEllipsizeLongNamesAndPreserveAccessibility() = runBlocking {
        val longSubject = "Advanced Quantum Mechanics & Relativistic Electrodynamics Seminar"
        val fiveRowTable = Timetable(
            onboarded = true,
            subjects = listOf(
                Subject("s1", "Physics", icon = SubjectIcon.PHYSICS, colour = 0xFFE5E9A8, location = "Room 301"),
                Subject("s2", longSubject, icon = SubjectIcon.PHYSICS, colour = 0xFFF2C4B2, location = "Hall A"),
                Subject("s3", "Organic Chemistry Laboratory", icon = SubjectIcon.ART, colour = 0xFFA2DFFF, location = "Lab 2"),
                Subject("s4", "Modern European History", icon = SubjectIcon.HISTORY, colour = 0xFFD9C2F0, location = "Room 104"),
                Subject("s5", "Linear Algebra & Differential Equations", icon = SubjectIcon.CODE, colour = 0xFFFFE0A3, location = "Room 205"),
                Subject("s6", "Computer Architecture", icon = SubjectIcon.CODE, colour = 0xFFB8E6C1, location = "Lab 4"),
            ),
            sessions = listOf(
                Session("a", "s1", 1, TimeSpan(600, 660)),
                Session("b", "s2", 1, TimeSpan(660, 720)),
                Session("c", "s3", 1, TimeSpan(720, 780)),
                Session("d", "s4", 1, TimeSpan(780, 840)),
                Session("e", "s5", 1, TimeSpan(840, 900)),
                Session("f", "s6", 1, TimeSpan(900, 960)),
            ),
            breaks = emptyList(),
            days = listOf(DayHours(1, TimeSpan(540, 1020))),
        )
        val snap = buildWidgetSnapshot(
            timetable = fiveRowTable,
            config = WidgetConfig(showLocation = true),
            now = now,
            appWidgetId = 1,
            timetableId = "local",
            streaksEnabled = true,
        ).copy(streak = WidgetStreakBadge(days = 7, multiplier = 1.2f, checkedToday = false, paused = false))

        for (scale in listOf(1.0f, 1.5f)) {
            val widgetW = (360 * scale).toInt()
            val widgetH = (480 * scale).toInt()
            val views = inflateAndMeasure(snap, widthDp = widgetW, heightDp = widgetH, fontScale = scale)
            val root = views.first() as ViewGroup
            val textViews = views.filterIsInstance<TextView>().filter { it.text.isNotEmpty() }
            val texts = textViews.map { it.text.toString() }

            // All 5 agenda rows render within Glance layout-pool limits.
            assertTrue("scale=$scale missing long subject row: $texts", texts.contains(longSubject))
            assertTrue("scale=$scale missing 2nd agenda row: $texts", texts.contains("Organic Chemistry Laboratory"))
            assertTrue("scale=$scale missing 3rd agenda row: $texts", texts.contains("Modern European History"))
            assertTrue("scale=$scale missing 4th agenda row: $texts", texts.contains("Linear Algebra & Differential Equations"))
            assertTrue("scale=$scale missing 5th agenda row: $texts", texts.contains("Computer Architecture"))

            // InfoChip (time range + room), StreakPill, and CheckInPill all render with Outfit fonts.
            assertTrue("scale=$scale missing Room 301 InfoChip: $texts", texts.contains("Room 301"))
            assertTrue("scale=$scale missing Check in pill: $texts", texts.contains("Check in"))
            assertTrue("scale=$scale missing StreakPill: $texts", texts.any { it.startsWith("7") })

            // Weighted long subject name uses END ellipsizing and stays within widget bounds.
            val longRowTv = textViews.first { it.text.toString() == longSubject }
            assertEquals("scale=$scale long row must ellipsize at END", TextUtils.TruncateAt.END, longRowTv.ellipsize)
            assertEquals("scale=$scale long row must clamp to 1 line", 1, longRowTv.maxLines)

            for (tv in textViews) {
                if (tv.visibility != View.VISIBLE || tv.text.isNullOrEmpty()) continue
                assertOutfitTypeface(tv, "Expanded 5-row scale=$scale '${tv.text}'")
                val bounds = Rect(0, 0, tv.width, tv.height)
                root.offsetDescendantRectToMyCoords(tv, bounds)
                assertTrue(
                    "scale=$scale TextView '${tv.text}' left=${bounds.left} right=${bounds.right} overflowed width=$widgetW",
                    bounds.left >= 0 && bounds.right <= widgetW,
                )
                assertTrue(
                    "scale=$scale TextView '${tv.text}' top=${bounds.top} bottom=${bounds.bottom} overflowed height=$widgetH",
                    bounds.top >= 0 && bounds.bottom <= widgetH,
                )
            }

            // TalkBack accessibility semantics: semantic contentDescriptions are preserved on containers.
            val descriptions = views.mapNotNull { it.contentDescription?.toString() }
            assertTrue(
                "scale=$scale missing countdown accessibility description: $descriptions",
                descriptions.any { it == snap.countdown?.accessibilityDescription },
            )
            assertTrue(
                "scale=$scale missing check-in accessibility description: $descriptions",
                descriptions.any { it == "Check in to Physics" },
            )
            assertTrue(
                "scale=$scale missing streak accessibility description: $descriptions",
                descriptions.any { it == "7 day streak" },
            )
            assertTrue(
                "scale=$scale missing agenda row accessibility description: $descriptions",
                descriptions.any { it.contains(longSubject) },
            )
        }
    }
}
