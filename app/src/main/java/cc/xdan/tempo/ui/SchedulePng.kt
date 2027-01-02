package cc.xdan.tempo.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialShapes
import androidx.core.graphics.ColorUtils
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import cc.xdan.tempo.R
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.design.seasonalColorScheme
import cc.xdan.tempo.design.seedColorScheme
import cc.xdan.tempo.model.SeasonalTheme
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.displayDate
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.ExportAspectPreset
import cc.xdan.tempo.schedule.ExportLayoutStyle
import cc.xdan.tempo.schedule.ImageRow
import cc.xdan.tempo.schedule.ScheduleImagePlan

data class ScheduleRenderResult(
    val bitmap: Bitmap,
    val overflowCount: Int,
    val densityScale: Float,
)

/**
 * Renders a timetable [ScheduleImagePlan] to a local [Bitmap] using Tempo's shared
 * Material 3 Expressive export core.
 */
fun renderSchedulePng(
    context: Context,
    plan: ScheduleImagePlan,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
    plusPalette: PlusExportPalette? = null,
): Bitmap = renderSchedulePngWithMetadata(context, plan, palette, plusPalette).bitmap

/**
 * Renders [plan] and returns overflow and density metadata alongside the bitmap.
 * Fixed-aspect presets (`POST_4_5`, `SQUARE_1_1`, `STORY_9_16`) never throw height-overflow errors;
 * they adapt spacing/typography within readable bounds and cleanly truncate with a `+N more` pill.
 */
/**
 * Curated Tempo Plus export palettes for PNG schedule exports.
 */
enum class PlusExportPalette(val label: String) {
    NEW_YEARS("New Year's"),
    VALENTINES("Valentine's"),
    ST_PATRICKS("St. Patrick's"),
    EASTER("Easter"),
    HALLOWEEN("Halloween"),
    BONFIRE("Bonfire"),
    CHRISTMAS("Christmas"),
    MIDNIGHT_GOLD("Midnight Gold"),
}

fun plusExportPalette(choice: PlusExportPalette, dark: Boolean): ImagePalette = when (choice) {
    PlusExportPalette.NEW_YEARS -> imagePalette(seasonalColorScheme(SeasonalTheme.NEW_YEARS, dark)!!)
    PlusExportPalette.VALENTINES -> imagePalette(seasonalColorScheme(SeasonalTheme.VALENTINES, dark)!!)
    PlusExportPalette.ST_PATRICKS -> imagePalette(seasonalColorScheme(SeasonalTheme.ST_PATRICKS, dark)!!)
    PlusExportPalette.EASTER -> imagePalette(seasonalColorScheme(SeasonalTheme.EASTER, dark)!!)
    PlusExportPalette.HALLOWEEN -> imagePalette(seasonalColorScheme(SeasonalTheme.HALLOWEEN, dark)!!)
    PlusExportPalette.BONFIRE -> imagePalette(seasonalColorScheme(SeasonalTheme.BONFIRE, dark)!!)
    PlusExportPalette.CHRISTMAS -> imagePalette(seasonalColorScheme(SeasonalTheme.CHRISTMAS, dark)!!)
    PlusExportPalette.MIDNIGHT_GOLD -> imagePalette(seedColorScheme(0xFFFFCA28L, dark = true))
}

fun plusExportSeason(choice: PlusExportPalette?): SeasonalTheme? = when (choice) {
    PlusExportPalette.NEW_YEARS -> SeasonalTheme.NEW_YEARS
    PlusExportPalette.VALENTINES -> SeasonalTheme.VALENTINES
    PlusExportPalette.ST_PATRICKS -> SeasonalTheme.ST_PATRICKS
    PlusExportPalette.EASTER -> SeasonalTheme.EASTER
    PlusExportPalette.HALLOWEEN -> SeasonalTheme.HALLOWEEN
    PlusExportPalette.BONFIRE -> SeasonalTheme.BONFIRE
    PlusExportPalette.CHRISTMAS -> SeasonalTheme.CHRISTMAS
    PlusExportPalette.MIDNIGHT_GOLD, null -> null
}

fun renderSchedulePngWithMetadata(
    context: Context,
    plan: ScheduleImagePlan,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
    plusPalette: PlusExportPalette? = null,
): ScheduleRenderResult {
    val useGrid = plan.days.size > 1 && (
        plan.layoutStyle == ExportLayoutStyle.GRID ||
            plan.layoutStyle == ExportLayoutStyle.LANDSCAPE_GRID ||
            plan.aspectPreset != ExportAspectPreset.AUTO
        )
    if (useGrid) {
        return renderScheduleGridPng(context, plan, palette, plusPalette)
    }

    val width = plan.aspectPreset.width ?: plan.width
    val fixedHeight = plan.aspectPreset.height
    val scale = width / 1080f
    val typography = loadExportTypography(context)
    val locale = context.resources.configuration.locales[0]

    val horizontalMargin = (if (plan.aspectPreset == ExportAspectPreset.AUTO) 48f else 64f) * scale
    val topMargin = when (plan.aspectPreset) {
        ExportAspectPreset.STORY_9_16 -> 220f * scale
        ExportAspectPreset.POST_4_5, ExportAspectPreset.SQUARE_1_1 -> 64f * scale
        ExportAspectPreset.AUTO -> 48f * scale
    }
    val bottomMargin = when (plan.aspectPreset) {
        ExportAspectPreset.STORY_9_16 -> 240f * scale
        ExportAspectPreset.POST_4_5, ExportAspectPreset.SQUARE_1_1 -> 56f * scale
        ExportAspectPreset.AUTO -> 48f * scale
    }
    val footerHeight = if (plan.showFooter) 68f * scale else 0f
    val footerGap = if (plan.showFooter) 20f * scale else 0f
    val contentWidth = (width - horizontalMargin * 2f).toInt().coerceAtLeast(1)

    val densityCandidates = if (fixedHeight != null) listOf(1.0f, 0.88f, 0.78f, 0.70f) else listOf(1.0f)

    var chosenLayout: MeasuredScheduleLayout? = null
    for (density in densityCandidates) {
        val measured = measureScheduleLayout(
            context = context,
            plan = plan,
            palette = palette,
            typography = typography,
            locale = locale,
            width = width,
            fixedHeight = fixedHeight,
            horizontalMargin = horizontalMargin,
            topMargin = topMargin,
            bottomMargin = bottomMargin,
            footerHeight = footerHeight,
            footerGap = footerGap,
            contentWidth = contentWidth,
            scale = scale,
            density = density,
        )
        chosenLayout = measured
        if (measured.overflowCount == 0) break
    }

    val layout = requireNotNull(chosenLayout)
    val finalHeight = fixedHeight ?: (layout.contentBottom + footerGap + footerHeight + bottomMargin).toInt()
    if (fixedHeight == null) {
        require(finalHeight <= 16384 && width.toLong() * finalHeight <= 16_000_000L) {
            "This image is too large. Export individual days or fewer details."
        }
    }

    val bitmap = Bitmap.createBitmap(width, finalHeight, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(palette.background)

    // Subtle tonal canvas card framing with clipped sculpted corner watermark for social presets
    if (fixedHeight != null) {
        val frameInset = 28f * scale
        val frameTop = (topMargin - 36f * scale).coerceAtLeast(frameInset)
        val frameBottom = (finalHeight - bottomMargin + 28f * scale).coerceAtMost(finalHeight - frameInset)
        val frameRect = RectF(frameInset, frameTop, width - frameInset, frameBottom)
        drawExpressiveCard(
            canvas = canvas,
            rect = frameRect,
            cornerRadiusPx = 40f * scale,
            fillArgb = palette.surfaceContainerLow,
            strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 90),
            strokeWidthPx = 1.5f * scale,
        )
        canvas.save()
        val frameClip = android.graphics.Path().apply {
            addRoundRect(frameRect, 40f * scale, 40f * scale, android.graphics.Path.Direction.CW)
        }
        canvas.clipPath(frameClip)
        val wmSize = 260f * scale
        drawExpressivePolygon(
            canvas = canvas,
            seed = "cookie12_wm_export",
            bounds = RectF(frameRect.right - wmSize * 0.65f, frameRect.top - wmSize * 0.35f, frameRect.right + wmSize * 0.35f, frameRect.top + wmSize * 0.65f),
            fillArgb = ColorUtils.setAlphaComponent(palette.primaryContainer, if (palette.dark) 55 else 75),
            rotationDeg = 16f,
        )
        canvas.restore()
    }

    val cardRadius = 30f * scale
    val surfaceBg = if (fixedHeight != null) palette.surfaceContainerLow else palette.background

    if (plusPalette != null) {
        drawExportHolidayAccents(canvas, plusPalette, width.toFloat(), finalHeight.toFloat(), scale, palette.dark)
    }

    for (header in layout.headers) {
        canvas.save()
        canvas.translate(header.x, header.y)
        header.layout.draw(canvas)
        canvas.restore()
    }

    for (card in layout.cards) {
        if (card.row.outlined) {
            val rowColour = card.row.colour
            val strokeColor = if (rowColour != null) {
                ColorUtils.blendARGB(palette.outline, rowColour.toInt() or (0xFF shl 24), 0.35f)
            } else {
                palette.outline
            }
            drawExpressiveCard(
                canvas = canvas,
                rect = card.rect,
                cornerRadiusPx = cardRadius,
                fillArgb = ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, if (palette.dark) 110 else 190),
                strokeArgb = strokeColor,
                strokeWidthPx = 2f * scale,
            )
        } else {
            drawExpressiveCard(
                canvas = canvas,
                rect = card.rect,
                cornerRadiusPx = cardRadius,
                fillArgb = card.fillArgb,
            )
        }

        // Sculpted M3 Expressive medallion icon badge on the left when row has a SubjectIcon
        card.iconBounds?.let { badgeRect ->
            val iconVector = card.row.icon.vector()
            if (iconVector != null) {
                val badgeBg = if (palette.dark) {
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 165)
                } else {
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 215)
                }
                if (plusPalette == PlusExportPalette.ST_PATRICKS) {
                    drawExportCloverPolygon(canvas, badgeRect, badgeBg)
                } else {
                    drawExpressivePolygon(canvas, card.row.title, badgeRect, badgeBg)
                }
                val iconPad = badgeRect.width() * 0.24f
                val iconRect = RectF(
                    badgeRect.left + iconPad,
                    badgeRect.top + iconPad,
                    badgeRect.right - iconPad,
                    badgeRect.bottom - iconPad,
                )
                drawVectorIcon(canvas, iconVector, iconRect, card.iconTintArgb)
            }
        }

        canvas.save()
        canvas.translate(card.titleX, card.titleY)
        card.titleLayout.draw(canvas)
        canvas.restore()

        card.subtitleLayout?.let { sub ->
            canvas.save()
            canvas.translate(card.titleX, card.subtitleY)
            sub.draw(canvas)
            canvas.restore()
        }

        val timeFm = card.timePaint.fontMetrics
        val timeTextW = card.timePaint.measureText(card.timeText)
        val timePillPadH = 14f * scale
        val timePillPadV = 7f * scale
        val timePillRect = RectF(
            card.timeRightX - timeTextW - timePillPadH * 2f,
            card.timeBaselineY + timeFm.ascent - timePillPadV,
            card.timeRightX,
            card.timeBaselineY + timeFm.descent + timePillPadV,
        )
        drawExpressiveCard(
            canvas = canvas,
            rect = timePillRect,
            cornerRadiusPx = timePillRect.height() / 2f,
            fillArgb = ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, if (palette.dark) 95 else 155),
        )
        canvas.drawText(card.timeText, card.timeRightX - timePillPadH, card.timeBaselineY, card.timePaint)
    }

    if (layout.overflowCount > 0) {
        val pillText = context.getString(R.string.png_more_items, layout.overflowCount)
        val pillTop = if (fixedHeight != null) {
            finalHeight - bottomMargin - footerHeight - footerGap - 52f * scale
        } else {
            layout.contentBottom + 8f * scale
        }
        drawPillBadge(
            canvas = canvas,
            text = pillText,
            centerX = width / 2f,
            topY = pillTop,
            bgArgb = palette.secondaryContainer,
            fgArgb = palette.onSecondaryContainer,
            typography = typography,
            textSizePx = 22f * scale,
            horizontalPadPx = 24f * scale,
            verticalPadPx = 10f * scale,
        )
    }

    if (plan.showFooter) {
        val footerTop = finalHeight - bottomMargin - footerHeight
        val footerRect = RectF(horizontalMargin, footerTop, width - horizontalMargin, footerTop + footerHeight)
        drawTempoFooter(
            canvas = canvas,
            context = context,
            rect = footerRect,
            palette = palette,
            typography = typography,
            scale = scale,
            surfaceBgArgb = surfaceBg,
        )
    }

    return ScheduleRenderResult(
        bitmap = bitmap,
        overflowCount = layout.overflowCount,
        densityScale = layout.densityScale,
    )
}

private data class DrawnText(val layout: StaticLayout, val x: Float, val y: Float)

private data class DrawnCard(
    val rect: RectF,
    val row: ImageRow,
    val fillArgb: Int,
    val iconBounds: RectF?,
    val iconTintArgb: Int,
    val titleLayout: StaticLayout,
    val titleX: Float,
    val titleY: Float,
    val subtitleLayout: StaticLayout?,
    val subtitleY: Float,
    val timeText: String,
    val timeRightX: Float,
    val timeBaselineY: Float,
    val timePaint: TextPaint,
)

private data class MeasuredScheduleLayout(
    val headers: List<DrawnText>,
    val cards: List<DrawnCard>,
    val contentBottom: Float,
    val overflowCount: Int,
    val densityScale: Float,
)

private fun measureScheduleLayout(
    context: Context,
    plan: ScheduleImagePlan,
    palette: ImagePalette,
    typography: ExportTypography,
    locale: java.util.Locale,
    width: Int,
    fixedHeight: Int?,
    horizontalMargin: Float,
    topMargin: Float,
    bottomMargin: Float,
    footerHeight: Float,
    footerGap: Float,
    contentWidth: Int,
    scale: Float,
    density: Float,
): MeasuredScheduleLayout {
    val surfaceBg = if (fixedHeight != null) palette.surfaceContainerLow else palette.background
    val headingColor = ensureReadableText(palette.ink, surfaceBg)
    val accentHeadingColor = ensureReadableText(palette.accent, surfaceBg)
    val subheadingColor = ensureReadableText(palette.secondaryInk, surfaceBg)

    val headers = mutableListOf<DrawnText>()
    val cards = mutableListOf<DrawnCard>()

    var y = topMargin
    val pillReserve = if (fixedHeight != null) 66f * scale else 0f
    val maxContentY = if (fixedHeight != null) {
        fixedHeight - bottomMargin - footerHeight - footerGap
    } else {
        15_800f
    }

    // Header block (Timetable title + Day/Week subtitle)
    if (plan.showTimetableName) {
        val titleLayout = buildStaticLayout(
            text = plan.title,
            textSizePx = 50f * scale * (0.85f + 0.15f * density),
            colorArgb = headingColor,
            typeface = typography.forWeight(700),
            widthPx = contentWidth,
            maxLines = 2,
        )
        headers += DrawnText(titleLayout, horizontalMargin, y)
        y += titleLayout.height + 6f * scale * density
    }

    val subtitleText = if (plan.days.size == 1) {
        val day = plan.days.single()
        "${context.getString(weekdayNameRes(day.date.dayOfWeek.value))} · ${displayDate(day.date, locale)}"
    } else {
        context.getString(R.string.png_week_timetable)
    }
    val subtitleLayout = buildStaticLayout(
        text = subtitleText,
        textSizePx = 25f * scale * (0.85f + 0.15f * density),
        colorArgb = subheadingColor,
        typeface = typography.forWeight(500),
        widthPx = contentWidth,
        maxLines = 1,
    )
    headers += DrawnText(subtitleLayout, horizontalMargin, y)
    y += subtitleLayout.height + 24f * scale * density

    val totalRows = plan.days.sumOf { it.rows.size }
    var placedRows = 0
    var stopped = false

    val cardPadH = 22f * scale * density
    val cardPadV = 18f * scale * density
    val cardGap = 14f * scale * density
    val iconSize = 48f * scale * density
    val iconGap = 16f * scale * density

    for ((dayIndex, day) in plan.days.withIndex()) {
        if (stopped) break

        // Multi-day view shows per-day header; single-day view already shows the date in the subtitle.
        if (plan.days.size > 1) {
            if (dayIndex > 0) y += 10f * scale * density
            val dayLabel = "${context.getString(weekdayNameRes(day.date.dayOfWeek.value))} · ${displayDate(day.date, locale)}"
            val dayHeaderLayout = buildStaticLayout(
                text = dayLabel,
                textSizePx = 28f * scale * density,
                colorArgb = accentHeadingColor,
                typeface = typography.forWeight(600),
                widthPx = contentWidth,
                maxLines = 1,
            )
            val remainingRowsFromHere = plan.days.drop(dayIndex).sumOf { it.rows.size }
            val reserveIfTruncating = if (remainingRowsFromHere > 0) pillReserve else 0f
            if (fixedHeight != null && y + dayHeaderLayout.height + 8f * scale * density + reserveIfTruncating > maxContentY) {
                stopped = true
                break
            }
            headers += DrawnText(dayHeaderLayout, horizontalMargin, y)
            y += dayHeaderLayout.height + 10f * scale * density
        }

        if (day.rows.isEmpty()) {
            val emptyLayout = buildStaticLayout(
                text = context.getString(R.string.png_no_activities),
                textSizePx = 24f * scale * density,
                colorArgb = subheadingColor,
                typeface = typography.forWeight(500),
                widthPx = contentWidth,
                maxLines = 1,
            )
            if (fixedHeight == null || y + emptyLayout.height <= maxContentY) {
                headers += DrawnText(emptyLayout, horizontalMargin, y)
                y += emptyLayout.height + 12f * scale * density
            }
            continue
        }

        for (row in day.rows) {
            val fillArgb = if (row.outlined) {
                ColorUtils.compositeColors(
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, if (palette.dark) 110 else 190),
                    surfaceBg,
                )
            } else {
                cardFillArgb(row.colour?.toInt(), palette)
            }
            val titleColor = ensureReadableText(palette.ink, fillArgb)
            val secondaryColor = ensureReadableText(palette.secondaryInk, fillArgb)
            val badgeBg = if (palette.dark) {
                ColorUtils.compositeColors(
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 160),
                    fillArgb,
                )
            } else {
                ColorUtils.compositeColors(
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 210),
                    fillArgb,
                )
            }
            val preferredIconTint = row.colour?.toInt() ?: palette.accent
            val iconTint = ensureReadableText(preferredIconTint, badgeBg, 3.0)

            val timeText = "${minuteLabel(row.time.start)}–${minuteLabel(row.time.end)}"
            val timePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                textSize = 23f * scale * density
                color = secondaryColor
                typeface = typography.forWeight(500)
                textAlign = Paint.Align.RIGHT
            }
            val timeWidth = timePaint.measureText(timeText)
            val hasIcon = plan.showIcons && row.icon.vector() != null
            val leftInset = cardPadH + if (hasIcon) iconSize + iconGap else 0f
            val rightInset = cardPadH + timeWidth + 16f * scale * density
            val textWidth = (contentWidth - leftInset - rightInset).toInt().coerceAtLeast((120f * scale).toInt())

            val titleLayout = buildStaticLayout(
                text = row.title,
                textSizePx = 28f * scale * density,
                colorArgb = titleColor,
                typeface = typography.forWeight(700),
                widthPx = textWidth,
                maxLines = if (fixedHeight != null) 2 else 4,
            )

            val detailParts = buildList {
                if (row.location.isNotBlank()) add(row.location)
                if (row.notes.isNotBlank()) add(row.notes)
            }
            val rowSubLayout = if (detailParts.isNotEmpty()) {
                buildStaticLayout(
                    text = detailParts.joinToString(" · "),
                    textSizePx = 22f * scale * density,
                    colorArgb = secondaryColor,
                    typeface = typography.forWeight(500),
                    widthPx = textWidth,
                    maxLines = if (fixedHeight != null) 2 else 6,
                )
            } else null

            val textBlockH = titleLayout.height + (rowSubLayout?.let { it.height + 4f * scale * density } ?: 0f)
            val innerH = maxOf(textBlockH, if (hasIcon) iconSize else 0f)
            val cardH = innerH + cardPadV * 2f

            val remainingAfterThis = totalRows - (placedRows + 1)
            val neededBottom = y + cardH + if (remainingAfterThis > 0 && fixedHeight != null) pillReserve else 0f
            if (fixedHeight != null && neededBottom > maxContentY) {
                stopped = true
                break
            }
            if (fixedHeight == null) {
                require(y + cardH <= 16_000f) { "This image is too tall. Export individual days or fewer details." }
            }

            val cardRect = RectF(horizontalMargin, y, width - horizontalMargin, y + cardH)
            val iconBounds = if (hasIcon) {
                val iconTop = cardRect.centerY() - iconSize / 2f
                RectF(cardRect.left + cardPadH, iconTop, cardRect.left + cardPadH + iconSize, iconTop + iconSize)
            } else null

            val textTop = cardRect.centerY() - textBlockH / 2f
            val timeFm = timePaint.fontMetrics
            val timeBaseline = cardRect.centerY() - (timeFm.ascent + timeFm.descent) / 2f

            cards += DrawnCard(
                rect = cardRect,
                row = row,
                fillArgb = fillArgb,
                iconBounds = iconBounds,
                iconTintArgb = iconTint,
                titleLayout = titleLayout,
                titleX = cardRect.left + leftInset,
                titleY = textTop,
                subtitleLayout = rowSubLayout,
                subtitleY = textTop + titleLayout.height + 4f * scale * density,
                timeText = timeText,
                timeRightX = cardRect.right - cardPadH,
                timeBaselineY = timeBaseline,
                timePaint = timePaint,
            )

            placedRows++
            y += cardH + cardGap
        }
    }

    val overflow = (totalRows - placedRows).coerceAtLeast(0)
    return MeasuredScheduleLayout(
        headers = headers,
        cards = cards,
        contentBottom = y,
        overflowCount = overflow,
        densityScale = density,
    )
}

private data class LegendItem(
    val title: String,
    val colour: Long?,
    val icon: cc.xdan.tempo.model.SubjectIcon,
    val outlined: Boolean,
)

private fun collectLegendItems(plan: ScheduleImagePlan): List<LegendItem> {
    val seen = LinkedHashMap<String, LegendItem>()
    for (day in plan.days) {
        for (row in day.rows) {
            if (row.isFree || row.title == "Free") continue
            val key = "${row.title}|${row.colour}|${row.icon}"
            if (key !in seen) {
                seen[key] = LegendItem(row.title, row.colour, row.icon, row.outlined)
            }
        }
    }
    return seen.values.toList()
}

private fun renderScheduleGridPng(
    context: Context,
    plan: ScheduleImagePlan,
    palette: ImagePalette,
    plusPalette: PlusExportPalette? = null,
): ScheduleRenderResult {
    val isLandscape = plan.layoutStyle == ExportLayoutStyle.LANDSCAPE_GRID
    val width = if (isLandscape) 1920 else (plan.aspectPreset.width ?: plan.width)
    val fixedHeight = if (isLandscape) 1080 else plan.aspectPreset.height
    val scale = if (isLandscape) 0.92f else (width / 1080f)
    val typography = loadExportTypography(context)
    val locale = context.resources.configuration.locales[0]

    val horizontalMargin = (if (isLandscape) 56f else if (plan.aspectPreset == ExportAspectPreset.AUTO) 40f else 52f) * scale
    val topMargin = when {
        isLandscape -> 42f * scale
        plan.aspectPreset == ExportAspectPreset.STORY_9_16 -> 200f * scale
        plan.aspectPreset == ExportAspectPreset.POST_4_5 || plan.aspectPreset == ExportAspectPreset.SQUARE_1_1 -> 56f * scale
        else -> 44f * scale
    }
    val bottomMargin = when {
        isLandscape -> 40f * scale
        plan.aspectPreset == ExportAspectPreset.STORY_9_16 -> 220f * scale
        plan.aspectPreset == ExportAspectPreset.POST_4_5 || plan.aspectPreset == ExportAspectPreset.SQUARE_1_1 -> 48f * scale
        else -> 44f * scale
    }
    val footerHeight = if (plan.showFooter) 64f * scale else 0f
    val footerGap = if (plan.showFooter) 18f * scale else 0f
    val contentWidth = (width - horizontalMargin * 2f).coerceAtLeast(1f)
    val surfaceBg = if (fixedHeight != null) palette.surfaceContainerLow else palette.background

    // Keep Mon-Fri always; include Sat/Sun if they have any non-free events.
    val visibleDays = plan.days.filterIndexed { index, day ->
        index < 5 || day.rows.any { !it.isFree && it.title != "Free" }
    }.ifEmpty { plan.days }

    val activeRows = visibleDays.flatMap { day -> day.rows.filter { !it.isFree && it.title != "Free" } }
    val rawMin = activeRows.minOfOrNull { it.time.start } ?: (8 * 60)
    val rawMax = activeRows.maxOfOrNull { it.time.end } ?: (17 * 60)
    val startMin = (rawMin / 60) * 60
    val endMin = (((rawMax + 59) / 60) * 60).coerceAtLeast(startMin + 60)
    val totalMinutes = (endMin - startMin).coerceAtLeast(60)

    val headingColor = ensureReadableText(palette.ink, surfaceBg)
    val accentHeadingColor = ensureReadableText(palette.accent, surfaceBg)
    val subheadingColor = ensureReadableText(palette.secondaryInk, surfaceBg)

    // Pre-measure header
    val titleLayout = if (plan.showTimetableName) {
        buildStaticLayout(
            text = plan.title,
            textSizePx = 42f * scale,
            colorArgb = headingColor,
            typeface = typography.forWeight(600),
            widthPx = contentWidth.toInt(),
            maxLines = 1,
        )
    } else null

    val subtitleLayout = buildStaticLayout(
        text = context.getString(R.string.png_week_timetable),
        textSizePx = 22f * scale,
        colorArgb = subheadingColor,
        typeface = typography.forWeight(500),
        widthPx = contentWidth.toInt(),
        maxLines = 1,
    )
    val headerH = (titleLayout?.let { it.height + 4f * scale } ?: 0f) + subtitleLayout.height + 20f * scale

    // Key / legend scrapped — subject names are shown directly in blocks.
    val legendItems = emptyList<LegendItem>()
    val legendPadH = 14f * scale
    val legendGapX = 10f * scale
    val legendGapY = 8f * scale
    val legendChipH = 36f * scale
    val legendTitleLayout = if (legendItems.isNotEmpty()) {
        buildStaticLayout(
            text = context.getString(R.string.png_legend_title),
            textSizePx = 20f * scale,
            colorArgb = subheadingColor,
            typeface = typography.forWeight(600),
            widthPx = contentWidth.toInt(),
            maxLines = 1,
        )
    } else null
    val legendTextPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 18f * scale
        typeface = typography.forWeight(500)
    }
    data class PlacedLegendChip(val item: LegendItem, val rect: RectF)
    val placedChips = mutableListOf<PlacedLegendChip>()
    var legendContentH = 0f
    if (legendItems.isNotEmpty() && legendTitleLayout != null) {
        val chipTopStart = legendTitleLayout.height + 8f * scale
        var cx = 0f
        var cy = chipTopStart
        for (item in legendItems) {
            val iconW = if (plan.showIcons && item.icon.vector() != null) 20f * scale + 6f * scale else 0f
            val dotW = 14f * scale + 8f * scale
            val chipW = (legendPadH * 2f + dotW + iconW + legendTextPaint.measureText(item.title))
                .coerceAtMost(contentWidth)
            if (cx > 0f && cx + chipW > contentWidth) {
                cx = 0f
                cy += legendChipH + legendGapY
            }
            placedChips += PlacedLegendChip(item, RectF(cx, cy, cx + chipW, cy + legendChipH))
            cx += chipW + legendGapX
        }
        legendContentH = cy + legendChipH + 16f * scale
    }

    val dayHeaderH = 48f * scale
    val finalHeight = fixedHeight ?: run {
        val hourH = 88f * scale
        val gridH = (totalMinutes / 60f) * hourH
        (topMargin + headerH + dayHeaderH + gridH + legendContentH + footerGap + footerHeight + bottomMargin).toInt()
    }
    val availableForGrid = (finalHeight - topMargin - bottomMargin - footerHeight - footerGap - headerH - legendContentH - dayHeaderH)
        .coerceAtLeast(180f * scale)

    val bitmap = Bitmap.createBitmap(width, finalHeight, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    canvas.drawColor(palette.background)

    if (fixedHeight != null) {
        val frameInset = 24f * scale
        val frameTop = (topMargin - 30f * scale).coerceAtLeast(frameInset)
        val frameBottom = (finalHeight - bottomMargin + 24f * scale).coerceAtMost(finalHeight - frameInset)
        drawExpressiveCard(
            canvas = canvas,
            rect = RectF(frameInset, frameTop, width - frameInset, frameBottom),
            cornerRadiusPx = 32f * scale,
            fillArgb = palette.surfaceContainerLow,
            strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 90),
            strokeWidthPx = 1.5f * scale,
        )
    }

    var y = topMargin
    if (plusPalette != null) {
        drawExportHolidayAccents(canvas, plusPalette, width.toFloat(), finalHeight.toFloat(), scale, palette.dark)
    }
    titleLayout?.let {
        canvas.save()
        canvas.translate(horizontalMargin, y)
        it.draw(canvas)
        canvas.restore()
        y += it.height + 4f * scale
    }
    canvas.save()
    canvas.translate(horizontalMargin, y)
    subtitleLayout.draw(canvas)
    canvas.restore()
    y += subtitleLayout.height + 20f * scale

    // Grid geometry
    val timeAxisW = 68f * scale
    val colGap = 8f * scale
    val colCount = visibleDays.size.coerceAtLeast(1)
    val gridLeft = horizontalMargin + timeAxisW
    val gridWidth = (contentWidth - timeAxisW).coerceAtLeast(1f)
    val colW = (gridWidth - colGap * (colCount - 1)) / colCount
    val gridTop = y + dayHeaderH
    val gridBottom = gridTop + availableForGrid
    val pxPerMin = availableForGrid / totalMinutes

    // Day column headers
    val dayNamePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 20f * scale
        color = accentHeadingColor
        typeface = typography.forWeight(600)
        textAlign = Paint.Align.CENTER
    }
    val dayDatePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 15f * scale
        color = subheadingColor
        typeface = typography.forWeight(500)
        textAlign = Paint.Align.CENTER
    }
    visibleDays.forEachIndexed { idx, day ->
        val left = gridLeft + idx * (colW + colGap)
        val cx = left + colW / 2f
        val fullName = context.getString(weekdayNameRes(day.date.dayOfWeek.value))
        val shortName = if (colCount >= 5 && fullName.length > 3 && locale.language == "en") {
            fullName.take(3)
        } else fullName
        canvas.drawText(shortName, cx, y + 20f * scale, dayNamePaint)
        canvas.drawText("${day.date.dayOfMonth}", cx, y + 40f * scale, dayDatePaint)
    }

    // Hour lines & time labels (dotted guides for crisp landscape time-grid)
    val linePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ColorUtils.setAlphaComponent(palette.outlineVariant, if (isLandscape) 130 else 95)
        strokeWidth = (if (isLandscape) 1.6f * scale else 1f * scale).coerceAtLeast(1f)
        if (isLandscape) {
            pathEffect = DashPathEffect(floatArrayOf(6f * scale, 8f * scale), 0f)
        }
    }
    val timePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = 16f * scale
        color = subheadingColor
        typeface = typography.forWeight(500)
        textAlign = Paint.Align.RIGHT
    }
    var m = startMin
    while (m <= endMin) {
        val ly = gridTop + (m - startMin) * pxPerMin
        canvas.drawLine(gridLeft, ly, horizontalMargin + contentWidth, ly, linePaint)
        val label = minuteLabel(m % (24 * 60))
        val fm = timePaint.fontMetrics
        val baseline = (ly - (fm.ascent + fm.descent) / 2f).coerceIn(gridTop + 10f * scale, gridBottom)
        canvas.drawText(label, gridLeft - 10f * scale, baseline, timePaint)
        m += 60
    }

    // Draw every non-free block in its day column (ZERO overflow truncation!)
    val cellRadius = (14f * scale).coerceAtMost(colW * 0.14f)
    val cellPadH = 8f * scale
    val cellPadV = 6f * scale
    visibleDays.forEachIndexed { idx, day ->
        val colLeft = gridLeft + idx * (colW + colGap)
        val dayRows = day.rows.filter { !it.isFree && it.title != "Free" }.sortedBy { it.time.start }
        dayRows.forEachIndexed { rowIdx, row ->
            val top = gridTop + (row.time.start - startMin) * pxPerMin + 1.5f * scale
            val rawBottom = gridTop + (row.time.end - startMin) * pxPerMin - 1.5f * scale
            val nextStartTop = dayRows.getOrNull(rowIdx + 1)?.let { next ->
                gridTop + (next.time.start - startMin) * pxPerMin - 2f * scale
            }
            val bottom = rawBottom.coerceAtLeast(
                if (nextStartTop != null) minOf(top + 22f * scale, nextStartTop) else top + 22f * scale,
            ).coerceAtLeast(top + 8f * scale)
            val rect = RectF(colLeft, top, colLeft + colW, bottom)
            val fillArgb = if (row.outlined) {
                ColorUtils.compositeColors(
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, if (palette.dark) 120 else 200),
                    surfaceBg,
                )
            } else {
                cardFillArgb(row.colour?.toInt(), palette)
            }
            if (row.outlined) {
                val rowColour = row.colour
                val strokeColor = if (rowColour != null) {
                    ColorUtils.blendARGB(palette.outline, rowColour.toInt() or (0xFF shl 24), 0.35f)
                } else palette.outline
                drawExpressiveCard(canvas, rect, cellRadius, fillArgb = fillArgb, strokeArgb = strokeColor, strokeWidthPx = 1.5f * scale)
            } else {
                drawExpressiveCard(canvas, rect, cellRadius, fillArgb = fillArgb)
            }

            val cellH = rect.height()
            val isTiny = cellH < 28f * scale
            val effPadV = if (isTiny) 2f * scale else cellPadV
            val innerW = (rect.width() - cellPadH * 2f).toInt().coerceAtLeast(1)
            val titleColor = ensureReadableText(palette.ink, fillArgb)
            val subColor = ensureReadableText(palette.secondaryInk, fillArgb)
            var cy = rect.top + effPadV

            val showCellIcon = plan.showIcons && row.icon.vector() != null && cellH >= 48f * scale
            if (showCellIcon) {
                val iconVector = row.icon.vector()!!
                val iconSize = (20f * scale).coerceAtMost(cellH * 0.34f)
                val iconRect = RectF(rect.left + cellPadH, cy, rect.left + cellPadH + iconSize, cy + iconSize)
                if (plusPalette == PlusExportPalette.ST_PATRICKS) {
                    drawExportCloverPolygon(canvas, iconRect, ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, if (palette.dark) 165 else 210))
                    val pad = iconSize * 0.22f
                    drawVectorIcon(canvas, iconVector, RectF(iconRect.left + pad, iconRect.top + pad, iconRect.right - pad, iconRect.bottom - pad), titleColor)
                } else {
                    drawVectorIcon(canvas, iconVector, iconRect, titleColor)
                }
                cy += iconSize + 4f * scale
            }

            val titleSize = when {
                isTiny -> (cellH - 6f * scale).coerceIn(10f * scale, 12.5f * scale)
                cellH < 40f * scale -> 13f * scale
                cellH < 64f * scale -> 15f * scale
                else -> 17f * scale
            }
            val availTextH = (rect.bottom - effPadV - cy).coerceAtLeast(10f * scale)
            val maxTitleLines = if (isTiny) 1 else ((availTextH / (titleSize * 1.2f)).toInt()).coerceIn(1, 3)
            val cellTitle = buildStaticLayout(
                text = row.title,
                textSizePx = titleSize,
                colorArgb = titleColor,
                typeface = typography.forWeight(600),
                widthPx = innerW,
                maxLines = maxTitleLines,
            )
            val drawTitleY = if (isTiny) (rect.centerY() - cellTitle.height / 2f) else cy
            canvas.save()
            canvas.clipRect(rect.left + 2f, rect.top + 1f, rect.right - 2f, rect.bottom - 1f)
            canvas.translate(rect.left + cellPadH, drawTitleY)
            cellTitle.draw(canvas)
            canvas.restore()
            cy = drawTitleY + cellTitle.height + 2f * scale

            if (row.location.isNotBlank() && cy + 16f * scale <= rect.bottom - cellPadV) {
                val locLayout = buildStaticLayout(
                    text = row.location,
                    textSizePx = 13f * scale,
                    colorArgb = subColor,
                    typeface = typography.forWeight(500),
                    widthPx = innerW,
                    maxLines = 1,
                )
                canvas.save()
                canvas.clipRect(rect.left + 2f, rect.top + 2f, rect.right - 2f, rect.bottom - 2f)
                canvas.translate(rect.left + cellPadH, cy)
                locLayout.draw(canvas)
                canvas.restore()
            }
        }
    }

    // Optional Key / Legend
    if (legendTitleLayout != null && placedChips.isNotEmpty()) {
        val legendTop = gridBottom + 16f * scale
        canvas.save()
        canvas.translate(horizontalMargin, legendTop)
        legendTitleLayout.draw(canvas)
        canvas.restore()

        for (chip in placedChips) {
            val r = RectF(
                horizontalMargin + chip.rect.left,
                legendTop + chip.rect.top,
                horizontalMargin + chip.rect.right,
                legendTop + chip.rect.bottom,
            )
            val chipBg = if (chip.item.outlined) palette.surfaceContainerLowest else cardFillArgb(chip.item.colour?.toInt(), palette)
            val safeFg = ensureReadableText(palette.ink, chipBg)
            drawExpressiveCard(canvas, r, r.height() / 2f, fillArgb = chipBg)
            var tx = r.left + legendPadH
            val dotRadius = 7f * scale
            val dotPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                color = (chip.item.colour?.toInt() ?: palette.accent) or (0xFF shl 24)
            }
            canvas.drawCircle(tx + dotRadius, r.centerY(), dotRadius, dotPaint)
            if (!chip.item.outlined && chip.item.colour != null) {
                val dotStroke = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = safeFg
                    style = Paint.Style.STROKE
                    strokeWidth = (1.2f * scale).coerceAtLeast(1f)
                }
                canvas.drawCircle(tx + dotRadius, r.centerY(), dotRadius, dotStroke)
            }
            tx += dotRadius * 2f + 8f * scale

            val iconVec = if (plan.showIcons) chip.item.icon.vector() else null
            if (iconVec != null) {
                val isize = 20f * scale
                drawVectorIcon(canvas, iconVec, RectF(tx, r.centerY() - isize / 2f, tx + isize, r.centerY() + isize / 2f), safeFg)
                tx += isize + 6f * scale
            }
            legendTextPaint.color = safeFg
            val fm = legendTextPaint.fontMetrics
            canvas.drawText(chip.item.title, tx, r.centerY() - (fm.ascent + fm.descent) / 2f, legendTextPaint)
        }
    }

    if (plan.showFooter) {
        val footerTop = finalHeight - bottomMargin - footerHeight
        val footerRect = RectF(horizontalMargin, footerTop, width - horizontalMargin, footerTop + footerHeight)
        drawTempoFooter(
            canvas = canvas,
            context = context,
            rect = footerRect,
            palette = palette,
            typography = typography,
            scale = scale,
            surfaceBgArgb = surfaceBg,
        )
    }

    return ScheduleRenderResult(
        bitmap = bitmap,
        overflowCount = 0,
        densityScale = 1.0f,
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private fun drawExportCloverPolygon(canvas: Canvas, bounds: RectF, fillArgb: Int) {
    val polygon = MaterialShapes.Clover4Leaf
    val path = Path()
    polygon.cubics.forEachIndexed { index, c ->
        if (index == 0) path.moveTo(c.anchor0X, c.anchor0Y)
        path.cubicTo(c.control0X, c.control0Y, c.control1X, c.control1Y, c.anchor1X, c.anchor1Y)
    }
    path.close()
    val matrix = android.graphics.Matrix().apply {
        setScale(bounds.width(), bounds.height())
        postTranslate(bounds.left, bounds.top)
    }
    path.transform(matrix)
    canvas.drawPath(path, Paint(Paint.ANTI_ALIAS_FLAG).apply { style = Paint.Style.FILL; color = fillArgb })
}

private fun drawExportHolidayAccents(
    canvas: Canvas,
    choice: PlusExportPalette,
    w: Float,
    h: Float,
    scale: Float,
    dark: Boolean,
) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    val baseAlpha = if (dark) 115 else 92
    fun withAlpha(rgb: Int, a: Int = baseAlpha) = ColorUtils.setAlphaComponent(rgb, a.coerceIn(0, 255))

    fun drawSparkle(cx: Float, cy: Float, r: Float, color: Int) {
        val p = Path().apply {
            moveTo(cx, cy - r)
            lineTo(cx + r * 0.28f, cy - r * 0.28f)
            lineTo(cx + r, cy)
            lineTo(cx + r * 0.28f, cy + r * 0.28f)
            lineTo(cx, cy + r)
            lineTo(cx - r * 0.28f, cy + r * 0.28f)
            lineTo(cx - r, cy)
            lineTo(cx - r * 0.28f, cy - r * 0.28f)
            close()
        }
        paint.style = Paint.Style.FILL
        paint.color = color
        canvas.drawPath(p, paint)
    }

    fun drawHeart(cx: Float, cy: Float, r: Float, color: Int) {
        val p = Path().apply {
            moveTo(cx, cy + r * 0.75f)
            cubicTo(cx - r * 1.1f, cy + r * 0.05f, cx - r * 0.95f, cy - r * 0.9f, cx - r * 0.42f, cy - r * 0.9f)
            cubicTo(cx - r * 0.15f, cy - r * 0.9f, cx, cy - r * 0.65f, cx, cy - r * 0.55f)
            cubicTo(cx, cy - r * 0.65f, cx + r * 0.15f, cy - r * 0.9f, cx + r * 0.42f, cy - r * 0.9f)
            cubicTo(cx + r * 0.95f, cy - r * 0.9f, cx + r * 1.1f, cy + r * 0.05f, cx, cy + r * 0.75f)
            close()
        }
        paint.style = Paint.Style.FILL
        paint.color = color
        canvas.drawPath(p, paint)
    }

    fun drawSnowflake(cx: Float, cy: Float, r: Float, color: Int) {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 3f * scale
        paint.strokeCap = Paint.Cap.ROUND
        paint.color = color
        for (i in 0 until 3) {
            val rad = (i * 60.0) * PI / 180.0
            val dx = cos(rad).toFloat() * r
            val dy = sin(rad).toFloat() * r
            canvas.drawLine(cx - dx, cy - dy, cx + dx, cy + dy, paint)
        }
        canvas.drawCircle(cx, cy, r * 0.22f, paint)
    }

    fun drawBurst(cx: Float, cy: Float, r: Float, color: Int) {
        paint.style = Paint.Style.STROKE
        paint.strokeWidth = 3.2f * scale
        paint.strokeCap = Paint.Cap.ROUND
        paint.color = color
        for (i in 0 until 8) {
            val rad = (i * 45.0) * PI / 180.0
            canvas.drawLine(
                cx + cos(rad).toFloat() * r * 0.25f,
                cy + sin(rad).toFloat() * r * 0.25f,
                cx + cos(rad).toFloat() * r,
                cy + sin(rad).toFloat() * r,
                paint,
            )
        }
    }

    fun drawClover(cx: Float, cy: Float, r: Float, color: Int) {
        paint.style = Paint.Style.FILL
        paint.color = color
        val off = r * 0.36f
        val lr = r * 0.42f
        canvas.drawCircle(cx - off, cy - off * 0.85f, lr, paint)
        canvas.drawCircle(cx + off, cy - off * 0.85f, lr, paint)
        canvas.drawCircle(cx - off, cy + off * 0.85f, lr, paint)
        canvas.drawCircle(cx + off, cy + off * 0.85f, lr, paint)
    }

    when (choice) {
        PlusExportPalette.CHRISTMAS -> {
            drawSnowflake(w * 0.90f, h * 0.11f, 34f * scale, withAlpha(0xFFB8E6FF.toInt()))
            drawSnowflake(w * 0.80f, h * 0.06f, 18f * scale, withAlpha(0xFF7BCBFF.toInt(), baseAlpha - 20))
            drawSnowflake(w * 0.08f, h * 0.90f, 26f * scale, withAlpha(0xFFB8E6FF.toInt(), baseAlpha - 15))
            drawSnowflake(w * 0.93f, h * 0.86f, 20f * scale, withAlpha(0xFF7BCBFF.toInt(), baseAlpha - 25))
            paint.style = Paint.Style.FILL
            paint.color = withAlpha(0xFFFFFFFF.toInt(), baseAlpha - 25)
            canvas.drawCircle(w * 0.72f, h * 0.10f, 5f * scale, paint)
            canvas.drawCircle(w * 0.16f, h * 0.85f, 4f * scale, paint)
        }
        PlusExportPalette.HALLOWEEN -> {
            // Pumpkins + floating embers
            fun pumpkin(cx: Float, cy: Float, s: Float) {
                paint.style = Paint.Style.FILL
                paint.color = withAlpha(0xFF4D7C0F.toInt(), baseAlpha + 10)
                canvas.drawRoundRect(RectF(cx - 4f * s, cy - 26f * s, cx + 4f * s, cy - 14f * s), 3f * s, 3f * s, paint)
                paint.color = withAlpha(0xFFFF6D1A.toInt(), baseAlpha + 20)
                canvas.drawOval(RectF(cx - 24f * s, cy - 16f * s, cx + 24f * s, cy + 18f * s), paint)
            }
            pumpkin(w * 0.90f, h * 0.10f, scale * 1.15f)
            pumpkin(w * 0.08f, h * 0.89f, scale * 0.8f)
            paint.style = Paint.Style.FILL
            paint.color = withAlpha(0xFFFFB07A.toInt(), baseAlpha - 10)
            canvas.drawCircle(w * 0.80f, h * 0.08f, 6f * scale, paint)
            canvas.drawCircle(w * 0.93f, h * 0.84f, 5f * scale, paint)
        }
        PlusExportPalette.ST_PATRICKS -> {
            drawClover(w * 0.90f, h * 0.10f, 34f * scale, withAlpha(0xFF1EC96B.toInt(), baseAlpha + 15))
            drawClover(w * 0.81f, h * 0.07f, 18f * scale, withAlpha(0xFF4ADE80.toInt(), baseAlpha - 10))
            drawClover(w * 0.09f, h * 0.89f, 24f * scale, withAlpha(0xFF1EC96B.toInt(), baseAlpha - 10))
            paint.style = Paint.Style.FILL
            paint.color = withAlpha(0xFFB7F397.toInt(), baseAlpha)
            canvas.drawCircle(w * 0.94f, h * 0.85f, 6f * scale, paint)
        }
        PlusExportPalette.EASTER -> {
            val stripeCols = listOf(0xFFC9A7FF.toInt(), 0xFFFFE082.toInt(), 0xFF9EEFD0.toInt(), 0xFFFFB6C6.toInt())
            paint.style = Paint.Style.STROKE
            paint.strokeWidth = 14f * scale
            paint.strokeCap = Paint.Cap.ROUND
            stripeCols.forEachIndexed { idx, col ->
                paint.color = withAlpha(col, baseAlpha / 2)
                val x = w * (0.76f + idx * 0.055f)
                canvas.drawLine(x, 0f, x + 120f * scale, 180f * scale, paint)
            }
            paint.style = Paint.Style.FILL
            paint.color = withAlpha(0xFFC9A7FF.toInt(), baseAlpha + 12)
            canvas.drawOval(RectF(w * 0.88f, h * 0.06f, w * 0.88f + 30f * scale, h * 0.06f + 40f * scale), paint)
            paint.color = withAlpha(0xFFFFE082.toInt(), baseAlpha + 10)
            canvas.drawOval(RectF(w * 0.82f, h * 0.09f, w * 0.82f + 22f * scale, h * 0.09f + 30f * scale), paint)
        }
        PlusExportPalette.BONFIRE -> {
            drawBurst(w * 0.90f, h * 0.11f, 36f * scale, withAlpha(0xFFFFD166.toInt(), baseAlpha + 25))
            drawBurst(w * 0.79f, h * 0.07f, 20f * scale, withAlpha(0xFFFF6B2B.toInt(), baseAlpha + 10))
            drawBurst(w * 0.09f, h * 0.88f, 22f * scale, withAlpha(0xFFFFD166.toInt(), baseAlpha))
        }
        PlusExportPalette.NEW_YEARS -> {
            drawSparkle(w * 0.90f, h * 0.10f, 30f * scale, withAlpha(0xFFE8C97A.toInt(), baseAlpha + 20))
            drawSparkle(w * 0.80f, h * 0.07f, 16f * scale, withAlpha(0xFFD6DCE8.toInt(), baseAlpha + 10))
            drawSparkle(w * 0.09f, h * 0.89f, 20f * scale, withAlpha(0xFFE8C97A.toInt(), baseAlpha))
            paint.style = Paint.Style.FILL
            paint.color = withAlpha(0xFFD6DCE8.toInt(), baseAlpha)
            canvas.drawCircle(w * 0.74f, h * 0.12f, 5f * scale, paint)
            canvas.drawCircle(w * 0.93f, h * 0.85f, 5f * scale, paint)
        }
        PlusExportPalette.VALENTINES -> {
            drawHeart(w * 0.90f, h * 0.10f, 28f * scale, withAlpha(0xFFFF4D7D.toInt(), baseAlpha + 18))
            drawHeart(w * 0.80f, h * 0.07f, 15f * scale, withAlpha(0xFFFF9EB5.toInt(), baseAlpha))
            drawHeart(w * 0.09f, h * 0.89f, 20f * scale, withAlpha(0xFFFFB6C6.toInt(), baseAlpha))
        }
        PlusExportPalette.MIDNIGHT_GOLD -> {
            drawSparkle(w * 0.90f, h * 0.10f, 28f * scale, withAlpha(0xFFFFCA28.toInt(), baseAlpha + 25))
            drawSparkle(w * 0.80f, h * 0.07f, 16f * scale, withAlpha(0xFFFFE082.toInt(), baseAlpha + 10))
            drawSparkle(w * 0.09f, h * 0.89f, 18f * scale, withAlpha(0xFFFFCA28.toInt(), baseAlpha))
        }
    }
}
