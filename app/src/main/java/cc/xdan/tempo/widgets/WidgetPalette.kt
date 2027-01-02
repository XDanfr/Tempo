package cc.xdan.tempo.widgets

import android.content.Context
import android.os.Build
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.dynamicDarkColorScheme
import androidx.compose.material3.dynamicLightColorScheme
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.lerp
import cc.xdan.tempo.design.colourContrast
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.design.seedColorScheme
import cc.xdan.tempo.design.subjectOutline
import cc.xdan.tempo.model.Appearance
import cc.xdan.tempo.model.ThemeMode
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.plus.AccountStatusStore

internal data class WidgetResolvedPalette(
    val outerSurface: Color,
    val heroContainer: Color,
    val onHeroContainer: Color,
    val heroSubtleInk: Color,
    val pillChipFill: Color,
    val onPillChip: Color,
    val countdownContainer: Color,
    val onCountdownContainer: Color,
    val upcomingContainer: Color,
    val upcomingStroke: Color,
    val onUpcomingContainer: Color,
    val freeContainer: Color,
    val freeStroke: Color,
    val onFreeContainer: Color,
    val accentInk: Color,
    val footerInk: Color,
    val footerSubtleInk: Color,
    val checkInCheckedFill: Color,
    val onCheckInChecked: Color,
    val checkInUncheckedFill: Color,
    val onCheckInUnchecked: Color,
    val progressTrack: Color,
    val progressIndicator: Color,
    val streakPausedFill: Color,
    val onStreakPaused: Color,
    val streakCheckedFill: Color,
    val onStreakChecked: Color,
    val streakPendingFill: Color,
    val onStreakPending: Color,
)

internal data class AgendaRowColors(
    val container: Color,
    val accentBar: Color,
    val titleInk: Color,
    val metaInk: Color,
    val isDashed: Boolean = false,
)

internal fun resolveColorScheme(
    context: Context,
    config: WidgetConfig,
    appearance: Appearance,
): Pair<ColorScheme, Boolean> {
    val selectedPreset = config.preset ?: appearance.selectedPreset
    val mode = if (config.preset == null) appearance.mode else config.mode
    val nightMask = context.resources.configuration.uiMode and 0x30
    val dark = mode == ThemeMode.DARK || (mode == ThemeMode.SYSTEM && nightMask == 0x20)
    val customSeed = config.customSeedArgb?.takeIf { AccountStatusStore.isPlusEntitled.value }
    val scheme = when {
        customSeed != null -> seedColorScheme(customSeed, dark)
        selectedPreset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31 ->
            if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
        else -> presetColorScheme(selectedPreset, dark)
    }
    return scheme to dark
}

/** Guarantees WCAG AA >= 4.5:1 contrast for text/icons on any opaque fill. */
internal fun widgetInkOn(background: Color): Color {
    val opaque = if (background.alpha >= 1f) background else background.copy(alpha = 1f)
    val deepInk = Color(0xFF141D14)
    val crispLight = Color(0xFFFAFDF8)
    val candidates = listOf(deepInk, crispLight, Color.White, Color.Black)
    return candidates.maxBy { colourContrast(it, opaque) }
}

private fun subtleInkOn(primaryInk: Color, background: Color): Color {
    val candidate = lerp(primaryInk, background, 0.18f)
    return if (colourContrast(candidate, background) >= 4.5f) candidate else primaryInk
}

/**
 * Harmonizes a subject or break accent colour against the active M3 [scheme] so translucent or
 * high-chroma swatches remain balanced and legible across light and dark modes.
 */
internal fun harmonizedSubjectFill(
    scheme: ColorScheme,
    accentArgb: Long,
    dark: Boolean,
    prominent: Boolean,
): Color {
    val opaque = Color(accentArgb).compositeOver(scheme.surfaceContainerHigh).copy(alpha = 1f)
    return when {
        prominent && !dark -> lerp(opaque, scheme.primaryContainer, 0.12f)
        prominent && dark -> lerp(opaque, scheme.surfaceContainerHigh, 0.14f)
        !prominent && !dark -> lerp(scheme.surfaceContainerLow, opaque, 0.28f)
        else -> lerp(scheme.surfaceContainerHigh, opaque, 0.20f)
    }
}

internal fun resolveWidgetPalette(
    scheme: ColorScheme,
    dark: Boolean,
    accentArgb: Long?,
    useSubjectAccents: Boolean,
    isTerminal: Boolean,
): WidgetResolvedPalette {
    val outerSurface = if (dark) scheme.surfaceContainerLowest else scheme.surfaceContainer
    val heroContainer = if (isTerminal) scheme.surfaceContainerHigh else scheme.primaryContainer
    val onHero = if (isTerminal) {
        if (colourContrast(scheme.onSurface, heroContainer) >= 4.5f) scheme.onSurface else widgetInkOn(heroContainer)
    } else {
        widgetInkOn(heroContainer)
    }
    val heroSubtle = subtleInkOn(onHero, heroContainer)
    val pillChipFill = lerp(heroContainer, onHero, 0.14f)
    val onPillChip = widgetInkOn(pillChipFill)

    val countdownContainer = when {
        !isTerminal && useSubjectAccents && accentArgb != null ->
            harmonizedSubjectFill(scheme, accentArgb, dark, prominent = true)
        !isTerminal -> scheme.tertiaryContainer
        else -> scheme.secondaryContainer
    }
    val onCountdown = widgetInkOn(countdownContainer)

    val upcomingContainer = if (dark) scheme.surfaceContainerHigh else scheme.surfaceContainerLow
    val rawUpcomingAccent = if (useSubjectAccents && accentArgb != null) {
        Color(accentArgb).compositeOver(upcomingContainer).copy(alpha = 1f)
    } else {
        scheme.primary
    }
    val upcomingStroke = subjectOutline(rawUpcomingAccent, upcomingContainer)
    val onUpcomingContainer = widgetInkOn(upcomingContainer)

    val freeContainer = if (dark) scheme.surfaceContainerHigh else scheme.surfaceContainerLow
    val rawFreeStroke = if (useSubjectAccents) {
        if (dark) Color(0xFF7DD3DB) else Color(0xFF006874)
    } else {
        scheme.secondary
    }
    val freeStroke = subjectOutline(rawFreeStroke, freeContainer)
    val onFreeContainer = widgetInkOn(freeContainer)

    val footerInk = if (colourContrast(scheme.onSurface, outerSurface) >= 4.5f) {
        scheme.onSurface
    } else {
        widgetInkOn(outerSurface)
    }
    val footerSubtle = if (colourContrast(scheme.onSurfaceVariant, outerSurface) >= 4.5f) {
        scheme.onSurfaceVariant
    } else {
        subtleInkOn(footerInk, outerSurface)
    }
    val accentInk = if (colourContrast(scheme.primary, outerSurface) >= 3.0f) {
        scheme.primary
    } else {
        footerInk
    }

    val checkInCheckedFill = scheme.primary
    val onCheckInChecked = widgetInkOn(checkInCheckedFill)
    val checkInUncheckedFill = if (dark) scheme.surfaceContainerHighest else scheme.surfaceContainerLowest
    val onCheckInUnchecked = widgetInkOn(checkInUncheckedFill)

    val streakPausedFill = scheme.surfaceContainerHighest
    val onStreakPaused = widgetInkOn(streakPausedFill)
    val streakCheckedFill = scheme.tertiary
    val onStreakChecked = widgetInkOn(streakCheckedFill)
    val streakPendingFill = scheme.tertiaryContainer
    val onStreakPending = widgetInkOn(streakPendingFill)

    val progressIndicator = if (useSubjectAccents && accentArgb != null && !isTerminal) {
        subjectOutline(Color(accentArgb).compositeOver(heroContainer).copy(alpha = 1f), heroContainer)
    } else {
        onHero
    }

    return WidgetResolvedPalette(
        outerSurface = outerSurface,
        heroContainer = heroContainer,
        onHeroContainer = onHero,
        heroSubtleInk = heroSubtle,
        pillChipFill = pillChipFill,
        onPillChip = onPillChip,
        countdownContainer = countdownContainer,
        onCountdownContainer = onCountdown,
        upcomingContainer = upcomingContainer,
        upcomingStroke = upcomingStroke,
        onUpcomingContainer = onUpcomingContainer,
        freeContainer = freeContainer,
        freeStroke = freeStroke,
        onFreeContainer = onFreeContainer,
        accentInk = accentInk,
        footerInk = footerInk,
        footerSubtleInk = footerSubtle,
        checkInCheckedFill = checkInCheckedFill,
        onCheckInChecked = onCheckInChecked,
        checkInUncheckedFill = checkInUncheckedFill,
        onCheckInUnchecked = onCheckInUnchecked,
        progressTrack = lerp(heroContainer, onHero, 0.22f),
        progressIndicator = progressIndicator,
        streakPausedFill = streakPausedFill,
        onStreakPaused = onStreakPaused,
        streakCheckedFill = streakCheckedFill,
        onStreakChecked = onStreakChecked,
        streakPendingFill = streakPendingFill,
        onStreakPending = onStreakPending,
    )
}

internal fun resolveAgendaRowColors(
    scheme: ColorScheme,
    dark: Boolean,
    accentArgb: Long?,
    useSubjectAccents: Boolean,
    isFree: Boolean = false,
): AgendaRowColors {
    if (isFree) {
        val container = if (dark) scheme.surfaceContainerHigh else scheme.surfaceContainerLow
        val rawFree = if (useSubjectAccents) {
            if (dark) Color(0xFF7DD3DB) else Color(0xFF006874)
        } else {
            scheme.secondary
        }
        val stroke = subjectOutline(rawFree, container)
        val titleInk = widgetInkOn(container)
        return AgendaRowColors(
            container = container,
            accentBar = stroke,
            titleInk = titleInk,
            metaInk = subtleInkOn(titleInk, container),
            isDashed = true,
        )
    }

    val container = if (useSubjectAccents && accentArgb != null) {
        harmonizedSubjectFill(scheme, accentArgb, dark, prominent = false)
    } else {
        if (dark) scheme.surfaceContainerHigh else scheme.surfaceContainerLow
    }
    val rawAccent = accentArgb?.let { Color(it).compositeOver(container).copy(alpha = 1f) } ?: scheme.primary
    val accentBar = subjectOutline(rawAccent, container)
    val titleInk = widgetInkOn(container)
    val metaInk = subtleInkOn(titleInk, container)
    return AgendaRowColors(
        container = container,
        accentBar = accentBar,
        titleInk = titleInk,
        metaInk = metaInk,
        isDashed = false,
    )
}
