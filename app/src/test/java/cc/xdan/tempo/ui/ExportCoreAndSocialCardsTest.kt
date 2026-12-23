package cc.xdan.tempo.ui

import android.content.Intent
import android.graphics.Bitmap
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.LocalFireDepartment
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.Subject
import cc.xdan.tempo.model.SubjectIcon
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.schedule.ExportAspectPreset
import cc.xdan.tempo.schedule.ImagePrivacy
import cc.xdan.tempo.schedule.breakAccentArgb
import cc.xdan.tempo.schedule.scheduleImagePlan
import org.junit.Assert.assertEquals
import org.junit.Assert.assertFalse
import org.junit.Assert.assertNotEquals
import org.junit.Assert.assertTrue
import org.junit.Test
import org.junit.runner.RunWith
import org.robolectric.RobolectricTestRunner
import org.robolectric.RuntimeEnvironment
import org.robolectric.annotation.Config
import org.robolectric.annotation.GraphicsMode
import java.io.File
import java.io.FileOutputStream
import java.time.LocalDate

@RunWith(RobolectricTestRunner::class)
@GraphicsMode(GraphicsMode.Mode.NATIVE)
@Config(sdk = [35])
class ExportCoreAndSocialCardsTest {

    private val context get() = RuntimeEnvironment.getApplication()
    private val sampleDate = LocalDate.parse("2026-12-15")

    private fun sampleDayTable(): Timetable = Timetable(
        name = "My Week",
        subjects = listOf(
            Subject("maths", "Maths", colour = 0xFFB7F397, icon = SubjectIcon.MATHS, location = "Room 14"),
            Subject("bio", "Biology", colour = 0xFFACE0D3, icon = SubjectIcon.BIOLOGY, location = "Lab 2"),
        ),
        sessions = listOf(
            Session("s1", "maths", 2, TimeSpan(540, 600), notes = "Chapter 4 exercises"),
            Session("s2", "bio", 2, TimeSpan(620, 680), notes = "Lab prep"),
        ),
        breaks = listOf(
            ScheduledBreak("b1", "Morning break", listOf(2), TimeSpan(600, 620), BreakKind.BREAK),
            ScheduledBreak("b2", "Lunch", listOf(2), TimeSpan(750, 795), BreakKind.LUNCH),
        ),
    )

    private fun denseWeekTable(): Timetable {
        val subjects = listOf(
            Subject("s1", "Mathematics", colour = 0xFFB7F397, icon = SubjectIcon.MATHS),
            Subject("s2", "Chemistry", colour = 0xFFA2DFFF, icon = SubjectIcon.SCIENCE),
            Subject("s3", "Literature", colour = 0xFFD3BCFF, icon = SubjectIcon.BOOK),
            Subject("s4", "History", colour = 0xFFFFD59B, icon = SubjectIcon.HISTORY),
        )
        val sessions = buildList {
            for (day in 1..7) {
                for (slot in 0 until 6) {
                    val start = 480 + slot * 75
                    val sub = subjects[(day + slot) % subjects.size]
                    add(Session("d${day}_$slot", sub.id, day, TimeSpan(start, start + 60), notes = "Unit ${slot + 1} review"))
                }
            }
        }
        return Timetable(name = "Dense Full Week", subjects = subjects, sessions = sessions)
    }

    @Test
    fun timetablePresetsRenderExactDimensions() {
        val table = sampleDayTable()
        val palette = imagePalette(presetColorScheme(ThemePreset.FOREST, false))
        val privacy = ImagePrivacy(timetableName = true, subjectNames = true, locations = false, notes = true)

        val post45 = renderSchedulePng(context, scheduleImagePlan(table, sampleDate, false, 1080, privacy, ExportAspectPreset.POST_4_5, showFooter = true), palette)
        assertEquals(1080, post45.width)
        assertEquals(1350, post45.height)

        val square = renderSchedulePng(context, scheduleImagePlan(table, sampleDate, false, 1080, privacy, ExportAspectPreset.SQUARE_1_1, showFooter = true), palette)
        assertEquals(1080, square.width)
        assertEquals(1080, square.height)

        val story = renderSchedulePng(context, scheduleImagePlan(table, sampleDate, false, 1080, privacy, ExportAspectPreset.STORY_9_16, showFooter = true), palette)
        assertEquals(1080, story.width)
        assertEquals(1920, story.height)

        val auto = renderSchedulePng(context, scheduleImagePlan(table, sampleDate, false, 900, privacy, ExportAspectPreset.AUTO, showFooter = false), palette)
        assertEquals(900, auto.width)
        assertTrue(auto.height > 200)
    }

    @Test
    fun denseFullWeekInFixedFrameGracefullyTruncatesWithOverflowCount() {
        val table = denseWeekTable()
        val palette = imagePalette(presetColorScheme(ThemePreset.VIOLET, true))
        val plan = scheduleImagePlan(
            table = table,
            date = sampleDate,
            week = true,
            width = 1080,
            privacy = ImagePrivacy(timetableName = true, subjectNames = true, locations = false, notes = true),
            aspectPreset = ExportAspectPreset.SQUARE_1_1,
            showFooter = true,
        )
        val result = renderSchedulePngWithMetadata(context, plan, palette)
        assertEquals(1080, result.bitmap.width)
        assertEquals(1080, result.bitmap.height)
        assertTrue("Dense full-week square export should report truncated overflow rows", result.overflowCount > 0)
        assertTrue("Density scale should adapt downward for dense content", result.densityScale < 1.0f)
    }

    @Test
    fun localQrMatrixEncodesHandleUrlWithValidStructure() {
        val shortUrl = "https://tempo.xdan.cc/@maya"
        val matrix = encodeQrMatrix(shortUrl)
        assertEquals(29, matrix.size) // Version 3 (29x29) for 27 bytes at ECC M (v2 max is 26)
        // Top-left finder center 3x3 dark block + outer ring
        assertTrue(matrix[3, 3])
        assertTrue(matrix[0, 0])
        assertFalse(matrix[1, 1])
        // Top-right and bottom-left finder centers
        assertTrue(matrix[matrix.size - 4, 3])
        assertTrue(matrix[3, matrix.size - 4])
        // Dark module at (8, size - 8)
        assertTrue(matrix[8, matrix.size - 8])
        // Deterministic encoding
        assertEquals(matrix, encodeQrMatrix(shortUrl))
        assertNotEquals(matrix, encodeQrMatrix("https://tempo.xdan.cc/@alex"))

        // Max-length handle (24 chars -> 47 bytes total)
        val maxHandleUrl = "https://tempo.xdan.cc/@abcdefghijklmnopqrstuvwx"
        val larger = encodeQrMatrix(maxHandleUrl)
        assertTrue(larger.size >= 29)
        assertTrue(larger[8, larger.size - 8])
    }

    @Test
    fun socialStoryCardsRenderExact9By16Dimensions() {
        val lightPalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false))
        val darkPalette = imagePalette(presetColorScheme(ThemePreset.OCEAN, true))

        val handlePng = renderHandleStoryPng(context, "maya", lightPalette)
        assertEquals(STORY_WIDTH_PX, handlePng.width)
        assertEquals(STORY_HEIGHT_PX, handlePng.height)

        val recapPng = renderWeekRecapStoryPng(
            context = context,
            data = WeekRecapStoryData(
                attended = 14,
                scheduled = 16,
                xp = 185,
                streak = 6,
                bestDayLabel = "Tue",
                weekRangeLabel = "8 Dec – 14 Dec",
            ),
            palette = darkPalette,
        )
        assertEquals(STORY_WIDTH_PX, recapPng.width)
        assertEquals(STORY_HEIGHT_PX, recapPng.height)

        val badgePng = renderAchievementStoryPng(
            context = context,
            data = AchievementStoryData(
                title = "On a roll",
                detail = "Reach a 5-day streak",
                icon = Icons.Outlined.LocalFireDepartment,
                unlockedDateLabel = "15 Dec",
                xpReward = 25,
                accentArgb = 0xFFFFD59B.toInt(),
            ),
            palette = lightPalette,
        )
        assertEquals(STORY_WIDTH_PX, badgePng.width)
        assertEquals(STORY_HEIGHT_PX, badgePng.height)

        // Optional visual artifact export when TEMPO_DUMP_EXPORT_DIR is set
        System.getenv("TEMPO_DUMP_EXPORT_DIR")?.takeIf { it.isNotBlank() }?.let { dirPath ->
            val dir = File(dirPath).apply { mkdirs() }
            fun save(name: String, bmp: Bitmap) = FileOutputStream(File(dir, name)).use {
                bmp.compress(Bitmap.CompressFormat.PNG, 100, it)
            }
            val post45 = renderSchedulePng(
                context,
                scheduleImagePlan(sampleDayTable(), sampleDate, false, 1080, ImagePrivacy(true, true, false, true), ExportAspectPreset.POST_4_5, showFooter = true),
                lightPalette,
            )
            val storySchedule = renderSchedulePng(
                context,
                scheduleImagePlan(sampleDayTable(), sampleDate, false, 1080, ImagePrivacy(true, true, false, true), ExportAspectPreset.STORY_9_16, showFooter = true),
                darkPalette,
            )
            save("timetable_post_4_5_light.png", post45)
            save("timetable_story_9_16_dark.png", storySchedule)
            save("social_handle_story_light.png", handlePng)
            save("social_recap_story_dark.png", recapPng)
            save("social_achievement_story_light.png", badgePng)
        }
    }

    @Test
    fun wcagAaContrastHoldsAcrossAllSixPresetsLightAndDark() {
        val presets = listOf(
            ThemePreset.FOREST,
            ThemePreset.OCEAN,
            ThemePreset.AMBER,
            ThemePreset.RED,
            ThemePreset.VIOLET,
            ThemePreset.ROSE,
        )
        val breakColors = BreakKind.entries.map { breakAccentArgb(it).toInt() }
        for (preset in presets) {
            for (dark in listOf(false, true)) {
                val palette = imagePalette(presetColorScheme(preset, dark))
                val surfaces = listOf(
                    palette.background,
                    palette.surfaceContainerLow,
                    palette.primaryContainer,
                    palette.secondaryContainer,
                    palette.tertiaryContainer,
                ) + breakColors.map { cardFillArgb(it, palette) }

                for (bg in surfaces) {
                    val fg = ensureReadableText(palette.ink, bg)
                    val ratio = contrastRatio(fg, bg)
                    assertTrue(
                        "Expected >= 4.5:1 contrast for $preset (dark=$dark), got $ratio",
                        ratio >= 4.5,
                    )
                }
            }
        }
    }

    @Test
    fun shareHelperCreatesFileProviderUriAndSendIntentWithReadPermission() {
        val bitmap = Bitmap.createBitmap(64, 64, Bitmap.Config.ARGB_8888)
        val uri = writeShareablePng(context, bitmap, "Tempo-test-share.png")
        assertEquals("content", uri.scheme)
        assertTrue(uri.authority!!.endsWith(".updates"))

        val intent = buildSharePngIntent(uri, "My Week")
        assertEquals(Intent.ACTION_SEND, intent.action)
        assertEquals("image/png", intent.type)
        assertTrue((intent.flags and Intent.FLAG_GRANT_READ_URI_PERMISSION) != 0)
        assertEquals(uri, intent.getParcelableExtra(Intent.EXTRA_STREAM, android.net.Uri::class.java))
    }
}
