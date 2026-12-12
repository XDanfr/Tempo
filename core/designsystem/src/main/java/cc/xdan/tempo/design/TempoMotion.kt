package cc.xdan.tempo.design

import androidx.compose.animation.core.FiniteAnimationSpec
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.ui.unit.IntOffset
import cc.xdan.tempo.model.ExpressiveFeel

/**
 * Shared motion vocabulary aligned with Material 3 Expressive and Standard spring tokens.
 * Compose scales these by the system animator duration scale automatically.
 */
object TempoMotion {
    /** Small, quick movements: press scale, chips, toggles. */
    fun <T> fastSpatial(feel: ExpressiveFeel = ExpressiveFeel.EXPRESSIVE): FiniteAnimationSpec<T> = when (feel) {
        ExpressiveFeel.EXPRESSIVE -> spring(dampingRatio = 0.6f, stiffness = 800f)
        ExpressiveFeel.CALM -> spring(dampingRatio = 0.9f, stiffness = 1400f)
    }

    /** Default movement for content changing place: list items, cards, sheets. */
    fun <T> spatial(feel: ExpressiveFeel = ExpressiveFeel.EXPRESSIVE): FiniteAnimationSpec<T> = when (feel) {
        ExpressiveFeel.EXPRESSIVE -> spring(dampingRatio = 0.8f, stiffness = 380f)
        ExpressiveFeel.CALM -> spring(dampingRatio = 0.9f, stiffness = 700f)
    }

    /** Large movements across the screen: day paging, page transitions. */
    fun <T> slowSpatial(feel: ExpressiveFeel = ExpressiveFeel.EXPRESSIVE): FiniteAnimationSpec<T> = when (feel) {
        ExpressiveFeel.EXPRESSIVE -> spring(dampingRatio = 0.8f, stiffness = 200f)
        ExpressiveFeel.CALM -> spring(dampingRatio = 0.9f, stiffness = 300f)
    }

    /** Colour and opacity changes, which should never overshoot (damping 1.0 in both schemes). */
    fun <T> effects(): FiniteAnimationSpec<T> = spring(dampingRatio = 1f, stiffness = 1600f)

    /** Exit fades stay short so the next state arrives without a gap. */
    fun <T> exit(): FiniteAnimationSpec<T> = tween(durationMillis = 120)

    /** Offset spring for slide transitions in AnimatedContent. */
    val slide: FiniteAnimationSpec<IntOffset> = spring(dampingRatio = 0.8f, stiffness = 380f)

    /** Scale used for pressed tappable surfaces. */
    const val PressedScale = 0.97f
}
