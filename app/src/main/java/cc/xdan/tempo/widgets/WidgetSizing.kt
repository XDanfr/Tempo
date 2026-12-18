package cc.xdan.tempo.widgets

import android.appwidget.AppWidgetManager
import android.os.Build
import android.os.Bundle
import android.util.SizeF
import kotlin.math.ceil
import kotlin.math.roundToInt

/** Canonical widget size classes aligned with Material 3 Expressive adaptive breakpoints. */
internal enum class WidgetSizeClass {
    COMPACT,
    SQUARE,
    WIDE,
    EXPANDED,
}

internal data class SquareCookieBudget(
    val cookieSizeDp: Int,
    val labelInsideCookie: Boolean,
)

internal fun streakPillHeightDp(compact: Boolean, safeFontScale: Float): Int {
    val base = if (compact) 20f else 24f
    val textSp = if (compact) 11f else 12f
    val needed = ceil(textSp * 1.4f * safeFontScale) + 6f
    return maxOf(base, needed).roundToInt()
}

internal fun checkInPillHeightDp(safeFontScale: Float): Int {
    val needed = ceil(11f * 1.4f * safeFontScale) + 10f
    return maxOf(30f, needed).roundToInt()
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

    val showSquareFooter: Boolean = effectiveHeight >= 232

    private fun lineHeightDp(sp: Int): Float = ceil(sp * 1.4f * safeFontScale)

    /**
     * Computes Square widget cookie diameter from the actual enabled chrome elements and font scale
     * so vertical content never overflows the host-reported bounds.
     */
    fun squareCookieBudget(
        maxTitleLines: Int,
        hasCountdown: Boolean,
        showFooter: Boolean,
        showStreak: Boolean,
    ): SquareCookieBudget {
        val titleSp = if (heightDp >= 185f) 18 else 16
        val outerPaddingDp = 28f // 14dp top + 14dp bottom
        val statusRowDp = lineHeightDp(11) + 2f // status label + 2dp spacer
        val titleRowDp = maxOf(18f, lineHeightDp(titleSp) * maxTitleLines.coerceAtLeast(1))
        val preCookieSpacerDp = 8f
        val footerRowDp = if (showFooter) 6f + lineHeightDp(11) else 0f
        val streakRowDp = if (showStreak) 8f + streakPillHeightDp(compact = false, safeFontScale = safeFontScale) else 0f
        val baseChromeDp = outerPaddingDp + statusRowDp + titleRowDp + preCookieSpacerDp + footerRowDp + streakRowDp

        val maxHorizontalCookie = (widthDp - 28f).coerceAtLeast(32f)
        val availableInside = minOf(maxHorizontalCookie, heightDp - baseChromeDp, 136f)
        if (!hasCountdown || availableInside >= 88f) {
            return SquareCookieBudget(
                cookieSizeDp = availableInside.toInt().coerceAtLeast(32),
                labelInsideCookie = availableInside >= 88f,
            )
        }

        val externalUnitLabelDp = 4f + lineHeightDp(11)
        val availableExternal = minOf(maxHorizontalCookie, heightDp - baseChromeDp - externalUnitLabelDp, 87f)
        return SquareCookieBudget(
            cookieSizeDp = availableExternal.toInt().coerceAtLeast(32),
            labelInsideCookie = false,
        )
    }

    val cookieSizeDp: Int = squareCookieBudget(
        maxTitleLines = if (effectiveHeight >= 185) 2 else 1,
        hasCountdown = true,
        showFooter = showSquareFooter,
        showStreak = false,
    ).cookieSizeDp

    val labelInsideCookie: Boolean = cookieSizeDp >= 88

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
