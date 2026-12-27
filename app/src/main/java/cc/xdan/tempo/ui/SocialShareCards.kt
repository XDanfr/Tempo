package cc.xdan.tempo.ui

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.RectF
import android.text.Layout
import android.text.TextPaint
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.core.graphics.ColorUtils
import cc.xdan.tempo.R
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.ThemePreset

const val STORY_WIDTH_PX = 1080
const val STORY_HEIGHT_PX = 1920

private const val STORY_SAFE_TOP = 220f
private const val STORY_SAFE_BOTTOM = 240f
private const val STORY_HORIZONTAL_MARGIN = 64f
private const val STORY_FOOTER_HEIGHT = 68f

data class WeekRecapStoryData(
    val attended: Int,
    val scheduled: Int,
    val xp: Int,
    val streak: Int,
    val bestDayLabel: String,
    val weekRangeLabel: String = "",
)

data class AchievementStoryData(
    val title: String,
    val detail: String,
    val icon: ImageVector,
    val unlockedDateLabel: String,
    val xpReward: Int? = null,
    val accentArgb: Int? = null,
)

/**
 * Renders a fixed 1080x1920 (9:16) Story PNG for the user's public `@handle` QR code.
 * Privacy: includes ONLY the public `@handle` and `https://tempo.xdan.cc/@<handle>`.
 */
fun renderHandleStoryPng(
    context: Context,
    handle: String,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
): Bitmap {
    val cleanHandle = handle.trim().removePrefix("@")
    val url = "https://tempo.xdan.cc/@$cleanHandle"
    val matrix = encodeQrMatrix(url)
    val typography = loadExportTypography(context)

    val bitmap = Bitmap.createBitmap(STORY_WIDTH_PX, STORY_HEIGHT_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawStoryBackdrop(canvas, palette)

    val cardRect = RectF(
        STORY_HORIZONTAL_MARGIN,
        STORY_SAFE_TOP,
        STORY_WIDTH_PX - STORY_HORIZONTAL_MARGIN,
        STORY_HEIGHT_PX - STORY_SAFE_BOTTOM - STORY_FOOTER_HEIGHT - 28f,
    )
    drawExpressiveCard(
        canvas = canvas,
        rect = cardRect,
        cornerRadiusPx = 36f,
        fillArgb = palette.surfaceContainerLow,
        strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 95),
        strokeWidthPx = 1.5f,
    )

    val cardBg = palette.surfaceContainerLow
    val primaryInk = ensureReadableText(palette.ink, cardBg)
    val secondaryInk = ensureReadableText(palette.secondaryInk, cardBg)

    // Top pill badge
    val pillRect = drawPillBadge(
        canvas = canvas,
        text = context.getString(R.string.social_story_connect_pill),
        centerX = cardRect.centerX(),
        topY = cardRect.top + 84f,
        bgArgb = palette.primaryContainer,
        fgArgb = palette.onPrimaryContainer,
        typography = typography,
        textSizePx = 28f,
        horizontalPadPx = 32f,
        verticalPadPx = 14f,
    )

    // Scannable QR card (always high-contrast white/dark ink for reliable scanning)
    val qrBoxSize = 540f
    val qrLeft = cardRect.centerX() - qrBoxSize / 2f
    val qrTop = pillRect.bottom + 72f
    val qrRect = RectF(qrLeft, qrTop, qrLeft + qrBoxSize, qrTop + qrBoxSize)
    drawQrMatrix(
        canvas = canvas,
        matrix = matrix,
        rect = qrRect,
        darkArgb = 0xFF172116.toInt(),
        lightArgb = Color.WHITE,
        quietZoneModules = 2,
        cornerRadiusPx = 28f,
    )
    drawExpressiveCard(
        canvas = canvas,
        rect = qrRect,
        cornerRadiusPx = 28f,
        strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 120),
        strokeWidthPx = 2f,
    )

    // Handle headline
    val textWidth = (cardRect.width() - 96f).toInt()
    val handleLayout = buildStaticLayout(
        text = "@$cleanHandle",
        textSizePx = 66f,
        colorArgb = primaryInk,
        typeface = typography.forWeight(700),
        widthPx = textWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 2,
    )
    val handleTop = qrRect.bottom + 64f
    canvas.save()
    canvas.translate(cardRect.left + 48f, handleTop)
    handleLayout.draw(canvas)
    canvas.restore()

    // Public URL subtitle
    val urlLayout = buildStaticLayout(
        text = "tempo.xdan.cc/@$cleanHandle",
        textSizePx = 30f,
        colorArgb = secondaryInk,
        typeface = typography.forWeight(500),
        widthPx = textWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 2,
    )
    val urlTop = handleTop + handleLayout.height + 16f
    canvas.save()
    canvas.translate(cardRect.left + 48f, urlTop)
    urlLayout.draw(canvas)
    canvas.restore()

    // Scan hint
    val hintLayout = buildStaticLayout(
        text = context.getString(R.string.social_story_scan_hint),
        textSizePx = 26f,
        colorArgb = secondaryInk,
        typeface = typography.forWeight(500),
        widthPx = textWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 2,
    )
    canvas.save()
    canvas.translate(cardRect.left + 48f, urlTop + urlLayout.height + 44f)
    hintLayout.draw(canvas)
    canvas.restore()

    drawStoryFooter(canvas, context, palette, typography)
    return bitmap
}

/**
 * Renders a fixed 1080x1920 (9:16) Story PNG for the Weekly Recap card.
 * Privacy: includes ONLY aggregate weekly numbers (attendance, XP, streak, best day).
 */
fun renderWeekRecapStoryPng(
    context: Context,
    data: WeekRecapStoryData,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
): Bitmap {
    val typography = loadExportTypography(context)
    val bitmap = Bitmap.createBitmap(STORY_WIDTH_PX, STORY_HEIGHT_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawStoryBackdrop(canvas, palette)

    val cardRect = RectF(
        STORY_HORIZONTAL_MARGIN,
        STORY_SAFE_TOP,
        STORY_WIDTH_PX - STORY_HORIZONTAL_MARGIN,
        STORY_HEIGHT_PX - STORY_SAFE_BOTTOM - STORY_FOOTER_HEIGHT - 28f,
    )
    drawExpressiveCard(
        canvas = canvas,
        rect = cardRect,
        cornerRadiusPx = 36f,
        fillArgb = palette.surfaceContainerLow,
        strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 95),
        strokeWidthPx = 1.5f,
    )

    val cardBg = palette.surfaceContainerLow
    val primaryInk = ensureReadableText(palette.ink, cardBg)
    val secondaryInk = ensureReadableText(palette.secondaryInk, cardBg)
    val innerMargin = 56f
    val innerWidth = (cardRect.width() - innerMargin * 2f).toInt()
    var y = cardRect.top + 72f

    // Pill tag
    val pill = drawPillBadge(
        canvas = canvas,
        text = context.getString(R.string.social_story_recap_pill),
        centerX = cardRect.centerX(),
        topY = y,
        bgArgb = palette.secondaryContainer,
        fgArgb = palette.onSecondaryContainer,
        typography = typography,
        textSizePx = 26f,
        horizontalPadPx = 30f,
        verticalPadPx = 12f,
    )
    y = pill.bottom + 36f

    // Title
    val headingLayout = buildStaticLayout(
        text = context.getString(R.string.ah_last_week),
        textSizePx = 64f,
        colorArgb = primaryInk,
        typeface = typography.forWeight(600),
        widthPx = innerWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 2,
    )
    canvas.save()
    canvas.translate(cardRect.left + innerMargin, y)
    headingLayout.draw(canvas)
    canvas.restore()
    y += headingLayout.height + 12f

    if (data.weekRangeLabel.isNotBlank()) {
        val rangeLayout = buildStaticLayout(
            text = data.weekRangeLabel,
            textSizePx = 28f,
            colorArgb = secondaryInk,
            typeface = typography.forWeight(500),
            widthPx = innerWidth,
            alignment = Layout.Alignment.ALIGN_CENTER,
            maxLines = 1,
        )
        canvas.save()
        canvas.translate(cardRect.left + innerMargin, y)
        rangeLayout.draw(canvas)
        canvas.restore()
        y += rangeLayout.height + 40f
    } else {
        y += 32f
    }

    // Hero attendance card
    val heroRect = RectF(cardRect.left + innerMargin, y, cardRect.right - innerMargin, y + 320f)
    val heroBg = palette.primaryContainer
    val heroInk = ensureReadableText(palette.onPrimaryContainer, heroBg)
    drawExpressiveCard(canvas, heroRect, cornerRadiusPx = 28f, fillArgb = heroBg)

    val pct = if (data.scheduled > 0) ((data.attended * 100f) / data.scheduled).toInt().coerceIn(0, 100) else 0
    val heroNumberLayout = buildStaticLayout(
        text = "${data.attended}/${data.scheduled}",
        textSizePx = 98f,
        colorArgb = heroInk,
        typeface = typography.forWeight(700),
        widthPx = (heroRect.width() - 64f).toInt(),
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 1,
    )
    canvas.save()
    canvas.translate(heroRect.left + 32f, heroRect.top + 48f)
    heroNumberLayout.draw(canvas)
    canvas.restore()

    val heroSubLayout = buildStaticLayout(
        text = context.getString(R.string.social_story_sessions_checked_in, pct),
        textSizePx = 28f,
        colorArgb = heroInk,
        typeface = typography.forWeight(500),
        widthPx = (heroRect.width() - 64f).toInt(),
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 1,
    )
    canvas.save()
    canvas.translate(heroRect.left + 32f, heroRect.top + 170f)
    heroSubLayout.draw(canvas)
    canvas.restore()

    // Expressive wavy progress bar inside hero card
    val barLeft = heroRect.left + 64f
    val barRight = heroRect.right - 64f
    val barTop = heroRect.bottom - 72f
    val barRect = RectF(barLeft, barTop, barRight, barTop + 34f)
    val frac = (if (data.scheduled > 0) data.attended.toFloat() / data.scheduled else 0f).coerceIn(0f, 1f)
    drawWavyProgressBar(
        canvas = canvas,
        rect = barRect,
        progress = frac,
        activeArgb = heroInk,
        trackArgb = ColorUtils.setAlphaComponent(heroInk, 60),
        strokePx = 10f,
    )

    y = heroRect.bottom + 28f

    // 2x2 stat cards (XP, Streak, Best day, Completion) with subtle sculpted corner watermarks
    val statGap = 24f
    val tileW = (innerWidth - statGap) / 2f
    val tileH = 220f
    val wmSeeds = listOf("sunny_a", "cookie9_b", "arch_c", "clover4_d")
    val stats = listOf(
        Triple("+${data.xp}", context.getString(R.string.ah_xp), palette.secondaryContainer to palette.onSecondaryContainer),
        Triple(context.getString(R.string.social_story_streak_days, data.streak), context.getString(R.string.social_story_streak_label), palette.tertiaryContainer to palette.onTertiaryContainer),
        Triple(data.bestDayLabel.ifBlank { "–" }, context.getString(R.string.ah_best_day), palette.surfaceContainerHigh to palette.ink),
        Triple("$pct%", context.getString(R.string.social_story_attendance_label), palette.surfaceContainerHigh to palette.ink),
    )

    stats.forEachIndexed { index, (value, label, colors) ->
        val col = index % 2
        val row = index / 2
        val left = cardRect.left + innerMargin + col * (tileW + statGap)
        val top = y + row * (tileH + statGap)
        val tileRect = RectF(left, top, left + tileW, top + tileH)
        val tileBg = colors.first
        val tileInk = ensureReadableText(colors.second, tileBg)
        drawExpressiveCard(canvas, tileRect, cornerRadiusPx = 30f, fillArgb = tileBg)
        canvas.save()
        val tileClip = android.graphics.Path().apply {
            addRoundRect(tileRect, 30f, 30f, android.graphics.Path.Direction.CW)
        }
        canvas.clipPath(tileClip)
        val wm = 136f
        drawExpressivePolygon(
            canvas = canvas,
            seed = wmSeeds[index],
            bounds = RectF(tileRect.right - wm * 0.65f, tileRect.bottom - wm * 0.65f, tileRect.right + wm * 0.35f, tileRect.bottom + wm * 0.35f),
            fillArgb = ColorUtils.setAlphaComponent(tileInk, 24),
            rotationDeg = if (index % 2 == 0) 14f else -14f,
        )
        canvas.restore()

        val valLayout = buildStaticLayout(
            text = value,
            textSizePx = 58f,
            colorArgb = tileInk,
            typeface = typography.forWeight(700),
            widthPx = (tileW - 40f).toInt(),
            alignment = Layout.Alignment.ALIGN_CENTER,
            maxLines = 1,
        )
        val lblLayout = buildStaticLayout(
            text = label,
            textSizePx = 26f,
            colorArgb = tileInk,
            typeface = typography.forWeight(500),
            widthPx = (tileW - 40f).toInt(),
            alignment = Layout.Alignment.ALIGN_CENTER,
            maxLines = 1,
        )
        val totalH = valLayout.height + 10f + lblLayout.height
        val startY = tileRect.centerY() - totalH / 2f
        canvas.save()
        canvas.translate(tileRect.left + 20f, startY)
        valLayout.draw(canvas)
        canvas.restore()

        canvas.save()
        canvas.translate(tileRect.left + 20f, startY + valLayout.height + 10f)
        lblLayout.draw(canvas)
        canvas.restore()
    }

    drawStoryFooter(canvas, context, palette, typography)
    return bitmap
}

/**
 * Renders a fixed 1080x1920 (9:16) Story PNG for an unlocked achievement badge.
 * Privacy: includes ONLY unlocked badge title, detail, unlock date, and optional XP reward.
 */
fun renderAchievementStoryPng(
    context: Context,
    data: AchievementStoryData,
    palette: ImagePalette = imagePalette(presetColorScheme(ThemePreset.FOREST, false)),
): Bitmap {
    val typography = loadExportTypography(context)
    val bitmap = Bitmap.createBitmap(STORY_WIDTH_PX, STORY_HEIGHT_PX, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    drawStoryBackdrop(canvas, palette)

    val cardRect = RectF(
        STORY_HORIZONTAL_MARGIN,
        STORY_SAFE_TOP,
        STORY_WIDTH_PX - STORY_HORIZONTAL_MARGIN,
        STORY_HEIGHT_PX - STORY_SAFE_BOTTOM - STORY_FOOTER_HEIGHT - 28f,
    )
    drawExpressiveCard(
        canvas = canvas,
        rect = cardRect,
        cornerRadiusPx = 36f,
        fillArgb = palette.surfaceContainerLow,
        strokeArgb = ColorUtils.setAlphaComponent(palette.outlineVariant, 95),
        strokeWidthPx = 1.5f,
    )

    val cardBg = palette.surfaceContainerLow
    val primaryInk = ensureReadableText(palette.ink, cardBg)
    val secondaryInk = ensureReadableText(palette.secondaryInk, cardBg)
    val innerWidth = (cardRect.width() - 112f).toInt()

    // Top pill
    val pill = drawPillBadge(
        canvas = canvas,
        text = context.getString(R.string.ap_ach_unlocked),
        centerX = cardRect.centerX(),
        topY = cardRect.top + 110f,
        bgArgb = palette.primaryContainer,
        fgArgb = palette.onPrimaryContainer,
        typography = typography,
        textSizePx = 28f,
        horizontalPadPx = 32f,
        verticalPadPx = 14f,
    )

    // Expressive scalloped-inspired badge medallion
    val badgeBg = data.accentArgb?.let { cardFillArgb(it, palette) } ?: palette.tertiaryContainer
    val badgeInk = ensureReadableText(palette.onTertiaryContainer, badgeBg)
    val medallionCenterY = pill.bottom + 240f
    val medallionRadius = 156f
    drawScallopedBadge(canvas, cardRect.centerX(), medallionCenterY, medallionRadius, badgeBg)

    val iconSize = 136f
    val iconRect = RectF(
        cardRect.centerX() - iconSize / 2f,
        medallionCenterY - iconSize / 2f,
        cardRect.centerX() + iconSize / 2f,
        medallionCenterY + iconSize / 2f,
    )
    drawVectorIcon(canvas, data.icon, iconRect, badgeInk)

    // Badge title
    val titleTop = medallionCenterY + medallionRadius + 72f
    val titleLayout = buildStaticLayout(
        text = data.title,
        textSizePx = 64f,
        colorArgb = primaryInk,
        typeface = typography.forWeight(700),
        widthPx = innerWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 3,
    )
    canvas.save()
    canvas.translate(cardRect.left + 56f, titleTop)
    titleLayout.draw(canvas)
    canvas.restore()

    // Badge detail
    val detailTop = titleTop + titleLayout.height + 24f
    val detailLayout = buildStaticLayout(
        text = data.detail,
        textSizePx = 34f,
        colorArgb = secondaryInk,
        typeface = typography.forWeight(500),
        widthPx = innerWidth,
        alignment = Layout.Alignment.ALIGN_CENTER,
        maxLines = 4,
    )
    canvas.save()
    canvas.translate(cardRect.left + 56f, detailTop)
    detailLayout.draw(canvas)
    canvas.restore()

    // Unlock date / XP pill
    val metaText = if (data.xpReward != null && data.xpReward > 0) {
        context.getString(R.string.ap_ach_unlocked_on_xp, data.unlockedDateLabel, data.xpReward)
    } else {
        context.getString(R.string.ap_ach_unlocked_on, data.unlockedDateLabel)
    }
    drawPillBadge(
        canvas = canvas,
        text = metaText,
        centerX = cardRect.centerX(),
        topY = detailTop + detailLayout.height + 64f,
        bgArgb = palette.secondaryContainer,
        fgArgb = palette.onSecondaryContainer,
        typography = typography,
        textSizePx = 26f,
        horizontalPadPx = 30f,
        verticalPadPx = 14f,
    )

    drawStoryFooter(canvas, context, palette, typography)
    return bitmap
}

private fun drawStoryBackdrop(canvas: Canvas, palette: ImagePalette) {
    canvas.drawColor(palette.background)
    drawExpressivePolygon(
        canvas = canvas,
        seed = "cookie12_story_bg",
        bounds = RectF(STORY_WIDTH_PX * 0.56f, -120f, STORY_WIDTH_PX * 1.24f, 620f),
        fillArgb = ColorUtils.setAlphaComponent(palette.primaryContainer, if (palette.dark) 88 else 115),
        rotationDeg = 18f,
    )
    drawExpressivePolygon(
        canvas = canvas,
        seed = "softburst_story_bg",
        bounds = RectF(-240f, STORY_HEIGHT_PX * 0.68f, 520f, STORY_HEIGHT_PX + 140f),
        fillArgb = ColorUtils.setAlphaComponent(palette.tertiaryContainer, if (palette.dark) 78 else 105),
        rotationDeg = -14f,
    )
}

private fun drawStoryFooter(
    canvas: Canvas,
    context: Context,
    palette: ImagePalette,
    typography: ExportTypography,
) {
    val footerTop = STORY_HEIGHT_PX - STORY_SAFE_BOTTOM - STORY_FOOTER_HEIGHT
    val footerRect = RectF(
        STORY_HORIZONTAL_MARGIN,
        footerTop,
        STORY_WIDTH_PX - STORY_HORIZONTAL_MARGIN,
        footerTop + STORY_FOOTER_HEIGHT,
    )
    drawTempoFooter(
        canvas = canvas,
        context = context,
        rect = footerRect,
        palette = palette,
        typography = typography,
        scale = 1f,
        surfaceBgArgb = palette.background,
    )
}

/** Draws an Expressive 9-lobe scalloped medallion matching MaterialShapes.Cookie9Sided. */
private fun drawScallopedBadge(
    canvas: Canvas,
    cx: Float,
    cy: Float,
    radius: Float,
    fillArgb: Int,
) {
    val path = android.graphics.Path()
    val lobes = 9
    val steps = 180
    for (i in 0..steps) {
        val theta = (i.toDouble() / steps) * 2.0 * Math.PI
        val r = radius * (0.91 + 0.09 * kotlin.math.cos(lobes * theta))
        val x = (cx + r * kotlin.math.cos(theta)).toFloat()
        val y = (cy + r * kotlin.math.sin(theta)).toFloat()
        if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
    }
    path.close()
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = fillArgb
        style = Paint.Style.FILL
    }
    canvas.drawPath(path, paint)
}
