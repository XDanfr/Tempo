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
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.Shape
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
    // Stem tip at top centre
    moveTo(cx - w * 0.08f, h * 0.16f)
    lineTo(cx - w * 0.05f, h * 0.04f)
    quadraticTo(cx, h * 0.01f, cx + w * 0.09f, h * 0.05f)
    lineTo(cx + w * 0.07f, h * 0.16f)
    // Right plump shoulder and cheek
    cubicTo(
        cx + w * 0.30f, h * 0.10f,
        w * 0.99f, h * 0.28f,
        w * 0.97f, h * 0.56f,
    )
    cubicTo(
        w * 0.95f, h * 0.84f,
        cx + w * 0.32f, h * 0.99f,
        cx + w * 0.06f, h * 0.94f,
    )
    // Subtle bottom notch
    quadraticTo(cx, h * 0.97f, cx - w * 0.06f, h * 0.94f)
    // Left plump cheek and shoulder
    cubicTo(
        cx - w * 0.32f, h * 0.99f,
        w * 0.05f, h * 0.84f,
        w * 0.03f, h * 0.56f,
    )
    cubicTo(
        w * 0.01f, h * 0.28f,
        cx - w * 0.30f, h * 0.10f,
        cx - w * 0.08f, h * 0.16f,
    )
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
    cubicTo(
        w * 0.78f, h * 0.04f,
        w * 0.94f, h * 0.40f,
        w * 0.92f, h * 0.64f,
    )
    cubicTo(
        w * 0.90f, h * 0.88f,
        w * 0.72f, h * 0.97f,
        cx, h * 0.97f,
    )
    cubicTo(
        w * 0.28f, h * 0.97f,
        w * 0.10f, h * 0.88f,
        w * 0.08f, h * 0.64f,
    )
    cubicTo(
        w * 0.06f, h * 0.40f,
        w * 0.22f, h * 0.04f,
        cx, h * 0.04f,
    )
    close()
}

/**
 * Returns the expressive seasonal silhouette for [season], or `null` when default shapes apply.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun activeSeasonalShape(season: SeasonalTheme?, expressive: Boolean): Shape? = when (season?.normalized()) {
    SeasonalTheme.HALLOWEEN -> PumpkinShape
    SeasonalTheme.ST_PATRICKS -> CachedExpressiveShapes.Clover4Leaf
    SeasonalTheme.EASTER -> EggShape
    SeasonalTheme.CHRISTMAS -> null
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
            speed[i] = 0.016f + rng.nextFloat() * 0.026f
            sizeDp[i] = 3.5f + rng.nextFloat() * 5.0f
            phase[i] = rng.nextFloat() * (2f * PI.toFloat())
            swayDp[i] = 8f + rng.nextFloat() * 14f
            swayFreq[i] = 0.45f + rng.nextFloat() * 0.65f
            rot[i] = rng.nextFloat() * 360f
            rotSpeed[i] = (rng.nextFloat() - 0.5f) * 32f
            alpha[i] = 0.16f + rng.nextFloat() * 0.24f
            slot[i] = i % 3
        }
    }
}

/**
 * Subtle non-interactive ambient particles for Halloween, St. Patrick's Day, and Easter.
 * Christmas/December uses the dynamic snowfall overlay in [SeasonalSnowOverlay].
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
    val count = if (feel == ExpressiveFeel.CALM) 12 else 18
    val field = remember(normalized, count) { AmbientParticleField(count, normalized.ordinal * 7919 + 42) }
    var tick by remember { mutableLongStateOf(0L) }
    val elapsed = remember { FloatArray(1) }

    val colors = remember(normalized, dark) {
        when (normalized) {
            SeasonalTheme.HALLOWEEN -> listOf(
                Color(0xFFFF6D1A),
                Color(0xFFFF9E44),
                if (dark) Color(0xFFFFD166) else Color(0xFF9C4B12),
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
                val driftUp = normalized == SeasonalTheme.HALLOWEEN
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

    val calmScale = if (feel == ExpressiveFeel.CALM) 0.65f else 1f
    val path = remember { Path() }

    Canvas(modifier.fillMaxSize()) {
        @Suppress("UNUSED_VARIABLE")
        val ignored = tick
        val w = size.width
        val h = size.height
        val t = elapsed[0]
        if (w <= 0f || h <= 0f) return@Canvas

        for (i in 0 until field.x.size) {
            val sway = sin(t * field.swayFreq[i] + field.phase[i]) * field.swayDp[i].dp.toPx()
            val cx = field.x[i] * w + sway
            val cy = field.y[i] * h
            val r = field.sizeDp[i].dp.toPx()
            val color = colors[field.slot[i]].copy(alpha = (field.alpha[i] * calmScale).coerceIn(0f, 1f))
            rotate(field.rot[i], pivot = Offset(cx, cy)) {
                when (normalized) {
                    SeasonalTheme.HALLOWEEN -> {
                        if (field.slot[i] == 0) {
                            drawMiniPumpkin(cx, cy, r, color, path)
                        } else {
                            drawCircle(color, r * 0.42f, Offset(cx, cy))
                        }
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

private fun DrawScope.drawMiniPumpkin(cx: Float, cy: Float, r: Float, color: Color, path: Path) {
    drawOval(
        color = color,
        topLeft = Offset(cx - r, cy - r * 0.75f),
        size = Size(r * 2f, r * 1.5f),
    )
    drawRoundRect(
        color = color,
        topLeft = Offset(cx - r * 0.16f, cy - r * 1.15f),
        size = Size(r * 0.32f, r * 0.50f),
        cornerRadius = CornerRadius(r * 0.12f, r * 0.12f),
    )
}

private fun DrawScope.drawMiniClover(cx: Float, cy: Float, r: Float, color: Color) {
    val off = r * 0.42f
    val pr = r * 0.48f
    drawCircle(color, pr, Offset(cx - off, cy - off * 0.5f))
    drawCircle(color, pr, Offset(cx + off, cy - off * 0.5f))
    drawCircle(color, pr, Offset(cx - off, cy + off * 0.5f))
    drawCircle(color, pr, Offset(cx + off, cy + off * 0.5f))
}
