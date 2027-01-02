package cc.xdan.tempo.ui

import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.plus.LauncherIconPalette
import kotlinx.coroutines.delay
import kotlin.math.cos
import kotlin.math.exp
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.math.sqrt

private data class TempoRect(val x: Float, val y: Float, val w: Float, val h: Float, val r: Float)

private fun clamp01(v: Float): Float = v.coerceIn(0f, 1f)
private fun lerpF(a: Float, b: Float, t: Float): Float = a + (b - a) * t
private fun smoothstep(v: Float): Float {
    val t = clamp01(v)
    return t * t * (3f - 2f * t)
}

private fun makeSpring(omega: Float, zeta: Float): (Float) -> Float {
    val wd = omega * sqrt(1f - zeta * zeta)
    val ratio = zeta / sqrt(1f - zeta * zeta)
    return { value ->
        val t = clamp01(value)
        if (t == 0f || t == 1f) t
        else 1f - exp(-zeta * omega * t) * (cos(wd * t) + ratio * sin(wd * t))
    }
}

private val fastSpring = makeSpring(15f, 0.48f)
private val slowSpring = makeSpring(11f, 0.56f)

private fun between(t: Float, a: Float, b: Float, easing: (Float) -> Float = ::smoothstep): Float =
    easing((t - a) / (b - a))

private fun morphRect(a: TempoRect, b: TempoRect, t: Float): TempoRect = TempoRect(
    x = lerpF(a.x, b.x, t),
    y = lerpF(a.y, b.y, t),
    w = lerpF(a.w, b.w, t),
    h = lerpF(a.h, b.h, t),
    r = lerpF(a.r, b.r, t),
)

private val seedKeyframes = listOf(
    0.00f to TempoRect(39f, 39f, 30f, 30f, 11f),
    0.17f to TempoRect(33f, 43f, 42f, 22f, 11f),
    0.31f to TempoRect(45f, 30f, 18f, 48f, 9f),
    0.41f to TempoRect(47f, 30f, 14f, 48f, 5f),
)

private val finalLeft = TempoRect(30f, 30f, 14f, 48f, 5f)
private val finalMiddle = TempoRect(47f, 30f, 14f, 21f, 5f)
private val finalRight = TempoRect(64f, 30f, 14f, 34f, 5f)

private fun Path.addQuadraticRoundedRect(shape: TempoRect, unit: Float): Boolean {
    if (shape.w <= 0f || shape.h <= 0f) return false
    val x = shape.x * unit
    val y = shape.y * unit
    val w = shape.w * unit
    val h = shape.h * unit
    val r = max(0f, min(shape.r * unit, min(w / 2f, h / 2f)))
    reset()
    moveTo(x + r, y)
    lineTo(x + w - r, y)
    quadraticTo(x + w, y, x + w, y + r)
    lineTo(x + w, y + h - r)
    quadraticTo(x + w, y + h, x + w - r, y + h)
    lineTo(x + r, y + h)
    quadraticTo(x, y + h, x, y + h - r)
    lineTo(x, y + r)
    quadraticTo(x, y, x + r, y)
    close()
    return true
}

/**
 * Cold-start launch overlay implementing xdan.me's `/tempo` brand morph backwards:
 * starts at the settled Tempo icon (`180dp`), closes the timetable cuts, merges the
 * three rhythm bars back into the seed pill, shrinks the `#142718` squircle backing into
 * the circular M3E `LoadingIndicator` container, and expands away to reveal the app.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun TempoLaunchOverlay(
    enabled: Boolean = true,
    isPlus: Boolean = false,
    iconPalette: LauncherIconPalette? = null,
) {
    if (!enabled) return
    var finished by rememberSaveable { mutableStateOf(false) }
    if (finished) return

    // time: 1f (settled Tempo logo) -> 0f (30x30 seed inside 64x64 circle), exact reverse of tempo-brand-motion.js.
    val brandTime = remember { Animatable(1f) }
    val exit = remember { Animatable(0f) }

    LaunchedEffect(Unit) {
        delay(80L)
        brandTime.animateTo(0f, tween(durationMillis = 640, easing = LinearEasing))
        delay(140L)
        exit.animateTo(1f, tween(durationMillis = 280, easing = FastOutSlowInEasing))
        finished = true
    }

    val t = clamp01(brandTime.value)
    val e = exit.value
    val path = remember { Path() }
    val goldProgress = clamp01((1f - t) / 0.85f)
    val startBacking = iconPalette?.let { Color(it.backingArgb) } ?: Color(0xFF142718)
    val startPrimaryBar = iconPalette?.let { Color(it.primaryBarArgb) } ?: Color(0xFFB7F397)
    val startSecondaryBar = iconPalette?.let { Color(it.secondaryBarArgb) } ?: Color(0xFF79B89D)
    val backingColor = if (isPlus) lerp(startBacking, Color(0xFF241B07), goldProgress) else startBacking
    val limeBar = if (isPlus) lerp(startPrimaryBar, Color(0xFFF8D570), goldProgress) else startPrimaryBar
    val tealCut = if (isPlus) lerp(startSecondaryBar, Color(0xFF8CF2B5), goldProgress) else startSecondaryBar

    Box(
        modifier = Modifier
            .fillMaxSize()
            .graphicsLayer { alpha = 1f - e }
            .background(MaterialTheme.colorScheme.background),
        contentAlignment = Alignment.Center,
    ) {
        // 180dp canvas matches Android's large splash icon footprint cleanly.
        Box(
            modifier = Modifier
                .size(180.dp)
                .graphicsLayer {
                    val s = 1f + e * 0.28f
                    scaleX = s
                    scaleY = s
                },
            contentAlignment = Alignment.Center,
        ) {
            Canvas(modifier = Modifier.fillMaxSize()) {
                val unit = size.minDimension / 108f

                var seed = seedKeyframes.last().second
                if (t <= 0.41f) {
                    for (i in 0 until seedKeyframes.lastIndex) {
                        val (a, from) = seedKeyframes[i]
                        val (b, to) = seedKeyframes[i + 1]
                        if (t <= b) {
                            seed = morphRect(from, to, between(t, a, b))
                            break
                        }
                    }
                }

                val splitLeft = between(t, 0.38f, 0.78f, slowSpring)
                val splitRight = between(t, 0.42f, 0.82f, slowSpring)
                val left = morphRect(seed, finalLeft, splitLeft)
                val middle = morphRect(seed, TempoRect(47f, 30f, 14f, 48f, 5f), between(t, 0.38f, 0.76f, slowSpring))
                val right = morphRect(seed, TempoRect(64f, 30f, 14f, 48f, 5f), splitRight)

                val cutMiddle = between(t, 0.56f, 0.94f, fastSpring)
                val cutRight = between(t, 0.60f, 0.98f, fastSpring)
                val middleCut = middle.copy(h = max(0f, lerpF(middle.h, finalMiddle.h, cutMiddle)))
                val rightCut = right.copy(h = max(0f, lerpF(right.h, finalRight.h, cutRight)))
                val middleH = max(0f, 23f * cutMiddle)
                val rightH = max(0f, 10f * cutRight)
                val middleLower = TempoRect(47f, 78f - middleH, 14f, middleH, min(5f, middleH / 2f))
                val rightLower = TempoRect(64f, 78f - rightH, 14f, rightH, min(5f, rightH / 2f))

                val growth = between(t, 0.22f, 0.78f, slowSpring)
                val backing = TempoRect(
                    x = lerpF(22f, 0f, growth),
                    y = lerpF(22f, 0f, growth),
                    w = max(0f, lerpF(64f, 108f, growth)),
                    h = max(0f, lerpF(64f, 108f, growth)),
                    r = max(0f, lerpF(32f, 24f, growth)),
                )

                if (path.addQuadraticRoundedRect(backing, unit)) {
                    drawPath(path, backingColor)
                }

                // Fade out the 30x30 seed right as the contained LoadingIndicator takes over.
                val seedAlpha = if (t < 0.08f) (t / 0.08f).coerceIn(0f, 1f) else 1f
                if (seedAlpha > 0.01f) {
                    if (cutMiddle > 0f && path.addQuadraticRoundedRect(middleLower, unit)) {
                        drawPath(path, tealCut.copy(alpha = seedAlpha))
                    }
                    if (cutRight > 0f && path.addQuadraticRoundedRect(rightLower, unit)) {
                        drawPath(path, tealCut.copy(alpha = seedAlpha))
                    }
                    if (path.addQuadraticRoundedRect(left, unit)) {
                        drawPath(path, limeBar.copy(alpha = seedAlpha))
                    }
                    if (t >= 0.38f && path.addQuadraticRoundedRect(middleCut, unit)) {
                        drawPath(path, limeBar.copy(alpha = seedAlpha))
                    }
                    if (t >= 0.38f && path.addQuadraticRoundedRect(rightCut, unit)) {
                        drawPath(path, limeBar.copy(alpha = seedAlpha))
                    }
                }
            }

            // Contained M3E LoadingIndicator (64/108 of 180dp = 107dp container, 60dp indicator).
            if (t < 0.14f) {
                val reveal = (1f - t / 0.14f).coerceIn(0f, 1f)
                Box(
                    modifier = Modifier
                        .size(107.dp)
                        .clip(CircleShape)
                        .graphicsLayer { alpha = reveal },
                    contentAlignment = Alignment.Center,
                ) {
                    LoadingIndicator(
                        color = limeBar,
                        modifier = Modifier.size(60.dp),
                    )
                    if (isPlus) {
                        Icon(
                            imageVector = Icons.Rounded.Add,
                            contentDescription = null,
                            tint = backingColor,
                            modifier = Modifier.size(28.dp),
                        )
                    }
                }
            }
        }
    }
}
