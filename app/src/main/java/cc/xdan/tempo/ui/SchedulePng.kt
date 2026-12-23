package cc.xdan.tempo.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Paint
import android.graphics.RectF
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.core.graphics.ColorUtils
import cc.xdan.tempo.R
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.model.ThemePreset
import cc.xdan.tempo.model.displayDate
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.ExportAspectPreset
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
): Bitmap = renderSchedulePngWithMetadata(context, plan, palette).bitmap

/**
 * Renders [plan] and returns overflow and density metadata alongside the bitmap.
 * Fixed-aspect presets (`POST_4_5`, `SQUARE_1_1`, `STORY_9_16`) never throw height-overflow errors;
 * they adapt spacing/typography within readable bounds and cleanly truncate with a `+N more` pill.
 */
fun renderSchedulePngWithMetadata(
    context: Context,
    plan: ScheduleImagePlan,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
): ScheduleRenderResult {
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

    // Subtle tonal canvas card framing for social presets
    if (fixedHeight != null) {
        val frameInset = 28f * scale
        val frameTop = (topMargin - 36f * scale).coerceAtLeast(frameInset)
        val frameBottom = (finalHeight - bottomMargin + 28f * scale).coerceAtMost(finalHeight - frameInset)
        val frameRect = RectF(frameInset, frameTop, width - frameInset, frameBottom)
        drawExpressiveCard(
            canvas = canvas,
            rect = frameRect,
            cornerRadiusPx = 36f * scale,
            fillArgb = palette.surfaceContainerLow,
            strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 90),
            strokeWidthPx = 1.5f * scale,
        )
    }

    val cardRadius = 24f * scale
    val surfaceBg = if (fixedHeight != null) palette.surfaceContainerLow else palette.background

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

        // Circular icon badge on the left when row has a SubjectIcon
        card.iconBounds?.let { badgeRect ->
            val iconVector = card.row.icon.vector()
            if (iconVector != null) {
                val badgeBg = if (palette.dark) {
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 160)
                } else {
                    ColorUtils.setAlphaComponent(palette.surfaceContainerLowest, 210)
                }
                val badgePaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    color = badgeBg
                    style = Paint.Style.FILL
                }
                canvas.drawOval(badgeRect, badgePaint)
                val iconPad = badgeRect.width() * 0.22f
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

        canvas.drawText(card.timeText, card.timeRightX, card.timeBaselineY, card.timePaint)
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
            textSizePx = 48f * scale * (0.85f + 0.15f * density),
            colorArgb = headingColor,
            typeface = typography.forWeight(600),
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
            val iconTint = ensureReadableText(palette.accent, palette.surfaceContainerLowest)

            val timeText = "${minuteLabel(row.time.start)}–${minuteLabel(row.time.end)}"
            val timePaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
                textSize = 23f * scale * density
                color = secondaryColor
                typeface = typography.forWeight(500)
                textAlign = Paint.Align.RIGHT
            }
            val timeWidth = timePaint.measureText(timeText)
            val hasIcon = row.icon.vector() != null
            val leftInset = cardPadH + if (hasIcon) iconSize + iconGap else 0f
            val rightInset = cardPadH + timeWidth + 16f * scale * density
            val textWidth = (contentWidth - leftInset - rightInset).toInt().coerceAtLeast((120f * scale).toInt())

            val titleLayout = buildStaticLayout(
                text = row.title,
                textSizePx = 28f * scale * density,
                colorArgb = titleColor,
                typeface = typography.forWeight(600),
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
