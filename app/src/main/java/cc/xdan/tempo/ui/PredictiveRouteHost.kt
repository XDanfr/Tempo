package cc.xdan.tempo.ui

import androidx.activity.BackEventCompat
import androidx.activity.compose.PredictiveBackHandler
import androidx.compose.animation.*
import androidx.compose.animation.core.*
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveableStateHolder
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.semantics.clearAndSetSemantics
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.TempoMotion
import java.util.concurrent.atomic.AtomicInteger
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.NonCancellable
import kotlinx.coroutines.flow.collect
import kotlinx.coroutines.withContext

/** Back returns to [parentOverride] or the destination's parent; root tabs leave system back unconsumed. */
@Composable
fun PredictiveRouteHost(
    route: Destination,
    enabled: Boolean,
    navigate: (Destination) -> Unit,
    parentOverride: Destination? = null,
    screen: @Composable (Destination) -> Unit,
) {
    val progress = remember { Animatable(0f) }
    val completion = remember { Animatable(0f) }
    var edge by remember { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }
    var committed by remember { mutableStateOf(false) }
    val holder = rememberSaveableStateHolder()
    val shift = with(LocalDensity.current) { 36.dp.toPx() }
    val latestNavigate by rememberUpdatedState(navigate)
    val parent = parentOverride ?: route.parent
    PredictiveBackHandler(enabled = enabled && parent != null) { events ->
        try {
            events.collect { event -> edge = event.swipeEdge; progress.snapTo(event.progress) }
            completion.animateTo(1f, tween(220, easing = FastOutSlowInEasing))
            committed = true
            parent?.let { latestNavigate(it) }
            withFrameNanos { }
            progress.snapTo(0f)
            completion.snapTo(0f)
        } catch (cancelled: CancellationException) {
            withContext(NonCancellable) { progress.animateTo(0f, spring(dampingRatio = .85f, stiffness = 550f)) }
        }
    }
    LaunchedEffect(route) { withFrameNanos { }; committed = false }
    Box(Modifier.fillMaxSize()) {
        if ((progress.value > 0f || completion.value > 0f) && parent != null) {
            Box(Modifier.fillMaxSize().clearAndSetSemantics { }) { screen(parent) }
        }
        Surface(Modifier.fillMaxSize().graphicsLayer {
            scaleX = 1f - 0.08f * progress.value
            scaleY = 1f - 0.08f * progress.value
            translationX = (if (edge == BackEventCompat.EDGE_LEFT) 1 else -1) *
                (shift * progress.value + (size.width - shift * progress.value) * completion.value)
            shape = RoundedCornerShape(28.dp)
            clip = progress.value > 0f || completion.value > 0f
            shadowElevation = (progress.value + completion.value).coerceAtMost(1f) * 16f
        }, color = MaterialTheme.colorScheme.background) {
            AnimatedContent(route, label = "destination", transitionSpec = {
                if (committed) EnterTransition.None togetherWith ExitTransition.None
                else {
                    val isBackToParent = targetState == initialState.parent ||
                        (initialState == Destination.YOU && targetState.inBar)
                    if (isBackToParent) {
                        ContentTransform(
                            targetContentEnter = EnterTransition.None,
                            initialContentExit = scaleOut(targetScale = 0.91f, animationSpec = tween(220, easing = FastOutSlowInEasing)) +
                                slideOutVertically(tween(220, easing = FastOutSlowInEasing)) { it / 10 } +
                                fadeOut(tween(180)),
                            targetContentZIndex = -1f,
                        )
                    } else {
                        val direction = if (targetState.ordinal > initialState.ordinal) 1 else -1
                        (slideInHorizontally(TempoMotion.spatial()) { it * direction / 6 } + fadeIn(TempoMotion.effects())) togetherWith
                            (slideOutHorizontally(tween(150)) { -it * direction / 8 } + fadeOut(tween(120)))
                    }
                }
            }) { destination -> holder.SaveableStateProvider(destination.name) { screen(destination) } }
        }
    }
}

@Composable
fun PredictiveSettingsHost(route: String?, navigateBack: () -> Unit, screen: @Composable (String?) -> Unit) {
    val progress = remember { Animatable(0f) }
    val completion = remember { Animatable(0f) }
    var edge by remember { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }
    var committed by remember { mutableStateOf(false) }
    val holder = rememberSaveableStateHolder()
    val shift = with(LocalDensity.current) { 36.dp.toPx() }
    val latestNavigate by rememberUpdatedState(navigateBack)
    PredictiveBackHandler(enabled = route != null) { events ->
        try {
            events.collect { event -> edge = event.swipeEdge; progress.snapTo(event.progress) }
            // Keep the outgoing page mounted until the release motion has finished.
            completion.animateTo(1f, tween(220, easing = FastOutSlowInEasing))
            committed = true
            latestNavigate()
            withFrameNanos { }
            progress.snapTo(0f)
            completion.snapTo(0f)
        } catch (cancelled: CancellationException) {
            withContext(NonCancellable) { progress.animateTo(0f, spring(dampingRatio = .85f, stiffness = 550f)) }
        }
    }
    LaunchedEffect(route) { withFrameNanos { }; committed = false }
    Box(Modifier.fillMaxSize()) {
        if ((progress.value > 0f || completion.value > 0f) && route != null) {
            Box(Modifier.fillMaxSize().clearAndSetSemantics { }) { screen(null) }
        }
        Surface(Modifier.fillMaxSize().graphicsLayer {
            scaleX = 1f - 0.08f * progress.value
            scaleY = 1f - 0.08f * progress.value
            translationX = (if (edge == BackEventCompat.EDGE_LEFT) 1 else -1) *
                (shift * progress.value + (size.width - shift * progress.value) * completion.value)
            shape = RoundedCornerShape(28.dp)
            clip = progress.value > 0f || completion.value > 0f
            shadowElevation = (progress.value + completion.value).coerceAtMost(1f) * 16f
        }, color = MaterialTheme.colorScheme.background) {
            AnimatedContent(route, label = "settings page", transitionSpec = {
                if (committed) EnterTransition.None togetherWith ExitTransition.None
                else if (targetState == null) {
                    ContentTransform(
                        targetContentEnter = EnterTransition.None,
                        initialContentExit = scaleOut(targetScale = 0.91f, animationSpec = tween(220, easing = FastOutSlowInEasing)) +
                            slideOutVertically(tween(220, easing = FastOutSlowInEasing)) { it / 10 } +
                            fadeOut(tween(180)),
                        targetContentZIndex = -1f,
                    )
                } else {
                    ContentTransform(
                        targetContentEnter = slideInVertically(TempoMotion.spatial()) { it / 8 } +
                            scaleIn(initialScale = 0.94f, animationSpec = TempoMotion.spatial()) +
                            fadeIn(TempoMotion.effects()),
                        initialContentExit = ExitTransition.None,
                        targetContentZIndex = 1f,
                    )
                }
            }) { destination -> holder.SaveableStateProvider(destination ?: "settings-home") { screen(destination) } }
        }
    }
}

private val nextOverlayLayerSeq = AtomicInteger(1)

/**
 * Full-screen overlay host with real Android predictive back gesture preview and smooth M3 Expressive
 * enter/exit transitions, replacing abrupt modal `Dialog` windows.
 */
@Composable
fun <T> PredictiveOverlayHost(
    targetState: T?,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    backEnabled: Boolean = true,
    content: @Composable AnimatedVisibilityScope.(T) -> Unit,
) {
    val overlayLayerId = remember { "overlay:${nextOverlayLayerSeq.getAndIncrement()}" }
    val progress = remember { Animatable(0f) }
    val completion = remember { Animatable(0f) }
    var edge by remember { mutableIntStateOf(BackEventCompat.EDGE_LEFT) }
    var committed by remember { mutableStateOf(false) }
    val shift = with(LocalDensity.current) { 36.dp.toPx() }
    val latestDismiss by rememberUpdatedState(onDismiss)

    PredictiveBackHandler(enabled = backEnabled && targetState != null) { events ->
        try {
            events.collect { event -> edge = event.swipeEdge; progress.snapTo(event.progress) }
            completion.animateTo(1f, tween(220, easing = FastOutSlowInEasing))
            committed = true
            latestDismiss()
            withFrameNanos { }
            progress.snapTo(0f)
            completion.snapTo(0f)
        } catch (cancelled: CancellationException) {
            withContext(NonCancellable) { progress.animateTo(0f, spring(dampingRatio = .85f, stiffness = 550f)) }
        }
    }
    LaunchedEffect(targetState) {
        withFrameNanos { }
        committed = false
    }

    AnimatedContent(
        targetState = targetState,
        modifier = modifier.fillMaxSize(),
        label = "predictive overlay",
        transitionSpec = {
            if (committed) {
                EnterTransition.None togetherWith ExitTransition.None
            } else if (targetState != null) {
                ContentTransform(
                    targetContentEnter = slideInVertically(TempoMotion.spatial()) { it / 8 } +
                        scaleIn(initialScale = 0.94f, animationSpec = TempoMotion.spatial()) +
                        fadeIn(TempoMotion.effects()),
                    initialContentExit = ExitTransition.None,
                    targetContentZIndex = 1f,
                )
            } else {
                ContentTransform(
                    targetContentEnter = EnterTransition.None,
                    initialContentExit = scaleOut(targetScale = 0.91f, animationSpec = tween(220, easing = FastOutSlowInEasing)) +
                        slideOutVertically(tween(220, easing = FastOutSlowInEasing)) { it / 10 } +
                        fadeOut(tween(180)),
                    targetContentZIndex = -1f,
                )
            }
        },
    ) { state ->
        if (state != null) {
            val isSwiping = progress.value > 0f || completion.value > 0f
            Surface(
                modifier = Modifier
                    .fillMaxSize()
                    .pointerInput(Unit) {
                        awaitPointerEventScope {
                            while (true) {
                                awaitPointerEvent()
                            }
                        }
                    }
                    .graphicsLayer {
                        scaleX = 1f - 0.08f * progress.value
                        scaleY = 1f - 0.08f * progress.value
                        translationX = (if (edge == BackEventCompat.EDGE_LEFT) 1 else -1) *
                            (shift * progress.value + (size.width - shift * progress.value) * completion.value)
                        shape = RoundedCornerShape(28.dp)
                        clip = isSwiping
                        shadowElevation = (progress.value + completion.value).coerceAtMost(1f) * 16f
                    },
                color = MaterialTheme.colorScheme.background,
            ) {
                SeasonalSnowLayerScope(layerId = overlayLayerId) {
                    this@AnimatedContent.content(state)
                }
            }
        }
    }
}
