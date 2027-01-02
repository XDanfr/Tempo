package cc.xdan.tempo.ui

import android.content.Context
import android.content.SharedPreferences
import android.provider.Settings
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AcUnit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ColorScheme
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.CompositionLocalProvider
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.Stable
import androidx.compose.runtime.compositionLocalOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.runtime.withFrameNanos
import androidx.compose.ui.Modifier
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.drawscope.clipRect
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.layout.LayoutCoordinates
import androidx.compose.ui.layout.boundsInRoot
import androidx.compose.ui.layout.findRootCoordinates
import androidx.compose.ui.layout.onGloballyPositioned
import androidx.compose.ui.layout.positionInRoot
import androidx.compose.runtime.SideEffect
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.SeasonalTheme
import cc.xdan.tempo.model.TempoClock
import java.time.LocalDate
import java.time.Month
import kotlin.math.PI
import kotlin.math.abs
import kotlin.math.cos
import kotlin.math.hypot
import kotlin.math.max
import kotlin.math.min
import kotlin.math.sin
import kotlin.random.Random

/** Seasonal arrival or departure banner notice shown calmly inside the app. */
data class SeasonalBannerNotice(
    val season: SeasonalTheme,
    val isArrival: Boolean,
)

/** Device-local preference for Material 3 Expressive seasonal touches (snowfall & button frost). */
object SeasonalPrefs {
    private const val PREFS_NAME = "tempo_ui"
    private const val KEY_SEASONAL_TOUCHES = "seasonal_touches"
    private const val KEY_OVERRIDE_PERIOD = "seasonal_touches_override_period"
    private const val KEY_USED_DECEMBER_YEAR = "seasonal_used_december_year"
    private const val KEY_JAN_ROLLOVER_YEAR = "seasonal_jan_rollover_year"
    private const val KEY_PENDING_JAN_NOTICE_YEAR = "seasonal_pending_jan_notice_year"
    private const val KEY_LAST_SEEN_CALENDAR_SEASON = "last_seen_calendar_season"
    private const val KEY_DISMISSED_SEASON_NOTICE_TAG = "dismissed_season_notice_tag"

    /** Seasonal snow defaults to ON during December and OFF from January 1 through November 30. */
    fun isSeason(today: LocalDate = TempoClock.localDate()): Boolean =
        today.month == Month.DECEMBER

    /** Period key (`${year}-dec` vs `${year}-off`) matching Tempo Web's override scoping. */
    internal fun overridePeriod(today: LocalDate): String =
        if (isSeason(today)) "${today.year}-dec" else "${today.year}-off"

    /**
     * Synchronizes December usage tracking, period-scoped rollover cleanup, and post-December notice.
     *
     * - In December: marks this year as used in December; any stale off-season override is cleared so
     *   snow automatically re-enables each December unless explicitly toggled OFF during that December.
     * - Outside December (Jan 1 – Nov 30): clears any stale override from a prior period so snow
     *   auto-disables on Jan 1 (while remaining toggleable in Settings for the current `${year}-off`
     *   period), and queues a one-time notice if Tempo was used in the preceding December.
     */
    fun syncForLaunch(context: Context, today: LocalDate = TempoClock.localDate()) {
        val p = prefs(context)
        val editor = p.edit()
        var changed = false
        val currentPeriod = overridePeriod(today)
        val storedPeriod = p.getString(KEY_OVERRIDE_PERIOD, null)
        if (storedPeriod != currentPeriod && (p.contains(KEY_SEASONAL_TOUCHES) || p.contains(KEY_OVERRIDE_PERIOD))) {
            editor.remove(KEY_SEASONAL_TOUCHES)
            editor.remove(KEY_OVERRIDE_PERIOD)
            changed = true
        }
        if (isSeason(today)) {
            if (p.getInt(KEY_USED_DECEMBER_YEAR, 0) != today.year) {
                editor.putInt(KEY_USED_DECEMBER_YEAR, today.year)
                changed = true
            }
            if (p.contains(KEY_PENDING_JAN_NOTICE_YEAR)) {
                editor.remove(KEY_PENDING_JAN_NOTICE_YEAR)
                changed = true
            }
        } else {
            val rolloverYear = p.getInt(KEY_JAN_ROLLOVER_YEAR, 0)
            if (rolloverYear < today.year) {
                editor.putInt(KEY_JAN_ROLLOVER_YEAR, today.year)
                val usedDecemberYear = p.getInt(KEY_USED_DECEMBER_YEAR, 0)
                if (usedDecemberYear == today.year - 1) {
                    editor.putInt(KEY_PENDING_JAN_NOTICE_YEAR, today.year)
                }
                changed = true
            }
        }
        if (changed) editor.apply()
    }

    fun isEnabled(context: Context, today: LocalDate = TempoClock.localDate()): Boolean {
        val p = prefs(context)
        val inSeason = isSeason(today)
        return if (p.getString(KEY_OVERRIDE_PERIOD, null) == overridePeriod(today) && p.contains(KEY_SEASONAL_TOUCHES)) {
            p.getBoolean(KEY_SEASONAL_TOUCHES, inSeason)
        } else {
            inSeason
        }
    }

    fun setEnabled(context: Context, enabled: Boolean, today: LocalDate = TempoClock.localDate()) {
        prefs(context)
            .edit()
            .putBoolean(KEY_SEASONAL_TOUCHES, enabled)
            .putString(KEY_OVERRIDE_PERIOD, overridePeriod(today))
            .apply()
    }

    fun shouldShowPostDecemberNotice(context: Context, today: LocalDate = TempoClock.localDate()): Boolean {
        if (isSeason(today)) return false
        return prefs(context).getInt(KEY_PENDING_JAN_NOTICE_YEAR, 0) == today.year
    }

    fun dismissPostDecemberNotice(context: Context) {
        prefs(context)
            .edit()
            .remove(KEY_PENDING_JAN_NOTICE_YEAR)
            .apply()
    }

    /**
     * Checks whether a calendar holiday has just arrived or departed since the user's last launch.
     * Tracks `last_seen_calendar_season` in SharedPreferences and avoids repeating dismissed notices.
     */
    fun checkCalendarSeasonNotice(
        context: Context,
        today: LocalDate = TempoClock.localDate(),
        isPlus: Boolean,
    ): SeasonalBannerNotice? {
        val p = prefs(context)
        val current = cc.xdan.tempo.design.activeCalendarSeason(today)
        val lastRaw = p.getString(KEY_LAST_SEEN_CALENDAR_SEASON, null)
        val last = lastRaw?.let { runCatching { SeasonalTheme.valueOf(it) }.getOrNull() }
        val dismissedTag = p.getString(KEY_DISMISSED_SEASON_NOTICE_TAG, null)

        val notice = when {
            current != null && current != last -> {
                val tag = "arrive:${today.year}:${current.name}"
                if (tag != dismissedTag) SeasonalBannerNotice(current, isArrival = true) else null
            }
            current == null && last != null && !isPlus -> {
                val tag = "depart:${today.year}:${last.name}"
                if (tag != dismissedTag) SeasonalBannerNotice(last, isArrival = false) else null
            }
            else -> null
        }

        val currentRaw = current?.name
        if (currentRaw != lastRaw && notice == null) {
            p.edit().putString(KEY_LAST_SEEN_CALENDAR_SEASON, currentRaw).apply()
        }
        return notice
    }

    fun dismissCalendarSeasonNotice(
        context: Context,
        notice: SeasonalBannerNotice,
        today: LocalDate = TempoClock.localDate(),
    ) {
        val current = cc.xdan.tempo.design.activeCalendarSeason(today)
        val tag = if (notice.isArrival) "arrive:${today.year}:${notice.season.name}" else "depart:${today.year}:${notice.season.name}"
        prefs(context)
            .edit()
            .putString(KEY_DISMISSED_SEASON_NOTICE_TAG, tag)
            .putString(KEY_LAST_SEEN_CALENDAR_SEASON, current?.name)
            .apply()
    }

    internal fun prefs(context: Context): SharedPreferences =
        context.getSharedPreferences(PREFS_NAME, Context.MODE_PRIVATE)

    internal const val KEY = KEY_SEASONAL_TOUCHES
    internal const val OVERRIDE_PERIOD_KEY = KEY_OVERRIDE_PERIOD
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SeasonalTouchesEndedDialog(
    onOpenSettings: () -> Unit,
    onDismiss: () -> Unit,
) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(28.dp),
        icon = {
            ExpressiveShapeMedallion(
                shape = if (expressive) CachedExpressiveShapes.Cookie6Sided else CircleShape,
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                size = 52.dp,
            ) {
                Icon(Icons.Outlined.AcUnit, contentDescription = null, modifier = Modifier.size(26.dp))
            }
        },
        title = {
            Text(
                stringResource(R.string.seasonal_ended_title),
                style = TempoEmphasizedType.headlineEmphasized,
            )
        },
        text = {
            Text(
                stringResource(R.string.seasonal_ended_body),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        },
        confirmButton = {
            Button(onClick = onDismiss, shape = CircleShape) {
                Text(stringResource(R.string.as_got_it), style = TempoEmphasizedType.labelEmphasized)
            }
        },
        dismissButton = {
            TextButton(onClick = onOpenSettings, shape = CircleShape) {
                Text(stringResource(R.string.seasonal_ended_settings), style = TempoEmphasizedType.labelEmphasized)
            }
        },
    )
}

@Composable
fun rememberSeasonalTouchesEnabled(): Boolean {
    val context = LocalContext.current
    val clockRevision = TempoClock.revision
    var enabled by remember(context, clockRevision) {
        mutableStateOf(SeasonalPrefs.isEnabled(context, TempoClock.localDate()))
    }
    DisposableEffect(context, clockRevision) {
        val prefs = SeasonalPrefs.prefs(context)
        val listener = SharedPreferences.OnSharedPreferenceChangeListener { _, key ->
            if (key == SeasonalPrefs.KEY || key == SeasonalPrefs.OVERRIDE_PERIOD_KEY || key == null) {
                enabled = SeasonalPrefs.isEnabled(context, TempoClock.localDate())
            }
        }
        prefs.registerOnSharedPreferenceChangeListener(listener)
        enabled = SeasonalPrefs.isEnabled(context, TempoClock.localDate())
        onDispose { prefs.unregisterOnSharedPreferenceChangeListener(listener) }
    }
    return enabled
}

private const val SURFACE_BINS = 20
private const val MAX_SHED_PARTICLES = 140
private const val MAX_SINK_PUFFS = 56

/**
 * Live geometric surface registered by any UI element (buttons, cards, bento tiles, logos,
 * settings rows) that catches falling snowflakes in a per-column bumpy heightfield.
 *
 * All bins start at `0f` — snow only appears where flakes have actually landed!
 */
internal class SnowSurface(
    val id: Int,
    var insetPx: Float,
    var maxDepthPx: Float,
    var catchChance: Float,
    val seed: Int,
    var topOffsetPx: Float = 0f,
    var alpha: Float = 1f,
    @Volatile var layerId: String = "root",
) {
    var leftPx: Float = 0f
    var topPx: Float = 0f
    var rightPx: Float = 0f
    var bottomPx: Float = 0f
    var clipLeftPx: Float = 0f
    var clipTopPx: Float = 0f
    var clipRightPx: Float = 0f
    var clipBottomPx: Float = 0f
    var rootWidthPx: Float = 0f
    var rootHeightPx: Float = 0f
    var visible: Boolean = false
    var positionedOnce: Boolean = false
    @Volatile var boundsDirty: Boolean = true
    @Volatile var coords: LayoutCoordinates? = null
    val bins = FloatArray(SURFACE_BINS)
    val targetBins = FloatArray(SURFACE_BINS)
    var totalMass: Float = 0f

    val usableLeft: Float get() = leftPx + min(insetPx, (rightPx - leftPx) * 0.20f)
    val usableRight: Float get() = rightPx - min(insetPx, (rightPx - leftPx) * 0.20f)
    val usableWidth: Float get() = usableRight - usableLeft

    fun recalcMass() {
        var sum = 0f
        for (i in 0 until SURFACE_BINS) sum += max(bins[i], targetBins[i])
        totalMass = sum
    }

    fun seedStaticMounds() {
        val rng = Random(seed * 97 + 13)
        for (i in 0 until SURFACE_BINS) {
            val edgeTaper = sin(((i + 0.5f) / SURFACE_BINS) * PI).toFloat()
            val bump = 0.35f + 0.65f * sin(i * 0.9f + seed).let { it * it }
            val v = maxDepthPx * 0.52f * edgeTaper * bump * (0.75f + rng.nextFloat() * 0.35f)
            bins[i] = v
            targetBins[i] = v
        }
        recalcMass()
    }
}

/**
 * Shared physics coordinator for dynamic M3 Expressive snow:
 * - Real flake-to-surface collision & per-column bumpy heightfield accumulation (starts empty!)
 * - Flake sinking transitions on impact
 * - Dynamic overflow/avalanche when mounds grow too tall
 * - Scroll-induced snow shedding when surfaces move rapidly
 * - Tap-to-shake snow bursts off interactive buttons and cards
 */
@Stable
class SeasonalSnowState(
    val enabled: Boolean,
    val reducedMotion: Boolean,
    val calm: Boolean,
) {
    private val lock = Any()
    private val surfaceList = mutableListOf<SnowSurface>()
    private var nextSurfaceId = 1
    private val layerStack = mutableListOf<Pair<Int, String>>()
    private var nextLayerToken = 1
    private var activeTabId: String = "root"
    private val refreshSnapshotBuf = ArrayList<SnowSurface>(48)

    @Volatile internal var overlayOriginX: Float = 0f
    @Volatile internal var overlayOriginY: Float = 0f

    // Zero-allocation pool for falling shed/avalanche snow clumps.
    internal val shedActive = BooleanArray(MAX_SHED_PARTICLES)
    internal val shedX = FloatArray(MAX_SHED_PARTICLES)
    internal val shedY = FloatArray(MAX_SHED_PARTICLES)
    internal val shedVx = FloatArray(MAX_SHED_PARTICLES)
    internal val shedVy = FloatArray(MAX_SHED_PARTICLES)
    internal val shedRadius = FloatArray(MAX_SHED_PARTICLES)
    internal val shedAlpha = FloatArray(MAX_SHED_PARTICLES)
    internal val shedColorSlot = IntArray(MAX_SHED_PARTICLES)
    internal val shedIgnoreSurfaceId = IntArray(MAX_SHED_PARTICLES)
    private var shedCursor = 0

    // Zero-allocation pool for flakes currently sinking smoothly into a snow surface.
    internal val sinkActive = BooleanArray(MAX_SINK_PUFFS)
    internal val sinkSurface = arrayOfNulls<SnowSurface>(MAX_SINK_PUFFS)
    internal val sinkRelX = FloatArray(MAX_SINK_PUFFS)
    internal val sinkStartOffsetY = FloatArray(MAX_SINK_PUFFS)
    internal val sinkRadius = FloatArray(MAX_SINK_PUFFS)
    internal val sinkAge = FloatArray(MAX_SINK_PUFFS)
    internal val sinkColorSlot = IntArray(MAX_SINK_PUFFS)
    private var sinkCursor = 0

    private val rng = Random(20261225)
    private var relaxCounter = 0

    private fun effectiveActiveLayerLocked(): String =
        layerStack.lastOrNull()?.second ?: activeTabId

    internal fun activeLayerId(): String = synchronized(lock) {
        effectiveActiveLayerLocked()
    }

    private fun isSurfaceInActiveLayerLocked(surface: SnowSurface, activeLayer: String): Boolean {
        if (surface.layerId == activeLayer) return true
        if ((activeLayer == "root" || activeLayer.startsWith("tab:")) && surface.layerId == "root") return true
        return false
    }

    internal fun isSurfaceInActiveLayer(surface: SnowSurface): Boolean = synchronized(lock) {
        isSurfaceInActiveLayerLocked(surface, effectiveActiveLayerLocked())
    }

    private fun clearTransientsLocked() {
        for (i in 0 until MAX_SINK_PUFFS) {
            sinkActive[i] = false
            sinkSurface[i] = null
        }
        for (i in 0 until MAX_SHED_PARTICLES) {
            shedActive[i] = false
        }
    }

    private fun markAllSurfacesDirtyLocked() {
        for (i in surfaceList.indices) {
            surfaceList[i].boundsDirty = true
        }
    }

    /**
     * Switches the active tab layer (e.g. `"tab:NOW"`, `"tab:MEETUPS"`).
     * Immediately clears transient sink puffs and falling shed clumps when the effective layer changes.
     */
    internal fun setActiveTab(tabId: String) {
        synchronized(lock) {
            if (activeTabId == tabId) return
            val prevEffective = effectiveActiveLayerLocked()
            activeTabId = tabId
            val nextEffective = effectiveActiveLayerLocked()
            if (prevEffective != nextEffective) {
                clearTransientsLocked()
                markAllSurfacesDirtyLocked()
            }
        }
    }

    /** Pushes an isolated overlay layer onto the stack and returns a unique token for [popLayer]. */
    internal fun pushLayer(layerId: String): Int {
        synchronized(lock) {
            val prevEffective = effectiveActiveLayerLocked()
            val token = nextLayerToken++
            layerStack.add(token to layerId)
            val nextEffective = effectiveActiveLayerLocked()
            if (prevEffective != nextEffective) {
                clearTransientsLocked()
                markAllSurfacesDirtyLocked()
            }
            return token
        }
    }

    /** Pops the overlay layer identified by [token] (safe against out-of-order AnimatedContent disposal). */
    internal fun popLayer(token: Int) {
        synchronized(lock) {
            val idx = layerStack.indexOfLast { it.first == token }
            if (idx < 0) return
            val prevEffective = effectiveActiveLayerLocked()
            layerStack.removeAt(idx)
            val nextEffective = effectiveActiveLayerLocked()
            if (prevEffective != nextEffective) {
                clearTransientsLocked()
                markAllSurfacesDirtyLocked()
            }
        }
    }

    internal fun setSurfaceLayer(surface: SnowSurface, layerId: String) {
        synchronized(lock) {
            if (surface.layerId != layerId) {
                surface.layerId = layerId
                surface.boundsDirty = true
            }
        }
    }

    internal fun registerSurface(
        insetPx: Float,
        maxDepthPx: Float,
        catchChance: Float,
        seed: Int,
        topOffsetPx: Float = 0f,
        alpha: Float = 1f,
        layerId: String = "root",
    ): SnowSurface {
        val surface = SnowSurface(nextSurfaceId++, insetPx, maxDepthPx, catchChance, seed, topOffsetPx, alpha, layerId)
        if (reducedMotion) surface.seedStaticMounds()
        synchronized(lock) { surfaceList.add(surface) }
        return surface
    }

    internal fun unregisterSurface(surface: SnowSurface) {
        surface.coords = null
        synchronized(lock) { surfaceList.remove(surface) }
    }

    /** Refreshes live bounds from attached LayoutCoordinates so scrolls, scales & overlay origins never lag. */
    internal fun refreshLiveBounds(density: Float, triggerScrollShed: Boolean = true) {
        val ox = overlayOriginX
        val oy = overlayOriginY
        val activeLayer = activeLayerId()
        snapshotSurfaces(refreshSnapshotBuf)
        for (i in 0 until refreshSnapshotBuf.size) {
            val s = refreshSnapshotBuf[i]
            val inActive = s.layerId == activeLayer ||
                ((activeLayer == "root" || activeLayer.startsWith("tab:")) && s.layerId == "root")
            if (!inActive) continue
            s.boundsDirty = false
            val c = s.coords ?: continue
            if (!c.isAttached || s.alpha <= 0.02f) {
                updateBounds(s, 0f, 0f, 0f, 0f, 0f, 0f, visible = false, density = density, triggerScrollShed = false)
                continue
            }
            runCatching {
                val visibleRect = c.boundsInRoot()
                val size = c.size
                val tl = c.localToRoot(Offset.Zero)
                val br = c.localToRoot(Offset(size.width.toFloat(), size.height.toFloat()))
                val rawLeft = min(tl.x, br.x)
                val rawRight = max(tl.x, br.x)
                val rawTop = min(tl.y, br.y)
                val rawBottom = max(tl.y, br.y)
                val root = c.findRootCoordinates()
                val localTop = rawTop - oy + s.topOffsetPx
                val clipBottomLocal = visibleRect.bottom - oy
                val topExposed = visibleRect.width >= 20f * density &&
                    visibleRect.height >= 12f * density &&
                    rawTop >= visibleRect.top - 4f * density &&
                    localTop >= 4f * density &&
                    localTop <= clipBottomLocal + 2f * density
                updateBounds(
                    surface = s,
                    left = rawLeft - ox,
                    top = localTop,
                    right = rawRight - ox,
                    bottom = rawBottom - oy,
                    rootW = root.size.width.toFloat(),
                    rootH = root.size.height.toFloat(),
                    visible = topExposed,
                    density = density,
                    clipLeft = visibleRect.left - ox,
                    clipTop = visibleRect.top - oy,
                    clipRight = visibleRect.right - ox,
                    clipBottom = clipBottomLocal,
                    triggerScrollShed = triggerScrollShed,
                )
            }.onFailure {
                updateBounds(s, 0f, 0f, 0f, 0f, 0f, 0f, visible = false, density = density, triggerScrollShed = false)
            }
        }
    }

    internal fun updateBounds(
        surface: SnowSurface,
        left: Float,
        top: Float,
        right: Float,
        bottom: Float,
        rootW: Float,
        rootH: Float,
        visible: Boolean,
        density: Float,
        clipLeft: Float = left,
        clipTop: Float = top,
        clipRight: Float = right,
        clipBottom: Float = bottom,
        triggerScrollShed: Boolean = true,
    ) {
        synchronized(lock) {
            val wasPositioned = surface.positionedOnce
            val prevLeft = surface.leftPx
            val prevTop = surface.topPx
            val prevW = surface.rightPx - surface.leftPx
            val prevH = surface.bottomPx - surface.topPx
            surface.leftPx = left
            surface.topPx = top
            surface.rightPx = right
            surface.bottomPx = bottom
            surface.clipLeftPx = clipLeft
            surface.clipTopPx = clipTop
            surface.clipRightPx = clipRight
            surface.clipBottomPx = clipBottom
            surface.rootWidthPx = rootW
            surface.rootHeightPx = rootH
            surface.visible = visible
            surface.positionedOnce = true

            val sizeChanged = abs((right - left) - prevW) > 1.5f * density || abs((bottom - top) - prevH) > 1.5f * density
            // Scroll / drag shake: fast movement shakes a bit of snow loose into falling clumps!
            if (triggerScrollShed && wasPositioned && visible && !reducedMotion && !sizeChanged && surface.totalMass > 4f * density) {
                val dx = left - prevLeft
                val dy = top - prevTop
                val moveDist = hypot(dx, dy)
                val threshold = 8.5f * density
                if (moveDist > threshold && moveDist < 420f * density) {
                    val strength = ((moveDist - threshold) / (68f * density)).coerceIn(0.04f, 0.28f)
                    shedFromSurfaceLocked(
                        surface = surface,
                        strength = strength,
                        density = density,
                        baseVx = (dx * 1.8f).coerceIn(-75f * density, 75f * density),
                        baseVy = (dy * 1.2f - 14f * density).coerceIn(-90f * density, 100f * density),
                        maxParticles = 3,
                    )
                }
            }
        }
    }

    /** Tap-to-shake: knocks part of the snow off a button/card as a playful burst of clumps. */
    internal fun shakeSurface(surface: SnowSurface, density: Float, strength: Float = 0.48f) {
        if (!enabled || reducedMotion) return
        synchronized(lock) {
            if (surface.totalMass <= 1.2f * density) return
            shedFromSurfaceLocked(
                surface = surface,
                strength = strength,
                density = density,
                baseVx = 0f,
                baseVy = -58f * density,
                maxParticles = 8,
            )
        }
    }

    internal fun snapshotSurfaces(out: MutableList<SnowSurface>) {
        out.clear()
        synchronized(lock) {
            for (i in surfaceList.indices) {
                out.add(surfaceList[i])
            }
        }
    }

    /**
     * Tests if a falling flake moving from (prevY -> curY) at `cx` lands on any visible surface.
     * Returns true if the flake sank into a surface and should be respawned above the screen.
     */
    internal fun tryLandFlake(
        cx: Float,
        prevY: Float,
        curY: Float,
        radiusPx: Float,
        colorSlot: Int,
        canvasW: Float,
        canvasH: Float,
        density: Float,
    ): Boolean {
        synchronized(lock) {
            val activeLayer = effectiveActiveLayerLocked()
            val count = surfaceList.size
            for (i in 0 until count) {
                val s = surfaceList[i]
                if (!s.visible || s.alpha <= 0.02f || !isSurfaceInActiveLayerLocked(s, activeLayer)) continue
                val uLeft = s.usableLeft
                val uRight = s.usableRight
                if (cx < uLeft || cx > uRight || uRight - uLeft < 18f * density) continue

                val frac = ((cx - uLeft) / (uRight - uLeft)).coerceIn(0f, 0.999f)
                val bin = (frac * SURFACE_BINS).toInt().coerceIn(0, SURFACE_BINS - 1)
                val moundTopY = s.topPx - s.bins[bin]

                // Flake crosses the snow surface crest (or enters the top lip band).
                if (prevY <= moundTopY + 5f * density && curY >= moundTopY - 1.5f * density) {
                    if (rng.nextFloat() > s.catchChance) continue
                    depositLocked(s, bin, radiusPx * 0.36f, density)
                    spawnSinkPuffLocked(s, cx - s.leftPx, moundTopY - s.topPx, radiusPx, colorSlot)
                    return true
                }
            }
            return false
        }
    }

    internal fun stepPhysics(dtSec: Float, canvasW: Float, canvasH: Float, density: Float) {
        synchronized(lock) {
            val activeLayer = effectiveActiveLayerLocked()
            // 1. Advance sinking flakes (smoothly settling into the snow pile).
            for (i in 0 until MAX_SINK_PUFFS) {
                if (!sinkActive[i]) continue
                sinkAge[i] += dtSec
                if (sinkAge[i] >= 0.24f) {
                    sinkActive[i] = false
                    sinkSurface[i] = null
                }
            }

            // 1b. Smoothly animate visual snow height toward targetBins for gradual, organic swelling.
            val riseAlpha = (dtSec * 3.4f).coerceIn(0f, 1f)
            val fallAlpha = (dtSec * 9.5f).coerceIn(0f, 1f)
            for (si in surfaceList.indices) {
                val s = surfaceList[si]
                if (s.totalMass <= 0.01f || !isSurfaceInActiveLayerLocked(s, activeLayer)) continue
                val bins = s.bins
                val targets = s.targetBins
                for (b in 0 until SURFACE_BINS) {
                    val diff = targets[b] - bins[b]
                    if (abs(diff) > 0.01f) {
                        bins[b] += diff * (if (diff > 0f) riseAlpha else fallAlpha)
                    } else {
                        bins[b] = targets[b]
                    }
                }
            }

            // 2. Advance tumbling shed / avalanche snow clumps (gravity + re-landing on lower surfaces!).
            val gravity = 310f * density
            for (i in 0 until MAX_SHED_PARTICLES) {
                if (!shedActive[i]) continue
                val prevY = shedY[i]
                shedVy[i] += gravity * dtSec
                shedVx[i] *= (1f - 1.3f * dtSec).coerceAtLeast(0.75f)
                shedX[i] += shedVx[i] * dtSec
                shedY[i] += shedVy[i] * dtSec
                shedAlpha[i] -= 0.22f * dtSec

                if (shedY[i] > canvasH + 24f || shedX[i] < -24f || shedX[i] > canvasW + 24f || shedAlpha[i] <= 0.04f) {
                    shedActive[i] = false
                    continue
                }

                // Falling clumps can catch on a DIFFERENT button/card below!
                if (shedVy[i] > 0f) {
                    val ignoreId = shedIgnoreSurfaceId[i]
                    for (si in surfaceList.indices) {
                        val s = surfaceList[si]
                        if (!s.visible || s.id == ignoreId || s.alpha <= 0.02f || !isSurfaceInActiveLayerLocked(s, activeLayer)) continue
                        val uLeft = s.usableLeft
                        val uRight = s.usableRight
                        if (shedX[i] < uLeft || shedX[i] > uRight) continue
                        val frac = ((shedX[i] - uLeft) / (uRight - uLeft)).coerceIn(0f, 0.999f)
                        val bin = (frac * SURFACE_BINS).toInt().coerceIn(0, SURFACE_BINS - 1)
                        val moundTopY = s.topPx - s.bins[bin]
                        if (prevY <= moundTopY + 6f * density && shedY[i] >= moundTopY) {
                            depositLocked(s, bin, shedRadius[i] * 0.42f, density)
                            shedActive[i] = false
                            break
                        }
                    }
                }
            }

            // 3. Periodic bumpy sandpile relaxation + overflow avalanche when snow gets too heavy.
            relaxCounter++
            if (relaxCounter >= 3) {
                relaxCounter = 0
                val maxSlope = 1.9f * density
                for (si in surfaceList.indices) {
                    val s = surfaceList[si]
                    if (!s.visible || s.totalMass <= 0.5f || !isSurfaceInActiveLayerLocked(s, activeLayer)) continue
                    val bins = s.targetBins
                    var changed = false

                    // Gentle angle-of-repose slumping (preserves organic bumps, prevents needle spikes).
                    for (b in 0 until SURFACE_BINS - 1) {
                        val diff = bins[b] - bins[b + 1]
                        if (diff > maxSlope) {
                            val transfer = (diff - maxSlope) * 0.22f
                            bins[b] -= transfer
                            bins[b + 1] += transfer
                            changed = true
                        } else if (diff < -maxSlope) {
                            val transfer = (-diff - maxSlope) * 0.22f
                            bins[b + 1] -= transfer
                            bins[b] += transfer
                            changed = true
                        }
                    }

                    // Dynamic overflow / avalanche when a mound grows too tall or overhangs the edges!
                    val uLeft = s.usableLeft
                    val uWidth = s.usableWidth
                    if (uWidth > 16f * density) {
                        for (b in 0 until SURFACE_BINS) {
                            val isEdge = b == 0 || b == SURFACE_BINS - 1
                            val cap = if (isEdge) s.maxDepthPx * 0.72f else s.maxDepthPx
                            if (bins[b] > cap) {
                                val drop = bins[b] * (0.36f + rng.nextFloat() * 0.14f)
                                bins[b] = max(0f, bins[b] - drop)
                                if (b > 0) bins[b - 1] *= 0.88f
                                if (b < SURFACE_BINS - 1) bins[b + 1] *= 0.88f
                                changed = true
                                val px = uLeft + ((b + 0.5f) / SURFACE_BINS) * uWidth
                                val py = s.topPx - s.bins[b]
                                val dirOut = when {
                                    b == 0 -> -1f
                                    b == SURFACE_BINS - 1 -> 1f
                                    else -> if (rng.nextBoolean()) 1f else -1f
                                }
                                val clumps = 1 + rng.nextInt(2)
                                repeat(clumps) {
                                    spawnShedParticleLocked(
                                        x = px + (rng.nextFloat() - 0.5f) * 5f * density,
                                        y = py,
                                        vx = dirOut * (14f + rng.nextFloat() * 26f) * density,
                                        vy = (-10f + rng.nextFloat() * 18f) * density,
                                        radius = (1.2f + rng.nextFloat() * 1.2f) * density,
                                        ignoreSurfaceId = s.id,
                                    )
                                }
                            }
                        }
                    }

                    if (changed) s.recalcMass()
                }
            }
        }
    }

    private fun depositLocked(s: SnowSurface, bin: Int, massPx: Float, density: Float) {
        val bins = s.targetBins
        // Crisp bumpy Gaussian kernel so landings form visible organic mounds instead of flat bars.
        bins[bin] += massPx * 0.58f
        if (bin > 0) bins[bin - 1] += massPx * 0.24f
        if (bin < SURFACE_BINS - 1) bins[bin + 1] += massPx * 0.24f
        if (bin > 1) bins[bin - 2] += massPx * 0.08f
        if (bin < SURFACE_BINS - 2) bins[bin + 2] += massPx * 0.08f
        val hardCap = s.maxDepthPx * 1.22f + 0.8f * density
        for (k in max(0, bin - 2)..min(SURFACE_BINS - 1, bin + 2)) {
            if (bins[k] > hardCap) bins[k] = hardCap
        }
        s.recalcMass()
    }

    private fun shedFromSurfaceLocked(
        surface: SnowSurface,
        strength: Float,
        density: Float,
        baseVx: Float,
        baseVy: Float,
        maxParticles: Int,
    ) {
        val uLeft = surface.usableLeft
        val uWidth = surface.usableWidth
        if (uWidth <= 12f * density) return
        var spawned = 0
        for (b in 0 until SURFACE_BINS) {
            val h = surface.targetBins[b]
            if (h < 0.6f * density) continue
            val localFactor = (strength * (0.65f + rng.nextFloat() * 0.7f)).coerceIn(0.08f, 0.78f)
            val removed = h * localFactor
            surface.targetBins[b] = max(0f, h - removed)
            if (spawned < maxParticles && removed > 0.45f * density && (rng.nextFloat() < 0.60f || spawned < 2)) {
                val px = uLeft + ((b + 0.5f) / SURFACE_BINS) * uWidth
                val py = surface.topPx - surface.bins[b]
                spawnShedParticleLocked(
                    x = px + (rng.nextFloat() - 0.5f) * 4f * density,
                    y = py - 0.8f * density,
                    vx = baseVx + (rng.nextFloat() - 0.5f) * 85f * density,
                    vy = baseVy + (rng.nextFloat() - 0.5f) * 40f * density,
                    radius = (1.1f + min(1.4f, removed / density * 0.55f)) * density,
                    ignoreSurfaceId = surface.id,
                )
                spawned++
            }
        }
        surface.recalcMass()
    }

    private fun spawnShedParticleLocked(
        x: Float,
        y: Float,
        vx: Float,
        vy: Float,
        radius: Float,
        ignoreSurfaceId: Int,
    ) {
        val idx = shedCursor
        shedCursor = (shedCursor + 1) % MAX_SHED_PARTICLES
        shedActive[idx] = true
        shedX[idx] = x
        shedY[idx] = y
        shedVx[idx] = vx
        shedVy[idx] = vy
        shedRadius[idx] = radius
        shedAlpha[idx] = 0.92f
        shedColorSlot[idx] = idx % 4
        shedIgnoreSurfaceId[idx] = ignoreSurfaceId
    }

    private fun spawnSinkPuffLocked(
        surface: SnowSurface,
        relX: Float,
        offsetY: Float,
        radius: Float,
        colorSlot: Int,
    ) {
        val idx = sinkCursor
        sinkCursor = (sinkCursor + 1) % MAX_SINK_PUFFS
        sinkActive[idx] = true
        sinkSurface[idx] = surface
        sinkRelX[idx] = relX
        sinkStartOffsetY[idx] = offsetY
        sinkRadius[idx] = radius
        sinkAge[idx] = 0f
        sinkColorSlot[idx] = colorSlot
    }

    companion object {
        val Disabled = SeasonalSnowState(enabled = false, reducedMotion = false, calm = false)
    }
}

val LocalSeasonalSnowState = compositionLocalOf { SeasonalSnowState.Disabled }
val LocalSeasonalSnowLayer = compositionLocalOf { "root" }

/**
 * Isolates seasonal snow surfaces within a logical layer (such as a tab or full-screen overlay).
 *
 * - `"root"` and `"tab:*"` tag surfaces without pushing onto the overlay stack; tab switching
 *   is coordinated via [SeasonalSnowState.setActiveTab] so AnimatedContent crossfades never corrupt
 *   the stack.
 * - Any other layer ID (e.g. `"overlay:..."`) pushes onto [SeasonalSnowState.layerStack],
 *   immediately clearing transient puffs/clumps and suppressing underlying chrome and tab snow
 *   until disposed.
 */
@Composable
fun SeasonalSnowLayerScope(
    layerId: String,
    content: @Composable () -> Unit,
) {
    val state = LocalSeasonalSnowState.current
    val isOverlay = layerId != "root" && !layerId.startsWith("tab:")
    if (state.enabled && isOverlay) {
        DisposableEffect(state, layerId) {
            val token = state.pushLayer(layerId)
            onDispose { state.popLayer(token) }
        }
    }
    CompositionLocalProvider(LocalSeasonalSnowLayer provides layerId, content = content)
}

@Composable
fun ProvideSeasonalSnow(
    enabled: Boolean,
    content: @Composable () -> Unit,
) {
    val context = LocalContext.current
    val inspection = LocalInspectionMode.current
    val feel = LocalExpressiveFeel.current
    val reducedMotion = remember(context, inspection) {
        inspection ||
            android.os.Build.FINGERPRINT.equals("robolectric", ignoreCase = true) ||
            runCatching {
                android.provider.Settings.Global.getFloat(
                    context.contentResolver,
                    Settings.Global.ANIMATOR_DURATION_SCALE,
                    1f,
                ) == 0f
            }.getOrDefault(false)
    }
    val state = remember(enabled, reducedMotion, feel) {
        if (!enabled) SeasonalSnowState.Disabled
        else SeasonalSnowState(
            enabled = true,
            reducedMotion = reducedMotion,
            calm = feel == ExpressiveFeel.CALM,
        )
    }
    CompositionLocalProvider(LocalSeasonalSnowState provides state, content = content)
}

@Stable
private data class SnowPalette(
    val flakes: List<Color>,
    val capFill: Color,
    val capHighlight: Color,
    val capShade: Color,
)

private fun ColorScheme.toSnowPalette(): SnowPalette {
    val dark = background.luminance() < 0.5f
    return if (dark) {
        SnowPalette(
            flakes = listOf(
                lerp(primary, onSurface, 0.62f),
                lerp(secondary, onSurface, 0.58f),
                lerp(tertiary, onSurface, 0.60f),
                lerp(primaryContainer, onSurface, 0.72f),
            ),
            capFill = lerp(primaryContainer, onSurface, 0.70f),
            capHighlight = lerp(primary, onSurface, 0.90f),
            capShade = primary.copy(alpha = 0.30f),
        )
    } else {
        SnowPalette(
            flakes = listOf(
                lerp(primary, surfaceContainerLowest, 0.24f),
                lerp(secondary, surfaceContainerLowest, 0.20f),
                lerp(tertiary, surfaceContainerLowest, 0.24f),
                lerp(primaryContainer, primary, 0.35f),
            ),
            capFill = lerp(primaryContainer, surfaceContainerLowest, 0.64f),
            capHighlight = surfaceContainerLowest,
            capShade = primary.copy(alpha = 0.25f),
        )
    }
}

private class FlakeField(val count: Int, seed: Int = 20261225) {
    val x = FloatArray(count)
    val y = FloatArray(count)
    val depth = FloatArray(count) // 0f far .. 1f near
    val radiusDp = FloatArray(count)
    val speedFrac = FloatArray(count)
    val phase = FloatArray(count)
    val swayAmpDp = FloatArray(count)
    val swayFreq = FloatArray(count)
    val rotation = FloatArray(count)
    val rotSpeed = FloatArray(count)
    val alpha = FloatArray(count)
    val colorSlot = IntArray(count)
    val kind = IntArray(count) // 0 = circle, 1 = 4-petal M3 clover, 2 = 6-spoke crystal star

    init {
        val rng = Random(seed)
        for (i in 0 until count) {
            val z = rng.nextFloat()
            depth[i] = z
            x[i] = rng.nextFloat()
            y[i] = rng.nextFloat()
            radiusDp[i] = 1.0f + z * 1.85f
            speedFrac[i] = 0.020f + z * 0.036f
            phase[i] = rng.nextFloat() * (2f * PI.toFloat())
            swayAmpDp[i] = 4f + z * 10f
            swayFreq[i] = 0.45f + rng.nextFloat() * 0.70f
            rotation[i] = rng.nextFloat() * (2f * PI.toFloat())
            rotSpeed[i] = (rng.nextFloat() - 0.5f) * (0.6f + z * 0.9f)
            alpha[i] = 0.24f + z * 0.46f
            colorSlot[i] = i % 4
            kind[i] = when {
                z > 0.76f && i % 4 == 0 -> 2
                z > 0.42f && i % 3 == 0 -> 1
                else -> 0
            }
        }
    }

    fun step(
        dtSec: Float,
        speedScale: Float,
        timeSec: Float,
        canvasW: Float,
        canvasH: Float,
        density: Float,
        state: SeasonalSnowState,
    ) {
        val gust = sin(timeSec * 0.24f) * 0.010f
        val canCollide = canvasW > 0f && canvasH > 0f
        for (i in 0 until count) {
            val z = depth[i]
            val prevY = y[i] * canvasH
            y[i] += speedFrac[i] * speedScale * dtSec
            x[i] += gust * (0.35f + z * 0.65f) * speedScale * dtSec
            rotation[i] += rotSpeed[i] * speedScale * dtSec

            // Mid & foreground flakes actively collide with registered UI elements!
            if (canCollide && z >= 0.24f) {
                val swayPx = sin(timeSec * swayFreq[i] + phase[i]) * swayAmpDp[i] * density
                val cx = x[i] * canvasW + swayPx
                val curY = y[i] * canvasH
                if (state.tryLandFlake(cx, prevY, curY, radiusDp[i] * density, colorSlot[i], canvasW, canvasH, density)) {
                    y[i] = -0.02f - (i % 7) * 0.015f
                    x[i] = (x[i] + 0.371f * (i + 1) + timeSec * 0.07f) % 1f
                    if (x[i] < 0f) x[i] += 1f
                    continue
                }
            }

            if (y[i] > 1.04f) {
                y[i] -= 1.08f
                x[i] = (x[i] + 0.371f * (i + 1)) % 1f
                if (x[i] < 0f) x[i] += 1f
            }
            if (x[i] < -0.04f) x[i] += 1.08f
            else if (x[i] > 1.04f) x[i] -= 1.08f
        }
    }
}

/**
 * Full-screen, non-interactive Material 3 Expressive snowfall + dynamic snow accumulation overlay.
 *
 * Draws background flakes, per-element bumpy snow heightfields (only where flakes have landed),
 * sinking impact animations, tumbling shed/avalanche clumps, and foreground flakes in one Canvas.
 */
@Composable
fun SeasonalSnowOverlay(
    modifier: Modifier = Modifier,
    flakeCount: Int = 34,
) {
    val state = LocalSeasonalSnowState.current
    if (!state.enabled) return

    val colorScheme = MaterialTheme.colorScheme
    val palette = remember(colorScheme) { colorScheme.toSnowPalette() }
    val field = remember(flakeCount) { FlakeField(flakeCount) }
    val density = LocalDensity.current.density
    var frameTick by remember { mutableLongStateOf(0L) }
    val dims = remember { FloatArray(2) }
    val elapsed = remember { FloatArray(1) }
    val surfaceBuf = remember { ArrayList<SnowSurface>(48) }
    val fillPath = remember { Path() }
    val crestPath = remember { Path() }

    if (!state.reducedMotion) {
        LaunchedEffect(state, field, density) {
            var lastStepNanos = withFrameNanos { it }
            while (true) {
                val nowNanos = withFrameNanos { it }
                val elapsedNanos = nowNanos - lastStepNanos
                if (elapsedNanos < 32_000_000L) continue
                val dt = (elapsedNanos / 1_000_000_000f).coerceIn(0f, 0.06f)
                lastStepNanos = nowNanos
                val speedScale = if (state.calm) 0.68f else 1f
                elapsed[0] += dt
                val w = dims[0]
                val h = dims[1]
                field.step(dt, speedScale, elapsed[0], w, h, density, state)
                if (w > 0f && h > 0f) {
                    state.stepPhysics(dt, w, h, density)
                }
                frameTick = nowNanos
            }
        }
    }

    val calmAlphaScale = if (state.calm) 0.76f else 1f
    val reducedAlphaScale = if (state.reducedMotion) 0.58f else 1f
    val alphaScale = calmAlphaScale * reducedAlphaScale

    Canvas(
        modifier
            .fillMaxSize()
            .onGloballyPositioned { coords ->
                if (coords.isAttached) {
                    val p = coords.positionInRoot()
                    state.overlayOriginX = p.x
                    state.overlayOriginY = p.y
                }
            },
    ) {
        @Suppress("UNUSED_VARIABLE")
        val tick = frameTick
        val w = size.width
        val h = size.height
        dims[0] = w
        dims[1] = h
        if (w <= 0f || h <= 0f) return@Canvas

        val t = elapsed[0]

        // Refresh live coordinates in the draw phase (post-layout, post-scroll, post-graphicsLayer)
        // so snow caps lock cleanly to scrolling lists, scaled cards, and resized foldables.
        state.refreshLiveBounds(density, triggerScrollShed = true)

        // 1. Far background flakes (drift softly behind accumulated surfaces).
        for (i in 0 until field.count) {
            if (field.depth[i] >= 0.45f) continue
            drawFlake(field, i, w, h, t, palette, alphaScale)
        }

        // 2. Bumpy snow heightfields on registered UI surfaces in the active layer only.
        state.snapshotSurfaces(surfaceBuf)
        for (si in 0 until surfaceBuf.size) {
            val s = surfaceBuf[si]
            if (!s.visible || s.totalMass <= 0.4f || s.alpha <= 0.02f) continue
            if (!state.isSurfaceInActiveLayer(s)) continue
            val cLeft = s.clipLeftPx.coerceIn(0f, w)
            val cRight = s.clipRightPx.coerceIn(0f, w)
            val cBottom = s.clipBottomPx.coerceIn(0f, h)
            if (cRight - cLeft < 8f) continue
            val clipHoriz = cLeft > s.usableLeft + 0.5f || cRight < s.usableRight - 0.5f
            val clipVert = s.clipBottomPx < s.bottomPx - 0.5f && cBottom < s.topPx + 4f * density
            if (clipHoriz || clipVert) {
                clipRect(
                    left = cLeft,
                    top = 0f,
                    right = cRight,
                    bottom = if (clipVert) cBottom else h,
                ) {
                    drawBumpySurfaceSnow(s, palette, fillPath, crestPath)
                }
            } else {
                drawBumpySurfaceSnow(s, palette, fillPath, crestPath)
            }
        }

        // 3. Flakes actively sinking into snow surfaces.
        for (i in 0 until MAX_SINK_PUFFS) {
            if (!state.sinkActive[i]) continue
            val s = state.sinkSurface[i] ?: continue
            if (!s.visible || s.alpha <= 0.02f || !state.isSurfaceInActiveLayer(s)) continue
            val p = (state.sinkAge[i] / 0.24f).coerceIn(0f, 1f)
            val cx = s.leftPx + state.sinkRelX[i]
            val cy = s.topPx + state.sinkStartOffsetY[i] + p * 3.2.dp.toPx()
            val r = state.sinkRadius[i] * (1f - p * 0.52f)
            val color = palette.flakes[state.sinkColorSlot[i]].copy(alpha = (1f - p) * 0.85f * s.alpha)
            drawCircle(color = color, radius = r, center = Offset(cx, cy))
        }

        // 4. Tumbling shed / avalanche / scroll-shaken snow clumps.
        for (i in 0 until MAX_SHED_PARTICLES) {
            if (!state.shedActive[i]) continue
            val a = state.shedAlpha[i].coerceIn(0f, 1f)
            val color = lerp(palette.capFill, palette.flakes[state.shedColorSlot[i]], 0.35f).copy(alpha = a)
            drawCircle(color = color, radius = state.shedRadius[i], center = Offset(state.shedX[i], state.shedY[i]))
        }

        // 5. Mid & foreground flakes.
        for (i in 0 until field.count) {
            if (field.depth[i] < 0.45f) continue
            drawFlake(field, i, w, h, t, palette, alphaScale)
        }
    }
}

private fun DrawScope.drawFlake(
    field: FlakeField,
    i: Int,
    w: Float,
    h: Float,
    t: Float,
    palette: SnowPalette,
    alphaScale: Float,
) {
    val swayPx = sin(t * field.swayFreq[i] + field.phase[i]) * field.swayAmpDp[i].dp.toPx()
    val cx = field.x[i] * w + swayPx
    val cy = field.y[i] * h
    val r = field.radiusDp[i].dp.toPx()
    if (cx < -r * 2f || cx > w + r * 2f || cy < -r * 2f || cy > h + r * 2f) return

    val baseColor = palette.flakes[field.colorSlot[i]]
    val a = (field.alpha[i] * alphaScale).coerceIn(0f, 1f)
    val color = baseColor.copy(alpha = a)
    when (field.kind[i]) {
        0 -> drawCircle(color = color, radius = r, center = Offset(cx, cy))
        1 -> drawCloverFlake(cx, cy, r * 1.15f, field.rotation[i], color)
        else -> drawCrystalFlake(cx, cy, r * 1.3f, field.rotation[i], color)
    }
}

private fun DrawScope.drawBumpySurfaceSnow(
    s: SnowSurface,
    palette: SnowPalette,
    fillPath: Path,
    crestPath: Path,
) {
    val uLeft = s.usableLeft
    val uWidth = s.usableWidth
    if (uWidth < 14.dp.toPx()) return

    val binW = uWidth / SURFACE_BINS
    val bins = s.bins
    val minDraw = 0.35.dp.toPx()
    val maxDrape = 2.1.dp.toPx()
    val shadeShift = 0.7.dp.toPx()
    val baseEdgeY = s.topPx + 0.5.dp.toPx()

    // Draw only contiguous segments where flakes have actually landed — bare everywhere else!
    var b = 0
    while (b < SURFACE_BINS) {
        while (b < SURFACE_BINS && bins[b] < minDraw) b++
        if (b >= SURFACE_BINS) break
        val start = b
        while (b < SURFACE_BINS && bins[b] >= minDraw) b++
        val end = b - 1

        val segLeftX = (uLeft + start * binW - binW * 0.25f).coerceAtLeast(uLeft)
        val segRightX = (uLeft + (end + 1) * binW + binW * 0.25f).coerceAtMost(uLeft + uWidth)

        fillPath.reset()
        crestPath.reset()

        fillPath.moveTo(segLeftX, baseEdgeY)
        crestPath.moveTo(segLeftX + binW * 0.15f, baseEdgeY - 0.3f)

        var prevX = segLeftX
        var prevY = baseEdgeY
        var maxSegH = 0f

        for (i in start..end) {
            val h = bins[i]
            if (h > maxSegH) maxSegH = h
            // Organic micro-bumpiness per column so drifts look pillowy and natural.
            val bump = 0.88f + 0.24f * sin(i * 2.15f + s.seed * 0.7f)
            val px = uLeft + (i + 0.5f) * binW
            val py = s.topPx - h * bump
            val midX = (prevX + px) * 0.5f
            val midY = (prevY + py) * 0.5f
            fillPath.quadraticTo(prevX, prevY, midX, midY)
            if (i == start) {
                crestPath.moveTo(midX, midY)
            } else {
                crestPath.quadraticTo(prevX, prevY, midX, midY)
            }
            prevX = px
            prevY = py
        }
        fillPath.quadraticTo(prevX, prevY, segRightX, baseEdgeY)
        crestPath.quadraticTo(prevX, prevY, (prevX + segRightX) * 0.5f, (prevY + baseEdgeY) * 0.5f)

        // Soft scalloped snow lip hugging gently onto the top rim of the element.
        var backX = segRightX
        var backY = baseEdgeY
        for (i in end downTo start) {
            val drape = min(maxDrape, bins[i] * 0.44f) * (0.78f + 0.30f * cos(i * 1.9f + s.seed))
            val px = uLeft + (i + 0.5f) * binW
            val py = s.topPx + drape
            val midX = (backX + px) * 0.5f
            val midY = (backY + py) * 0.5f
            fillPath.quadraticTo(backX, backY, midX, midY)
            backX = px
            backY = py
        }
        fillPath.quadraticTo(backX, backY, segLeftX, baseEdgeY)
        fillPath.close()

        val densityAlpha = (maxSegH / (2.4.dp.toPx())).coerceIn(0.35f, 1f) * s.alpha.coerceIn(0f, 1f)

        drawContext.canvas.save()
        drawContext.transform.translate(0f, shadeShift)
        drawPath(fillPath, color = palette.capShade.copy(alpha = palette.capShade.alpha * densityAlpha))
        drawContext.canvas.restore()

        drawPath(fillPath, color = palette.capFill.copy(alpha = 0.94f * densityAlpha))

        drawPath(
            path = crestPath,
            color = palette.capHighlight.copy(alpha = 0.68f * densityAlpha),
            style = Stroke(width = (1.2.dp.toPx() * densityAlpha).coerceAtLeast(0.75f), cap = StrokeCap.Round),
        )
    }
}

private fun DrawScope.drawCloverFlake(cx: Float, cy: Float, radius: Float, angleRad: Float, color: Color) {
    val petalOffset = radius * 0.44f
    val petalRadius = radius * 0.52f
    val c = cos(angleRad)
    val s = sin(angleRad)
    drawCircle(color, petalRadius, Offset(cx + c * petalOffset, cy + s * petalOffset))
    drawCircle(color, petalRadius, Offset(cx - c * petalOffset, cy - s * petalOffset))
    drawCircle(color, petalRadius, Offset(cx - s * petalOffset, cy + c * petalOffset))
    drawCircle(color, petalRadius, Offset(cx + s * petalOffset, cy - c * petalOffset))
}

private fun DrawScope.drawCrystalFlake(cx: Float, cy: Float, radius: Float, angleRad: Float, color: Color) {
    val strokeWidth = (radius * 0.34f).coerceAtLeast(1.4f)
    for (arm in 0 until 3) {
        val a = angleRad + arm * (PI.toFloat() / 3f)
        val dx = cos(a) * radius
        val dy = sin(a) * radius
        drawLine(
            color = color,
            start = Offset(cx - dx, cy - dy),
            end = Offset(cx + dx, cy + dy),
            strokeWidth = strokeWidth,
            cap = StrokeCap.Round,
        )
    }
    drawCircle(color = color, radius = strokeWidth * 0.72f, center = Offset(cx, cy))
}

/**
 * Registers this UI element (button, pill, bento card, logo, settings box, etc.) as a live
 * physical snow-catching surface.
 *
 * Snow only builds up where falling flakes actually land, forms bumpy organic drifts, overflows
 * dynamically when heavy, sheds clumps when scrolled quickly, and shakes loose on tap ([shedVersion]).
 */
@Composable
fun Modifier.seasonalSnowCap(
    cornerInset: Dp = 14.dp,
    maxHeight: Dp = 4.2.dp,
    shedVersion: Int = 0,
    seedBias: Int = 0,
    catchChance: Float = 0.52f,
    topOffset: Dp = 0.dp,
    alpha: Float = 1f,
): Modifier {
    val state = LocalSeasonalSnowState.current
    if (!state.enabled) return this

    val layerId = LocalSeasonalSnowLayer.current
    val density = LocalDensity.current.density
    val insetPx = cornerInset.value * density
    val maxDepthPx = maxHeight.value * density
    val topOffsetPx = topOffset.value * density
    val surface = remember(state, seedBias) {
        state.registerSurface(
            insetPx = insetPx,
            maxDepthPx = maxDepthPx,
            catchChance = catchChance,
            seed = seedBias,
            topOffsetPx = topOffsetPx,
            alpha = alpha,
            layerId = layerId,
        )
    }

    SideEffect {
        surface.alpha = alpha
        if (surface.layerId != layerId) {
            state.setSurfaceLayer(surface, layerId)
        }
    }

    DisposableEffect(state, surface) {
        onDispose { state.unregisterSurface(surface) }
    }

    var lastHandledShed by remember(state, surface) { mutableIntStateOf(shedVersion) }
    LaunchedEffect(state, surface, shedVersion) {
        if (shedVersion != lastHandledShed) {
            lastHandledShed = shedVersion
            state.shakeSurface(surface, density, strength = 0.55f)
        }
    }

    return this.onGloballyPositioned { coords ->
        surface.coords = if (coords.isAttached) coords else null
        surface.insetPx = insetPx
        surface.maxDepthPx = maxDepthPx
        surface.catchChance = catchChance
        surface.topOffsetPx = topOffsetPx
        surface.alpha = alpha
        surface.boundsDirty = true
        if (!coords.isAttached || alpha <= 0.02f) {
            state.updateBounds(
                surface = surface,
                left = 0f,
                top = 0f,
                right = 0f,
                bottom = 0f,
                rootW = 0f,
                rootH = 0f,
                visible = false,
                density = density,
                triggerScrollShed = false,
            )
        }
    }
}
