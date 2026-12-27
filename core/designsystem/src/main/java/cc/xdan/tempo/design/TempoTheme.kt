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

val LocalExpressiveFeel = compositionLocalOf { ExpressiveFeel.EXPRESSIVE }
val LocalIsDarkTheme = compositionLocalOf { false }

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

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun TempoTheme(appearance: Appearance, content: @Composable () -> Unit) {
    val dark = when (appearance.mode) {
        ThemeMode.DARK -> true
        ThemeMode.LIGHT -> false
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
    }
    val context = LocalContext.current
    val scheme = if (appearance.selectedPreset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(appearance.selectedPreset, dark)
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
