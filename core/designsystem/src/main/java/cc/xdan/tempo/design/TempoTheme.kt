package cc.xdan.tempo.design

import android.os.Build
import androidx.compose.animation.animateColor
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.updateTransition
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.model.*
import java.time.LocalDate

val LocalExpressiveFeel = compositionLocalOf { ExpressiveFeel.EXPRESSIVE }
val LocalIsDarkTheme = compositionLocalOf { false }
val LocalActiveSeason = compositionLocalOf<SeasonalTheme?> { null }

/**
 * Full 10-step Material 3 Expressive corner radius scale plus optical nesting,
 * segmented container stacks, and connected button group corner helpers.
 */
object TempoShapes {
    val CornerNone: Dp = 0.dp
    val CornerExtraSmall: Dp = 4.dp
    val CornerSmall: Dp = 8.dp
    val CornerMedium: Dp = 12.dp
    val CornerLarge: Dp = 16.dp
    val CornerLargeIncreased: Dp = 20.dp
    val CornerExtraLarge: Dp = 28.dp
    val CornerExtraLargeIncreased: Dp = 32.dp
    val CornerExtraExtraLarge: Dp = 48.dp

    /** Mandatory optical roundness for nested rounded containers: inner = outer − padding. */
    fun nestedRadius(outer: Dp, padding: Dp): Dp = (outer - padding).coerceAtLeast(CornerSmall)

    /**
     * Corner shape for rows inside a vertically stacked segmented card group.
     * Outer ends get [outer] radius while interior seams tighten to [inner].
     */
    fun segmentedItemShape(
        index: Int,
        count: Int,
        outer: Dp = 26.dp,
        inner: Dp = 6.dp,
    ): RoundedCornerShape = when {
        count <= 1 -> RoundedCornerShape(outer)
        index <= 0 -> RoundedCornerShape(topStart = outer, topEnd = outer, bottomStart = inner, bottomEnd = inner)
        index >= count - 1 -> RoundedCornerShape(topStart = inner, topEnd = inner, bottomStart = outer, bottomEnd = outer)
        else -> RoundedCornerShape(inner)
    }

    /**
     * Target corner radii (topStart, topEnd, bottomEnd, bottomStart) for an M3 Expressive
     * connected button group segment. Selected segments morph into a full pill ([outer]).
     */
    data class SegmentCorners(
        val topStart: Dp,
        val topEnd: Dp,
        val bottomEnd: Dp,
        val bottomStart: Dp,
    )

    fun connectedSegmentCorners(
        index: Int,
        count: Int,
        selected: Boolean,
        outer: Dp = 28.dp,
        inner: Dp = 6.dp,
    ): SegmentCorners = when {
        selected || count <= 1 -> SegmentCorners(outer, outer, outer, outer)
        index <= 0 -> SegmentCorners(outer, inner, inner, outer)
        index >= count - 1 -> SegmentCorners(inner, outer, outer, inner)
        else -> SegmentCorners(inner, inner, inner, inner)
    }
}

/**
 * Returns the ARGB seed colour for a given [SeasonalTheme], or `null` for [SeasonalTheme.AUTO].
 */
fun seasonalSeedArgb(season: SeasonalTheme): Long? = when (season.normalized()) {
    SeasonalTheme.NEW_YEARS -> 0xFFE8C97AL
    SeasonalTheme.VALENTINES -> 0xFFD81B60L
    SeasonalTheme.ST_PATRICKS -> 0xFF1EC96BL
    SeasonalTheme.EASTER -> 0xFFC9A7FFL
    SeasonalTheme.HALLOWEEN -> 0xFFFF6D1AL
    SeasonalTheme.BONFIRE -> 0xFFFF6B2BL
    SeasonalTheme.CHRISTMAS -> 0xFF7BCBFFL
    else -> null
}

/**
 * Maps a calendar date to its special holiday theme window:
 * - Jan 1–7 -> New Year's
 * - Feb 10–16 -> Valentine's
 * - Mar 14–18 -> St. Patrick's Day
 * - Mar 19–Apr 25 -> Easter
 * - Oct 1–31 -> Halloween
 * - Nov 1–7 -> Bonfire Night
 * - Dec 1–31 -> Christmas
 */
fun activeCalendarSeason(date: LocalDate): SeasonalTheme? = when (date.monthValue) {
    1 -> if (date.dayOfMonth in 1..7) SeasonalTheme.NEW_YEARS else null
    2 -> if (date.dayOfMonth in 10..16) SeasonalTheme.VALENTINES else null
    3 -> when (date.dayOfMonth) {
        in 14..18 -> SeasonalTheme.ST_PATRICKS
        in 19..31 -> SeasonalTheme.EASTER
        else -> null
    }
    4 -> if (date.dayOfMonth in 1..25) SeasonalTheme.EASTER else null
    10 -> SeasonalTheme.HALLOWEEN
    11 -> if (date.dayOfMonth in 1..7) SeasonalTheme.BONFIRE else null
    12 -> SeasonalTheme.CHRISTMAS
    else -> null
}

/**
 * Month-only overload kept for backward compatibility.
 */
fun activeCalendarSeason(month: Int): SeasonalTheme? = when (month) {
    1 -> SeasonalTheme.NEW_YEARS
    2 -> SeasonalTheme.VALENTINES
    3, 4 -> SeasonalTheme.EASTER
    10 -> SeasonalTheme.HALLOWEEN
    11 -> SeasonalTheme.BONFIRE
    12 -> SeasonalTheme.CHRISTMAS
    else -> null
}

/**
 * Builds a distinctive, contrast-safe M3 Expressive [ColorScheme] for special holiday seasons.
 */
fun seasonalColorScheme(season: SeasonalTheme, dark: Boolean): ColorScheme? = when (season.normalized()) {
    SeasonalTheme.NEW_YEARS -> {
        val champagne = Color(0xFFE8C97A)
        val silver = Color(0xFFD6DCE8)
        val obsidian = Color(0xFF0B0B0F)
        val base = if (dark) darkColorScheme() else lightColorScheme()
        if (dark) {
            base.copy(
                primary = champagne,
                onPrimary = Color(0xFF261D04),
                primaryContainer = Color(0xFF3A2F11),
                onPrimaryContainer = Color(0xFFFFEBB0),
                secondary = silver,
                onSecondary = Color(0xFF1A202C),
                secondaryContainer = Color(0xFF262A34),
                onSecondaryContainer = Color(0xFFE6ECF5),
                tertiary = Color(0xFFF5E6BA),
                onTertiary = Color(0xFF282008),
                tertiaryContainer = Color(0xFF352D18),
                onTertiaryContainer = Color(0xFFFDF2D0),
                inversePrimary = Color(0xFF7D6114),
                surfaceTint = champagne,
                background = obsidian,
                onBackground = Color(0xFFF6F4EE),
                surface = obsidian,
                onSurface = Color(0xFFF6F4EE),
                surfaceVariant = Color(0xFF24242C),
                onSurfaceVariant = Color(0xFFCFCBD8),
                outline = Color(0xFF948E7F),
                outlineVariant = Color(0xFF3B3942),
                inverseSurface = Color(0xFFF6F4EE),
                inverseOnSurface = Color(0xFF1B1A20),
                surfaceBright = Color(0xFF2C2C34),
                surfaceDim = Color(0xFF08080B),
                surfaceContainerLowest = Color(0xFF07070A),
                surfaceContainerLow = Color(0xFF131318),
                surfaceContainer = Color(0xFF191920),
                surfaceContainerHigh = Color(0xFF21212A),
                surfaceContainerHighest = Color(0xFF2A2A34),
                primaryFixed = Color(0xFFFFEBB0),
                primaryFixedDim = champagne,
                onPrimaryFixed = Color(0xFF231A02),
                onPrimaryFixedVariant = Color(0xFF5A450A),
                secondaryFixed = Color(0xFFE6ECF5),
                secondaryFixedDim = silver,
                onSecondaryFixed = Color(0xFF151B26),
                onSecondaryFixedVariant = Color(0xFF3C4454),
                tertiaryFixed = Color(0xFFFDF2D0),
                tertiaryFixedDim = champagne,
                onTertiaryFixed = Color(0xFF241C06),
                onTertiaryFixedVariant = Color(0xFF524214),
            )
        } else {
            base.copy(
                primary = Color(0xFF6B5312),
                onPrimary = Color.White,
                primaryContainer = Color(0xFFF6E8BC),
                onPrimaryContainer = Color(0xFF2A1E02),
                secondary = Color(0xFF475060),
                onSecondary = Color.White,
                secondaryContainer = Color(0xFFE3E7F0),
                onSecondaryContainer = Color(0xFF181E28),
                tertiary = Color(0xFF5A4D2A),
                onTertiary = Color.White,
                tertiaryContainer = Color(0xFFF2EAD2),
                onTertiaryContainer = Color(0xFF241C05),
                inversePrimary = champagne,
                surfaceTint = Color(0xFF6B5312),
                background = Color(0xFFFAF9F5),
                onBackground = Color(0xFF1B1A18),
                surface = Color(0xFFFAF9F5),
                onSurface = Color(0xFF1B1A18),
                surfaceVariant = Color(0xFFEBE7DC),
                onSurfaceVariant = Color(0xFF4B473E),
                outline = Color(0xFF7D7768),
                outlineVariant = Color(0xFFD2CCB9),
                inverseSurface = Color(0xFF242329),
                inverseOnSurface = Color(0xFFF6F4EE),
                surfaceBright = Color(0xFFFFFEFA),
                surfaceDim = Color(0xFFDCD8CD),
                surfaceContainerLowest = Color.White,
                surfaceContainerLow = Color(0xFFF5F3EC),
                surfaceContainer = Color(0xFFEFEDE4),
                surfaceContainerHigh = Color(0xFFE8E5DC),
                surfaceContainerHighest = Color(0xFFE1DDD2),
                primaryFixed = Color(0xFFF6E8BC),
                primaryFixedDim = champagne,
                onPrimaryFixed = Color(0xFF241B02),
                onPrimaryFixedVariant = Color(0xFF54400B),
                secondaryFixed = Color(0xFFE3E7F0),
                secondaryFixedDim = silver,
                onSecondaryFixed = Color(0xFF151B26),
                onSecondaryFixedVariant = Color(0xFF394150),
                tertiaryFixed = Color(0xFFF2EAD2),
                tertiaryFixedDim = champagne,
                onTertiaryFixed = Color(0xFF241C05),
                onTertiaryFixedVariant = Color(0xFF4D401E),
            )
        }
    }
    SeasonalTheme.VALENTINES -> {
        val blush = Color(0xFFFF9EB5)
        val roseQuartz = Color(0xFFFFD6E0)
        val crimson = Color(0xFFD81B60)
        val velvet = Color(0xFF2A0914)
        val base = if (dark) darkColorScheme() else lightColorScheme()
        if (dark) {
            base.copy(
                primary = blush,
                onPrimary = Color(0xFF4A001E),
                primaryContainer = Color(0xFF6B1434),
                onPrimaryContainer = roseQuartz,
                secondary = roseQuartz,
                onSecondary = Color(0xFF421224),
                secondaryContainer = Color(0xFF4C182B),
                onSecondaryContainer = Color(0xFFFFE6EC),
                tertiary = Color(0xFFFFB3C6),
                onTertiary = Color(0xFF430C20),
                tertiaryContainer = Color(0xFF591930),
                onTertiaryContainer = Color(0xFFFFDDE6),
                inversePrimary = crimson,
                surfaceTint = blush,
                background = velvet,
                onBackground = Color(0xFFFFEEF3),
                surface = velvet,
                onSurface = Color(0xFFFFEEF3),
                surfaceVariant = Color(0xFF4A1A2B),
                onSurfaceVariant = Color(0xFFF0BECA),
                outline = Color(0xFFB57285),
                outlineVariant = Color(0xFF63283C),
                inverseSurface = Color(0xFFFFEEF3),
                inverseOnSurface = Color(0xFF380F1E),
                surfaceBright = Color(0xFF522032),
                surfaceDim = Color(0xFF210710),
                surfaceContainerLowest = Color(0xFF1D050D),
                surfaceContainerLow = Color(0xFF330D1B),
                surfaceContainer = Color(0xFF3B1221),
                surfaceContainerHigh = Color(0xFF451828),
                surfaceContainerHighest = Color(0xFF522032),
                primaryFixed = roseQuartz,
                primaryFixedDim = blush,
                onPrimaryFixed = Color(0xFF3A0017),
                onPrimaryFixedVariant = Color(0xFF8C0D3C),
                secondaryFixed = Color(0xFFFFE6EC),
                secondaryFixedDim = roseQuartz,
                onSecondaryFixed = Color(0xFF360B1C),
                onSecondaryFixedVariant = Color(0xFF66243D),
                tertiaryFixed = Color(0xFFFFDDE6),
                tertiaryFixedDim = Color(0xFFFFB3C6),
                onTertiaryFixed = Color(0xFF360718),
                onTertiaryFixedVariant = Color(0xFF6B223B),
            )
        } else {
            base.copy(
                primary = crimson,
                onPrimary = Color.White,
                primaryContainer = roseQuartz,
                onPrimaryContainer = Color(0xFF400018),
                secondary = Color(0xFF8F3E58),
                onSecondary = Color.White,
                secondaryContainer = Color(0xFFFFE5EC),
                onSecondaryContainer = Color(0xFF3B0D1D),
                tertiary = Color(0xFF7D3B56),
                onTertiary = Color.White,
                tertiaryContainer = Color(0xFFFCDDE8),
                onTertiaryContainer = Color(0xFF330C1D),
                inversePrimary = blush,
                surfaceTint = crimson,
                background = Color(0xFFFFF7F9),
                onBackground = Color(0xFF2C0D18),
                surface = Color(0xFFFFF7F9),
                onSurface = Color(0xFF2C0D18),
                surfaceVariant = Color(0xFFF7E0E7),
                onSurfaceVariant = Color(0xFF613644),
                outline = Color(0xFF936171),
                outlineVariant = Color(0xFFE3BAC7),
                inverseSurface = Color(0xFF3D1624),
                inverseOnSurface = Color(0xFFFFECF1),
                surfaceBright = Color(0xFFFFFBFC),
                surfaceDim = Color(0xFFEED0D9),
                surfaceContainerLowest = Color.White,
                surfaceContainerLow = Color(0xFFFFF0F4),
                surfaceContainer = Color(0xFFFDE6EC),
                surfaceContainerHigh = Color(0xFFF8DCE4),
                surfaceContainerHighest = Color(0xFFF2D2DC),
                primaryFixed = roseQuartz,
                primaryFixedDim = blush,
                onPrimaryFixed = Color(0xFF3A0017),
                onPrimaryFixedVariant = Color(0xFF8C0D3C),
                secondaryFixed = Color(0xFFFFE5EC),
                secondaryFixedDim = roseQuartz,
                onSecondaryFixed = Color(0xFF360B1C),
                onSecondaryFixedVariant = Color(0xFF66243D),
                tertiaryFixed = Color(0xFFFCDDE8),
                tertiaryFixedDim = Color(0xFFFFB3C6),
                onTertiaryFixed = Color(0xFF360718),
                onTertiaryFixedVariant = Color(0xFF6B223B),
            )
        }
    }
    SeasonalTheme.BONFIRE -> {
        val sparkler = Color(0xFFFFD166)
        val ember = Color(0xFFFF6B2B)
        val smoke = Color(0xFF0C1324)
        val base = if (dark) darkColorScheme() else lightColorScheme()
        if (dark) {
            base.copy(
                primary = sparkler,
                onPrimary = Color(0xFF2D1E00),
                primaryContainer = Color(0xFF47320A),
                onPrimaryContainer = Color(0xFFFFE8A8),
                secondary = ember,
                onSecondary = Color(0xFF311000),
                secondaryContainer = Color(0xFF4D210B),
                onSecondaryContainer = Color(0xFFFFD4BE),
                tertiary = Color(0xFFFFB86B),
                onTertiary = Color(0xFF2F1800),
                tertiaryContainer = Color(0xFF442608),
                onTertiaryContainer = Color(0xFFFFDFBA),
                inversePrimary = Color(0xFFA94312),
                surfaceTint = sparkler,
                background = smoke,
                onBackground = Color(0xFFF3F0E8),
                surface = smoke,
                onSurface = Color(0xFFF3F0E8),
                surfaceVariant = Color(0xFF1F283D),
                onSurfaceVariant = Color(0xFFC4CBE0),
                outline = Color(0xFF7D88A8),
                outlineVariant = Color(0xFF313C57),
                inverseSurface = Color(0xFFF3F0E8),
                inverseOnSurface = Color(0xFF182033),
                surfaceBright = Color(0xFF27314A),
                surfaceDim = Color(0xFF080E1B),
                surfaceContainerLowest = Color(0xFF070C17),
                surfaceContainerLow = Color(0xFF121B30),
                surfaceContainer = Color(0xFF18223B),
                surfaceContainerHigh = Color(0xFF202B47),
                surfaceContainerHighest = Color(0xFF293554),
                primaryFixed = Color(0xFFFFE8A8),
                primaryFixedDim = sparkler,
                onPrimaryFixed = Color(0xFF261A00),
                onPrimaryFixedVariant = Color(0xFF5A4000),
                secondaryFixed = Color(0xFFFFD4BE),
                secondaryFixedDim = ember,
                onSecondaryFixed = Color(0xFF2B0E00),
                onSecondaryFixedVariant = Color(0xFF702804),
                tertiaryFixed = Color(0xFFFFDFBA),
                tertiaryFixedDim = Color(0xFFFFB86B),
                onTertiaryFixed = Color(0xFF281400),
                onTertiaryFixedVariant = Color(0xFF5F3507),
            )
        } else {
            base.copy(
                primary = Color(0xFFA94312),
                onPrimary = Color.White,
                primaryContainer = Color(0xFFFFE4AE),
                onPrimaryContainer = Color(0xFF331C00),
                secondary = Color(0xFF2A3A5C),
                onSecondary = Color.White,
                secondaryContainer = Color(0xFFDCE4F5),
                onSecondaryContainer = Color(0xFF101B33),
                tertiary = Color(0xFF835400),
                onTertiary = Color.White,
                tertiaryContainer = Color(0xFFFFE8B5),
                onTertiaryContainer = Color(0xFF291700),
                inversePrimary = sparkler,
                surfaceTint = Color(0xFFA94312),
                background = Color(0xFFFAF8F4),
                onBackground = Color(0xFF141B2B),
                surface = Color(0xFFFAF8F4),
                onSurface = Color(0xFF141B2B),
                surfaceVariant = Color(0xFFE7E8F0),
                onSurfaceVariant = Color(0xFF434B61),
                outline = Color(0xFF737C96),
                outlineVariant = Color(0xFFC8CEDE),
                inverseSurface = Color(0xFF212B42),
                inverseOnSurface = Color(0xFFF3F0E8),
                surfaceBright = Color(0xFFFFFEFC),
                surfaceDim = Color(0xFFDADCE6),
                surfaceContainerLowest = Color.White,
                surfaceContainerLow = Color(0xFFF4F3EF),
                surfaceContainer = Color(0xFFEEECE7),
                surfaceContainerHigh = Color(0xFFE7E5DF),
                surfaceContainerHighest = Color(0xFFE0DDD6),
                primaryFixed = Color(0xFFFFE8A8),
                primaryFixedDim = sparkler,
                onPrimaryFixed = Color(0xFF261A00),
                onPrimaryFixedVariant = Color(0xFF5A4000),
                secondaryFixed = Color(0xFFDCE4F5),
                secondaryFixedDim = Color(0xFFB4C3E3),
                onSecondaryFixed = Color(0xFF101B33),
                onSecondaryFixedVariant = Color(0xFF2A3A5C),
                tertiaryFixed = Color(0xFFFFE8B5),
                tertiaryFixedDim = Color(0xFFFFB86B),
                onTertiaryFixed = Color(0xFF281400),
                onTertiaryFixedVariant = Color(0xFF5F3507),
            )
        }
    }
    SeasonalTheme.HALLOWEEN -> {
        val pumpkin = Color(0xFFFF6D1A)
        val pumpkinLight = Color(0xFFFF8F40)
        val pumpkinSoft = Color(0xFFFFB07A)
        val deepInk = Color(0xFF281204)
        val midnight = Color(0xFF1B0E07)
        val base = if (dark) darkColorScheme() else lightColorScheme()
        if (dark) {
            base.copy(
                primary = pumpkinLight,
                onPrimary = Color(0xFF2B1100),
                primaryContainer = Color(0xFF4D2105),
                onPrimaryContainer = Color(0xFFFFCFB0),
                secondary = pumpkinSoft,
                onSecondary = Color(0xFF311603),
                secondaryContainer = Color(0xFF391C0B),
                onSecondaryContainer = Color(0xFFFFDEC4),
                tertiary = Color(0xFFFFD166),
                onTertiary = Color(0xFF2C1E00),
                tertiaryContainer = Color(0xFF473100),
                onTertiaryContainer = Color(0xFFFFE6A3),
                inversePrimary = Color(0xFFA83E00),
                surfaceTint = pumpkinLight,
                background = midnight,
                onBackground = Color(0xFFFFEFE6),
                surface = midnight,
                onSurface = Color(0xFFFFEFE6),
                surfaceVariant = Color(0xFF371E12),
                onSurfaceVariant = Color(0xFFE5BEA6),
                outline = Color(0xFFB37855),
                outlineVariant = Color(0xFF54301D),
                inverseSurface = Color(0xFFFFEFE6),
                inverseOnSurface = Color(0xFF2B150A),
                surfaceBright = Color(0xFF3E2214),
                surfaceDim = Color(0xFF140A05),
                surfaceContainerLowest = Color(0xFF120904),
                surfaceContainerLow = Color(0xFF221209),
                surfaceContainer = Color(0xFF29160C),
                surfaceContainerHigh = Color(0xFF321B0F),
                surfaceContainerHighest = Color(0xFF3D2113),
                primaryFixed = pumpkinSoft,
                primaryFixedDim = pumpkinLight,
                onPrimaryFixed = deepInk,
                onPrimaryFixedVariant = Color(0xFF6B2800),
                secondaryFixed = Color(0xFFFFDEC4),
                secondaryFixedDim = pumpkinSoft,
                onSecondaryFixed = deepInk,
                onSecondaryFixedVariant = Color(0xFF5C2B10),
                tertiaryFixed = Color(0xFFFFE6A3),
                tertiaryFixedDim = Color(0xFFFFD166),
                onTertiaryFixed = Color(0xFF261900),
                onTertiaryFixedVariant = Color(0xFF573B00),
            )
        } else {
            base.copy(
                primary = Color(0xFFB84600),
                onPrimary = Color.White,
                primaryContainer = Color(0xFFFFDFC7),
                onPrimaryContainer = Color(0xFF3B1500),
                secondary = Color(0xFF8C4A1E),
                onSecondary = Color.White,
                secondaryContainer = Color(0xFFFFE8D6),
                onSecondaryContainer = Color(0xFF361705),
                tertiary = Color(0xFF7A5900),
                onTertiary = Color.White,
                tertiaryContainer = Color(0xFFFFEAB0),
                onTertiaryContainer = Color(0xFF291B00),
                inversePrimary = pumpkin,
                surfaceTint = Color(0xFFB84600),
                background = Color(0xFFFFF8F3),
                onBackground = Color(0xFF271307),
                surface = Color(0xFFFFF8F3),
                onSurface = Color(0xFF271307),
                surfaceVariant = Color(0xFFF6E2D5),
                onSurfaceVariant = Color(0xFF5A3722),
                outline = Color(0xFF8C6248),
                outlineVariant = Color(0xFFDFC1AE),
                inverseSurface = Color(0xFF341A0C),
                inverseOnSurface = Color(0xFFFFEFE5),
                surfaceBright = Color(0xFFFFFBF8),
                surfaceDim = Color(0xFFEBD3C3),
                surfaceContainerLowest = Color.White,
                surfaceContainerLow = Color(0xFFFFF1E8),
                surfaceContainer = Color(0xFFFCE8DC),
                surfaceContainerHigh = Color(0xFFF6DFD0),
                surfaceContainerHighest = Color(0xFFF0D5C3),
                primaryFixed = pumpkinSoft,
                primaryFixedDim = pumpkinLight,
                onPrimaryFixed = deepInk,
                onPrimaryFixedVariant = Color(0xFF6B2800),
                secondaryFixed = Color(0xFFFFDEC4),
                secondaryFixedDim = pumpkinSoft,
                onSecondaryFixed = deepInk,
                onSecondaryFixedVariant = Color(0xFF5C2B10),
                tertiaryFixed = Color(0xFFFFE6A3),
                tertiaryFixedDim = Color(0xFFFFD166),
                onTertiaryFixed = Color(0xFF261900),
                onTertiaryFixedVariant = Color(0xFF573B00),
            )
        }
    }
    SeasonalTheme.CHRISTMAS -> buildTonalColorScheme(
        seed = Color(0xFF7BCBFF),
        ink = Color(0xFF0E6444),
        complement = Color(0xFFFFA8A8),
        dark = dark,
    )
    SeasonalTheme.EASTER -> buildTonalColorScheme(
        seed = Color(0xFFC9A7FF),
        ink = Color(0xFF5E3B9E),
        complement = Color(0xFFFFE082),
        dark = dark,
    )
    SeasonalTheme.ST_PATRICKS -> seedColorScheme(0xFF1EC96BL, dark)
    else -> null
}

/**
 * Resolves the active seasonal theme (if any) considering entitlement, user selection, and calendar date.
 */
fun activeSeasonalTheme(
    appearance: Appearance,
    allowCustomTheme: Boolean,
    seasonalTouchesEnabled: Boolean,
    today: LocalDate = TempoClock.localDate(),
): SeasonalTheme? {
    if (!seasonalTouchesEnabled) return null
    val normalized = appearance.seasonalTheme.normalized()
    return when {
        allowCustomTheme && normalized != SeasonalTheme.AUTO -> normalized
        normalized == SeasonalTheme.AUTO -> activeCalendarSeason(today)
        else -> null
    }
}

/**
 * Resolves the optional custom [ColorScheme] scoped to the user's Profile screen.
 * Returns `null` when custom profile theming is not entitled or not configured
 * (and returns `null` for [ThemePreset.MATERIAL_YOU], which callers handle with dynamic colours).
 */
fun profileColorScheme(
    appearance: Appearance,
    allowCustomTheme: Boolean,
    dark: Boolean,
): ColorScheme? {
    if (!allowCustomTheme) return null
    val profileSeed = appearance.profileThemeSeed
    if (profileSeed != null) return seedColorScheme(profileSeed, dark)
    val profilePreset = appearance.profileThemePreset ?: return null
    if (profilePreset == ThemePreset.MATERIAL_YOU) return null
    return presetColorScheme(profilePreset, dark)
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun TempoTheme(
    appearance: Appearance,
    allowCustomTheme: Boolean = false,
    seasonalTouchesEnabled: Boolean = false,
    overrideScheme: ColorScheme? = null,
    content: @Composable () -> Unit,
) {
    val dark = when (appearance.mode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val context = LocalContext.current
    val customSeed = appearance.customThemeSeed
    val activeSeason = if (seasonalTouchesEnabled) {
        activeSeasonalTheme(
            appearance = appearance,
            allowCustomTheme = allowCustomTheme,
            seasonalTouchesEnabled = true,
            today = TempoClock.localDate(),
        )
    } else null
    val scheme = when {
        overrideScheme != null -> overrideScheme
        appearance.selectedPreset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31 ->
            if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        allowCustomTheme && customSeed != null && !appearance.dynamicColour ->
            seedColorScheme(customSeed, dark)
        activeSeason != null ->
            seasonalColorScheme(activeSeason, dark)
                ?: presetColorScheme(appearance.selectedPreset, dark)
        else -> presetColorScheme(appearance.selectedPreset, dark)
    }
    val shapes = if (appearance.feel == ExpressiveFeel.EXPRESSIVE) {
        Shapes(
            extraSmall = RoundedCornerShape(TempoShapes.CornerSmall),
            small = RoundedCornerShape(TempoShapes.CornerMedium),
            medium = RoundedCornerShape(TempoShapes.CornerLargeIncreased),
            large = RoundedCornerShape(TempoShapes.CornerExtraLarge),
            extraLarge = RoundedCornerShape(36.dp),
        )
    } else {
        Shapes(
            extraSmall = RoundedCornerShape(TempoShapes.CornerExtraSmall),
            small = RoundedCornerShape(TempoShapes.CornerSmall),
            medium = RoundedCornerShape(TempoShapes.CornerMedium),
            large = RoundedCornerShape(TempoShapes.CornerLarge),
            extraLarge = RoundedCornerShape(24.dp),
        )
    }
    CompositionLocalProvider(
        LocalExpressiveFeel provides appearance.feel,
        LocalIsDarkTheme provides dark,
        LocalActiveSeason provides activeSeason,
    ) {
        MaterialExpressiveTheme(
            colorScheme = animateColorScheme(scheme),
            motionScheme = if (appearance.feel == ExpressiveFeel.EXPRESSIVE) MotionScheme.expressive() else MotionScheme.standard(),
            typography = TempoTypography,
            shapes = shapes,
            content = content,
        )
    }
}

/**
 * Every accent and surface role belongs to the selected preset, including fixed roles.
 * Surface containers are stepped distinctly for bold tonal layering while keeping
 * every pair in PaletteTest >= 4.5:1 text contrast and >= 3:1 border contrast.
 */
fun presetColorScheme(preset: ThemePreset, dark: Boolean): ColorScheme {
    val (seed, ink, complement) = when (preset) {
        ThemePreset.FOREST, ThemePreset.MATERIAL_YOU -> Triple(Color(0xFFB7F397), Color(0xFF386A25), Color(0xFFACE0D3))
        ThemePreset.OCEAN -> Triple(Color(0xFFA2DFFF), Color(0xFF00658A), Color(0xFF9DE3CF))
        ThemePreset.AMBER -> Triple(Color(0xFFFFD59B), Color(0xFF805600), Color(0xFFFFBEA5))
        ThemePreset.RED -> Triple(Color(0xFFFFB4AB), Color(0xFFB3261E), Color(0xFFFFA36C))
        ThemePreset.VIOLET -> Triple(Color(0xFFD3BCFF), Color(0xFF67508D), Color(0xFFF4B8DB))
        ThemePreset.ROSE -> Triple(Color(0xFFFFB6C6), Color(0xFF914660), Color(0xFFD3BCFF))
    }
    return buildTonalColorScheme(seed = seed, ink = ink, complement = complement, dark = dark)
}

/**
 * Generates a contrast-safe M3 Expressive ColorScheme from any arbitrary RGB/ARGB seed colour
 * (used by Tempo Plus custom HEX themes). Ensures `seed` (dark primary / light container) is
 * luminous and `ink` (light primary / dark inversePrimary) has >= 4.5:1 contrast against white
 * and light containers.
 */
fun seedColorScheme(seedArgb: Long, dark: Boolean): ColorScheme {
    val rgb = (seedArgb or 0xFF000000L).toInt()
    val hsl = FloatArray(3)
    rgbToHsl(rgb, hsl)
    val h = hsl[0]
    val s = hsl[1].coerceIn(0.28f, 0.88f)
    // Bright pastel seed for dark primary & light tinted surfaces.
    val seed = Color(hslToRgb(h, s.coerceAtMost(0.78f), 0.78f))
    // Deep saturated ink for light-mode primary that guarantees >= 4.5:1 contrast on white/container.
    var inkLightness = hsl[2].coerceIn(0.24f, 0.36f)
    var inkColor = Color(hslToRgb(h, s.coerceAtLeast(0.45f), inkLightness))
    repeat(8) {
        if (wcagContrast(inkColor, Color.White) >= 5.2f) return@repeat
        inkLightness = (inkLightness - 0.04f).coerceAtLeast(0.14f)
        inkColor = Color(hslToRgb(h, s.coerceAtLeast(0.45f), inkLightness))
    }
    val complement = Color(hslToRgb((h + 48f) % 360f, (s * 0.78f).coerceIn(0.28f, 0.72f), 0.78f))
    return buildTonalColorScheme(seed = seed, ink = inkColor, complement = complement, dark = dark)
}

private fun rgbToHsl(argb: Int, out: FloatArray) {
    val r = ((argb shr 16) and 0xFF) / 255f
    val g = ((argb shr 8) and 0xFF) / 255f
    val b = (argb and 0xFF) / 255f
    val max = maxOf(r, g, b)
    val min = minOf(r, g, b)
    val l = (max + min) / 2f
    val d = max - min
    val s = if (d == 0f) 0f else d / (1f - kotlin.math.abs(2f * l - 1f))
    val h = when {
        d == 0f -> 0f
        max == r -> 60f * (((g - b) / d) % 6f)
        max == g -> 60f * (((b - r) / d) + 2f)
        else -> 60f * (((r - g) / d) + 4f)
    }
    out[0] = (h + 360f) % 360f
    out[1] = s.coerceIn(0f, 1f)
    out[2] = l.coerceIn(0f, 1f)
}

private fun hslToRgb(h: Float, s: Float, l: Float): Int {
    val hue = (h % 360f + 360f) % 360f
    val c = (1f - kotlin.math.abs(2f * l - 1f)) * s
    val x = c * (1f - kotlin.math.abs(((hue / 60f) % 2f) - 1f))
    val m = l - c / 2f
    val (r1, g1, b1) = when {
        hue < 60f -> Triple(c, x, 0f)
        hue < 120f -> Triple(x, c, 0f)
        hue < 180f -> Triple(0f, c, x)
        hue < 240f -> Triple(0f, x, c)
        hue < 300f -> Triple(x, 0f, c)
        else -> Triple(c, 0f, x)
    }
    val r = ((r1 + m) * 255f).toInt().coerceIn(0, 255)
    val g = ((g1 + m) * 255f).toInt().coerceIn(0, 255)
    val b = ((b1 + m) * 255f).toInt().coerceIn(0, 255)
    return (0xFF shl 24) or (r shl 16) or (g shl 8) or b
}

private fun wcagLuminance(c: Color): Float {
    fun lin(v: Float) = if (v <= 0.04045f) v / 12.92f else Math.pow(((v + 0.055f) / 1.055f).toDouble(), 2.4).toFloat()
    return 0.2126f * lin(c.red) + 0.7152f * lin(c.green) + 0.0722f * lin(c.blue)
}

private fun wcagContrast(a: Color, b: Color): Float {
    val l1 = wcagLuminance(a)
    val l2 = wcagLuminance(b)
    return (maxOf(l1, l2) + 0.05f) / (minOf(l1, l2) + 0.05f)
}

private fun buildTonalColorScheme(seed: Color, ink: Color, complement: Color, dark: Boolean): ColorScheme {
    val neutral = lerp(seed, Color(0xFFBFC6BE), .45f)
    val darkText = lerp(Color.Black, seed, .12f)
    val lightText = lerp(Color.White, seed, .10f)
    // Dark surfaces keep a deep velvety tint with unmistakable tonal steps.
    fun darkTone(fraction: Float) = lerp(Color.Black, seed, fraction)
    fun lightTone(fraction: Float) = lerp(Color.White, neutral, fraction)
    val secondary = if (dark) neutral else lerp(Color.Black, neutral, .42f)
    val tertiary = if (dark) complement else lerp(Color.Black, complement, .40f)
    val base = if (dark) darkColorScheme() else lightColorScheme()
    return base.copy(
        primary = if (dark) seed else ink,
        onPrimary = if (dark) darkText else Color.White,
        primaryContainer = if (dark) lerp(Color.Black, seed, .27f) else lerp(seed, Color.White, .46f),
        onPrimaryContainer = if (dark) seed else darkText,
        secondary = secondary,
        onSecondary = if (dark) darkText else Color.White,
        secondaryContainer = if (dark) darkTone(.25f) else lightTone(.46f),
        onSecondaryContainer = if (dark) lightText else darkText,
        tertiary = tertiary,
        onTertiary = if (dark) darkText else Color.White,
        tertiaryContainer = if (dark) lerp(Color.Black, complement, .27f) else lerp(complement, Color.White, .12f),
        onTertiaryContainer = if (dark) complement else darkText,
        inversePrimary = if (dark) ink else seed,
        surfaceTint = if (dark) seed else ink,
        background = if (dark) darkTone(.09f) else lightTone(.08f),
        onBackground = if (dark) lightText else darkText,
        surface = if (dark) darkTone(.09f) else lightTone(.08f),
        onSurface = if (dark) lightText else darkText,
        surfaceVariant = if (dark) darkTone(.23f) else lightTone(.52f),
        onSurfaceVariant = if (dark) lerp(neutral, Color.White, 0.14f) else darkTone(.30f),
        outline = if (dark) darkTone(.65f) else darkTone(.52f),
        outlineVariant = if (dark) darkTone(.34f) else lightTone(.72f),
        inverseSurface = if (dark) lightText else darkText,
        inverseOnSurface = if (dark) darkText else lightText,
        surfaceBright = if (dark) darkTone(.27f) else lightTone(.04f),
        surfaceDim = if (dark) darkTone(.06f) else lightTone(.68f),
        surfaceContainerLowest = if (dark) darkTone(.05f) else Color.White,
        surfaceContainerLow = if (dark) darkTone(.14f) else lightTone(.15f),
        surfaceContainer = if (dark) darkTone(.18f) else lightTone(.23f),
        surfaceContainerHigh = if (dark) darkTone(.23f) else lightTone(.32f),
        surfaceContainerHighest = if (dark) darkTone(.29f) else lightTone(.42f),
        primaryFixed = seed,
        primaryFixedDim = lerp(seed, ink, .20f),
        onPrimaryFixed = darkText,
        onPrimaryFixedVariant = lerp(ink, Color.Black, .35f),
        secondaryFixed = neutral,
        secondaryFixedDim = lerp(neutral, Color.Black, .10f),
        onSecondaryFixed = darkText,
        onSecondaryFixedVariant = darkTone(.36f),
        tertiaryFixed = complement,
        tertiaryFixedDim = lerp(complement, Color.Black, .10f),
        onTertiaryFixed = darkText,
        onTertiaryFixedVariant = lerp(Color.Black, complement, .36f),
    )
}

@Composable
private fun animateColorScheme(target: ColorScheme): ColorScheme {
    val transition = updateTransition(targetState = target, label = "Tempo theme")
    @Composable fun color(label: String, value: @Composable (ColorScheme) -> Color) =
        transition.animateColor(
            transitionSpec = { spring(dampingRatio = 1f, stiffness = 1600f) },
            label = label,
            targetValueByState = value,
        ).value
    return target.copy(
        primary = color("primary") { it.primary }, onPrimary = color("on primary") { it.onPrimary },
        primaryContainer = color("primary container") { it.primaryContainer }, onPrimaryContainer = color("on primary container") { it.onPrimaryContainer },
        inversePrimary = color("inverse primary") { it.inversePrimary },
        error = color("error") { it.error }, onError = color("on error") { it.onError },
        errorContainer = color("error container") { it.errorContainer }, onErrorContainer = color("on error container") { it.onErrorContainer },
        secondary = color("secondary") { it.secondary }, onSecondary = color("on secondary") { it.onSecondary },
        secondaryContainer = color("secondary container") { it.secondaryContainer }, onSecondaryContainer = color("on secondary container") { it.onSecondaryContainer },
        tertiary = color("tertiary") { it.tertiary }, onTertiary = color("on tertiary") { it.onTertiary },
        tertiaryContainer = color("tertiary container") { it.tertiaryContainer }, onTertiaryContainer = color("on tertiary container") { it.onTertiaryContainer },
        background = color("background") { it.background }, onBackground = color("on background") { it.onBackground },
        surface = color("surface") { it.surface }, onSurface = color("on surface") { it.onSurface },
        surfaceVariant = color("surface variant") { it.surfaceVariant }, onSurfaceVariant = color("on surface variant") { it.onSurfaceVariant },
        surfaceTint = color("surface tint") { it.surfaceTint }, inverseSurface = color("inverse surface") { it.inverseSurface },
        inverseOnSurface = color("inverse on surface") { it.inverseOnSurface }, outline = color("outline") { it.outline },
        outlineVariant = color("outline variant") { it.outlineVariant }, scrim = color("scrim") { it.scrim },
        surfaceBright = color("surface bright") { it.surfaceBright }, surfaceDim = color("surface dim") { it.surfaceDim },
        surfaceContainer = color("surface container") { it.surfaceContainer }, surfaceContainerHigh = color("surface container high") { it.surfaceContainerHigh },
        surfaceContainerHighest = color("surface container highest") { it.surfaceContainerHighest }, surfaceContainerLow = color("surface container low") { it.surfaceContainerLow },
        surfaceContainerLowest = color("surface container lowest") { it.surfaceContainerLowest },
        primaryFixed = color("primary fixed") { it.primaryFixed }, primaryFixedDim = color("primary fixed dim") { it.primaryFixedDim },
        onPrimaryFixed = color("on primary fixed") { it.onPrimaryFixed }, onPrimaryFixedVariant = color("on primary fixed variant") { it.onPrimaryFixedVariant },
        secondaryFixed = color("secondary fixed") { it.secondaryFixed }, secondaryFixedDim = color("secondary fixed dim") { it.secondaryFixedDim },
        onSecondaryFixed = color("on secondary fixed") { it.onSecondaryFixed }, onSecondaryFixedVariant = color("on secondary fixed variant") { it.onSecondaryFixedVariant },
        tertiaryFixed = color("tertiary fixed") { it.tertiaryFixed }, tertiaryFixedDim = color("tertiary fixed dim") { it.tertiaryFixedDim },
        onTertiaryFixed = color("on tertiary fixed") { it.onTertiaryFixed }, onTertiaryFixedVariant = color("on tertiary fixed variant") { it.onTertiaryFixedVariant },
    )
}
