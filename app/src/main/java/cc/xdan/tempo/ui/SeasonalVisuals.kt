package cc.xdan.tempo.ui

import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.shape.GenericShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.rotate
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.LocalIsDarkTheme
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.SeasonalTheme
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin
import kotlin.random.Random

/**
 * Plump rounded pumpkin silhouette with a crisp top stem notch.
 */
val PumpkinShape: Shape = GenericShape { size, _ ->
    val w = size.width
    val h = size.height
    val cx = w / 2f
    moveTo(cx - w * 0.08f, h * 0.16f)
    lineTo(cx - w * 0.05f, h * 0.04f)
    quadraticTo(cx, h * 0.01f, cx + w * 0.09f, h * 0.05f)
    lineTo(cx + w * 0.07f, h * 0.16f)
    cubicTo(cx + w * 0.30f, h * 0.10f, w * 0.99f, h * 0.28f, w * 0.97f, h * 0.56f)
    cubicTo(w * 0.95f, h * 0.84f, cx + w * 0.32f, h * 0.99f, cx + w * 0.06f, h * 0.94f)
    quadraticTo(cx, h * 0.97f, cx - w * 0.06f, h * 0.94f)
    cubicTo(cx - w * 0.32f, h * 0.99f, w * 0.05f, h * 0.84f, w * 0.03f, h * 0.56f)
    cubicTo(w * 0.01f, h * 0.28f, cx - w * 0.30f, h * 0.10f, cx - w * 0.08f, h * 0.16f)
    close()
}

/**
 * Soft tapered spring egg silhouette for Easter.
 */
val EggShape: Shape = GenericShape { size, _ ->
    val w = size.width
    val h = size.height
    val cx = w / 2f
    moveTo(cx, h * 0.04f)
    cubicTo(w * 0.78f, h * 0.04f, w * 0.94f, h * 0.40f, w * 0.92f, h * 0.64f)
    cubicTo(w * 0.90f, h * 0.88f, w * 0.72f, h * 0.97f, cx, h * 0.97f)
    cubicTo(w * 0.28f, h * 0.97f, w * 0.10f, h * 0.88f, w * 0.08f, h * 0.64f)
    cubicTo(w * 0.06f, h * 0.40f, w * 0.22f, h * 0.04f, cx, h * 0.04f)
    close()
}

/**
 * Festive pastel diagonal stripes overlay modifier for Easter hero/profile surfaces.
 */
fun Modifier.easterStripes(alpha: Float = 0.16f): Modifier = drawWithContent {
    val stripeColors = listOf(
        Color(0xFFC9A7FF),
        Color(0xFFFFE082),
        Color(0xFF9EEFD0),
        Color(0xFFFFB6C6),
    )
    val band = 22.dp.toPx()
    val w = size.width
    val h = size.height
    if (w > 0f && h > 0f) {
        val total = w + h + band * 2f
        var x = -h
        var idx = 0
        while (x < total) {
            val c = stripeColors[idx % stripeColors.size].copy(alpha = alpha)
            val path = Path().apply {
                moveTo(x, h)
                lineTo(x + band * 0.62f, h)
                lineTo(x + h + band * 0.62f, 0f)
                lineTo(x + h, 0f)
                close()
            }
            drawPath(path, c)
            x += band * 1.45f
            idx++
        }
    }
    drawContent()
}

/**
 * Human-readable display label for a [SeasonalTheme].
 */
fun SeasonalTheme.displayName(): String = when (normalized()) {
    SeasonalTheme.AUTO -> "Auto"
    SeasonalTheme.NEW_YEARS -> "New Year's"
    SeasonalTheme.VALENTINES -> "Valentine's"
    SeasonalTheme.ST_PATRICKS -> "St. Patrick's"
    SeasonalTheme.EASTER -> "Easter"
    SeasonalTheme.HALLOWEEN -> "Halloween"
    SeasonalTheme.BONFIRE -> "Bonfire Night"
    SeasonalTheme.CHRISTMAS -> "Christmas"
    else -> name
}

/**
 * Returns the expressive temporary FREE seasonal avatar silhouette for [season],
 * or `null` when default shapes apply.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun activeSeasonalShape(season: SeasonalTheme?, expressive: Boolean): Shape? = when (season?.normalized()) {
    SeasonalTheme.HALLOWEEN -> PumpkinShape
    SeasonalTheme.ST_PATRICKS -> CachedExpressiveShapes.Clover4Leaf
    SeasonalTheme.EASTER -> EggShape
    else -> null
}

private class AmbientParticleField(count: Int, seed: Int) {
    val x = FloatArray(count)
    val y = FloatArray(count)
    val speed = FloatArray(count)
    val sizeDp = FloatArray(count)
    val phase = FloatArray(count)
    val swayDp = FloatArray(count)
    val swayFreq = FloatArray(count)
    val rot = FloatArray(count)
    val rotSpeed = FloatArray(count)
    val alpha = FloatArray(count)
    val slot = IntArray(count)

    init {
        val rng = Random(seed)
        for (i in 0 until count) {
            x[i] = rng.nextFloat()
            y[i] = rng.nextFloat()
            speed[i] = 0.018f + rng.nextFloat() * 0.028f
            sizeDp[i] = 3.8f + rng.nextFloat() * 5.2f
            phase[i] = rng.nextFloat() * (2f * PI.toFloat())
            swayDp[i] = 8f + rng.nextFloat() * 14f
            swayFreq[i] = 0.45f + rng.nextFloat() * 0.65f
            rot[i] = rng.nextFloat() * 360f
            rotSpeed[i] = (rng.nextFloat() - 0.5f) * 34f
            alpha[i] = 0.18f + rng.nextFloat() * 0.24f
            slot[i] = i % 3
        }
    }
}

private class FireworkRocket(
    val xFrac: Float,
    val peakYFrac: Float,
    val periodSec: Float,
    val offsetSec: Float,
    val radiusDp: Float,
    val colorSlot: Int,
)

/**
 * Distinct per-holiday non-interactive ambient overlays:
 * - CHRISTMAS uses [SeasonalSnowOverlay] (falling snow).
 * - HALLOWEEN: bubbling-up warm ember/pumpkin orbs & mini jack-o'-lanterns (rising upwards).
 * - BONFIRE: upward firework launch streaks + radial sparkler gold & ember orange star bursts.
 * - NEW_YEARS: crisp champagne gold & silver diamond confetti shimmer.
 * - VALENTINES: gently rising soft blush hearts & warm rose-quartz glow.
 * - ST_PATRICKS: floating emerald 4-leaf clovers.
 * - EASTER: subtle drifting pastel eggs.
 */
@Composable
fun SeasonalAmbientOverlay(
    season: SeasonalTheme?,
    modifier: Modifier = Modifier,
) {
    val normalized = season?.normalized() ?: return
    if (normalized == SeasonalTheme.AUTO || normalized == SeasonalTheme.CHRISTMAS) return

    val inspection = LocalInspectionMode.current
    val feel = LocalExpressiveFeel.current
    val dark = LocalIsDarkTheme.current
    val count = if (feel == ExpressiveFeel.CALM) 12 else 20
    val field = remember(normalized, count) { AmbientParticleField(count, normalized.ordinal * 7919 + 42) }
    val rockets = remember(normalized) {
        if (normalized == SeasonalTheme.BONFIRE) {
            listOf(
                FireworkRocket(0.18f, 0.20f, 3.8f, 0.2f, 38f, 0),
                FireworkRocket(0.52f, 0.16f, 4.4f, 1.5f, 46f, 1),
                FireworkRocket(0.82f, 0.24f, 4.1f, 2.7f, 34f, 2),
                FireworkRocket(0.32f, 0.34f, 5.0f, 3.2f, 32f, 1),
                FireworkRocket(0.70f, 0.36f, 4.7f, 0.9f, 36f, 0),
            )
        } else emptyList()
    }
    var tick by remember { mutableLongStateOf(0L) }
    val elapsed = remember { FloatArray(1) }

    val colors = remember(normalized, dark) {
        when (normalized) {
            SeasonalTheme.NEW_YEARS -> listOf(
                Color(0xFFE8C97A),
                Color(0xFFD6DCE8),
                if (dark) Color(0xFFFFF0C2) else Color(0xFF9C7B1C),
            )
            SeasonalTheme.VALENTINES -> listOf(
                Color(0xFFFF9EB5),
                Color(0xFFFFD6E0),
                if (dark) Color(0xFFFF5C8A) else Color(0xFFD81B60),
            )
            SeasonalTheme.HALLOWEEN -> listOf(
                Color(0xFFFF6D1A),
                Color(0xFFFF9E44),
                if (dark) Color(0xFFFFD166) else Color(0xFF9C4B12),
            )
            SeasonalTheme.BONFIRE -> listOf(
                Color(0xFFFFD166),
                Color(0xFFFF6B2B),
                if (dark) Color(0xFFFFE8A8) else Color(0xFFA94312),
            )
            SeasonalTheme.ST_PATRICKS -> listOf(
                Color(0xFF1EC96B),
                if (dark) Color(0xFF6EF0A4) else Color(0xFF0E8F48),
                Color(0xFFB7F397),
            )
            else -> listOf(
                Color(0xFFC9A7FF),
                Color(0xFFFFE082),
                Color(0xFFFFB6C6),
            )
        }
    }

    if (!inspection) {
        LaunchedEffect(field) {
            var lastNanos = withFrameNanos { it }
            while (true) {
                val now = withFrameNanos { it }
                val diff = now - lastNanos
                if (diff < 32_000_000L) continue
                val dt = (diff / 1_000_000_000f).coerceIn(0f, 0.06f)
                lastNanos = now
                elapsed[0] += dt
                val driftUp = normalized == SeasonalTheme.HALLOWEEN || normalized == SeasonalTheme.VALENTINES
                for (i in 0 until field.x.size) {
                    if (driftUp) {
                        field.y[i] -= field.speed[i] * dt
                        if (field.y[i] < -0.05f) {
                            field.y[i] = 1.05f
                            field.x[i] = (field.x[i] + 0.37f) % 1f
                        }
                    } else {
                        field.y[i] += field.speed[i] * dt
                        if (field.y[i] > 1.05f) {
                            field.y[i] = -0.05f
                            field.x[i] = (field.x[i] + 0.37f) % 1f
                        }
                    }
                    field.rot[i] += field.rotSpeed[i] * dt
                }
                tick = now
            }
        }
    }

    val calmScale = if (feel == ExpressiveFeel.CALM) 0.6f else 1f
    val path = remember { Path() }

    Canvas(modifier.fillMaxSize()) {
        @Suppress("UNUSED_VARIABLE")
        val ignored = tick
        val w = size.width
        val h = size.height
        val t = elapsed[0]
        if (w <= 0f || h <= 0f) return@Canvas

        if (normalized == SeasonalTheme.BONFIRE) {
            drawBonfireFireworks(rockets, t, w, h, colors, calmScale, path)
            // Subtle warm rising embers alongside fireworks
            for (i in 0 until field.x.size / 2) {
                val sway = sin(t * field.swayFreq[i] + field.phase[i]) * field.swayDp[i].dp.toPx() * 0.6f
                val cx = field.x[i] * w + sway
                val cy = ((1f - (t * field.speed[i] * 1.4f + field.y[i]) % 1f)) * h
                val r = (field.sizeDp[i] * 0.36f).dp.toPx()
                drawCircle(
                    color = colors[field.slot[i]].copy(alpha = (0.34f * calmScale).coerceIn(0f, 1f)),
                    radius = r,
                    center = Offset(cx, cy),
                )
            }
            return@Canvas
        }

        for (i in 0 until field.x.size) {
            val sway = sin(t * field.swayFreq[i] + field.phase[i]) * field.swayDp[i].dp.toPx()
            val cx = field.x[i] * w + sway
            val cy = field.y[i] * h
            val r = field.sizeDp[i].dp.toPx()
            val baseAlpha = (field.alpha[i] * calmScale).coerceIn(0f, 1f)
            val shimmer = if (normalized == SeasonalTheme.NEW_YEARS) {
                0.45f + 0.55f * (0.5f + 0.5f * sin(t * 3.2f + field.phase[i]))
            } else 1f
            val color = colors[field.slot[i]].copy(alpha = (baseAlpha * shimmer).coerceIn(0f, 1f))
            rotate(if (normalized == SeasonalTheme.VALENTINES) sin(t + field.phase[i]) * 12f else field.rot[i], pivot = Offset(cx, cy)) {
                when (normalized) {
                    SeasonalTheme.HALLOWEEN -> {
                        if (field.slot[i] == 0) {
                            drawMiniPumpkin(cx, cy, r, color, dark)
                        } else {
                            // Glowing bubbling-up ember orb
                            drawCircle(color.copy(alpha = color.alpha * 0.35f), r * 0.9f, Offset(cx, cy))
                            drawCircle(color, r * 0.44f, Offset(cx, cy))
                        }
                    }
                    SeasonalTheme.NEW_YEARS -> {
                        // Crisp diamond confetti shimmer
                        path.reset()
                        path.moveTo(cx, cy - r * 0.95f)
                        path.lineTo(cx + r * 0.55f, cy)
                        path.lineTo(cx, cy + r * 0.95f)
                        path.lineTo(cx - r * 0.55f, cy)
                        path.close()
                        drawPath(path, color)
                    }
                    SeasonalTheme.VALENTINES -> {
                        // Soft blush heart with subtle rose-quartz halo
                        drawCircle(color.copy(alpha = color.alpha * 0.22f), r * 1.35f, Offset(cx, cy))
                        drawMiniHeart(cx, cy, r * 1.05f, color, path)
                    }
                    SeasonalTheme.ST_PATRICKS -> {
                        drawMiniClover(cx, cy, r * 0.95f, color)
                    }
                    else -> {
                        drawOval(
                            color = color,
                            topLeft = Offset(cx - r * 0.48f, cy - r * 0.72f),
                            size = Size(r * 0.96f, r * 1.44f),
                        )
                    }
                }
            }
        }
    }
}

private fun DrawScope.drawBonfireFireworks(
    rockets: List<FireworkRocket>,
    t: Float,
    w: Float,
    h: Float,
    colors: List<Color>,
    calmScale: Float,
    path: Path,
) {
    rockets.forEach { rocket ->
        val cycle = ((t + rocket.offsetSec) % rocket.periodSec) / rocket.periodSec
        val rx = rocket.xFrac * w
        val peakY = rocket.peakYFrac * h
        val baseColor = colors[rocket.colorSlot % colors.size]
        if (cycle < 0.34f) {
            // Upward launch streak
            val p = cycle / 0.34f
            val ease = 1f - (1f - p) * (1f - p)
            val headY = h * 0.88f + (peakY - h * 0.88f) * ease
            val tailY = (headY + 42.dp.toPx() * (1f - p * 0.35f)).coerceAtMost(h)
            drawLine(
                color = baseColor.copy(alpha = (0.34f * calmScale).coerceIn(0f, 1f)),
                start = Offset(rx, tailY),
                end = Offset(rx, headY),
                strokeWidth = 2.dp.toPx(),
                cap = StrokeCap.Round,
            )
            drawCircle(
                color = baseColor.copy(alpha = (0.5f * calmScale).coerceIn(0f, 1f)),
                radius = 2.6.dp.toPx(),
                center = Offset(rx, headY),
            )
        } else {
            // Radial sparkler star burst
            val b = (cycle - 0.34f) / 0.66f
            val radius = rocket.radiusDp.dp.toPx() * (0.18f + 0.82f * (1f - (1f - b) * (1f - b)))
            val fade = (1f - b).coerceIn(0f, 1f) * 0.42f * calmScale
            val rays = 12
            val gravity = 20.dp.toPx() * b * b
            for (k in 0 until rays) {
                val angle = (k * 2.0 * PI / rays).toFloat()
                val innerR = radius * 0.32f
                val sx = rx + cos(angle) * innerR
                val sy = peakY + sin(angle) * innerR + gravity * 0.4f
                val ex = rx + cos(angle) * radius
                val ey = peakY + sin(angle) * radius + gravity
                val rayColor = if (k % 2 == 0) baseColor else colors[(rocket.colorSlot + 1) % colors.size]
                drawLine(
                    color = rayColor.copy(alpha = fade),
                    start = Offset(sx, sy),
                    end = Offset(ex, ey),
                    strokeWidth = 1.8.dp.toPx(),
                    cap = StrokeCap.Round,
                )
                drawCircle(
                    color = rayColor.copy(alpha = (fade * 1.25f).coerceIn(0f, 1f)),
                    radius = 2.dp.toPx(),
                    center = Offset(ex, ey),
                )
            }
            // Crisp centre sparkler star
            if (b < 0.4f) {
                val s = (1f - b / 0.4f) * 6.dp.toPx()
                path.reset()
                path.moveTo(rx, peakY - s)
                path.lineTo(rx + s * 0.25f, peakY - s * 0.25f)
                path.lineTo(rx + s, peakY)
                path.lineTo(rx + s * 0.25f, peakY + s * 0.25f)
                path.lineTo(rx, peakY + s)
                path.lineTo(rx - s * 0.25f, peakY + s * 0.25f)
                path.lineTo(rx - s, peakY)
                path.lineTo(rx - s * 0.25f, peakY - s * 0.25f)
                path.close()
                drawPath(path, baseColor.copy(alpha = (fade * 1.3f).coerceIn(0f, 1f)))
            }
        }
    }
}

private fun DrawScope.drawMiniPumpkin(cx: Float, cy: Float, r: Float, color: Color, dark: Boolean) {
    drawOval(
        color = color,
        topLeft = Offset(cx - r, cy - r * 0.75f),
        size = Size(r * 2f, r * 1.5f),
    )
    drawRoundRect(
        color = if (dark) Color(0xFF4D7C0F) else color,
        topLeft = Offset(cx - r * 0.16f, cy - r * 1.15f),
        size = Size(r * 0.32f, r * 0.50f),
        cornerRadius = CornerRadius(r * 0.12f, r * 0.12f),
    )
    val cutout = (if (dark) Color(0xFF1B0E07) else Color(0xFFFFF8F3)).copy(alpha = (color.alpha * 1.4f).coerceIn(0f, 0.85f))
    drawCircle(cutout, r * 0.16f, Offset(cx - r * 0.34f, cy - r * 0.12f))
    drawCircle(cutout, r * 0.16f, Offset(cx + r * 0.34f, cy - r * 0.12f))
}

private fun DrawScope.drawMiniHeart(cx: Float, cy: Float, r: Float, color: Color, path: Path) {
    path.reset()
    path.moveTo(cx, cy + r * 0.82f)
    path.cubicTo(cx - r * 1.08f, cy + r * 0.10f, cx - r * 1.02f, cy - r * 0.78f, cx - r * 0.44f, cy - r * 0.78f)
    path.cubicTo(cx - r * 0.14f, cy - r * 0.78f, cx - r * 0.04f, cy - r * 0.52f, cx, cy - r * 0.36f)
    path.cubicTo(cx + r * 0.04f, cy - r * 0.52f, cx + r * 0.14f, cy - r * 0.78f, cx + r * 0.44f, cy - r * 0.78f)
    path.cubicTo(cx + r * 1.02f, cy - r * 0.78f, cx + r * 1.08f, cy + r * 0.10f, cx, cy + r * 0.82f)
    path.close()
    drawPath(path, color)
}

private fun DrawScope.drawMiniClover(cx: Float, cy: Float, r: Float, color: Color) {
    val off = r * 0.42f
    val pr = r * 0.48f
    drawCircle(color, pr, Offset(cx - off, cy - off * 0.5f))
    drawCircle(color, pr, Offset(cx + off, cy - off * 0.5f))
    drawCircle(color, pr, Offset(cx - off, cy + off * 0.5f))
    drawCircle(color, pr, Offset(cx + off, cy + off * 0.5f))
}
