package cc.xdan.tempo.widgets

import androidx.compose.ui.graphics.Color
import cc.xdan.tempo.design.colourContrast
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.design.subjectColours
import cc.xdan.tempo.model.ThemePreset
import org.junit.Assert.assertEquals
import org.junit.Assert.assertTrue
import org.junit.Test

class WidgetPaletteTest {
    @Test
    fun allPresetsAndSubjectSwatchesMeetWcagAaContrastInLightAndDark() {
        val swatches = subjectColours.map { it.argb } + listOf(
            0x00000000L, // transparent imported swatch
            0x40FFFFFFL, // translucent white
            0x40000000L, // translucent black
            0xFF000000L, // pure black
            0xFFFFFFFFL, // pure white
        )

        for (preset in ThemePreset.entries) {
            for (dark in listOf(false, true)) {
                val scheme = presetColorScheme(preset, dark)
                for (accent in swatches) {
                    for (useSubjectAccents in listOf(true, false)) {
                        for (terminal in listOf(false, true)) {
                            val palette = resolveWidgetPalette(scheme, dark, accent, useSubjectAccents, terminal)
                            assertTrue(
                                "$preset/$dark hero contrast",
                                colourContrast(palette.onHeroContainer, palette.heroContainer) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark hero subtle contrast",
                                colourContrast(palette.heroSubtleInk, palette.heroContainer) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark countdown contrast",
                                colourContrast(palette.onCountdownContainer, palette.countdownContainer) >= 4.5f,
                            )
                            assertEquals(1f, palette.countdownContainer.alpha, 0.001f)
                            assertTrue(
                                "$preset/$dark check-in checked contrast",
                                colourContrast(palette.onCheckInChecked, palette.checkInCheckedFill) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark check-in unchecked contrast",
                                colourContrast(palette.onCheckInUnchecked, palette.checkInUncheckedFill) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark upcoming container contrast",
                                colourContrast(palette.onUpcomingContainer, palette.upcomingContainer) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark upcoming stroke contrast",
                                colourContrast(palette.upcomingStroke, palette.upcomingContainer) >= 3.0f,
                            )
                            assertTrue(
                                "$preset/$dark free container contrast",
                                colourContrast(palette.onFreeContainer, palette.freeContainer) >= 4.5f,
                            )
                            assertTrue(
                                "$preset/$dark free stroke contrast",
                                colourContrast(palette.freeStroke, palette.freeContainer) >= 3.0f,
                            )
                            assertTrue(
                                "$preset/$dark pill chip contrast",
                                colourContrast(palette.onPillChip, palette.pillChipFill) >= 4.5f,
                            )
                        }

                        val row = resolveAgendaRowColors(scheme, dark, accent, useSubjectAccents)
                        assertEquals(1f, row.container.alpha, 0.001f)
                        assertTrue(
                            "$preset/$dark agenda title contrast",
                            colourContrast(row.titleInk, row.container) >= 4.5f,
                        )
                        assertTrue(
                            "$preset/$dark agenda meta contrast",
                            colourContrast(row.metaInk, row.container) >= 4.5f,
                        )
                        assertTrue(
                            "$preset/$dark agenda bar contrast",
                            colourContrast(row.accentBar, row.container) >= 3.0f,
                        )
                    }
                }
            }
        }
    }

    @Test
    fun widgetInkOnGuaranteesReadableTextAcrossFullGreyscaleRange() {
        for (step in 0..255) {
            val fill = Color(0xFF000000.toInt() or (step shl 16) or (step shl 8) or step)
            assertTrue("Step $step", colourContrast(widgetInkOn(fill), fill) >= 4.5f)
        }
    }
}
