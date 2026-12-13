package cc.xdan.tempo.widgets

import android.appwidget.AppWidgetManager
import android.os.Build
import android.os.Bundle
import android.util.SizeF

/** Canonical widget size classes aligned with Material 3 Expressive adaptive breakpoints. */
internal enum class WidgetSizeClass {
    COMPACT,
    SQUARE,
    WIDE,
    EXPANDED,
}

/**
 * Font-adjusted size budgets for a single host-reported widget footprint.
 *
 * Pure data model with no Glance or RemoteViews dependency so any renderer (Glance or Remote Compose)
 * can consume the exact same layout decisions.
 */
internal data class WidgetSizeSpec(
    val widthDp: Float,
    val heightDp: Float,
    val fontScale: Float = 1f,
) {
    val safeFontScale: Float = fontScale.coerceAtLeast(1f)
    val effectiveWidth: Int = (widthDp / safeFontScale).toInt()
    val effectiveHeight: Int = (heightDp / safeFontScale).toInt()

    val sizeClass: WidgetSizeClass = when {
        effectiveHeight < 136 -> WidgetSizeClass.COMPACT
        (effectiveWidth >= 280 && effectiveHeight >= 230) || (effectiveWidth < 280 && effectiveHeight >= 300) ->
            WidgetSizeClass.EXPANDED
        effectiveWidth >= 256 -> WidgetSizeClass.WIDE
        else -> WidgetSizeClass.SQUARE
    }

    val compactSplit: Boolean =
        sizeClass == WidgetSizeClass.COMPACT && effectiveWidth >= 220 && effectiveHeight >= 56

    val stackedHero: Boolean = effectiveWidth < 280

    val cookieSizeDp: Int = minOf(effectiveWidth - 32, effectiveHeight - 108, 136).coerceAtLeast(48)

    val labelInsideCookie: Boolean = cookieSizeDp >= 88

    val showSquareFooter: Boolean = effectiveHeight >= 232

    val showWideFooter: Boolean = effectiveHeight >= 164

    val heroHeightDp: Int = when (sizeClass) {
        WidgetSizeClass.EXPANDED -> if (stackedHero) 144 else 124
        else -> effectiveHeight
    }

    val maxAgendaRows: Int = if (sizeClass != WidgetSizeClass.EXPANDED) {
        0
    } else {
        ((effectiveHeight - heroHeightDp - 44) / 56).coerceIn(1, 5)
    }

    private val wideHeroBudgetHeight: Int = effectiveHeight - if (showWideFooter) 52 else 16
    private val activeHeroHeight: Int = if (sizeClass == WidgetSizeClass.EXPANDED) heroHeightDp else wideHeroBudgetHeight

    val showHeroMetadata: Boolean = activeHeroHeight >= 104

    val showHeroProgress: Boolean = activeHeroHeight >= 140

    val showCheckInAction: Boolean =
        (sizeClass == WidgetSizeClass.WIDE || (sizeClass == WidgetSizeClass.EXPANDED && !stackedHero)) &&
            effectiveWidth >= 290 &&
            activeHeroHeight >= 116
}

/** Extracts host-reported widget sizes (API 31+) or synthesizes portrait/landscape bounds on older APIs. */
internal fun resolveWidgetSizes(options: Bundle, defaultCompact: Boolean): List<SizeF> {
    if (Build.VERSION.SDK_INT >= 31) {
        @Suppress("DEPRECATION")
        val reported = options.getParcelableArrayList<SizeF>(AppWidgetManager.OPTION_APPWIDGET_SIZES)
        reported
            ?.filter { it.width.isFinite() && it.height.isFinite() && it.width > 0f && it.height > 0f }
            ?.distinct()
            ?.take(16)
            ?.takeIf { it.isNotEmpty() }
            ?.let { return it }
    }
    val minWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_WIDTH, 140).coerceAtLeast(1)
    val minHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MIN_HEIGHT, if (defaultCompact) 56 else 110).coerceAtLeast(1)
    val maxWidth = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_WIDTH, minWidth).coerceAtLeast(minWidth)
    val maxHeight = options.getInt(AppWidgetManager.OPTION_APPWIDGET_MAX_HEIGHT, minHeight).coerceAtLeast(minHeight)
    return listOf(
        SizeF(minWidth.toFloat(), maxHeight.toFloat()),
        SizeF(maxWidth.toFloat(), minHeight.toFloat()),
    ).distinct()
}
