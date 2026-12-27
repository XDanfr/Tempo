package cc.xdan.tempo.widgets

import android.appwidget.AppWidgetManager
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.RadioButtonUnchecked
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.Action
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.GlanceAppWidget
import androidx.glance.appwidget.action.actionSendBroadcast
import androidx.glance.appwidget.action.actionStartActivity
import androidx.glance.appwidget.appWidgetBackground
import androidx.glance.appwidget.compose
import androidx.glance.appwidget.provideContent
import androidx.glance.layout.Alignment
import androidx.glance.layout.Box
import androidx.glance.layout.Column
import androidx.glance.layout.ContentScale
import androidx.glance.layout.Row
import androidx.glance.layout.Spacer
import androidx.glance.layout.fillMaxHeight
import androidx.glance.layout.fillMaxSize
import androidx.glance.layout.fillMaxWidth
import androidx.glance.layout.height
import androidx.glance.layout.padding
import androidx.glance.layout.size
import androidx.glance.layout.width
import androidx.glance.layout.wrapContentSize
import androidx.glance.semantics.contentDescription
import androidx.glance.semantics.semantics
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import cc.xdan.tempo.MainActivity
import cc.xdan.tempo.R
import kotlin.math.roundToInt

/**
 * Sole production widget renderer using Jetpack Glance.
 *
 * Consumes only [WidgetRenderModel] and [WidgetResolvedPalette], keeping schedule logic and
 * state mapping completely decoupled so Remote Compose can be swapped in later without refactoring.
 */
internal suspend fun renderWidgetRemoteViews(
    context: Context,
    model: WidgetRenderModel,
    palette: WidgetResolvedPalette,
    scheme: ColorScheme,
    dark: Boolean,
    useSubjectAccents: Boolean,
    interactive: Boolean = true,
): RemoteViews = TempoGlanceSnapshotWidget(
    model = model,
    palette = palette,
    scheme = scheme,
    dark = dark,
    useSubjectAccents = useSubjectAccents,
    interactive = interactive,
).compose(
    context = context,
    size = DpSize(model.sizeSpec.widthDp.dp, model.sizeSpec.heightDp.dp),
)

private enum class SurfaceSlot {
    OUTER_SHELL,
    COMPACT_SINGLE,
    COMPACT_START,
    COMPACT_END,
    TILE_SINGLE,
    TILE_START,
    TILE_END,
    TILE_TOP,
    TILE_MIDDLE,
    TILE_BOTTOM,
}

private class TempoGlanceSnapshotWidget(
    private val model: WidgetRenderModel,
    private val palette: WidgetResolvedPalette,
    private val scheme: ColorScheme,
    private val dark: Boolean,
    private val useSubjectAccents: Boolean,
    private val interactive: Boolean,
) : GlanceAppWidget() {

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val rootModifier = GlanceModifier
                .fillMaxSize()
                .appWidgetBackground()
                .maybeClickable(context, model.snapshot.primaryAction)

            when (model) {
                is WidgetRenderModel.Compact -> CompactWidget(context, model, rootModifier)
                is WidgetRenderModel.Square -> SquareWidget(context, model, rootModifier)
                is WidgetRenderModel.Wide -> WideWidget(context, model, rootModifier)
                is WidgetRenderModel.Expanded -> ExpandedWidget(context, model, rootModifier)
            }
        }
    }

    private fun GlanceModifier.maybeClickable(context: Context, action: WidgetAction): GlanceModifier =
        if (!interactive) this else clickable(toGlanceAction(context, action))

    private fun toGlanceAction(context: Context, action: WidgetAction): Action = when (action) {
        is WidgetAction.OpenApp -> {
            val uri = Uri.Builder()
                .scheme("tempo")
                .authority("widget")
                .appendPath("open")
                .appendQueryParameter("tt", action.timetableId.orEmpty())
                .appendQueryParameter("dest", action.destination.name)
                .appendQueryParameter("date", action.dateIso.orEmpty())
                .build()
            val intent = Intent(context, MainActivity::class.java).apply {
                data = uri
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP or Intent.FLAG_ACTIVITY_SINGLE_TOP
                putExtra("widgetTimetableId", action.timetableId)
                putExtra("openDestination", action.destination.name)
                if (action.dateIso != null) putExtra("openScheduleDate", action.dateIso)
            }
            actionStartActivity(intent)
        }

        is WidgetAction.OpenConfigure -> {
            val intent = Intent(context, WidgetConfigureActivity::class.java).apply {
                data = Uri.parse("tempo://widget/configure/${action.appWidgetId}")
                flags = Intent.FLAG_ACTIVITY_NEW_TASK
                putExtra(AppWidgetManager.EXTRA_APPWIDGET_ID, action.appWidgetId)
            }
            actionStartActivity(intent)
        }

        is WidgetAction.ToggleCheckIn -> {
            val intent = Intent(context, WidgetActionReceiver::class.java).apply {
                this.action = WidgetActionReceiver.ACTION_TOGGLE_CHECK_IN
                data = Uri.parse("tempo://widget/checkin/${action.timetableId}/${action.dateIso}/${action.sessionId}")
                putExtra(WidgetActionReceiver.EXTRA_TIMETABLE_ID, action.timetableId)
                putExtra(WidgetActionReceiver.EXTRA_SESSION_ID, action.sessionId)
                putExtra(WidgetActionReceiver.EXTRA_DATE_ISO, action.dateIso)
                putExtra(WidgetActionReceiver.EXTRA_TARGET_CHECKED_IN, action.targetCheckedIn)
            }
            actionSendBroadcast(intent)
        }
    }

    @Composable
    private fun Label(
        context: Context,
        text: String,
        color: Color,
        sp: Int = 12,
        bold: Boolean = false,
        maxLines: Int = 1,
        align: TextAlign = TextAlign.Start,
        modifier: GlanceModifier = GlanceModifier,
    ) {
        val layoutRes = when {
            bold && align == TextAlign.Center -> R.layout.widget_label_bold_center
            bold -> R.layout.widget_label_bold_start
            align == TextAlign.Center -> R.layout.widget_label_medium_center
            else -> R.layout.widget_label_medium_start
        }
        val remoteViews = RemoteViews(context.packageName, layoutRes).apply {
            setTextViewText(R.id.widget_label, text)
            setTextColor(R.id.widget_label, color.toArgb())
            setTextViewTextSize(R.id.widget_label, TypedValue.COMPLEX_UNIT_SP, sp.toFloat())
            setInt(R.id.widget_label, "setMaxLines", maxLines)
        }
        AndroidRemoteViews(
            remoteViews = remoteViews,
            modifier = GlanceModifier.wrapContentSize().then(modifier),
        )
    }

    @Composable
    private fun VectorImg(
        vector: ImageVector,
        tint: Color,
        dpSize: Int,
        modifier: GlanceModifier = GlanceModifier,
    ) {
        Image(
            provider = ImageProvider(WidgetGraphics.vectorIcon(vector, tint)),
            contentDescription = null,
            modifier = modifier.size(dpSize.dp),
        )
    }

    @Composable
    private fun SymbolIcon(
        accent: WidgetAccent,
        tint: Color,
        dpSize: Int,
        modifier: GlanceModifier = GlanceModifier,
    ) {
        val vector = WidgetGraphics.symbolVector(accent) ?: return
        VectorImg(vector, tint, dpSize, modifier)
    }

    @Composable
    private fun SurfaceBox(
        context: Context,
        slot: SurfaceSlot,
        fill: Color,
        strokeColor: Color? = null,
        dashedStroke: Boolean = false,
        modifier: GlanceModifier = GlanceModifier,
        content: @Composable () -> Unit,
    ) {
        val rtl = context.resources.configuration.layoutDirection == View.LAYOUT_DIRECTION_RTL
        val resolvedSlot = if (!rtl) {
            slot
        } else {
            when (slot) {
                SurfaceSlot.COMPACT_START -> SurfaceSlot.COMPACT_END
                SurfaceSlot.COMPACT_END -> SurfaceSlot.COMPACT_START
                SurfaceSlot.TILE_START -> SurfaceSlot.TILE_END
                SurfaceSlot.TILE_END -> SurfaceSlot.TILE_START
                else -> slot
            }
        }
        val fillRes = when (resolvedSlot) {
            SurfaceSlot.OUTER_SHELL -> R.drawable.widget_outer_surface
            SurfaceSlot.COMPACT_SINGLE -> R.drawable.widget_compact_single
            SurfaceSlot.COMPACT_START -> R.drawable.widget_compact_start
            SurfaceSlot.COMPACT_END -> R.drawable.widget_compact_end
            SurfaceSlot.TILE_SINGLE -> R.drawable.widget_tile_single
            SurfaceSlot.TILE_START -> R.drawable.widget_tile_start
            SurfaceSlot.TILE_END -> R.drawable.widget_tile_end
            SurfaceSlot.TILE_TOP -> R.drawable.widget_tile_top
            SurfaceSlot.TILE_MIDDLE -> R.drawable.widget_tile_middle
            SurfaceSlot.TILE_BOTTOM -> R.drawable.widget_tile_bottom
        }
        val strokeRes = if (strokeColor == null) {
            null
        } else {
            when (resolvedSlot) {
                SurfaceSlot.COMPACT_START -> R.drawable.widget_compact_start_stroke
                SurfaceSlot.COMPACT_END -> R.drawable.widget_compact_end_stroke
                SurfaceSlot.TILE_START -> R.drawable.widget_tile_start_stroke
                SurfaceSlot.TILE_END -> R.drawable.widget_tile_end_stroke
                SurfaceSlot.TILE_SINGLE -> if (dashedStroke) R.drawable.widget_tile_single_dashed else null
                SurfaceSlot.TILE_TOP -> if (dashedStroke) R.drawable.widget_tile_top_dashed else null
                SurfaceSlot.TILE_MIDDLE -> if (dashedStroke) R.drawable.widget_tile_middle_dashed else null
                SurfaceSlot.TILE_BOTTOM -> if (dashedStroke) R.drawable.widget_tile_bottom_dashed else null
                else -> null
            }
        }
        Box(modifier) {
            Image(
                provider = ImageProvider(fillRes),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
                contentScale = ContentScale.FillBounds,
                colorFilter = ColorFilter.tint(ColorProvider(fill)),
            )
            if (strokeRes != null && strokeColor != null) {
                Image(
                    provider = ImageProvider(strokeRes),
                    contentDescription = null,
                    modifier = GlanceModifier.fillMaxSize(),
                    contentScale = ContentScale.FillBounds,
                    colorFilter = ColorFilter.tint(ColorProvider(strokeColor)),
                )
            }
            content()
        }
    }

    @Composable
    private fun WavyCircularBadge(
        context: Context,
        accent: WidgetAccent,
        seed: String,
        progress: Float?,
        sizeDp: Int,
        a11yLabel: String?,
    ) {
        val density = context.resources.displayMetrics.density
        val sizePx = (sizeDp * density).toInt()
        val semanticsMod = if (a11yLabel != null) {
            GlanceModifier.semantics { contentDescription = a11yLabel }
        } else {
            GlanceModifier
        }
        Box(
            modifier = GlanceModifier.size(sizeDp.dp).then(semanticsMod),
            contentAlignment = Alignment.Center,
        ) {
            if (progress != null) {
                val bmp = WidgetGraphics.wavyCircularProgress(
                    sizePx = sizePx,
                    progress = progress,
                    activeColor = palette.progressIndicator,
                    trackColor = palette.progressTrack,
                    strokeWidthPx = 3.2f * density,
                    wavelengthPx = 11f * density,
                    amplitudePx = 1.6f * density,
                )
                Image(
                    provider = ImageProvider(bmp),
                    contentDescription = null,
                    modifier = GlanceModifier.fillMaxSize(),
                )
            } else {
                val medallion = WidgetGraphics.subjectMedallionBitmap(
                    sizePx = sizePx,
                    seed = seed,
                    fill = palette.pillChipFill,
                )
                Image(
                    provider = ImageProvider(medallion),
                    contentDescription = null,
                    modifier = GlanceModifier.fillMaxSize(),
                )
            }
            SymbolIcon(accent, palette.onHeroContainer, (sizeDp * 0.45f).toInt().coerceAtLeast(16))
        }
    }

    @Composable
    private fun WavyLinearBar(
        context: Context,
        progress: Float,
        widthDp: Float,
        heightDp: Int = 10,
        a11yLabel: String?,
    ) {
        val density = context.resources.displayMetrics.density
        val bmp = WidgetGraphics.wavyLinearProgress(
            widthPx = (widthDp * density).roundToInt(),
            heightPx = (heightDp * density).roundToInt(),
            progress = progress,
            activeColor = palette.progressIndicator,
            trackColor = palette.progressTrack,
            strokeWidthPx = 2.8f * density,
            wavelengthPx = 14f * density,
            amplitudePx = 1.8f * density,
        )
        val semanticsMod = if (a11yLabel != null) {
            GlanceModifier.semantics { contentDescription = a11yLabel }
        } else {
            GlanceModifier
        }
        Image(
            provider = ImageProvider(bmp),
            contentDescription = null,
            modifier = GlanceModifier.fillMaxWidth().height(heightDp.dp).then(semanticsMod),
            contentScale = ContentScale.FillBounds,
        )
    }

    @Composable
    private fun InfoChip(
        context: Context,
        icon: ImageVector,
        label: String,
    ) {
        val pillWidthDp = WidgetGraphics.measurePillWidthDp(
            context = context,
            text = label,
            textSp = 11f,
            iconDp = 12f,
            gapDp = 4f,
            horizontalPaddingDp = 8f,
            bold = false,
        )
        Box(
            modifier = GlanceModifier.width(pillWidthDp.dp).height(22.dp),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                provider = ImageProvider(R.drawable.widget_shape_pill),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
                contentScale = ContentScale.FillBounds,
                colorFilter = ColorFilter.tint(ColorProvider(palette.pillChipFill)),
            )
            Row(
                modifier = GlanceModifier.padding(horizontal = 8.dp),
                verticalAlignment = Alignment.Vertical.CenterVertically,
            ) {
                VectorImg(icon, palette.onPillChip, 12)
                Spacer(GlanceModifier.width(4.dp))
                Label(context = context, text = label, color = palette.onPillChip, sp = 11)
            }
        }
    }

    @Composable
    private fun StreakPill(context: Context, streak: WidgetStreakBadge, compact: Boolean = false) {
        val (fill, ink) = when {
            streak.paused -> palette.streakPausedFill to palette.onStreakPaused
            streak.checkedToday -> palette.streakCheckedFill to palette.onStreakChecked
            else -> palette.streakPendingFill to palette.onStreakPending
        }
        val showMultiplier = !compact && streak.multiplier > 1f
        val text = if (showMultiplier) "${streak.days} ×${"%.1f".format(streak.multiplier)}" else "${streak.days}"
        val pillHeight = streakPillHeightDp(compact = compact, safeFontScale = model.sizeSpec.safeFontScale)
        val iconDp = if (compact) 12f else 14f
        val hPadDp = if (compact) 7f else 9f
        val textSp = if (compact) 11f else 12f
        val pillWidthDp = WidgetGraphics.measurePillWidthDp(
            context = context,
            text = text,
            textSp = textSp,
            iconDp = iconDp,
            gapDp = 3f,
            horizontalPaddingDp = hPadDp,
            bold = true,
        )
        Box(
            modifier = GlanceModifier
                .width(pillWidthDp.dp)
                .height(pillHeight.dp)
                .semantics { contentDescription = "${streak.days} day streak" },
            contentAlignment = Alignment.Center,
        ) {
            Image(
                provider = ImageProvider(R.drawable.widget_shape_pill),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
                contentScale = ContentScale.FillBounds,
                colorFilter = ColorFilter.tint(ColorProvider(fill)),
            )
            Row(
                modifier = GlanceModifier.padding(horizontal = hPadDp.dp),
                verticalAlignment = Alignment.Vertical.CenterVertically,
            ) {
                VectorImg(Icons.Outlined.LocalFireDepartment, ink, iconDp.toInt())
                Spacer(GlanceModifier.width(3.dp))
                Label(context = context, text = text, color = ink, sp = textSp.toInt(), bold = true)
            }
        }
    }

    @Composable
    private fun CheckInPill(context: Context, checkIn: WidgetCheckInState, subjectTitle: String) {
        val fill = if (checkIn.checkedIn) palette.checkInCheckedFill else palette.checkInUncheckedFill
        val ink = if (checkIn.checkedIn) palette.onCheckInChecked else palette.onCheckInUnchecked
        val icon = if (checkIn.checkedIn) Icons.Outlined.CheckCircle else Icons.Outlined.RadioButtonUnchecked
        val label = if (checkIn.checkedIn) "Checked in" else "Check in"
        val a11y = if (checkIn.checkedIn) "Checked in to $subjectTitle" else "Check in to $subjectTitle"
        val pillHeight = checkInPillHeightDp(model.sizeSpec.safeFontScale)
        val pillWidthDp = WidgetGraphics.measurePillWidthDp(
            context = context,
            text = label,
            textSp = 11f,
            iconDp = 14f,
            gapDp = 5f,
            horizontalPaddingDp = 10f,
            bold = true,
        )
        Box(
            modifier = GlanceModifier
                .width(pillWidthDp.dp)
                .height(pillHeight.dp)
                .semantics { contentDescription = a11y }
                .maybeClickable(context, checkIn.action),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                provider = ImageProvider(R.drawable.widget_shape_pill),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
                contentScale = ContentScale.FillBounds,
                colorFilter = ColorFilter.tint(ColorProvider(fill)),
            )
            Row(
                modifier = GlanceModifier.padding(horizontal = 10.dp),
                verticalAlignment = Alignment.Vertical.CenterVertically,
            ) {
                VectorImg(icon, ink, 14)
                Spacer(GlanceModifier.width(5.dp))
                Label(context = context, text = label, color = ink, sp = 11, bold = true)
            }
        }
    }

    @Composable
    private fun DurationView(
        context: Context,
        text: String,
        ink: Color,
        widthDp: Float,
        heightDp: Float,
        maxSp: Float,
        align: TextAlign = TextAlign.Center,
    ) {
        val safeW = widthDp.coerceAtLeast(16f)
        val safeH = heightDp.coerceAtLeast(14f)
        val sp = WidgetGraphics.fittedDurationSp(context, text, safeW, safeH, maxSp)
        val layoutRes = if (align == TextAlign.Start) {
            R.layout.widget_duration_start
        } else {
            R.layout.widget_duration
        }
        val remoteViews = RemoteViews(context.packageName, layoutRes).apply {
            setTextViewText(R.id.widget_duration, text.replace(' ', '\u00A0'))
            setTextColor(R.id.widget_duration, ink.toArgb())
            setTextViewTextSize(R.id.widget_duration, TypedValue.COMPLEX_UNIT_SP, sp)
        }
        AndroidRemoteViews(
            remoteViews = remoteViews,
            modifier = GlanceModifier.wrapContentSize(),
        )
    }

    private fun countdownColors(style: CountdownVisualStyle): Triple<Color, Color, Color?> = when (style) {
        CountdownVisualStyle.SOLID_ACTIVE -> Triple(palette.countdownContainer, palette.onCountdownContainer, null)
        CountdownVisualStyle.OUTLINED_UPCOMING -> Triple(palette.upcomingContainer, palette.onUpcomingContainer, palette.upcomingStroke)
        CountdownVisualStyle.CALM_FREE -> Triple(palette.freeContainer, palette.onFreeContainer, palette.freeStroke)
    }

    @Composable
    private fun CompactWidget(context: Context, m: WidgetRenderModel.Compact, modifier: GlanceModifier) {
        val snap = m.snapshot
        val countdown = snap.countdown
        val height = m.sizeSpec.heightDp
        val width = m.sizeSpec.widthDp

        if (m.splitMode && countdown != null) {
            val endWidth = (width * 0.40f).coerceIn(88f, 152f)
            val inset = if (height < 64f) 10 else 14
            val (endFill, endInk, endStroke) = countdownColors(countdown.visualStyle)
            Row(modifier) {
                SurfaceBox(
                    context = context,
                    slot = SurfaceSlot.COMPACT_START,
                    fill = palette.heroContainer,
                    modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                ) {
                    Column(
                        modifier = GlanceModifier.fillMaxSize().padding(horizontal = inset.dp, vertical = 8.dp),
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        if (m.showStatus || (m.showStreak && snap.streak != null)) {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                if (m.showStatus) {
                                    Label(
                                        context = context,
                                        text = snap.statusLabel,
                                        color = palette.heroSubtleInk,
                                        sp = 11,
                                        bold = true,
                                        modifier = GlanceModifier.defaultWeight(),
                                    )
                                }
                                if (m.showStreak && snap.streak != null) {
                                    StreakPill(context, snap.streak, compact = true)
                                }
                            }
                        }
                        Row(verticalAlignment = Alignment.Vertical.CenterVertically) {
                            if (snap.showIcons && WidgetGraphics.symbolVector(snap.accent) != null) {
                                SymbolIcon(snap.accent, palette.onHeroContainer, 15)
                                Spacer(GlanceModifier.width(5.dp))
                            }
                            Label(
                                context = context,
                                text = snap.title,
                                color = palette.onHeroContainer,
                                sp = if (height >= 76f) 17 else 15,
                                bold = true,
                                maxLines = m.maxTitleLines,
                            )
                        }
                        if (m.showLocation && snap.location != null) {
                            Label(context = context, text = snap.location, color = palette.heroSubtleInk, sp = 11)
                        }
                        if (m.showProgress && countdown.progress != null) {
                            Spacer(GlanceModifier.height(4.dp))
                            WavyLinearBar(
                                context = context,
                                progress = countdown.progress,
                                widthDp = (width - endWidth - inset * 2f - 8f).coerceAtLeast(60f),
                                heightDp = 8,
                                a11yLabel = snap.progressAccessibilityLabel,
                            )
                        }
                    }
                }
                Spacer(GlanceModifier.width(WidgetShapeRules.GAP.dp))
                SurfaceBox(
                    context = context,
                    slot = SurfaceSlot.COMPACT_END,
                    fill = endFill,
                    strokeColor = endStroke,
                    modifier = GlanceModifier
                        .width(endWidth.dp)
                        .fillMaxHeight()
                        .semantics { contentDescription = countdown.accessibilityDescription },
                ) {
                    val timerHeight = (height - 34f).coerceIn(18f, 42f)
                    Column(
                        modifier = GlanceModifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 6.dp),
                        horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        DurationView(
                            context = context,
                            text = countdown.formatted,
                            ink = endInk,
                            widthDp = endWidth - 16f,
                            heightDp = timerHeight,
                            maxSp = if (height >= 76f) 28f else 22f,
                        )
                        Label(context = context, text = countdown.unitLabel, color = endInk, sp = 11, bold = true)
                    }
                }
            }
        } else {
            val hPad = if (height < 64f) 14 else 16
            val vPad = if (height < 64f) 6 else 10
            SurfaceBox(
                context = context,
                slot = SurfaceSlot.COMPACT_SINGLE,
                fill = palette.heroContainer,
                modifier = modifier,
            ) {
                Row(
                    modifier = GlanceModifier.fillMaxSize().padding(horizontal = hPad.dp, vertical = vPad.dp),
                    verticalAlignment = Alignment.Vertical.CenterVertically,
                ) {
                    val timerBoxWidth = (width - hPad * 2f - if (m.showStreak) 64f else 0f).coerceAtLeast(64f)
                    val timerBoxHeight = (height - vPad * 2f - 22f).coerceIn(14f, 30f)
                    Column(
                        modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        Row(verticalAlignment = Alignment.Vertical.CenterVertically) {
                            if (snap.showIcons && WidgetGraphics.symbolVector(snap.accent) != null) {
                                SymbolIcon(snap.accent, palette.onHeroContainer, 14)
                                Spacer(GlanceModifier.width(5.dp))
                            }
                            Label(
                                context = context,
                                text = snap.title,
                                color = palette.onHeroContainer,
                                sp = if (height < 52f) 13 else if (height >= 72f) 17 else 15,
                                bold = true,
                                maxLines = if (countdown == null) m.maxTitleLines else 1,
                            )
                        }
                        if (countdown != null) {
                            Spacer(GlanceModifier.height(2.dp))
                            DurationView(
                                context = context,
                                text = countdown.inlineText,
                                ink = palette.onHeroContainer,
                                widthDp = timerBoxWidth,
                                heightDp = timerBoxHeight,
                                maxSp = if (height >= 72f) 18f else 14f,
                                align = TextAlign.Start,
                            )
                        } else if (m.fallbackDetail != null) {
                            Label(context = context, text = m.fallbackDetail, color = palette.heroSubtleInk, sp = 11)
                        }
                    }
                    if (m.showStreak && snap.streak != null) {
                        Spacer(GlanceModifier.width(8.dp))
                        StreakPill(context, snap.streak, compact = height < 68f)
                    }
                }
            }
        }
    }

    @Composable
    private fun SquareWidget(context: Context, m: WidgetRenderModel.Square, modifier: GlanceModifier) {
        val snap = m.snapshot
        val countdown = snap.countdown
        val height = m.sizeSpec.heightDp
        val density = context.resources.displayMetrics.density
        val cookieDp = m.cookieSizeDp.toFloat()

        SurfaceBox(
            context = context,
            slot = SurfaceSlot.OUTER_SHELL,
            fill = palette.heroContainer,
            modifier = modifier,
        ) {
            Column(
                modifier = GlanceModifier.fillMaxSize().padding(14.dp),
                horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                verticalAlignment = Alignment.Vertical.CenterVertically,
            ) {
                Label(
                    context = context,
                    text = snap.statusLabel,
                    color = palette.accentInk,
                    sp = 11,
                    bold = true,
                )
                // Subject icon sits inline beside the subject name for immediate visual pairing.
                Row(
                    modifier = GlanceModifier.padding(top = 2.dp),
                    verticalAlignment = Alignment.Vertical.CenterVertically,
                    horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                ) {
                    if (m.showHeaderIcon && WidgetGraphics.symbolVector(snap.accent) != null) {
                        SymbolIcon(snap.accent, palette.footerInk, 18)
                        Spacer(GlanceModifier.width(6.dp))
                    }
                    Label(
                        context = context,
                        text = snap.title,
                        color = palette.footerInk,
                        sp = if (height >= 185f) 18 else 16,
                        bold = true,
                        maxLines = m.maxTitleLines,
                        align = TextAlign.Center,
                    )
                }
                Spacer(GlanceModifier.height(8.dp))
                if (countdown != null) {
                    val cookiePx = (cookieDp * density).toInt()
                    val (cookieFill, cookieInk, cookieStroke) = countdownColors(countdown.visualStyle)
                    val cookieBitmap = when (countdown.visualStyle) {
                        CountdownVisualStyle.SOLID_ACTIVE ->
                            WidgetGraphics.cookie9Sided(cookiePx, cookieFill)
                        CountdownVisualStyle.OUTLINED_UPCOMING ->
                            WidgetGraphics.cookie9SidedOutlined(
                                sizePx = cookiePx,
                                fill = cookieFill,
                                stroke = cookieStroke ?: palette.upcomingStroke,
                                strokeWidthPx = 2.4f * density,
                                dashed = false,
                            )
                        CountdownVisualStyle.CALM_FREE ->
                            WidgetGraphics.cookie9SidedOutlined(
                                sizePx = cookiePx,
                                fill = cookieFill,
                                stroke = cookieStroke ?: palette.freeStroke,
                                strokeWidthPx = 2.2f * density,
                                dashed = true,
                            )
                    }
                    Box(
                        modifier = GlanceModifier
                            .size(cookieDp.dp)
                            .semantics { contentDescription = countdown.accessibilityDescription },
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            provider = ImageProvider(cookieBitmap),
                            contentDescription = null,
                            modifier = GlanceModifier.fillMaxSize(),
                        )
                        Column(horizontalAlignment = Alignment.Horizontal.CenterHorizontally) {
                            DurationView(
                                context = context,
                                text = countdown.formatted,
                                ink = cookieInk,
                                widthDp = cookieDp * 0.74f,
                                heightDp = if (m.labelInsideCookie) cookieDp * 0.34f else cookieDp * 0.46f,
                                maxSp = 34f,
                            )
                            if (m.labelInsideCookie) {
                                Label(context = context, text = countdown.unitLabel, color = cookieInk, sp = 11, bold = true)
                            }
                        }
                    }
                    if (!m.labelInsideCookie) {
                        Label(
                            context = context,
                            text = countdown.unitLabel,
                            color = palette.footerSubtleInk,
                            sp = 11,
                            bold = true,
                            modifier = GlanceModifier.padding(top = 4.dp),
                        )
                    }
                    if (m.showFooter && m.footerText != null) {
                        Label(
                            context = context,
                            text = m.footerText,
                            color = palette.footerSubtleInk,
                            sp = 11,
                            align = TextAlign.Center,
                            modifier = GlanceModifier.padding(top = 6.dp),
                        )
                    }
                } else {
                    val badgeDp = minOf(cookieDp, 64f)
                    val badgePx = (badgeDp * density).toInt()
                    Box(
                        modifier = GlanceModifier.size(badgeDp.dp),
                        contentAlignment = Alignment.Center,
                    ) {
                        Image(
                            provider = ImageProvider(WidgetGraphics.cookie9Sided(badgePx, palette.countdownContainer)),
                            contentDescription = null,
                            modifier = GlanceModifier.fillMaxSize(),
                        )
                        SymbolIcon(snap.accent, palette.onCountdownContainer, 26)
                    }
                    Label(
                        context = context,
                        text = snap.subtitle,
                        color = palette.footerSubtleInk,
                        sp = 12,
                        maxLines = 2,
                        align = TextAlign.Center,
                        modifier = GlanceModifier.padding(top = 8.dp),
                    )
                }
                if (m.showStreak && snap.streak != null) {
                    Box(modifier = GlanceModifier.padding(top = 8.dp)) {
                        StreakPill(context, snap.streak)
                    }
                }
            }
        }
    }

    @Composable
    private fun HeroRow(
        context: Context,
        snapshot: WidgetSnapshot,
        totalWidthDp: Float,
        heroHeightDp: Float,
        showIcon: Boolean,
        showMetadata: Boolean,
        showProgress: Boolean,
        showCheckIn: Boolean,
        streakInHero: Boolean,
        modifier: GlanceModifier,
    ) {
        val countdown = snapshot.countdown
        val timerColDp = ((totalWidthDp - 20f) * 0.38f).coerceIn(84f, 148f)
        val hasHeroLeadingVisual = showIcon && WidgetGraphics.symbolVector(snapshot.accent) != null

        Row(modifier) {
            SurfaceBox(
                context = context,
                slot = if (countdown != null) SurfaceSlot.TILE_START else SurfaceSlot.TILE_SINGLE,
                fill = palette.heroContainer,
                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
            ) {
                val density = context.resources.displayMetrics.density
                val watermark = WidgetGraphics.watermarkShapeBitmap(
                    sizePx = (92f * density).roundToInt(),
                    seed = snapshot.title,
                    tint = palette.onHeroContainer.copy(alpha = 0.08f),
                    rotationDeg = 16f,
                )
                Box(
                    modifier = GlanceModifier.fillMaxSize().padding(end = 4.dp, top = 4.dp),
                    contentAlignment = Alignment.TopEnd,
                ) {
                    Image(
                        provider = ImageProvider(watermark),
                        contentDescription = null,
                        modifier = GlanceModifier.size(72.dp),
                    )
                }
                Column(
                    modifier = GlanceModifier.fillMaxSize().padding(horizontal = 14.dp, vertical = 10.dp),
                    verticalAlignment = Alignment.Vertical.CenterVertically,
                ) {
                    Row(
                        modifier = GlanceModifier.fillMaxWidth(),
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        if (hasHeroLeadingVisual) {
                            WavyCircularBadge(
                                context = context,
                                accent = snapshot.accent,
                                seed = snapshot.title,
                                progress = if (showProgress) countdown?.progress else null,
                                sizeDp = 38,
                                a11yLabel = snapshot.progressAccessibilityLabel,
                            )
                            Spacer(GlanceModifier.width(10.dp))
                        }
                        Column(
                            modifier = GlanceModifier.defaultWeight(),
                            verticalAlignment = Alignment.Vertical.CenterVertically,
                        ) {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                Label(
                                    context = context,
                                    text = snapshot.statusLabel,
                                    color = palette.heroSubtleInk,
                                    sp = 11,
                                    bold = true,
                                    modifier = GlanceModifier.defaultWeight(),
                                )
                                if (streakInHero && snapshot.streak != null) {
                                    StreakPill(context, snapshot.streak, compact = true)
                                }
                            }
                            Label(
                                context = context,
                                text = snapshot.title,
                                color = palette.onHeroContainer,
                                sp = if (totalWidthDp >= 340f) 20 else 18,
                                bold = true,
                                maxLines = 2,
                            )
                        }
                    }
                    if (showMetadata && (snapshot.timeRange != null || snapshot.location != null || snapshot.isTerminal)) {
                        Spacer(GlanceModifier.height(6.dp))
                        if (snapshot.isTerminal) {
                            Label(
                                context = context,
                                text = snapshot.subtitle,
                                color = palette.heroSubtleInk,
                                sp = 12,
                                maxLines = 2,
                            )
                        } else {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                snapshot.timeRange?.let { range ->
                                    InfoChip(context, Icons.Outlined.Schedule, range)
                                }
                                if (snapshot.timeRange != null && snapshot.location != null) {
                                    Spacer(GlanceModifier.width(6.dp))
                                }
                                snapshot.location?.let { room ->
                                    InfoChip(context, Icons.Outlined.MeetingRoom, room)
                                }
                            }
                        }
                    }
                    if (showCheckIn && snapshot.checkIn != null) {
                        Spacer(GlanceModifier.height(6.dp))
                        CheckInPill(context, snapshot.checkIn, snapshot.title)
                    }
                }
            }
            if (countdown != null) {
                val (endFill, endInk, endStroke) = countdownColors(countdown.visualStyle)
                Spacer(GlanceModifier.width(WidgetShapeRules.GAP.dp))
                SurfaceBox(
                    context = context,
                    slot = SurfaceSlot.TILE_END,
                    fill = endFill,
                    strokeColor = endStroke,
                    modifier = GlanceModifier
                        .width(timerColDp.dp)
                        .fillMaxHeight()
                        .semantics { contentDescription = countdown.accessibilityDescription },
                ) {
                    val timerMaxH = (heroHeightDp - 44f).coerceIn(24f, 52f)
                    Column(
                        modifier = GlanceModifier.fillMaxSize().padding(horizontal = 8.dp, vertical = 8.dp),
                        horizontalAlignment = Alignment.Horizontal.CenterHorizontally,
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        DurationView(
                            context = context,
                            text = countdown.formatted,
                            ink = endInk,
                            widthDp = timerColDp - 16f,
                            heightDp = timerMaxH,
                            maxSp = 36f,
                        )
                        Spacer(GlanceModifier.height(2.dp))
                        Label(context = context, text = countdown.unitLabel, color = endInk, sp = 12, bold = true)
                    }
                }
            }
        }
    }

    @Composable
    private fun WideWidget(context: Context, m: WidgetRenderModel.Wide, modifier: GlanceModifier) {
        val snap = m.snapshot
        val heroHeight = (m.sizeSpec.heightDp - if (m.footer != null) 56f else 16f).coerceAtLeast(72f)
        SurfaceBox(
            context = context,
            slot = SurfaceSlot.OUTER_SHELL,
            fill = palette.outerSurface,
            modifier = modifier,
        ) {
            Column(GlanceModifier.fillMaxSize().padding(8.dp)) {
                HeroRow(
                    context = context,
                    snapshot = snap,
                    totalWidthDp = m.sizeSpec.widthDp - 16f,
                    heroHeightDp = heroHeight,
                    showIcon = m.showHeroIcon,
                    showMetadata = m.showHeroMetadata,
                    showProgress = m.showHeroProgress,
                    showCheckIn = m.showCheckIn,
                    streakInHero = m.showStreakInHero,
                    modifier = GlanceModifier.fillMaxWidth().height(heroHeight.dp),
                )
                m.footer?.let { footer ->
                    Spacer(GlanceModifier.height(4.dp))
                    when (footer) {
                        is WideFooter.NextEvent -> {
                            val isFree = footer.item.kind == AgendaItemKind.FREE
                            val rowColors = resolveAgendaRowColors(
                                scheme = scheme,
                                dark = dark,
                                accentArgb = footer.item.accentArgb,
                                useSubjectAccents = useSubjectAccents,
                                isFree = isFree,
                            )
                            Row(
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .height(36.dp)
                                    .padding(horizontal = 8.dp)
                                    .semantics { contentDescription = "Next: ${footer.item.startLabel}, ${footer.item.title}" }
                                    .maybeClickable(context, footer.item.tapAction),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                if (isFree) {
                                    VectorImg(Icons.Outlined.EventAvailable, rowColors.accentBar, 16)
                                } else {
                                    val density = context.resources.displayMetrics.density
                                    val badge = WidgetGraphics.subjectMedallionBitmap(
                                        sizePx = (18f * density).roundToInt(),
                                        seed = footer.item.title,
                                        fill = rowColors.accentBar,
                                    )
                                    Image(
                                        provider = ImageProvider(badge),
                                        contentDescription = null,
                                        modifier = GlanceModifier.size(16.dp),
                                    )
                                }
                                Spacer(GlanceModifier.width(8.dp))
                                Label(context = context, text = footer.item.startLabel, color = palette.accentInk, sp = 12, bold = true)
                                Spacer(GlanceModifier.width(8.dp))
                                Label(
                                    context = context,
                                    text = footer.item.title,
                                    color = palette.footerInk,
                                    sp = 13,
                                    bold = !isFree,
                                    modifier = GlanceModifier.defaultWeight(),
                                )
                                if (m.showStreakInFooter && snap.streak != null) {
                                    Spacer(GlanceModifier.width(6.dp))
                                    StreakPill(context, snap.streak, compact = true)
                                }
                            }
                        }

                        is WideFooter.DayFinish -> {
                            Row(
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .height(36.dp)
                                    .padding(horizontal = 8.dp)
                                    .maybeClickable(context, footer.tapAction),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                Label(context = context, text = footer.label, color = palette.accentInk, sp = 12, bold = true)
                                Spacer(GlanceModifier.width(8.dp))
                                Label(
                                    context = context,
                                    text = footer.detail,
                                    color = palette.footerInk,
                                    sp = 13,
                                    bold = true,
                                    modifier = GlanceModifier.defaultWeight(),
                                )
                                if (m.showStreakInFooter && snap.streak != null) {
                                    Spacer(GlanceModifier.width(6.dp))
                                    StreakPill(context, snap.streak, compact = true)
                                }
                            }
                        }
                    }
                }
            }
        }
    }

    @Composable
    private fun ExpandedWidget(context: Context, m: WidgetRenderModel.Expanded, modifier: GlanceModifier) {
        val snap = m.snapshot
        val rows = m.visibleAgenda
        val isTerminalEmpty = rows.isEmpty() && snap.isTerminal
        val totalHeight = m.sizeSpec.heightDp
        val reservedAgendaDp = if (isTerminalEmpty) {
            0f
        } else if (rows.isNotEmpty()) {
            34f + rows.size * 46f + (rows.size - 1) * WidgetShapeRules.GAP
        } else {
            34f + 50f
        }
        val maxHeroDp = (totalHeight - 16f - reservedAgendaDp).coerceAtLeast(88f)
        val heroDp = if (isTerminalEmpty) maxHeroDp else minOf(m.heroHeightDp.toFloat(), maxHeroDp)
        val heroMod = if (isTerminalEmpty) {
            GlanceModifier.fillMaxSize()
        } else {
            GlanceModifier.fillMaxWidth().height(heroDp.dp)
        }

        SurfaceBox(
            context = context,
            slot = SurfaceSlot.OUTER_SHELL,
            fill = palette.outerSurface,
            modifier = modifier,
        ) {
            Column(GlanceModifier.fillMaxSize().padding(8.dp)) {
                if (m.stackedHero) {
                    SurfaceBox(
                        context = context,
                        slot = SurfaceSlot.TILE_SINGLE,
                        fill = palette.heroContainer,
                        modifier = heroMod,
                    ) {
                        Column(
                            modifier = GlanceModifier.fillMaxSize().padding(14.dp),
                            verticalAlignment = Alignment.Vertical.CenterVertically,
                        ) {
                            Row(
                                modifier = GlanceModifier.fillMaxWidth(),
                                verticalAlignment = Alignment.Vertical.CenterVertically,
                            ) {
                                Label(
                                    context = context,
                                    text = snap.statusLabel,
                                    color = palette.heroSubtleInk,
                                    sp = 11,
                                    bold = true,
                                    modifier = GlanceModifier.defaultWeight(),
                                )
                                if (isTerminalEmpty && m.showStreak && snap.streak != null) {
                                    Spacer(GlanceModifier.width(6.dp))
                                    StreakPill(context, snap.streak, compact = true)
                                }
                            }
                            Spacer(GlanceModifier.height(2.dp))
                            Label(context = context, text = snap.title, color = palette.onHeroContainer, sp = 18, bold = true, maxLines = 2)
                            if (snap.countdown != null) {
                                Spacer(GlanceModifier.height(4.dp))
                                DurationView(
                                    context = context,
                                    text = snap.countdown.inlineText,
                                    ink = palette.onHeroContainer,
                                    widthDp = (m.sizeSpec.widthDp - 44f).coerceAtLeast(60f),
                                    heightDp = (heroDp - 78f).coerceIn(18f, 30f),
                                    maxSp = 22f,
                                    align = TextAlign.Start,
                                )
                                if (snap.countdown.progress != null) {
                                    Spacer(GlanceModifier.height(6.dp))
                                    WavyLinearBar(
                                        context = context,
                                        progress = snap.countdown.progress,
                                        widthDp = (m.sizeSpec.widthDp - 44f).coerceAtLeast(60f),
                                        heightDp = 10,
                                        a11yLabel = snap.progressAccessibilityLabel,
                                    )
                                }
                            } else if (snap.subtitle.isNotBlank()) {
                                Spacer(GlanceModifier.height(4.dp))
                                Label(context = context, text = snap.subtitle, color = palette.heroSubtleInk, sp = 12, maxLines = 3)
                            }
                        }
                    }
                } else {
                    HeroRow(
                        context = context,
                        snapshot = snap,
                        totalWidthDp = m.sizeSpec.widthDp - 16f,
                        heroHeightDp = heroDp,
                        showIcon = m.showHeroIcon,
                        showMetadata = m.showHeroMetadata,
                        showProgress = m.showHeroProgress,
                        showCheckIn = m.showCheckIn,
                        streakInHero = isTerminalEmpty && m.showStreak,
                        modifier = heroMod,
                    )
                }

                if (!isTerminalEmpty) {
                    Row(
                        modifier = GlanceModifier.fillMaxWidth().height(34.dp).padding(horizontal = 8.dp),
                        verticalAlignment = Alignment.Vertical.CenterVertically,
                    ) {
                        Label(
                            context = context,
                            text = m.sectionHeader,
                            color = palette.accentInk,
                            sp = 11,
                            bold = true,
                            modifier = GlanceModifier.defaultWeight(),
                        )
                        if (m.overflowCount > 0) {
                            Label(context = context, text = "+${m.overflowCount} more", color = palette.footerSubtleInk, sp = 11)
                            if (m.showStreak && snap.streak != null) Spacer(GlanceModifier.width(8.dp))
                        }
                        if (m.showStreak && snap.streak != null) {
                            StreakPill(context, snap.streak, compact = true)
                        }
                    }
                }

                if (isTerminalEmpty) {
                    // Terminal hero card already displays status, title, subtitle, and streak.
                } else if (rows.isEmpty()) {
                    SurfaceBox(
                        context = context,
                        slot = SurfaceSlot.TILE_SINGLE,
                        fill = if (dark) scheme.surfaceContainerHigh else scheme.surfaceContainerLow,
                        modifier = GlanceModifier.fillMaxWidth().height(48.dp),
                    ) {
                        Box(
                            modifier = GlanceModifier.fillMaxSize().padding(horizontal = 14.dp),
                            contentAlignment = Alignment.CenterStart,
                        ) {
                            Label(
                                context = context,
                                text = m.emptyAgendaMessage.orEmpty(),
                                color = palette.footerSubtleInk,
                                sp = 12,
                                maxLines = 2,
                            )
                        }
                    }
                } else {
                    Column(GlanceModifier.fillMaxWidth()) {
                        rows.forEachIndexed { index, item ->
                            val isFree = item.kind == AgendaItemKind.FREE
                            val rowColors = resolveAgendaRowColors(
                                scheme = scheme,
                                dark = dark,
                                accentArgb = item.accentArgb,
                                useSubjectAccents = useSubjectAccents,
                                isFree = isFree,
                            )
                            val slot = when {
                                rows.size == 1 -> SurfaceSlot.TILE_SINGLE
                                index == 0 -> SurfaceSlot.TILE_TOP
                                index == rows.lastIndex -> SurfaceSlot.TILE_BOTTOM
                                else -> SurfaceSlot.TILE_MIDDLE
                            }
                            SurfaceBox(
                                context = context,
                                slot = slot,
                                fill = rowColors.container,
                                strokeColor = if (rowColors.isDashed) rowColors.accentBar else null,
                                dashedStroke = rowColors.isDashed,
                                modifier = GlanceModifier
                                    .fillMaxWidth()
                                    .height(46.dp)
                                    .semantics {
                                        contentDescription = "${item.startLabel}, ${item.title}" +
                                            (item.location?.let { ", $it" } ?: "")
                                    }
                                    .maybeClickable(context, item.tapAction),
                            ) {
                                Row(
                                    modifier = GlanceModifier.fillMaxSize().padding(horizontal = 14.dp),
                                    verticalAlignment = Alignment.Vertical.CenterVertically,
                                ) {
                                    if (isFree) {
                                        VectorImg(Icons.Outlined.EventAvailable, rowColors.accentBar, 18)
                                    } else {
                                        val density = context.resources.displayMetrics.density
                                        val badge = WidgetGraphics.subjectMedallionBitmap(
                                            sizePx = (24f * density).roundToInt(),
                                            seed = item.title,
                                            fill = rowColors.accentBar,
                                        )
                                        Image(
                                            provider = ImageProvider(badge),
                                            contentDescription = null,
                                            modifier = GlanceModifier.size(20.dp),
                                        )
                                    }
                                    Spacer(GlanceModifier.width(10.dp))
                                    Label(context = context, text = item.startLabel, color = rowColors.metaInk, sp = 12, bold = true)
                                    Spacer(GlanceModifier.width(10.dp))
                                    Label(
                                        context = context,
                                        text = item.title,
                                        color = rowColors.titleInk,
                                        sp = 14,
                                        bold = !isFree,
                                        modifier = GlanceModifier.defaultWeight(),
                                    )
                                    if (!m.stackedHero && item.location != null) {
                                        Spacer(GlanceModifier.width(8.dp))
                                        Label(context = context, text = item.location, color = rowColors.metaInk, sp = 11)
                                    }
                                }
                            }
                            if (index != rows.lastIndex) {
                                Spacer(GlanceModifier.height(WidgetShapeRules.GAP.dp))
                            }
                        }
                    }
                }
            }
        }
    }
}
