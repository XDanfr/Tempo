package cc.xdan.tempo.ui

import android.os.Build
import android.provider.Settings
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.BoxScope
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.RowScope
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LocalContentColor
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.contentColorFor
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.BlurScope
import androidx.compose.ui.draw.blur
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Outline
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.blur.BlurRadiusSpec
import androidx.compose.ui.graphics.blur.BlurStop
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.stateDescription
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.Density
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.LayoutDirection
import androidx.compose.ui.unit.dp
import androidx.graphics.shapes.Morph
import androidx.graphics.shapes.RoundedPolygon
import cc.xdan.tempo.design.LocalActiveSeason
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.model.SeasonalTheme
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.pressScale
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.model.BreakKind
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.SubjectIcon
import java.util.concurrent.ConcurrentHashMap

/** Semantic teal accent used by Tempo Stitch redesign for live meet-up pins and shared free windows. */
@Composable
fun meetupTeal(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color(0xFF7DD3DB) else Color(0xFF006874)

/** Amber accent token for break & café badges on dark/light surfaces. */
@Composable
fun breakAmber(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color(0xFFF5C77E) else Color(0xFF825500)

/** Whether system animations are enabled (animator duration scale > 0). */
@Composable
fun rememberAnimationsEnabled(): Boolean {
    val context = LocalContext.current
    return remember(context) {
        runCatching {
            Settings.Global.getFloat(context.contentResolver, Settings.Global.ANIMATOR_DURATION_SCALE, 1f) > 0f
        }.getOrDefault(true)
    }
}

/** Zero-recomposition [Shape] backed directly by a normalized [RoundedPolygon]'s cubics. */
private class CachedPolygonShape(polygon: RoundedPolygon) : Shape {
    private val cubics = polygon.cubics
    private val centerOffsetX: Float
    private val centerOffsetY: Float

    init {
        val bounds = polygon.calculateBounds(FloatArray(4), approximate = false)
        centerOffsetX = 0.5f - (bounds[0] + bounds[2]) * 0.5f
        centerOffsetY = 0.5f - (bounds[1] + bounds[3]) * 0.5f
    }

    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        if (cubics.isEmpty()) return Outline.Generic(Path())
        val path = Path()
        val w = size.width
        val h = size.height
        val dx = centerOffsetX * w
        val dy = centerOffsetY * h
        for (i in cubics.indices) {
            val c = cubics[i]
            if (i == 0) {
                path.moveTo(c.anchor0X * w + dx, c.anchor0Y * h + dy)
            }
            path.cubicTo(
                c.control0X * w + dx, c.control0Y * h + dy,
                c.control1X * w + dx, c.control1Y * h + dy,
                c.anchor1X * w + dx, c.anchor1Y * h + dy,
            )
        }
        path.close()
        return Outline.Generic(path)
    }
}

/**
 * Lazily cached, composition-independent [Shape] wrappers for commonly used [MaterialShapes]
 * polygons, avoiding per-recomposition `remember`/`toShape()` allocations.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
internal object CachedExpressiveShapes {
    val Arch: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Arch) }
    val Bun: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Bun) }
    val Circle: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Circle) }
    val Clover4Leaf: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Clover4Leaf) }
    val Clover8Leaf: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Clover8Leaf) }
    val Cookie4Sided: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Cookie4Sided) }
    val Cookie6Sided: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Cookie6Sided) }
    val Cookie7Sided: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Cookie7Sided) }
    val Cookie9Sided: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Cookie9Sided) }
    val Cookie12Sided: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Cookie12Sided) }
    val Flower: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Flower) }
    val Gem: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Gem) }
    val Pentagon: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Pentagon) }
    val Pill: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Pill) }
    val Puffy: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Puffy) }
    val Slanted: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Slanted) }
    val SoftBurst: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.SoftBurst) }
    val Sunny: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Sunny) }
    val Triangle: Shape by lazy(LazyThreadSafetyMode.PUBLICATION) { CachedPolygonShape(MaterialShapes.Triangle) }

    private val fallbackCache = ConcurrentHashMap<RoundedPolygon, Shape>()

    fun of(polygon: RoundedPolygon): Shape = when (polygon) {
        MaterialShapes.Arch -> Arch
        MaterialShapes.Bun -> Bun
        MaterialShapes.Circle -> Circle
        MaterialShapes.Clover4Leaf -> Clover4Leaf
        MaterialShapes.Clover8Leaf -> Clover8Leaf
        MaterialShapes.Cookie4Sided -> Cookie4Sided
        MaterialShapes.Cookie6Sided -> Cookie6Sided
        MaterialShapes.Cookie7Sided -> Cookie7Sided
        MaterialShapes.Cookie9Sided -> Cookie9Sided
        MaterialShapes.Cookie12Sided -> Cookie12Sided
        MaterialShapes.Flower -> Flower
        MaterialShapes.Gem -> Gem
        MaterialShapes.Pentagon -> Pentagon
        MaterialShapes.Pill -> Pill
        MaterialShapes.Puffy -> Puffy
        MaterialShapes.Slanted -> Slanted
        MaterialShapes.SoftBurst -> SoftBurst
        MaterialShapes.Sunny -> Sunny
        MaterialShapes.Triangle -> Triangle
        else -> fallbackCache.getOrPut(polygon) { CachedPolygonShape(polygon) }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
private val curatedSubjectPolygons: List<RoundedPolygon> by lazy(LazyThreadSafetyMode.PUBLICATION) {
    listOf(
        MaterialShapes.Clover4Leaf,
        MaterialShapes.Cookie6Sided,
        MaterialShapes.Cookie9Sided,
        MaterialShapes.Sunny,
        MaterialShapes.SoftBurst,
        MaterialShapes.Flower,
        MaterialShapes.Gem,
        MaterialShapes.Arch,
        MaterialShapes.Puffy,
        MaterialShapes.Pentagon,
        MaterialShapes.Clover8Leaf,
        MaterialShapes.Cookie12Sided,
    )
}

/** Deterministic curated Material 3 Expressive polygon for subjects. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun subjectExpressivePolygon(seed: String, icon: SubjectIcon = SubjectIcon.NONE): RoundedPolygon {
    val hash = Math.floorMod("${seed.lowercase()}:${icon.name}".hashCode(), curatedSubjectPolygons.size)
    return curatedSubjectPolygons[hash]
}

/** Smoothly compatible polygon pair for subtle ambient shape morphing. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun subjectMorphPair(seed: String, icon: SubjectIcon = SubjectIcon.NONE): Pair<RoundedPolygon, RoundedPolygon> {
    val start = subjectExpressivePolygon(seed, icon)
    val end = when (start) {
        MaterialShapes.Clover4Leaf -> MaterialShapes.Flower
        MaterialShapes.Flower -> MaterialShapes.Clover4Leaf
        MaterialShapes.Cookie6Sided -> MaterialShapes.Puffy
        MaterialShapes.Puffy -> MaterialShapes.Cookie6Sided
        MaterialShapes.Cookie9Sided -> MaterialShapes.SoftBurst
        MaterialShapes.SoftBurst -> MaterialShapes.Cookie9Sided
        MaterialShapes.Sunny -> MaterialShapes.Cookie12Sided
        MaterialShapes.Cookie12Sided -> MaterialShapes.Sunny
        MaterialShapes.Gem -> MaterialShapes.Pentagon
        MaterialShapes.Pentagon -> MaterialShapes.Gem
        MaterialShapes.Arch -> MaterialShapes.Bun
        MaterialShapes.Clover8Leaf -> MaterialShapes.Flower
        else -> MaterialShapes.Cookie9Sided
    }
    return start to end
}

private val EmptyOutline = Outline.Generic(Path())

/** Compose [Shape] backed by an [androidx.graphics.shapes.Morph] evaluated lazily via [progressProvider]. */
private class MorphPolygonShape(
    private val morph: Morph,
    private val progressProvider: () -> Float,
) : Shape {
    override fun createOutline(size: Size, layoutDirection: LayoutDirection, density: Density): Outline {
        val w = size.width
        val h = size.height
        if (w <= 0f || h <= 0f) return EmptyOutline
        val progress = progressProvider()
        val path = Path()
        var first = true
        morph.forEachCubic(progress) { c ->
            if (first) {
                path.moveTo(c.anchor0X * w, c.anchor0Y * h)
                first = false
            }
            path.cubicTo(
                c.control0X * w, c.control0Y * h,
                c.control1X * w, c.control1Y * h,
                c.anchor1X * w, c.anchor1Y * h,
            )
        }
        path.close()
        return Outline.Generic(path)
    }
}

/** Gently morphs a [RoundedPolygon] toward [end] when Expressive feel and system animations are enabled. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun rememberAmbientMorphShape(
    start: RoundedPolygon,
    end: RoundedPolygon,
    enabled: Boolean = true,
    maxProgress: Float = 0.28f,
    durationMs: Int = 8_500,
): Shape {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val animationsOn = rememberAnimationsEnabled()
    if (!enabled || !expressive || !animationsOn) {
        return CachedExpressiveShapes.of(start)
    }
    val morph = remember(start, end) { Morph(start, end) }
    val transition = rememberInfiniteTransition(label = "ambientMorph")
    val progressState = transition.animateFloat(
        initialValue = 0f,
        targetValue = maxProgress.coerceIn(0.05f, 1f),
        animationSpec = infiniteRepeatable(
            animation = tween(durationMs, easing = FastOutSlowInEasing),
            repeatMode = RepeatMode.Reverse,
        ),
        label = "morphProgress",
    )
    return remember(morph, progressState) {
        MorphPolygonShape(morph) { progressState.value }
    }
}

/** Deterministic curated Material 3 Expressive silhouette for subjects (4-leaf clover on St. Patrick's). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun subjectExpressiveShape(seed: String, icon: SubjectIcon = SubjectIcon.NONE): Shape {
    if (LocalActiveSeason.current?.normalized() == SeasonalTheme.ST_PATRICKS) {
        return CachedExpressiveShapes.Clover4Leaf
    }
    val feel = LocalExpressiveFeel.current
    if (feel != ExpressiveFeel.EXPRESSIVE) return RoundedCornerShape(14.dp)
    return CachedExpressiveShapes.of(subjectExpressivePolygon(seed, icon))
}

/** Expressive shape assigned to scheduled break kinds. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun breakExpressiveShape(kind: BreakKind): Shape {
    val feel = LocalExpressiveFeel.current
    if (feel != ExpressiveFeel.EXPRESSIVE) return CircleShape
    return when (kind) {
        BreakKind.LUNCH -> CachedExpressiveShapes.Bun
        BreakKind.BREAK -> CachedExpressiveShapes.Cookie4Sided
        BreakKind.CHANGEOVER -> CachedExpressiveShapes.Slanted
        BreakKind.CUSTOM -> CachedExpressiveShapes.Flower
    }
}

/** Sculptural badge using any Material 3 Expressive shape, with optional slow rotation or gentle ambient sway. */
@Composable
fun ExpressiveShapeMedallion(
    shape: Shape,
    containerColor: Color,
    contentColor: Color,
    size: Dp = 44.dp,
    modifier: Modifier = Modifier,
    spinSlowly: Boolean = false,
    ambientSway: Boolean = false,
    border: BorderStroke? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val animationsOn = rememberAnimationsEnabled()
    val rotationState = if (expressive && animationsOn && (spinSlowly || ambientSway)) {
        val transition = rememberInfiniteTransition(label = "medallionMotion")
        if (spinSlowly) {
            transition.animateFloat(
                initialValue = 0f,
                targetValue = 360f,
                animationSpec = infiniteRepeatable(tween(26_000, easing = LinearEasing)),
                label = "medallionSpin",
            )
        } else {
            transition.animateFloat(
                initialValue = -7f,
                targetValue = 7f,
                animationSpec = infiniteRepeatable(
                    tween(11_000, easing = FastOutSlowInEasing),
                    repeatMode = RepeatMode.Reverse,
                ),
                label = "medallionSway",
            )
        }
    } else null

    Box(modifier.size(size), contentAlignment = Alignment.Center) {
        Box(
            Modifier
                .matchParentSize()
                .then(if (rotationState != null) Modifier.graphicsLayer { rotationZ = rotationState.value } else Modifier)
                .clip(shape)
                .background(containerColor),
        )
        if (border != null) {
            Box(
                Modifier
                    .matchParentSize()
                    .then(if (rotationState != null) Modifier.graphicsLayer { rotationZ = rotationState.value } else Modifier)
                    .border(border, shape),
            )
        }
        CompositionLocalProvider(LocalContentColor provides contentColor) {
            Box(contentAlignment = Alignment.Center, content = content)
        }
    }
}

/** Large subtle 2.5D silhouette tucked behind card corners without reducing text contrast. */
@Composable
fun ExpressiveWatermarkShape(
    shape: Shape,
    tint: Color,
    size: Dp = 112.dp,
    rotationDegrees: Float = 14f,
    modifier: Modifier = Modifier,
    ambientSway: Boolean = false,
) {
    if (LocalExpressiveFeel.current != ExpressiveFeel.EXPRESSIVE) return
    val animationsOn = rememberAnimationsEnabled()
    val swayState = if (ambientSway && animationsOn) {
        val transition = rememberInfiniteTransition(label = "watermarkSway")
        transition.animateFloat(
            initialValue = -7f,
            targetValue = 7f,
            animationSpec = infiniteRepeatable(
                tween(11_000, easing = FastOutSlowInEasing),
                repeatMode = RepeatMode.Reverse,
            ),
            label = "watermarkAngle",
        )
    } else null
    Box(
        modifier
            .size(size)
            .graphicsLayer { rotationZ = rotationDegrees + (swayState?.value ?: 0f) }
            .clip(shape)
            .background(tint),
    )
}

private class ProgressiveBlurSpecCache {
    var lastHeight: Dp = Dp.Unspecified
    var lastSpec: BlurRadiusSpec? = null
}

/**
 * Native Compose 1.13 progressive vertical blur fading toward the bottom edge behind floating
 * chrome (bottom nav bar, chat composer). Silently no-ops on API < 33, Robolectric, or Calm feel.
 */
@Composable
fun Modifier.expressiveBottomProgressiveBlur(
    enabled: Boolean = true,
    blurHeight: Dp = 132.dp,
    maxRadius: Dp = 18.dp,
): Modifier {
    val active = enabled &&
        Build.VERSION.SDK_INT >= 33 &&
        !Build.FINGERPRINT.equals("robolectric", ignoreCase = true) &&
        LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    if (!active) return this
    val block = remember(blurHeight, maxRadius) {
        val cache = ProgressiveBlurSpecCache()
        val blurBlock: BlurScope.() -> Unit = {
            val h = size.height
            if (h > blurHeight && h > 0.dp) {
                val spec = if (h == cache.lastHeight && cache.lastSpec != null) {
                    cache.lastSpec!!
                } else {
                    val startFrac = ((h - blurHeight) / h).coerceIn(0f, 1f)
                    val midFrac = ((h - blurHeight * 0.52f) / h).coerceIn(0f, 1f)
                    BlurRadiusSpec.verticalGradient(
                        stops = listOf(
                            BlurStop(0f, 0.dp),
                            BlurStop(startFrac, 0.dp),
                            BlurStop(midFrac, maxRadius * 0.35f),
                            BlurStop(1f, maxRadius),
                        ),
                    ).also {
                        cache.lastHeight = h
                        cache.lastSpec = it
                    }
                }
                blurRadiusSpec = spec
            }
        }
        blurBlock
    }
    return this.blur(block)
}

/** Native Compose 1.13 progressive vertical blur fading toward the top edge behind floating top chrome. */
@Composable
fun Modifier.expressiveTopProgressiveBlur(
    enabled: Boolean = true,
    blurHeight: Dp = 64.dp,
    maxRadius: Dp = 12.dp,
): Modifier {
    val active = enabled &&
        Build.VERSION.SDK_INT >= 33 &&
        !Build.FINGERPRINT.equals("robolectric", ignoreCase = true) &&
        LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    if (!active) return this
    val block = remember(blurHeight, maxRadius) {
        val cache = ProgressiveBlurSpecCache()
        val blurBlock: BlurScope.() -> Unit = {
            val h = size.height
            if (h > blurHeight && h > 0.dp) {
                val spec = if (h == cache.lastHeight && cache.lastSpec != null) {
                    cache.lastSpec!!
                } else {
                    val midFrac = ((blurHeight * 0.48f) / h).coerceIn(0f, 1f)
                    val endFrac = (blurHeight / h).coerceIn(0f, 1f)
                    BlurRadiusSpec.verticalGradient(
                        stops = listOf(
                            BlurStop(0f, maxRadius),
                            BlurStop(midFrac, maxRadius * 0.35f),
                            BlurStop(endFrac, 0.dp),
                            BlurStop(1f, 0.dp),
                        ),
                    ).also {
                        cache.lastHeight = h
                        cache.lastSpec = it
                    }
                }
                blurRadiusSpec = spec
            }
        }
        blurBlock
    }
    return this.blur(block)
}

/** Soft translucent bottom gradient scrim paired under [FloatingNavBar] (graceful fallback on API 26–32). */
@Composable
fun BottomChromeScrim(modifier: Modifier = Modifier, height: Dp = 128.dp) {
    val bg = MaterialTheme.colorScheme.background
    Box(
        modifier
            .fillMaxWidth()
            .height(height)
            .background(
                Brush.verticalGradient(
                    0f to Color.Transparent,
                    0.55f to bg.copy(alpha = 0.42f),
                    1f to bg.copy(alpha = 0.80f),
                ),
            ),
    )
}

/**
 * True Material 3 Expressive Connected Button Group:
 * 2dp inner gaps, outer 28dp / inner 6dp unselected corners that morph with fast spatial spring
 * physics into a full 28dp pill when selected, with animated colour contrast and haptic ticks.
 */
@Composable
fun <T> ExpressiveConnectedGroup(
    options: List<T>,
    selectedOption: T,
    onSelect: (T) -> Unit,
    label: @Composable (T) -> String,
    modifier: Modifier = Modifier,
    icon: ((T) -> ImageVector)? = null,
    outerCorner: Dp = TempoShapes.CornerExtraLarge,
    innerCorner: Dp = 6.dp,
    minHeight: Dp = 46.dp,
) {
    val feel = LocalExpressiveFeel.current
    val haptics = rememberTempoHaptics()
    val effectiveOuter = if (feel == ExpressiveFeel.EXPRESSIVE) outerCorner else 16.dp
    val effectiveInner = if (feel == ExpressiveFeel.EXPRESSIVE) innerCorner else 6.dp
    Row(
        modifier = modifier.fillMaxWidth(),
        horizontalArrangement = Arrangement.spacedBy(2.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        options.forEachIndexed { index, option ->
            val isSelected = option == selectedOption
            val corners = TempoShapes.connectedSegmentCorners(
                index = index,
                count = options.size,
                selected = isSelected,
                outer = effectiveOuter,
                inner = effectiveInner,
            )
            val topStart by animateDpAsState(corners.topStart, TempoMotion.fastSpatial(feel), label = "segTS")
            val topEnd by animateDpAsState(corners.topEnd, TempoMotion.fastSpatial(feel), label = "segTE")
            val bottomEnd by animateDpAsState(corners.bottomEnd, TempoMotion.fastSpatial(feel), label = "segBE")
            val bottomStart by animateDpAsState(corners.bottomStart, TempoMotion.fastSpatial(feel), label = "segBS")
            val bg by animateColorAsState(
                if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                TempoMotion.effects(),
                label = "segBg",
            )
            val fg by animateColorAsState(
                if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                TempoMotion.effects(),
                label = "segFg",
            )
            val interaction = remember { MutableInteractionSource() }
            val text = label(option)
            Surface(
                onClick = {
                    if (!isSelected) {
                        haptics.tick()
                        onSelect(option)
                    }
                },
                shape = RoundedCornerShape(topStart, topEnd, bottomEnd, bottomStart),
                color = bg,
                contentColor = fg,
                interactionSource = interaction,
                modifier = squishWeight(interaction, base = 1f)
                    .heightIn(min = minHeight)
                    .semantics {
                        selected = isSelected
                        role = Role.Tab
                    },
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 10.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    icon?.let {
                        Icon(it(option), null, Modifier.size(18.dp))
                        Spacer(Modifier.width(6.dp))
                    }
                    Text(
                        text = text,
                        style = if (isSelected) TempoEmphasizedType.labelEmphasized else MaterialTheme.typography.labelLarge,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

/**
 * Official Material 3 Expressive shape-morphing toggle button:
 * CircleShape when unchecked, morphing smoothly into a 12dp rounded square when checked.
 */
@Composable
fun ExpressiveMorphToggle(
    checked: Boolean,
    onCheckedChange: (Boolean) -> Unit,
    activeColor: Color,
    activeContentColor: Color,
    inactiveColor: Color,
    inactiveContentColor: Color,
    modifier: Modifier = Modifier,
    size: Dp = 44.dp,
    border: BorderStroke? = null,
    contentDescriptionText: String? = null,
    stateDescriptionText: String? = null,
    content: @Composable BoxScope.() -> Unit,
) {
    val feel = LocalExpressiveFeel.current
    val haptics = rememberTempoHaptics()
    val corner by animateDpAsState(
        targetValue = if (checked) 12.dp else size / 2,
        animationSpec = TempoMotion.fastSpatial(feel),
        label = "morphCorner",
    )
    val bg by animateColorAsState(
        if (checked) activeColor else inactiveColor,
        TempoMotion.effects(),
        label = "morphBg",
    )
    val fg by animateColorAsState(
        if (checked) activeContentColor else inactiveContentColor,
        TempoMotion.effects(),
        label = "morphFg",
    )
    val interaction = remember { MutableInteractionSource() }
    Surface(
        onClick = {
            haptics.toggle(!checked)
            onCheckedChange(!checked)
        },
        shape = RoundedCornerShape(corner),
        color = bg,
        contentColor = fg,
        border = border,
        interactionSource = interaction,
        modifier = modifier
            .size(size)
            .pressScale(interaction)
            .semantics {
                selected = checked
                role = Role.Checkbox
                if (contentDescriptionText != null) contentDescription = contentDescriptionText
                if (stateDescriptionText != null) stateDescription = stateDescriptionText
            },
    ) {
        Box(contentAlignment = Alignment.Center, content = content)
    }
}

/**
 * Stacked segmented container row with tight inner seams and generous outer rounded caps.
 */
@Composable
fun ExpressiveSegmentedRow(
    index: Int,
    count: Int,
    onClick: (() -> Unit)? = null,
    modifier: Modifier = Modifier,
    containerColor: Color = MaterialTheme.colorScheme.surfaceContainerLow,
    contentColor: Color = contentColorFor(containerColor),
    outerRadius: Dp = 26.dp,
    innerRadius: Dp = 6.dp,
    border: BorderStroke? = null,
    content: @Composable RowScope.() -> Unit,
) {
    val feel = LocalExpressiveFeel.current
    val shape = TempoShapes.segmentedItemShape(
        index = index,
        count = count,
        outer = if (feel == ExpressiveFeel.EXPRESSIVE) outerRadius else 16.dp,
        inner = if (feel == ExpressiveFeel.EXPRESSIVE) innerRadius else 6.dp,
    )
    val rowContent: @Composable () -> Unit = {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(14.dp),
            content = content,
        )
    }
    if (onClick != null) {
        ExpressiveSurface(
            onClick = onClick,
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            color = containerColor,
            contentColor = contentColor,
            border = border,
            content = rowContent,
        )
    } else {
        Surface(
            modifier = modifier.fillMaxWidth(),
            shape = shape,
            color = containerColor,
            contentColor = contentColor,
            border = border,
            content = rowContent,
        )
    }
}

/** Dashed outline matching Stitch free-slot cards and dashed action rows. */
fun Modifier.dashedBorder(
    color: Color,
    cornerRadius: Dp = 20.dp,
    strokeWidth: Dp = 1.5.dp,
    dashLength: Dp = 6.dp,
    gapLength: Dp = 5.dp,
): Modifier = drawWithContent {
    drawContent()
    val inset = strokeWidth.toPx() / 2f
    drawRoundRect(
        color = color,
        topLeft = Offset(inset, inset),
        size = Size(size.width - inset * 2f, size.height - inset * 2f),
        cornerRadius = CornerRadius(cornerRadius.toPx()),
        style = Stroke(
            width = strokeWidth.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(dashLength.toPx(), gapLength.toPx())),
        ),
    )
}

/** Static 9-sided scalloped initial badge matching Stitch's expressive silhouette. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ScallopedInitial(
    name: String,
    size: Dp = 40.dp,
    containerColor: Color = personColour(name.ifBlank { "Tempo" }),
    contentColor: Color = subjectForeground(containerColor),
) {
    val feel = LocalExpressiveFeel.current
    val shape = if (feel == ExpressiveFeel.EXPRESSIVE) CachedExpressiveShapes.Cookie9Sided else CircleShape
    Box(
        Modifier
            .size(size)
            .clip(shape)
            .background(containerColor),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = name.ifBlank { "T" }.take(1).uppercase(),
            style = when {
                size >= 52.dp -> MaterialTheme.typography.headlineSmall
                size >= 34.dp -> MaterialTheme.typography.titleMedium
                else -> MaterialTheme.typography.labelMedium
            },
            fontWeight = FontWeight.Bold,
            color = contentColor,
        )
    }
}

/** Expressive tactile clickable Surface with shared spring pressScale feedback. */
@Composable
fun ExpressiveSurface(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = androidx.compose.ui.graphics.RectangleShape,
    color: Color = MaterialTheme.colorScheme.surface,
    contentColor: Color = contentColorFor(color),
    border: BorderStroke? = null,
    catchSnow: Boolean = color != Color.Transparent,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    val snowActive = catchSnow && LocalSeasonalSnowState.current.enabled
    val shedState = if (snowActive) remember { mutableIntStateOf(0) } else null
    val snowModifier = if (snowActive) {
        val snowSeed = remember(shape) { shape::class.java.name.hashCode() }
        Modifier.seasonalSnowCap(
            cornerInset = 18.dp,
            maxHeight = 6.dp,
            shedVersion = shedState!!.intValue,
            seedBias = snowSeed,
            catchChance = 0.62f,
        )
    } else Modifier
    Surface(
        onClick = { shedState?.let { it.intValue++ }; onClick() },
        modifier = modifier
            .pressScale(interaction)
            .then(snowModifier),
        enabled = enabled,
        shape = shape,
        color = color,
        contentColor = contentColor,
        border = border,
        interactionSource = interaction,
        content = content,
    )
}
