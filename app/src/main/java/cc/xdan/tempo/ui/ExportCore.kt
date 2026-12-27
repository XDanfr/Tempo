package cc.xdan.tempo.ui

import android.app.Activity
import android.content.ClipData
import android.content.Context
import android.content.Intent
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PorterDuff
import android.graphics.PorterDuffColorFilter
import android.graphics.RectF
import android.graphics.Typeface
import android.net.Uri
import android.os.Build
import android.text.Layout
import android.text.StaticLayout
import android.text.TextPaint
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialShapes
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import androidx.core.content.ContextCompat
import androidx.core.content.FileProvider
import androidx.core.content.res.ResourcesCompat
import androidx.core.graphics.ColorUtils
import cc.xdan.tempo.R
import cc.xdan.tempo.core.designsystem.R as DesignR
import java.io.File
import java.io.FileOutputStream
import kotlin.math.PI
import kotlin.math.roundToInt
import kotlin.math.sin

/**
 * Shared Material 3 Expressive export palette used by both timetable PNG exports
 * and 9:16 social share cards so all exported graphics share identical tokens.
 */
data class ImagePalette(
    val background: Int,
    val ink: Int,
    val accent: Int,
    val outline: Int,
    val surfaceContainerLow: Int = background,
    val surfaceContainerLowest: Int = background,
    val surfaceContainerHigh: Int = background,
    val secondaryInk: Int = ink,
    val onAccent: Int = Color.WHITE,
    val primaryContainer: Int = accent,
    val onPrimaryContainer: Int = ink,
    val secondaryContainer: Int = surfaceContainerHigh,
    val onSecondaryContainer: Int = ink,
    val tertiaryContainer: Int = surfaceContainerHigh,
    val onTertiaryContainer: Int = ink,
    val outlineVariant: Int = outline,
    val dark: Boolean = ColorUtils.calculateLuminance(background) < 0.179,
)

fun imagePalette(scheme: ColorScheme): ImagePalette = ImagePalette(
    background = scheme.surface.toArgb(),
    ink = scheme.onSurface.toArgb(),
    accent = scheme.primary.toArgb(),
    outline = scheme.outline.toArgb(),
    surfaceContainerLow = scheme.surfaceContainerLow.toArgb(),
    surfaceContainerLowest = scheme.surfaceContainerLowest.toArgb(),
    surfaceContainerHigh = scheme.surfaceContainerHigh.toArgb(),
    secondaryInk = scheme.onSurfaceVariant.toArgb(),
    onAccent = scheme.onPrimary.toArgb(),
    primaryContainer = scheme.primaryContainer.toArgb(),
    onPrimaryContainer = scheme.onPrimaryContainer.toArgb(),
    secondaryContainer = scheme.secondaryContainer.toArgb(),
    onSecondaryContainer = scheme.onSecondaryContainer.toArgb(),
    tertiaryContainer = scheme.tertiaryContainer.toArgb(),
    onTertiaryContainer = scheme.onTertiaryContainer.toArgb(),
    outlineVariant = scheme.outlineVariant.toArgb(),
    dark = ColorUtils.calculateLuminance(scheme.surface.toArgb()) < 0.179,
)

/** Shared Outfit typography holder for Canvas export renderers. */
class ExportTypography(
    val medium: Typeface,
    val semibold: Typeface,
    val bold: Typeface = semibold,
) {
    fun forWeight(weight: Int): Typeface = if (Build.VERSION.SDK_INT >= 28) {
        val base = when {
            weight >= 700 -> bold
            weight >= 600 -> semibold
            else -> medium
        }
        Typeface.create(base, weight, false)
    } else {
        when {
            weight >= 700 -> bold
            weight >= 600 -> semibold
            else -> medium
        }
    }
}

fun loadExportTypography(context: Context): ExportTypography {
    val medium = runCatching { ResourcesCompat.getFont(context, DesignR.font.outfit_medium) }.getOrNull()
        ?: Typeface.SANS_SERIF
    val semibold = runCatching { ResourcesCompat.getFont(context, DesignR.font.outfit_semibold) }.getOrNull()
        ?: Typeface.create(medium, Typeface.BOLD)
    val bold = runCatching { ResourcesCompat.getFont(context, DesignR.font.outfit_bold) }.getOrNull()
        ?: semibold
    return ExportTypography(medium = medium, semibold = semibold, bold = bold)
}

/** WCAG 2.1 contrast ratio between opaque foreground and background ARGB colors. */
fun contrastRatio(fgArgb: Int, bgArgb: Int): Double {
    val opaqueBg = bgArgb or (0xFF shl 24)
    val opaqueFg = ColorUtils.compositeColors(fgArgb, opaqueBg)
    return ColorUtils.calculateContrast(opaqueFg, opaqueBg)
}

/**
 * Ensures text meets WCAG AA (4.5:1 by default) against [bgArgb].
 * Falls back to Tempo's dark ink or white depending on whichever maximizes contrast.
 */
fun ensureReadableText(
    preferredArgb: Int,
    bgArgb: Int,
    minContrast: Double = 4.5,
): Int {
    val opaqueBg = bgArgb or (0xFF shl 24)
    val opaquePreferred = preferredArgb or (0xFF shl 24)
    if (ColorUtils.calculateContrast(opaquePreferred, opaqueBg) >= minContrast) return opaquePreferred
    val darkInk = 0xFF172116.toInt()
    val lightInk = 0xFFF8FAF7.toInt()
    val darkContrast = ColorUtils.calculateContrast(darkInk, opaqueBg)
    val lightContrast = ColorUtils.calculateContrast(lightInk, opaqueBg)
    return when {
        darkContrast >= lightContrast && darkContrast >= minContrast -> darkInk
        lightContrast >= minContrast -> lightInk
        darkContrast >= lightContrast -> Color.BLACK
        else -> Color.WHITE
    }
}

/**
 * Returns the vibrant card surface for a subject or break accent color.
 * Keeps Tempo's pastel colours crisp and saturated in both light and dark modes
 * (matching Tempo Web exports) while callers pair them with [ensureReadableText].
 */
fun cardFillArgb(accentArgb: Int?, palette: ImagePalette): Int {
    if (accentArgb == null) return palette.surfaceContainerHigh
    return accentArgb or (0xFF shl 24)
}

fun buildStaticLayout(
    text: String,
    textSizePx: Float,
    colorArgb: Int,
    typeface: Typeface,
    widthPx: Int,
    alignment: Layout.Alignment = Layout.Alignment.ALIGN_NORMAL,
    maxLines: Int = Int.MAX_VALUE,
): StaticLayout {
    val paint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = textSizePx
        color = colorArgb
        this.typeface = typeface
    }
    return StaticLayout.Builder.obtain(text, 0, text.length, paint, widthPx.coerceAtLeast(1))
        .setAlignment(alignment)
        .setIncludePad(false)
        .setMaxLines(maxLines)
        .build()
}

/** Material 3 Expressive rounded card primitive. */
fun drawExpressiveCard(
    canvas: Canvas,
    rect: RectF,
    cornerRadiusPx: Float,
    fillArgb: Int? = null,
    strokeArgb: Int? = null,
    strokeWidthPx: Float = 0f,
) {
    val paint = Paint(Paint.ANTI_ALIAS_FLAG)
    if (fillArgb != null) {
        paint.style = Paint.Style.FILL
        paint.color = fillArgb
        canvas.drawRoundRect(rect, cornerRadiusPx, cornerRadiusPx, paint)
    }
    if (strokeArgb != null && strokeWidthPx > 0f) {
        paint.style = Paint.Style.STROKE
        paint.color = strokeArgb
        paint.strokeWidth = strokeWidthPx
        canvas.drawRoundRect(rect, cornerRadiusPx, cornerRadiusPx, paint)
    }
}

/** Deterministic curated Material 3 Expressive polygon silhouette for exported cards/medallions. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun drawExpressivePolygon(
    canvas: Canvas,
    seed: String,
    bounds: RectF,
    fillArgb: Int,
    rotationDeg: Float = 0f,
) {
    val polygon = when (Math.floorMod(seed.lowercase().hashCode(), 10)) {
        0 -> MaterialShapes.Clover4Leaf
        1 -> MaterialShapes.Cookie6Sided
        2 -> MaterialShapes.Cookie9Sided
        3 -> MaterialShapes.Sunny
        4 -> MaterialShapes.SoftBurst
        5 -> MaterialShapes.Flower
        6 -> MaterialShapes.Gem
        7 -> MaterialShapes.Arch
        8 -> MaterialShapes.Puffy
        else -> MaterialShapes.Cookie12Sided
    }
    val path = Path()
    polygon.cubics.forEachIndexed { index, cubic ->
        if (index == 0) path.moveTo(cubic.anchor0X, cubic.anchor0Y)
        path.cubicTo(
            cubic.control0X, cubic.control0Y,
            cubic.control1X, cubic.control1Y,
            cubic.anchor1X, cubic.anchor1Y,
        )
    }
    path.close()
    val matrix = Matrix().apply {
        setScale(bounds.width(), bounds.height())
        postTranslate(bounds.left, bounds.top)
        if (rotationDeg != 0f) postRotate(rotationDeg, bounds.centerX(), bounds.centerY())
    }
    path.transform(matrix)
    canvas.drawPath(
        path,
        Paint(Paint.ANTI_ALIAS_FLAG).apply {
            style = Paint.Style.FILL
            color = fillArgb
        },
    )
}

/** Draws an authentic M3 Expressive wavy linear progress bar with end-stop dot. */
fun drawWavyProgressBar(
    canvas: Canvas,
    rect: RectF,
    progress: Float,
    activeArgb: Int,
    trackArgb: Int,
    strokePx: Float,
) {
    val pct = progress.coerceIn(0f, 1f)
    val cy = rect.centerY()
    val padX = strokePx / 2f
    val startX = rect.left + padX
    val endX = rect.right - padX
    val usableW = (endX - startX).coerceAtLeast(1f)
    val activeEnd = startX + usableW * pct
    val gap = strokePx * 1.4f
    val amp = ((rect.height() - strokePx) * 0.42f).coerceIn(2f, strokePx * 0.9f)
    val waveLen = (strokePx * 5.2f).coerceAtLeast(24f)

    if (activeEnd + gap < endX) {
        canvas.drawLine(
            (activeEnd + if (pct > 0f) gap else 0f).coerceAtMost(endX),
            cy,
            endX,
            cy,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                color = trackArgb
                strokeWidth = strokePx
                strokeCap = Paint.Cap.ROUND
            },
        )
        canvas.drawCircle(
            endX,
            cy,
            strokePx * 0.45f,
            Paint(Paint.ANTI_ALIAS_FLAG).apply { color = activeArgb },
        )
    }

    if (pct > 0f) {
        val activeLen = (activeEnd - startX).coerceAtLeast(1f)
        val steps = (activeLen / 4f).roundToInt().coerceAtLeast(10)
        val path = Path()
        for (i in 0..steps) {
            val x = startX + activeLen * (i.toFloat() / steps)
            val y = cy + amp * sin((x - startX) * 2.0 * PI / waveLen).toFloat()
            if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
        }
        canvas.drawPath(
            path,
            Paint(Paint.ANTI_ALIAS_FLAG).apply {
                style = Paint.Style.STROKE
                color = activeArgb
                strokeWidth = strokePx
                strokeCap = Paint.Cap.ROUND
                strokeJoin = Paint.Join.ROUND
            },
        )
    }
}

/** Draws a centered rounded pill badge (e.g. "+3 more" or category tag) and returns its bounds. */
fun drawPillBadge(
    canvas: Canvas,
    text: String,
    centerX: Float,
    topY: Float,
    bgArgb: Int,
    fgArgb: Int,
    typography: ExportTypography,
    textSizePx: Float,
    horizontalPadPx: Float,
    verticalPadPx: Float,
): RectF {
    val safeFg = ensureReadableText(fgArgb, bgArgb)
    val textPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        textSize = textSizePx
        color = safeFg
        typeface = typography.forWeight(600)
    }
    val textWidth = textPaint.measureText(text)
    val fm = textPaint.fontMetrics
    val textHeight = fm.descent - fm.ascent
    val pillW = textWidth + horizontalPadPx * 2f
    val pillH = textHeight + verticalPadPx * 2f
    val rect = RectF(centerX - pillW / 2f, topY, centerX + pillW / 2f, topY + pillH)
    drawExpressiveCard(canvas, rect, pillH / 2f, fillArgb = bgArgb)
    val baseline = rect.centerY() - (fm.ascent + fm.descent) / 2f
    canvas.drawText(text, rect.left + horizontalPadPx, baseline, textPaint)
    return rect
}

/**
 * Renders any Jetpack Compose [ImageVector] (subject icon, break icon, or achievement icon)
 * directly onto an Android [Canvas] within [bounds], tinted to [tintArgb].
 */
fun drawVectorIcon(
    canvas: Canvas,
    vector: ImageVector,
    bounds: RectF,
    tintArgb: Int,
) {
    val scaleX = bounds.width() / vector.viewportWidth
    val scaleY = bounds.height() / vector.viewportHeight
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = tintArgb }

    fun drawGroup(group: VectorGroup) {
        canvas.save()
        canvas.translate(group.translationX + group.pivotX, group.translationY + group.pivotY)
        canvas.rotate(group.rotation)
        canvas.scale(group.scaleX, group.scaleY)
        canvas.translate(-group.pivotX, -group.pivotY)
        if (group.clipPathData.isNotEmpty()) {
            canvas.clipPath(PathParser().addPathNodes(group.clipPathData).toPath().asAndroidPath())
        }
        for (i in 0 until group.size) {
            when (val node = group[i]) {
                is VectorGroup -> drawGroup(node)
                is VectorPath -> {
                    val path = PathParser().addPathNodes(node.pathData).toPath().apply {
                        fillType = node.pathFillType
                    }
                    if (node.fill != null) {
                        paint.style = Paint.Style.FILL
                        paint.alpha = (node.fillAlpha * 255).toInt()
                        canvas.drawPath(path.asAndroidPath(), paint)
                    }
                    if (node.stroke != null) {
                        paint.style = Paint.Style.STROKE
                        paint.strokeWidth = node.strokeLineWidth
                        paint.alpha = (node.strokeAlpha * 255).toInt()
                        canvas.drawPath(path.asAndroidPath(), paint)
                    }
                }
            }
        }
        canvas.restore()
    }

    canvas.save()
    canvas.translate(bounds.left, bounds.top)
    canvas.scale(scaleX, scaleY)
    drawGroup(vector.root)
    canvas.restore()
}

/** Draws the monochrome Tempo vector mark tinted to [tintArgb] inside [bounds]. */
fun drawTempoMark(
    canvas: Canvas,
    context: Context,
    bounds: RectF,
    tintArgb: Int,
) {
    val drawable = runCatching { ContextCompat.getDrawable(context, R.drawable.ic_tempo_monochrome) }.getOrNull()
    if (drawable != null) {
        val mutated = drawable.mutate()
        mutated.colorFilter = PorterDuffColorFilter(tintArgb, PorterDuff.Mode.SRC_IN)
        mutated.setBounds(bounds.left.toInt(), bounds.top.toInt(), bounds.right.toInt(), bounds.bottom.toInt())
        mutated.draw(canvas)
        return
    }
    // Fallback geometric Tempo bars if drawable cannot be loaded in a minimal test environment.
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = tintArgb
        style = Paint.Style.FILL
    }
    val w = bounds.width()
    val h = bounds.height()
    val r = w * 0.12f
    canvas.drawRoundRect(RectF(bounds.left + w * 0.16f, bounds.top + h * 0.16f, bounds.left + w * 0.34f, bounds.bottom - h * 0.16f), r, r, paint)
    canvas.drawRoundRect(RectF(bounds.left + w * 0.42f, bounds.top + h * 0.16f, bounds.left + w * 0.60f, bounds.top + h * 0.50f), r, r, paint)
    canvas.drawRoundRect(RectF(bounds.left + w * 0.68f, bounds.top + h * 0.16f, bounds.left + w * 0.86f, bounds.top + h * 0.66f), r, r, paint)
}

/**
 * Draws the shared Tempo attribution footer: subtle top hairline, Tempo mark + "Tempo" wordmark
 * on the left, and "tempo.xdan.cc" on the right in Outfit typography.
 */
fun drawTempoFooter(
    canvas: Canvas,
    context: Context,
    rect: RectF,
    palette: ImagePalette,
    typography: ExportTypography,
    scale: Float,
    surfaceBgArgb: Int = palette.background,
) {
    val dividerPaint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = ColorUtils.setAlphaComponent(palette.outlineVariant, 110)
        strokeWidth = (1.5f * scale).coerceAtLeast(1f)
    }
    canvas.drawLine(rect.left, rect.top, rect.right, rect.top, dividerPaint)

    val brandColor = ensureReadableText(palette.accent, surfaceBgArgb)
    val urlColor = ensureReadableText(palette.secondaryInk, surfaceBgArgb)

    val markSize = 34f * scale
    val centerY = rect.top + (rect.height() + 8f * scale) / 2f
    val markRect = RectF(
        rect.left,
        centerY - markSize / 2f,
        rect.left + markSize,
        centerY + markSize / 2f,
    )
    drawTempoMark(canvas, context, markRect, brandColor)

    val wordmarkPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = brandColor
        textSize = 26f * scale
        typeface = typography.forWeight(600)
    }
    val wordFm = wordmarkPaint.fontMetrics
    val wordBaseline = centerY - (wordFm.ascent + wordFm.descent) / 2f
    canvas.drawText("Tempo", markRect.right + 10f * scale, wordBaseline, wordmarkPaint)

    val urlPaint = TextPaint(Paint.ANTI_ALIAS_FLAG).apply {
        color = urlColor
        textSize = 24f * scale
        typeface = typography.forWeight(500)
        textAlign = Paint.Align.RIGHT
    }
    val urlFm = urlPaint.fontMetrics
    val urlBaseline = centerY - (urlFm.ascent + urlFm.descent) / 2f
    canvas.drawText("tempo.xdan.cc", rect.right, urlBaseline, urlPaint)
}

/** Writes [bitmap] to the FileProvider-exposed cache directory and returns a shareable content URI. */
fun writeShareablePng(context: Context, bitmap: Bitmap, filename: String): Uri {
    val safeName = filename.replace(Regex("[^A-Za-z0-9._-]"), "_").let {
        if (it.endsWith(".png", ignoreCase = true)) it else "$it.png"
    }
    val dir = File(context.cacheDir, "shared_pngs").apply { mkdirs() }
    val outFile = File(dir, safeName)
    FileOutputStream(outFile).use { stream ->
        check(bitmap.compress(Bitmap.CompressFormat.PNG, 100, stream)) { "Could not encode the PNG" }
    }
    return FileProvider.getUriForFile(context, "${context.packageName}.updates", outFile)
}

/** Builds an [Intent.ACTION_SEND] for sharing an exported PNG via a FileProvider content URI. */
fun buildSharePngIntent(uri: Uri, subject: String? = null): Intent = Intent(Intent.ACTION_SEND).apply {
    type = "image/png"
    putExtra(Intent.EXTRA_STREAM, uri)
    if (!subject.isNullOrBlank()) putExtra(Intent.EXTRA_SUBJECT, subject)
    clipData = ClipData.newRawUri("image/png", uri)
    addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
}

/** Renders/writes a PNG into cache and launches the Android system share sheet. */
fun shareBitmapPng(
    context: Context,
    bitmap: Bitmap,
    filename: String,
    chooserTitle: String = context.getString(R.string.png_share_chooser),
    subject: String? = null,
): Result<Uri> = runCatching {
    val uri = writeShareablePng(context, bitmap, filename)
    val sendIntent = buildSharePngIntent(uri, subject)
    val chooser = Intent.createChooser(sendIntent, chooserTitle).apply {
        addFlags(Intent.FLAG_GRANT_READ_URI_PERMISSION)
        if (context !is Activity) addFlags(Intent.FLAG_ACTIVITY_NEW_TASK)
    }
    context.startActivity(chooser)
    uri
}
