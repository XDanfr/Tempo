package cc.xdan.tempo.remote

import android.graphics.Color
import android.graphics.Path
import androidx.compose.remote.core.RemoteContext
import androidx.compose.remote.core.operations.ConditionalOperations
import androidx.compose.remote.core.operations.PathExpression
import androidx.compose.remote.core.operations.paint.PaintBundle
import androidx.compose.remote.core.operations.utilities.AnimatedFloatExpression
import androidx.compose.remote.creation.CreationDisplayInfo
import androidx.compose.remote.creation.RemoteComposeWriter
import androidx.compose.remote.creation.profile.RcPlatformProfiles
import cc.xdan.tempo.widgets.WidgetShapeRules
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

internal enum class DemoPhase(val label: String) {
    ONGOING("Ongoing"),
    UPCOMING("Upcoming"),
    FREE_PERIOD("Free Period"),
    DONE_TODAY("Done Today"),
}

internal data class RemoteDocumentSpec(
    val phase: DemoPhase = DemoPhase.ONGOING,
    val widthDp: Int = 360,
    val heightDp: Int = 184,
    val density: Float = 1f,
    val densityDpi: Int = 160,
    val progress: Float = 0.42f,
    val triggerConfetti: Boolean = false,
)

/**
 * Isolated Remote Compose alpha25 document generator demonstrating:
 * - Host-evaluated adaptive bounds ([RemoteContext.FLOAT_WINDOW_WIDTH], [RemoteContext.FLOAT_WINDOW_HEIGHT])
 * - Animated M3E wavy circular & linear progress ([RemoteComposeWriter.addPathExpression] + [RemoteContext.FLOAT_CONTINUOUS_SEC])
 * - Expressive 9-sided Cookie shape morphing ([RemoteComposeWriter.drawTweenPath]) + solid/outlined state grammar
 * - Host-ticking countdown text ([RemoteComposeWriter.createTextFromFloat] + [RemoteContext.FLOAT_ANIMATION_TIME])
 * - Finite 3.4s Done-for-Today confetti bounded by [ConditionalOperations.TYPE_LT]
 */
internal object TempoRemoteDocument {

    private val confettiColors = intArrayOf(
        0xFFB7F397.toInt(),
        0xFFA2DFFF.toInt(),
        0xFFFFD59B.toInt(),
        0xFFFFB6C6.toInt(),
        0xFFD3BCFF.toInt(),
        0xFFACE0D3.toInt(),
    )

    fun encode(spec: RemoteDocumentSpec): ByteArray {
        val density = spec.density.coerceAtLeast(0.5f)
        val widthPx = (spec.widthDp * density).toInt().coerceAtLeast(1)
        val heightPx = (spec.heightDp * density).toInt().coerceAtLeast(1)
        val writer = RemoteComposeWriter(
            CreationDisplayInfo(widthPx, heightPx, spec.densityDpi),
            "Tempo Remote PoC · ${spec.phase.label}",
            RcPlatformProfiles.ANDROIDX,
        )

        val w = RemoteContext.FLOAT_WINDOW_WIDTH
        val h = RemoteContext.FLOAT_WINDOW_HEIGHT
        val wDp = writer.floatExpression(w, density, AnimatedFloatExpression.DIV)
        val hDp = writer.floatExpression(h, density, AnimatedFloatExpression.DIV)
        val tAnim = RemoteContext.FLOAT_ANIMATION_TIME
        val tSec = RemoteContext.FLOAT_CONTINUOUS_SEC
        val var1 = AnimatedFloatExpression.VAR1

        val surfaceBg = 0xFF0A100A.toInt()
        val heroBg = 0xFF172215.toInt()
        val darkTonal = 0xFF121B11.toInt()
        val skyAccent = 0xFFA2DFFF.toInt()
        val forestAccent = 0xFFB7F397.toInt()
        val tealAccent = 0xFF7DD3DB.toInt()
        val inkLight = 0xFFFAFDF8.toInt()
        val inkSubtle = 0xFFD2DDD0.toInt()
        val inkDark = 0xFF0E160E.toInt()
        val trackColor = 0x44FAFDF8

        // Smooth enter scale transition (0.94 -> 1.0 over 0.45s). RPN CLAMP order: (val, max, min, CLAMP).
        val enterScale = writer.floatExpression(
            0.94f,
            0.06f,
            tAnim,
            0.45f,
            AnimatedFloatExpression.DIV,
            1f,
            0f,
            AnimatedFloatExpression.CLAMP,
            AnimatedFloatExpression.MUL,
            AnimatedFloatExpression.ADD,
        )
        val cxPx = writer.floatExpression(w, 0.5f, AnimatedFloatExpression.MUL)
        val cyPx = writer.floatExpression(h, 0.5f, AnimatedFloatExpression.MUL)

        // Outer rounded widget shell in host pixel space.
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(surfaceBg).commit()
        val outerRadiusPx = WidgetShapeRules.OUTER * density
        writer.drawRoundRect(0f, 0f, w, h, outerRadiusPx, outerRadiusPx)

        writer.save()
        writer.clipRect(0f, 0f, w, h)
        writer.scale(enterScale, enterScale, cxPx, cyPx)
        writer.scale(density, density)

        when (spec.phase) {
            DemoPhase.DONE_TODAY -> drawDoneToday(writer, wDp, hDp, tSec, tAnim, spec.triggerConfetti, heroBg, forestAccent, inkLight, inkSubtle)
            DemoPhase.ONGOING, DemoPhase.UPCOMING, DemoPhase.FREE_PERIOD -> {
                val isWide = spec.widthDp >= 256 && spec.heightDp >= 136
                val isSquare = spec.widthDp < 256 && spec.heightDp >= 136
                if (isWide) {
                    drawWideLayout(writer, spec, tSec, tAnim, heroBg, darkTonal, skyAccent, forestAccent, tealAccent, inkLight, inkSubtle, inkDark, trackColor)
                } else if (isSquare) {
                    drawSquareLayout(writer, spec, tSec, tAnim, darkTonal, skyAccent, forestAccent, tealAccent, inkLight, inkDark)
                } else {
                    drawCompactLayout(writer, spec, tSec, tAnim, var1, heroBg, darkTonal, skyAccent, forestAccent, tealAccent, inkLight, inkDark, trackColor)
                }
            }
        }

        writer.restore()
        writer.addClickArea(1, "Tempo Remote PoC", 0f, 0f, widthPx.toFloat(), heightPx.toFloat(), "cycle-state")
        return writer.encodeToByteArray()
    }

    private fun drawWideLayout(
        writer: RemoteComposeWriter,
        spec: RemoteDocumentSpec,
        tSec: Float,
        tAnim: Float,
        heroBg: Int,
        darkTonal: Int,
        skyAccent: Int,
        forestAccent: Int,
        tealAccent: Int,
        inkLight: Int,
        inkSubtle: Int,
        inkDark: Int,
        trackColor: Int,
    ) {
        val pad = 8f
        val gap = WidgetShapeRules.GAP
        val var1 = AnimatedFloatExpression.VAR1

        // Left Bento Hero tile with subtle slowly-rotating sculpted corner watermark.
        val heroRight = (spec.widthDp - pad * 2f - gap) * 0.58f + pad
        val heroBottom = spec.heightDp - pad - 38f
        val heroPath = Path().apply {
            addRoundRect(
                pad,
                pad,
                heroRight,
                heroBottom,
                WidgetShapeRules.nestedMember(0, 2).radii(),
                Path.Direction.CW,
            )
        }
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(heroBg).commit()
        writer.drawPath(heroPath)

        writer.save()
        writer.clipRect(pad, pad, heroRight, heroBottom)
        val wmSize = 86f
        val wmAngle = writer.floatExpression(tSec, 4f, AnimatedFloatExpression.MUL)
        val wmPath = buildCookie9SidedPath(-wmSize * 0.5f, -wmSize * 0.5f, wmSize, isCircle = false)
        writer.translate(heroRight - 14f, pad + 18f)
        writer.rotate(wmAngle)
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(0x18B7F397).commit()
        writer.drawPath(wmPath)
        writer.restore()

        // Animated wavy circular progress ring in top-left of hero.
        val ringCx = pad + 32f
        val ringCy = pad + 38f
        val ringR = 17f
        val activeColor = when (spec.phase) {
            DemoPhase.ONGOING -> skyAccent
            DemoPhase.FREE_PERIOD -> tealAccent
            else -> forestAccent
        }
        if (spec.phase == DemoPhase.ONGOING || spec.phase == DemoPhase.FREE_PERIOD) {
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(3f).setColor(trackColor).commit()
            writer.drawCircle(ringCx, ringCy, ringR)

            val sweepMax = spec.progress.coerceIn(0.15f, 0.92f)
            val wavyRingId = writer.addPathExpression(
                floatArrayOf(
                    ringCx,
                    ringR,
                    1.8f,
                    var1,
                    22f,
                    AnimatedFloatExpression.MUL,
                    tSec,
                    3.2f,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.SIN,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    -1.5707964f,
                    var1,
                    sweepMax * 6.2831855f,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.COS,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                ),
                floatArrayOf(
                    ringCy,
                    ringR,
                    1.8f,
                    var1,
                    22f,
                    AnimatedFloatExpression.MUL,
                    tSec,
                    3.2f,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.SIN,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    -1.5707964f,
                    var1,
                    sweepMax * 6.2831855f,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.SIN,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                ),
                0f,
                1f,
                40f,
                PathExpression.MONOTONIC,
            )
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(3.2f).setStrokeCap(1).setColor(activeColor).commit()
            writer.drawPath(wavyRingId)
        } else {
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.5f).setColor(forestAccent).commit()
            writer.drawCircle(ringCx, ringCy, ringR)
        }

        val status = when (spec.phase) {
            DemoPhase.ONGOING -> "Now"
            DemoPhase.UPCOMING -> "Up next"
            DemoPhase.FREE_PERIOD -> "Free period"
            DemoPhase.DONE_TODAY -> "Day complete"
        }
        val title = when (spec.phase) {
            DemoPhase.ONGOING -> "Computer Science"
            DemoPhase.UPCOMING -> "Physics"
            DemoPhase.FREE_PERIOD -> "Free right now"
            DemoPhase.DONE_TODAY -> "Done for today"
        }
        val meta = when (spec.phase) {
            DemoPhase.ONGOING -> "09:00–10:00 · B18"
            DemoPhase.UPCOMING -> "10:15–11:15 · S11"
            DemoPhase.FREE_PERIOD -> "11:15–12:00 · Free"
            DemoPhase.DONE_TODAY -> "Tomorrow · 09:00"
        }

        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(inkSubtle).setTextSize(11f).commit()
        writer.drawTextRun(status, 0, status.length, 0, status.length, pad + 56f, pad + 32f, false)

        writer.rcPaint.setColor(inkLight).setTextSize(13.5f).commit()
        writer.drawTextRun(title, 0, title.length, 0, title.length, pad + 56f, pad + 50f, false)

        writer.rcPaint.setColor(inkSubtle).setTextSize(11.5f).commit()
        writer.drawTextRun(meta, 0, meta.length, 0, meta.length, pad + 16f, pad + 92f, false)

        // Right Countdown tile: Solid when ONGOING, Outlined darker tonal when UPCOMING/FREE_PERIOD.
        val rightRadii = WidgetShapeRules.nestedMember(1, 2).radii()
        val rightLeft = (spec.widthDp - pad * 2f - gap) * 0.58f + pad + gap
        val rightW = spec.widthDp - pad - rightLeft
        val rightPath = Path().apply {
            addRoundRect(rightLeft, pad, spec.widthDp - pad, spec.heightDp - pad - 38f, rightRadii, Path.Direction.CW)
        }
        val rightFill = if (spec.phase == DemoPhase.ONGOING) skyAccent else darkTonal
        val rightInk = if (spec.phase == DemoPhase.ONGOING) inkDark else inkLight
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(rightFill).commit()
        writer.drawPath(rightPath)
        if (spec.phase != DemoPhase.ONGOING) {
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.4f).setColor(activeColor).commit()
            writer.drawPath(rightPath)
        }

        val timerCx = rightLeft + rightW * 0.5f
        val timerCy = pad + (spec.heightDp - pad * 2f - 38f) * 0.44f
        drawLiveCountdown(writer, spec.phase, tAnim, timerCx, timerCy, 32f, rightInk)
        val unit = when (spec.phase) {
            DemoPhase.ONGOING -> "Time left"
            DemoPhase.FREE_PERIOD -> "Free left"
            else -> "Starts in"
        }
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(rightInk).setTextSize(12f).commit()
        writer.drawTextAnchored(unit, timerCx, timerCy + 26f, 0f, 0f, 0)

        // Bottom next-event strip.
        val footerY = spec.heightDp - pad - 12f
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(forestAccent).commit()
        writer.drawRoundRect(pad + 8f, footerY - 13f, pad + 12f, footerY + 3f, 2f, 2f)
        val nextText = if (spec.phase == DemoPhase.ONGOING) "10:00  Lunch" else "11:15  Art & Design"
        writer.rcPaint.setColor(inkLight).setTextSize(13f).commit()
        writer.drawTextRun(nextText, 0, nextText.length, 0, nextText.length, pad + 22f, footerY, false)
    }

    private fun drawSquareLayout(
        writer: RemoteComposeWriter,
        spec: RemoteDocumentSpec,
        tSec: Float,
        tAnim: Float,
        darkTonal: Int,
        skyAccent: Int,
        forestAccent: Int,
        tealAccent: Int,
        inkLight: Int,
        inkDark: Int,
    ) {
        val status = when (spec.phase) {
            DemoPhase.ONGOING -> "Now"
            DemoPhase.UPCOMING -> "Up next"
            DemoPhase.FREE_PERIOD -> "Free period"
            DemoPhase.DONE_TODAY -> "Day complete"
        }
        val title = when (spec.phase) {
            DemoPhase.ONGOING -> "Computer Science"
            DemoPhase.UPCOMING -> "Physics"
            DemoPhase.FREE_PERIOD -> "Free right now"
            DemoPhase.DONE_TODAY -> "Done for today"
        }
        val cx = spec.widthDp * 0.5f
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(forestAccent).setTextSize(11f).commit()
        writer.drawTextAnchored(status, cx, 26f, 0f, 0f, 0)

        writer.rcPaint.setColor(inkLight).setTextSize(17f).commit()
        writer.drawTextAnchored(title, cx, 48f, 0f, 0f, 0)

        // Expressive Cookie9Sided morphing into subtle Circle breath using matching 9-quad path topology.
        val cookieSize = (minOf(spec.widthDp, spec.heightDp) - 86f).coerceIn(78f, 128f)
        val cookieLeft = cx - cookieSize * 0.5f
        val cookieTop = 62f
        val cookiePath = buildCookie9SidedPath(cookieLeft, cookieTop, cookieSize, isCircle = false)
        val circlePath = buildCookie9SidedPath(cookieLeft, cookieTop, cookieSize, isCircle = true)
        val cookieId = writer.addPathData(cookiePath)
        val circleId = writer.addPathData(circlePath)

        val morphTween = writer.floatExpression(
            0.06f,
            0.06f,
            tSec,
            2.4f,
            AnimatedFloatExpression.MUL,
            AnimatedFloatExpression.SIN,
            AnimatedFloatExpression.MUL,
            AnimatedFloatExpression.ADD,
        )

        val isSolid = spec.phase == DemoPhase.ONGOING
        val fillColor = if (isSolid) skyAccent else darkTonal
        val strokeColor = if (spec.phase == DemoPhase.FREE_PERIOD) tealAccent else forestAccent
        val innerInk = if (isSolid) inkDark else inkLight

        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(fillColor).commit()
        writer.drawTweenPath(cookieId, circleId, morphTween, 0f, 1f)
        if (!isSolid) {
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.6f).setColor(strokeColor).commit()
            writer.drawTweenPath(cookieId, circleId, morphTween, 0f, 1f)
        }

        val timerCy = cookieTop + cookieSize * 0.45f
        drawLiveCountdown(writer, spec.phase, tAnim, cx, timerCy, 28f, innerInk)
        val unit = when (spec.phase) {
            DemoPhase.ONGOING -> "Time left"
            DemoPhase.FREE_PERIOD -> "Free left"
            else -> "Starts in"
        }
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(innerInk).setTextSize(11f).commit()
        writer.drawTextAnchored(unit, cx, timerCy + 22f, 0f, 0f, 0)
    }

    private fun drawCompactLayout(
        writer: RemoteComposeWriter,
        spec: RemoteDocumentSpec,
        tSec: Float,
        tAnim: Float,
        var1: Float,
        heroBg: Int,
        darkTonal: Int,
        skyAccent: Int,
        forestAccent: Int,
        tealAccent: Int,
        inkLight: Int,
        inkDark: Int,
        trackColor: Int,
    ) {
        val gap = WidgetShapeRules.GAP
        val splitX = (spec.widthDp - gap) * 0.58f
        val leftPath = Path().apply {
            addRoundRect(0f, 0f, splitX, spec.heightDp.toFloat(), WidgetShapeRules.member(0, 2).radii(), Path.Direction.CW)
        }
        val rightPath = Path().apply {
            addRoundRect(splitX + gap, 0f, spec.widthDp.toFloat(), spec.heightDp.toFloat(), WidgetShapeRules.member(1, 2).radii(), Path.Direction.CW)
        }
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(heroBg).commit()
        writer.drawPath(leftPath)

        val title = when (spec.phase) {
            DemoPhase.ONGOING -> "Computer Science"
            DemoPhase.UPCOMING -> "Physics"
            DemoPhase.FREE_PERIOD -> "Free right now"
            DemoPhase.DONE_TODAY -> "Done for today"
        }
        writer.rcPaint.setColor(inkLight).setTextSize(16f).commit()
        writer.drawTextRun(title, 0, title.length, 0, title.length, 14f, 36f, false)

        val activeColor = when (spec.phase) {
            DemoPhase.ONGOING -> skyAccent
            DemoPhase.FREE_PERIOD -> tealAccent
            else -> forestAccent
        }
        if (spec.phase == DemoPhase.ONGOING || spec.phase == DemoPhase.FREE_PERIOD) {
            val barLeft = 14f
            val barW = (splitX - 28f).coerceAtLeast(40f)
            val barY = spec.heightDp - 18f
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.6f).setStrokeCap(1).setColor(trackColor).commit()
            writer.drawLine(barLeft, barY, barLeft + barW, barY)

            val fillW = barW * spec.progress.coerceIn(0.15f, 0.9f)
            val waveBarId = writer.addPathExpression(
                floatArrayOf(barLeft, var1, fillW, AnimatedFloatExpression.MUL, AnimatedFloatExpression.ADD),
                floatArrayOf(
                    barY,
                    2f,
                    var1,
                    16f,
                    AnimatedFloatExpression.MUL,
                    tSec,
                    4f,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.SUB,
                    AnimatedFloatExpression.SIN,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                ),
                0f,
                1f,
                28f,
                PathExpression.MONOTONIC,
            )
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.8f).setStrokeCap(1).setColor(activeColor).commit()
            writer.drawPath(waveBarId)
        }

        val isSolid = spec.phase == DemoPhase.ONGOING
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(if (isSolid) skyAccent else darkTonal).commit()
        writer.drawPath(rightPath)
        if (!isSolid) {
            writer.rcPaint.setStyle(PaintBundle.STYLE_STROKE).setStrokeWidth(2.2f).setColor(activeColor).commit()
            writer.drawPath(rightPath)
        }
        val rightCx = splitX + gap + (spec.widthDp - splitX - gap) * 0.5f
        val rightInk = if (isSolid) inkDark else inkLight
        drawLiveCountdown(writer, spec.phase, tAnim, rightCx, spec.heightDp * 0.45f, 24f, rightInk)
        val unit = if (spec.phase == DemoPhase.ONGOING) "Time left" else if (spec.phase == DemoPhase.FREE_PERIOD) "Free left" else "Starts in"
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(rightInk).setTextSize(11f).commit()
        writer.drawTextAnchored(unit, rightCx, spec.heightDp * 0.45f + 20f, 0f, 0f, 0)
    }

    private fun drawDoneToday(
        writer: RemoteComposeWriter,
        w: Float,
        h: Float,
        tSec: Float,
        tAnim: Float,
        triggerConfetti: Boolean,
        heroBg: Int,
        forestAccent: Int,
        inkLight: Int,
        inkSubtle: Int,
    ) {
        val cx = writer.floatExpression(w, 0.5f, AnimatedFloatExpression.MUL)
        val cy = writer.floatExpression(h, 0.5f, AnimatedFloatExpression.MUL)

        // Hero celebratory card inside widget shell.
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(heroBg).commit()
        writer.drawRoundRect(8f, 8f, writer.floatExpression(w, 8f, AnimatedFloatExpression.SUB), writer.floatExpression(h, 8f, AnimatedFloatExpression.SUB), 20f, 20f)

        // Foreground celebratory copy & badge stay readable; confetti renders in front across widget bounds.
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(forestAccent).setTextSize(12f).commit()
        writer.drawTextAnchored("Day complete", cx, writer.floatExpression(cy, 22f, AnimatedFloatExpression.SUB), 0f, 0f, 0)

        writer.rcPaint.setColor(inkLight).setTextSize(22f).commit()
        writer.drawTextAnchored("Done for today", cx, cy, 0f, 0f, 0)

        writer.rcPaint.setColor(inkSubtle).setTextSize(12f).commit()
        writer.drawTextAnchored(
            if (triggerConfetti) "Celebration active · Next: Physics Mon" else "Next: Physics · Mon 09:00",
            cx,
            writer.floatExpression(cy, 24f, AnimatedFloatExpression.ADD),
            0f,
            0f,
            0,
        )

        // Finite 3.4s celebration particles:
        // - Bind ID_CONTINUOUS_SEC (* 0) into tDrive so RemoteComposeState schedules smooth frames from Frame 0.
        // - Precompute FloatExpressions outside ConditionalOperations so CoreDocument always updates & applies them.
        if (triggerConfetti) {
            val tDrive = writer.floatExpression(
                tAnim,
                tSec,
                0f,
                AnimatedFloatExpression.MUL,
                AnimatedFloatExpression.ADD,
            )
            val particleCount = 28
            data class Particle(val px: Float, val py: Float, val angle: Float, val size: Float, val color: Int, val round: Boolean)
            val particles = ArrayList<Particle>(particleCount)
            for (i in 0 until particleCount) {
                val seed = (i * 0.6180339f) % 1f
                val xFrac = 0.05f + ((i * 0.37f + 0.11f) % 0.90f)
                val delay = (i % 7) * 0.14f
                val speed = 0.44f + (i % 5) * 0.12f
                val size = when {
                    i % 7 == 0 -> 14f
                    i % 3 == 0 -> 10.5f
                    else -> 7f
                }
                val spinRate = ((i % 2) * 2 - 1) * (180f + (i % 4) * 90f)
                val color = confettiColors[i % confettiColors.size]

                // local = clamp((tDrive - delay) * speed, max=1, min=0) -> RPN: (val, max, min, CLAMP)
                val localT = writer.floatExpression(
                    tDrive,
                    delay,
                    AnimatedFloatExpression.SUB,
                    speed,
                    AnimatedFloatExpression.MUL,
                    1f,
                    0f,
                    AnimatedFloatExpression.CLAMP,
                )
                // y = -size + (h + size * 2) * (local * (0.35 + 0.65 * local))
                val easeY = writer.floatExpression(
                    localT,
                    0.35f,
                    0.65f,
                    localT,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.MUL,
                )
                val py = writer.floatExpression(
                    -size,
                    h,
                    size * 2f,
                    AnimatedFloatExpression.ADD,
                    easeY,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                )
                val px = writer.floatExpression(
                    w,
                    xFrac,
                    AnimatedFloatExpression.MUL,
                    8f,
                    localT,
                    6.28f,
                    AnimatedFloatExpression.MUL,
                    seed * 6.28f,
                    AnimatedFloatExpression.ADD,
                    AnimatedFloatExpression.SIN,
                    AnimatedFloatExpression.MUL,
                    AnimatedFloatExpression.ADD,
                )
                val angle = writer.floatExpression(localT, spinRate, AnimatedFloatExpression.MUL)
                particles.add(Particle(px, py, angle, size, color, round = (i % 3 == 0)))
            }

            writer.conditionalOperations(ConditionalOperations.TYPE_LT, tDrive, 3.4f)
            for (p in particles) {
                writer.save()
                writer.translate(p.px, p.py)
                writer.rotate(p.angle)
                writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(p.color).commit()
                if (p.round) {
                    writer.drawCircle(0f, 0f, p.size * 0.5f)
                } else {
                    writer.drawRoundRect(-p.size * 0.5f, -p.size * 0.35f, p.size * 0.5f, p.size * 0.35f, 2.5f, 2.5f)
                }
                writer.restore()
            }
            writer.endConditionalOperations()
        }
    }

    private fun drawLiveCountdown(
        writer: RemoteComposeWriter,
        phase: DemoPhase,
        tAnim: Float,
        cx: Float,
        cy: Float,
        textSize: Float,
        ink: Int,
    ) {
        val baseSeconds = when (phase) {
            DemoPhase.ONGOING -> 2340f // 39m counting down in real time on the host
            DemoPhase.UPCOMING -> 1380f // 23m
            DemoPhase.FREE_PERIOD -> 1500f // 25m
            DemoPhase.DONE_TODAY -> 0f
        }
        val remMins = writer.floatExpression(
            baseSeconds,
            tAnim,
            AnimatedFloatExpression.SUB,
            baseSeconds,
            0f,
            AnimatedFloatExpression.CLAMP,
            59f,
            AnimatedFloatExpression.ADD,
            60f,
            AnimatedFloatExpression.DIV,
            AnimatedFloatExpression.FLOOR,
        )
        val numTextId = writer.createTextFromFloat(remMins, 2, 0, 0)
        val suffixId = writer.addText("m")
        val mergedId = writer.textMerge(numTextId, suffixId)
        writer.rcPaint.setStyle(PaintBundle.STYLE_FILL).setColor(ink).setTextSize(textSize).commit()
        writer.drawTextAnchored(mergedId, cx, cy, 0f, 0f, 0)
    }

    /**
     * Generates a 9-lobed scalloped Cookie path matching M3 Expressive Cookie9Sided,
     * or a 9-quad circle approximation sharing identical path verbs for drawTweenPath.
     */
    private fun buildCookie9SidedPath(
        left: Float,
        top: Float,
        size: Float,
        isCircle: Boolean,
    ): Path {
        val cx = left + size * 0.5f
        val cy = top + size * 0.5f
        val lobes = 9
        val step = (2.0 * PI) / lobes
        val innerR = if (isCircle) size * 0.46f else size * 0.415f
        val outerR = if (isCircle) (size * 0.46f / cos(step * 0.5)).toFloat() else size * 0.50f
        val path = Path()
        for (i in 0 until lobes) {
            val a0 = i * step - PI / 2.0
            val aMid = a0 + step * 0.5
            val a1 = a0 + step
            val x0 = cx + (innerR * cos(a0)).toFloat()
            val y0 = cy + (innerR * sin(a0)).toFloat()
            val xPeak = cx + (outerR * cos(aMid)).toFloat()
            val yPeak = cy + (outerR * sin(aMid)).toFloat()
            val x1 = cx + (innerR * cos(a1)).toFloat()
            val y1 = cy + (innerR * sin(a1)).toFloat()
            if (i == 0) path.moveTo(x0, y0)
            path.quadTo(xPeak, yPeak, x1, y1)
        }
        path.close()
        return path
    }
}
