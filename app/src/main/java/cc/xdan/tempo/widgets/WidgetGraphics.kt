package cc.xdan.tempo.widgets

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.DashPathEffect
import android.graphics.Matrix
import android.graphics.Paint
import android.graphics.Path
import android.graphics.RectF
import android.util.LruCache
import android.util.TypedValue
import android.view.LayoutInflater
import android.widget.TextView
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.LocalCafe
import androidx.compose.material.icons.outlined.PauseCircleOutline
import androidx.compose.material.icons.outlined.Restaurant
import androidx.compose.material.icons.outlined.SwapHoriz
import androidx.compose.material.icons.outlined.Tune
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialShapes
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.asAndroidPath
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.graphics.vector.PathParser
import androidx.compose.ui.graphics.vector.VectorGroup
import androidx.compose.ui.graphics.vector.VectorPath
import cc.xdan.tempo.R
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.ui.vector
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.roundToInt
import kotlin.math.sin

internal object WidgetGraphics {
    private val cookieCache = LruCache<String, Bitmap>(24)
    private val iconCache = LruCache<String, Bitmap>(32)
    private val waveCache = LruCache<String, Bitmap>(32)
    private val medallionCache = LruCache<String, Bitmap>(48)

    @OptIn(ExperimentalMaterial3ExpressiveApi::class)
    private fun polygonForSeed(seed: String) = when (Math.floorMod(seed.lowercase().hashCode(), 10)) {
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

    @OptIn(ExperimentalMaterial3ExpressiveApi::class)
    private fun polygonPath(seed: String, sizePx: Float, insetPx: Float): Path {
        val polygon = polygonForSeed(seed)
        val path = Path()
        polygon.cubics.forEachIndexed { index, cubic ->
            if (index == 0) path.moveTo(cubic.anchor0X, cubic.anchor0Y)
            path.cubicTo(
                cubic.control0X,
                cubic.control0Y,
                cubic.control1X,
                cubic.control1Y,
                cubic.anchor1X,
                cubic.anchor1Y,
            )
        }
        path.close()
        val scale = (sizePx - insetPx * 2f).coerceAtLeast(1f)
        path.transform(Matrix().apply {
            setScale(scale, scale)
            postTranslate(insetPx, insetPx)
        })
        return path
    }

    /** Rasterizes a deterministic M3 Expressive sculpted medallion for subjects/agenda rows. */
    fun subjectMedallionBitmap(
        sizePx: Int,
        seed: String,
        fill: Color,
        stroke: Color? = null,
        strokeWidthPx: Float = 0f,
    ): Bitmap {
        val clamped = sizePx.coerceIn(16, 192)
        val fillArgb = fill.toArgb()
        val strokeArgb = stroke?.toArgb() ?: 0
        val sw = if (stroke != null) strokeWidthPx.coerceIn(1f, clamped * 0.1f) else 0f
        val shapeBucket = Math.floorMod(seed.lowercase().hashCode(), 10)
        val key = "med:$shapeBucket:$clamped:$fillArgb:$strokeArgb:${sw.roundToInt()}"
        medallionCache.get(key)?.let { return it }

        val path = polygonPath(seed, clamped.toFloat(), insetPx = sw / 2f + 1f)
        return Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888).also { bitmap ->
            val canvas = Canvas(bitmap)
            canvas.drawPath(
                path,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.FILL
                    color = fillArgb
                },
            )
            if (stroke != null && sw > 0f) {
                canvas.drawPath(
                    path,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        style = Paint.Style.STROKE
                        color = strokeArgb
                        strokeWidth = sw
                        strokeCap = Paint.Cap.ROUND
                        strokeJoin = Paint.Join.ROUND
                    },
                )
            }
            medallionCache.put(key, bitmap)
        }
    }

    /** Rasterizes a low-opacity rotated M3 Expressive watermark silhouette for hero corners. */
    fun watermarkShapeBitmap(
        sizePx: Int,
        seed: String,
        tint: Color,
        rotationDeg: Float = 16f,
    ): Bitmap {
        val clamped = sizePx.coerceIn(48, 256)
        val tintArgb = tint.toArgb()
        val shapeBucket = Math.floorMod(seed.lowercase().hashCode(), 10)
        val key = "wm:$shapeBucket:$clamped:$tintArgb:${rotationDeg.roundToInt()}"
        medallionCache.get(key)?.let { return it }

        val path = polygonPath(seed, clamped.toFloat(), insetPx = 4f)
        path.transform(Matrix().apply {
            postRotate(rotationDeg, clamped / 2f, clamped / 2f)
        })
        return Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888).also { bitmap ->
            Canvas(bitmap).drawPath(
                path,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.FILL
                    color = tintArgb
                },
            )
            medallionCache.put(key, bitmap)
        }
    }

    @OptIn(ExperimentalMaterial3ExpressiveApi::class)
    private fun cookiePath(sizePx: Float, insetPx: Float): Path {
        val polygon = MaterialShapes.Cookie9Sided
        val path = Path()
        polygon.cubics.forEachIndexed { index, cubic ->
            if (index == 0) path.moveTo(cubic.anchor0X, cubic.anchor0Y)
            path.cubicTo(
                cubic.control0X,
                cubic.control0Y,
                cubic.control1X,
                cubic.control1Y,
                cubic.anchor1X,
                cubic.anchor1Y,
            )
        }
        path.close()
        val scale = (sizePx - insetPx * 2f).coerceAtLeast(1f)
        path.transform(Matrix().apply {
            setScale(scale, scale)
            postTranslate(insetPx, insetPx)
        })
        return path
    }

    /** Rasterizes solid Material 3 Expressive [MaterialShapes.Cookie9Sided] for active countdowns. */
    fun cookie9Sided(sizePx: Int, fill: Color): Bitmap {
        val clamped = sizePx.coerceIn(1, 384)
        val argb = fill.toArgb()
        val key = "solid:$clamped:$argb"
        cookieCache.get(key)?.let { return it }

        val path = cookiePath(clamped.toFloat(), insetPx = 0f)
        return Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888).also { bitmap ->
            Canvas(bitmap).drawPath(path, Paint(Paint.ANTI_ALIAS_FLAG).apply { color = argb })
            cookieCache.put(key, bitmap)
        }
    }

    /**
     * Rasterizes an outlined [MaterialShapes.Cookie9Sided] with a darker tonal interior fill and
     * crisp subject-coloured (or dashed free-period) perimeter stroke for upcoming states.
     */
    fun cookie9SidedOutlined(
        sizePx: Int,
        fill: Color,
        stroke: Color,
        strokeWidthPx: Float,
        dashed: Boolean = false,
    ): Bitmap {
        val clamped = sizePx.coerceIn(1, 384)
        val strokePx = strokeWidthPx.coerceIn(2f, clamped * 0.08f)
        val fillArgb = fill.toArgb()
        val strokeArgb = stroke.toArgb()
        val key = "outlined:$clamped:$fillArgb:$strokeArgb:${strokePx.roundToInt()}:$dashed"
        cookieCache.get(key)?.let { return it }

        val path = cookiePath(clamped.toFloat(), insetPx = strokePx / 2f + 1f)
        return Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888).also { bitmap ->
            val canvas = Canvas(bitmap)
            canvas.drawPath(
                path,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.FILL
                    color = fillArgb
                },
            )
            canvas.drawPath(
                path,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.STROKE
                    color = strokeArgb
                    strokeWidth = strokePx
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                    if (dashed) {
                        val dash = (strokePx * 2.4f).coerceAtLeast(8f)
                        val gap = (strokePx * 1.8f).coerceAtLeast(6f)
                        pathEffect = DashPathEffect(floatArrayOf(dash, gap), 0f)
                    }
                },
            )
            cookieCache.put(key, bitmap)
        }
    }

    /**
     * Rasterizes a static Material 3 Expressive circular wavy progress ring matching
     * [androidx.compose.material3.CircularWavyProgressIndicator].
     */
    fun wavyCircularProgress(
        sizePx: Int,
        progress: Float,
        activeColor: Color,
        trackColor: Color,
        strokeWidthPx: Float,
        wavelengthPx: Float,
        amplitudePx: Float,
    ): Bitmap {
        val clamped = sizePx.coerceIn(32, 192)
        val pct = (progress.coerceIn(0f, 1f) * 100f).roundToInt()
        val activeArgb = activeColor.toArgb()
        val trackArgb = trackColor.toArgb()
        val key = "cwave:$clamped:$pct:$activeArgb:$trackArgb:${strokeWidthPx.roundToInt()}"
        waveCache.get(key)?.let { return it }

        val bitmap = Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val center = clamped / 2f
        val stroke = strokeWidthPx.coerceIn(2f, clamped * 0.14f)
        val amp = amplitudePx.coerceIn(1f, stroke * 0.9f)
        val waveLen = wavelengthPx.coerceAtLeast(stroke * 2.5f)
        val baseRadius = (center - stroke / 2f - amp - 1.5f).coerceAtLeast(8f)

        val sweepDeg = 360f * (pct / 100f)
        val gapDeg = (((stroke + 3f) / baseRadius) * (180f / PI.toFloat())).coerceIn(4f, 24f)

        if (pct < 98) {
            val trackStart = -90f + if (sweepDeg > 0f) sweepDeg + gapDeg else 0f
            val trackSweep = (360f - if (sweepDeg > 0f) sweepDeg + gapDeg * 2f else 0f).coerceAtLeast(0f)
            if (trackSweep > 2f) {
                val rect = RectF(
                    center - baseRadius,
                    center - baseRadius,
                    center + baseRadius,
                    center + baseRadius,
                )
                canvas.drawArc(
                    rect,
                    trackStart,
                    trackSweep,
                    false,
                    Paint(Paint.ANTI_ALIAS_FLAG).apply {
                        style = Paint.Style.STROKE
                        color = trackArgb
                        strokeWidth = stroke
                        strokeCap = Paint.Cap.ROUND
                    },
                )
            }
        }

        if (sweepDeg > 1f) {
            val activePath = Path()
            val steps = (sweepDeg / 2f).roundToInt().coerceAtLeast(8)
            for (i in 0..steps) {
                val t = i.toFloat() / steps
                val angleRad = (-90f + sweepDeg * t) * (PI / 180.0)
                val arcLen = (sweepDeg * t) * (PI / 180.0) * baseRadius
                // Smoothly taper amplitude at arc ends so round caps align cleanly with the track radius.
                val edgeTaper = sin(PI * t).toFloat().coerceIn(0f, 1f)
                val r = baseRadius + amp * edgeTaper * sin(arcLen * 2.0 * PI / waveLen).toFloat()
                val x = center + (r * cos(angleRad)).toFloat()
                val y = center + (r * sin(angleRad)).toFloat()
                if (i == 0) activePath.moveTo(x, y) else activePath.lineTo(x, y)
            }
            canvas.drawPath(
                activePath,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.STROKE
                    color = activeArgb
                    strokeWidth = stroke
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                },
            )
        }

        waveCache.put(key, bitmap)
        return bitmap
    }

    /**
     * Rasterizes a static Material 3 Expressive linear wavy progress bar matching
     * [androidx.compose.material3.LinearWavyProgressIndicator].
     */
    fun wavyLinearProgress(
        widthPx: Int,
        heightPx: Int,
        progress: Float,
        activeColor: Color,
        trackColor: Color,
        strokeWidthPx: Float,
        wavelengthPx: Float,
        amplitudePx: Float,
    ): Bitmap {
        val safeW = widthPx.coerceAtLeast(32)
        val safeH = heightPx.coerceAtLeast(10)
        val maxW = 960
        val maxH = 64
        val scale = minOf(
            if (safeW > maxW) maxW.toFloat() / safeW else 1f,
            if (safeH > maxH) maxH.toFloat() / safeH else 1f,
        )
        val clampedW = (safeW * scale).roundToInt().coerceIn(32, maxW)
        val clampedH = (safeH * scale).roundToInt().coerceIn(10, maxH)
        val scaledStroke = strokeWidthPx * scale
        val scaledWaveLen = wavelengthPx * scale
        val scaledAmp = amplitudePx * scale
        val pct = (progress.coerceIn(0f, 1f) * 100f).roundToInt()
        val activeArgb = activeColor.toArgb()
        val trackArgb = trackColor.toArgb()
        val key = "lwave:$clampedW:$clampedH:$pct:$activeArgb:$trackArgb:" +
            "${(scaledStroke * 10f).roundToInt()}:${(scaledWaveLen * 10f).roundToInt()}:${(scaledAmp * 10f).roundToInt()}"
        waveCache.get(key)?.let { return it }

        val bitmap = Bitmap.createBitmap(clampedW, clampedH, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        val stroke = scaledStroke.coerceIn(2f, clampedH * 0.4f)
        val maxAmp = ((clampedH - stroke) / 2f - 1f).coerceAtLeast(1f)
        val amp = scaledAmp.coerceIn(1f, maxAmp)
        val waveLen = scaledWaveLen.coerceAtLeast(stroke * 2.5f)
        val padX = stroke / 2f + 1f
        val usableW = (clampedW - padX * 2f).coerceAtLeast(4f)
        val centerY = clampedH / 2f
        val activeEnd = padX + usableW * (pct / 100f)
        val gap = stroke + 3f * scale

        if (activeEnd + gap < padX + usableW) {
            canvas.drawLine(
                (activeEnd + if (pct > 0) gap else 0f).coerceAtMost(padX + usableW),
                centerY,
                padX + usableW,
                centerY,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.STROKE
                    color = trackArgb
                    strokeWidth = stroke
                    strokeCap = Paint.Cap.ROUND
                },
            )
            // M3 Expressive end stop indicator.
            canvas.drawCircle(
                padX + usableW,
                centerY,
                stroke * 0.45f,
                Paint(Paint.ANTI_ALIAS_FLAG).apply { color = activeArgb },
            )
        }

        if (pct > 0) {
            val activeLen = (activeEnd - padX).coerceAtLeast(1f)
            val steps = (activeLen / 2f).roundToInt().coerceAtLeast(6)
            val path = Path()
            for (i in 0..steps) {
                val t = i.toFloat() / steps
                val x = padX + activeLen * t
                val y = centerY + amp * sin((x - padX) * 2.0 * PI / waveLen).toFloat()
                if (i == 0) path.moveTo(x, y) else path.lineTo(x, y)
            }
            canvas.drawPath(
                path,
                Paint(Paint.ANTI_ALIAS_FLAG).apply {
                    style = Paint.Style.STROKE
                    color = activeArgb
                    strokeWidth = stroke
                    strokeCap = Paint.Cap.ROUND
                    strokeJoin = Paint.Join.ROUND
                },
            )
        }

        waveCache.put(key, bitmap)
        return bitmap
    }

    /** Rasterizes a Compose [ImageVector] cleanly onto an offscreen Bitmap for Glance ImageProvider. */
    fun vectorIcon(vector: ImageVector, tint: Color, sizePx: Int = 72): Bitmap {
        val clamped = sizePx.coerceIn(16, 128)
        val argb = tint.toArgb()
        val key = "${vector.name}:$clamped:$argb"
        iconCache.get(key)?.let { return it }

        val bitmap = Bitmap.createBitmap(clamped, clamped, Bitmap.Config.ARGB_8888)
        val canvas = Canvas(bitmap)
        canvas.scale(clamped / vector.viewportWidth, clamped / vector.viewportHeight)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply { color = argb }

        fun drawGroup(group: VectorGroup) {
            canvas.save()
            canvas.translate(group.translationX + group.pivotX, group.translationY + group.pivotY)
            canvas.rotate(group.rotation)
            canvas.scale(group.scaleX, group.scaleY)
            canvas.translate(-group.pivotX, -group.pivotY)
            if (group.clipPathData.isNotEmpty()) {
                canvas.clipPath(PathParser().addPathNodes(group.clipPathData).toPath().asAndroidPath())
            }
            for (index in 0 until group.size) {
                when (val node = group[index]) {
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

        drawGroup(vector.root)
        iconCache.put(key, bitmap)
        return bitmap
    }

    fun symbolVector(accent: WidgetAccent): ImageVector? = when (accent.symbolKind) {
        WidgetSymbolKind.SUBJECT_ICON -> accent.subjectIcon?.vector()
        WidgetSymbolKind.BREAK_ICON -> when (accent.breakKind) {
            BreakKind.LUNCH -> Icons.Outlined.Restaurant
            BreakKind.CHANGEOVER -> Icons.Outlined.SwapHoriz
            BreakKind.BREAK -> Icons.Outlined.PauseCircleOutline
            BreakKind.CUSTOM, null -> Icons.Outlined.LocalCafe
        }
        WidgetSymbolKind.FREE_PERIOD -> Icons.Outlined.EventAvailable
        WidgetSymbolKind.DONE_CHECK -> Icons.Outlined.Check
        WidgetSymbolKind.CALENDAR -> Icons.Outlined.CalendarMonth
        WidgetSymbolKind.CONFIGURE -> Icons.Outlined.Tune
    }

    /**
     * Measures the Outfit SemiBold font via [Paint] and returns the largest SP size that fits
     * inside [widthDp] × [heightDp] without wrapping or clipping.
     */
    fun fittedDurationSp(
        context: Context,
        text: String,
        widthDp: Float,
        heightDp: Float,
        maxSp: Float,
    ): Float {
        val view = LayoutInflater.from(context).inflate(R.layout.widget_duration, null) as TextView
        val paint = Paint(view.paint).apply {
            fontFeatureSettings = view.fontFeatureSettings
        }
        val metrics = context.resources.displayMetrics
        val availableWidth = ((widthDp - 8f).coerceAtLeast(1f) * 0.86f * metrics.density)
        val availableHeight = ((heightDp - 2f).coerceAtLeast(1f) * metrics.density)
        val measureText = text.replace(' ', '\u00A0')
        var low = 0f
        var high = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, maxSp, metrics)
        repeat(14) {
            val mid = (low + high) / 2f
            paint.textSize = mid
            val fontHeight = paint.fontMetrics.run { descent - ascent }
            if (paint.measureText(measureText) <= availableWidth && fontHeight <= availableHeight) {
                low = mid
            } else {
                high = mid
            }
        }
        val scaledDensity = metrics.scaledDensity.coerceAtLeast(1f)
        return (low / scaledDensity).coerceIn(10f, maxSp)
    }

    /**
     * Measures pill label text in dp with the active fontScale so fixed-width Glance pill boxes
     * wrap tightly on every launcher/API level without `wrapContentWidth()` + `Image.fillMaxSize()`
     * expanding to the parent width in RemoteViews.
     */
    fun measurePillWidthDp(
        context: Context,
        text: String,
        textSp: Float,
        iconDp: Float,
        gapDp: Float,
        horizontalPaddingDp: Float,
        bold: Boolean = false,
        maxWidthDp: Float? = null,
    ): Float {
        val metrics = context.resources.displayMetrics
        val density = metrics.density.coerceAtLeast(1f)
        val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
            isFakeBoldText = bold
            textSize = TypedValue.applyDimension(TypedValue.COMPLEX_UNIT_SP, textSp, metrics)
        }
        val textWidthDp = paint.measureText(text) / density
        val raw = horizontalPaddingDp * 2f + iconDp + gapDp + textWidthDp + 4f
        val clamped = if (maxWidthDp != null) raw.coerceAtMost(maxWidthDp) else raw
        return clamped.coerceAtLeast(horizontalPaddingDp * 2f + iconDp)
    }
}
