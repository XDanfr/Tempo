package cc.xdan.tempo.ui

import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import cc.xdan.tempo.design.*
import cc.xdan.tempo.model.ThemePreset
import org.junit.Assert.*
import org.junit.Test

class PaletteTest {
    @Test fun everyPresetHasReadableRolePairsInBothModes() {
        for (preset in ThemePreset.entries) for (dark in listOf(false, true)) {
            val s = presetColorScheme(preset, dark)
            val pairs = listOf(s.primary to s.onPrimary, s.primaryContainer to s.onPrimaryContainer,
                s.secondary to s.onSecondary, s.secondaryContainer to s.onSecondaryContainer,
                s.tertiary to s.onTertiary, s.tertiaryContainer to s.onTertiaryContainer,
                s.surface to s.onSurface, s.surfaceVariant to s.onSurfaceVariant,
                s.background to s.onBackground, s.surfaceContainerHighest to s.onSurface,
                s.surfaceContainerHighest to s.onSurfaceVariant, s.inverseSurface to s.inverseOnSurface,
                s.primaryFixed to s.onPrimaryFixed, s.primaryFixed to s.onPrimaryFixedVariant,
                s.primaryFixedDim to s.onPrimaryFixed, s.primaryFixedDim to s.onPrimaryFixedVariant,
                s.secondaryFixed to s.onSecondaryFixed, s.secondaryFixed to s.onSecondaryFixedVariant,
                s.secondaryFixedDim to s.onSecondaryFixed, s.secondaryFixedDim to s.onSecondaryFixedVariant,
                s.tertiaryFixed to s.onTertiaryFixed, s.tertiaryFixed to s.onTertiaryFixedVariant,
                s.tertiaryFixedDim to s.onTertiaryFixed, s.tertiaryFixedDim to s.onTertiaryFixedVariant,
                s.error to s.onError, s.errorContainer to s.onErrorContainer,
                s.primaryContainer to s.primary,
                s.primaryContainer to s.onPrimaryContainer.copy(alpha = .85f).compositeOver(s.primaryContainer))
            for ((background, ink) in pairs) assertTrue("$preset dark=$dark: $background / $ink",
                colourContrast(background, ink) >= 4.5f)
            val borders = listOf(
                s.primaryContainer to s.primary,
                s.surface to s.primary,
                s.tertiaryContainer to s.tertiary.copy(alpha = .7f).compositeOver(s.tertiaryContainer),
            )
            for ((background, border) in borders) assertTrue("$preset dark=$dark border: $background / $border",
                colourContrast(background, border) >= 3f)
        }
    }

    @Test fun subjectsAndImportedColoursStayReadableInCardsComparisonAndOutlines() {
        val colours = subjectColours.map { Color(it.argb) } + (0..255).map { Color(it / 255f, it / 255f, it / 255f) } +
            listOf(Color.Black, Color.White, Color.Red).flatMap { c -> listOf(0f, .25f, .5f, .75f).map { c.copy(alpha = it) } }
        for (colour in colours) {
            assertTrue(colourContrast(colour, subjectForeground(colour)) >= 4.5f)
            for (preset in ThemePreset.entries) for (dark in listOf(false, true)) {
                val s = presetColorScheme(preset, dark)
                val rendered = colour.compositeOver(s.surface)
                assertTrue(colourContrast(rendered, subjectForeground(rendered)) >= 4.5f)
                val fill = lerp(s.surface, rendered, if (dark) .30f else .55f)
                assertTrue(colourContrast(fill, subjectForeground(fill)) >= 4.5f)
                assertTrue(colourContrast(s.surface, subjectOutline(colour, s.surface)) >= 3f)
                assertTrue(colourContrast(fill, subjectOutline(colour, fill)) >= 3f)
            }
        }
    }

    @Test fun customSeedSchemesStayReadableInLightAndDarkModes() {
        val seeds = listOf(0xFF2E6F40L, 0xFF00658AL, 0xFFFFEB3BL, 0xFF6750A4L, 0xFFD84315L, 0xFF121212L, 0xFFFFFFFFL)
        for (seed in seeds) for (dark in listOf(false, true)) {
            val s = seedColorScheme(seed, dark)
            val pairs = listOf(
                s.primary to s.onPrimary,
                s.primaryContainer to s.onPrimaryContainer,
                s.secondary to s.onSecondary,
                s.secondaryContainer to s.onSecondaryContainer,
                s.tertiary to s.onTertiary,
                s.tertiaryContainer to s.onTertiaryContainer,
                s.surface to s.onSurface,
                s.background to s.onBackground,
                s.surfaceVariant to s.onSurfaceVariant,
            )
            for ((bg, fg) in pairs) {
                assertTrue(
                    "seed=0x${seed.toString(16)} dark=$dark: $bg / $fg contrast=${colourContrast(bg, fg)}",
                    colourContrast(bg, fg) >= 4.5f,
                )
            }
        }
    }
}
