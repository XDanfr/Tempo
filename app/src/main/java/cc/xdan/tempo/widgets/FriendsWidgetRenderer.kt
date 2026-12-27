package cc.xdan.tempo.widgets

import android.content.Context
import android.content.Intent
import android.util.TypedValue
import android.view.View
import android.widget.RemoteViews
import androidx.compose.material3.ColorScheme
import androidx.compose.runtime.Composable
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.unit.DpSize
import androidx.compose.ui.unit.dp
import androidx.glance.ColorFilter
import androidx.glance.GlanceId
import androidx.glance.GlanceModifier
import androidx.glance.Image
import androidx.glance.ImageProvider
import androidx.glance.action.clickable
import androidx.glance.appwidget.AndroidRemoteViews
import androidx.glance.appwidget.GlanceAppWidget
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
import androidx.glance.text.TextAlign
import androidx.glance.unit.ColorProvider
import cc.xdan.tempo.MainActivity
import cc.xdan.tempo.R

/**
 * Material 3 Expressive Glance renderer for the **Tempo · Friends** widget family.
 * Shows who shares your current class, who is free right now, and your next shared moment.
 */
internal suspend fun renderFriendsWidgetRemoteViews(
    context: Context,
    snapshot: FriendsWidgetSnapshot,
    sizeSpec: WidgetSizeSpec,
    scheme: ColorScheme,
    dark: Boolean,
): RemoteViews = TempoFriendsGlanceWidget(
    snapshot = snapshot,
    sizeSpec = sizeSpec,
    scheme = scheme,
    dark = dark,
).compose(
    context = context,
    size = DpSize(sizeSpec.widthDp.dp, sizeSpec.heightDp.dp),
)

private enum class FriendsSurfaceSlot {
    OUTER_SHELL,
    COMPACT_START,
    COMPACT_END,
    TILE_SINGLE,
    TILE_START,
    TILE_END,
    TILE_TOP,
    TILE_MIDDLE,
    TILE_BOTTOM,
}

private class TempoFriendsGlanceWidget(
    private val snapshot: FriendsWidgetSnapshot,
    private val sizeSpec: WidgetSizeSpec,
    private val scheme: ColorScheme,
    private val dark: Boolean,
) : GlanceAppWidget() {

    private val outerSurface = if (dark) Color(0xFF0A0F0B) else scheme.surfaceContainerLowest
    private val heroSurface = if (dark) Color(0xFF1A251A) else scheme.surfaceContainerLow
    private val heroInk = widgetInkOn(heroSurface)
    private val heroSubtleInk = if (dark) Color(0xFFB7C6B6) else scheme.onSurfaceVariant

    private val accentTile = when (snapshot.mode) {
        FriendsHeroMode.TOGETHER_NOW -> scheme.primary
        FriendsHeroMode.FREE_NOW -> if (dark) Color(0xFF7FD6C9) else Color(0xFF56B7A9)
        FriendsHeroMode.NEXT_TOGETHER -> scheme.secondaryContainer
        FriendsHeroMode.EMPTY -> if (dark) Color(0xFF283428) else scheme.surfaceContainerHigh
    }
    private val onAccentTile = widgetInkOn(accentTile)
    private val freeAccent = if (dark) Color(0xFF7FD6C9) else Color(0xFF0E7C6B)

    override suspend fun provideGlance(context: Context, id: GlanceId) {
        provideContent {
            val openFriends = Intent(context, MainActivity::class.java).apply {
                flags = Intent.FLAG_ACTIVITY_NEW_TASK or Intent.FLAG_ACTIVITY_CLEAR_TOP
                putExtra("openDestination", "FRIENDS")
            }
            val root = GlanceModifier
                .fillMaxSize()
                .appWidgetBackground()
                .clickable(actionStartActivity(openFriends))

            when (sizeSpec.sizeClass) {
                WidgetSizeClass.COMPACT -> CompactFriends(context, root)
                WidgetSizeClass.SQUARE -> SquareFriends(context, root)
                WidgetSizeClass.WIDE -> WideFriends(context, root)
                WidgetSizeClass.EXPANDED -> ExpandedFriends(context, root)
            }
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
        val rv = RemoteViews(context.packageName, layoutRes).apply {
            setTextViewText(R.id.widget_label, text)
            setTextColor(R.id.widget_label, color.toArgb())
            setTextViewTextSize(R.id.widget_label, TypedValue.COMPLEX_UNIT_SP, sp.toFloat())
            setInt(R.id.widget_label, "setMaxLines", maxLines)
        }
        AndroidRemoteViews(
            remoteViews = rv,
            modifier = GlanceModifier.wrapContentSize().then(modifier),
        )
    }

    @Composable
    private fun SurfaceTile(
        context: Context,
        slot: FriendsSurfaceSlot,
        fill: Color,
        strokeColor: Color? = null,
        dashedStroke: Boolean = false,
        modifier: GlanceModifier = GlanceModifier,
        content: @Composable () -> Unit,
    ) {
        val fillRes = when (slot) {
            FriendsSurfaceSlot.OUTER_SHELL -> R.drawable.widget_outer_surface
            FriendsSurfaceSlot.COMPACT_START -> R.drawable.widget_compact_start
            FriendsSurfaceSlot.COMPACT_END -> R.drawable.widget_compact_end
            FriendsSurfaceSlot.TILE_SINGLE -> R.drawable.widget_tile_single
            FriendsSurfaceSlot.TILE_START -> R.drawable.widget_tile_start
            FriendsSurfaceSlot.TILE_END -> R.drawable.widget_tile_end
            FriendsSurfaceSlot.TILE_TOP -> R.drawable.widget_tile_top
            FriendsSurfaceSlot.TILE_MIDDLE -> R.drawable.widget_tile_middle
            FriendsSurfaceSlot.TILE_BOTTOM -> R.drawable.widget_tile_bottom
        }
        val strokeRes = if (strokeColor == null || !dashedStroke) null else when (slot) {
            FriendsSurfaceSlot.TILE_SINGLE -> R.drawable.widget_tile_single_dashed
            FriendsSurfaceSlot.TILE_TOP -> R.drawable.widget_tile_top_dashed
            FriendsSurfaceSlot.TILE_MIDDLE -> R.drawable.widget_tile_middle_dashed
            FriendsSurfaceSlot.TILE_BOTTOM -> R.drawable.widget_tile_bottom_dashed
            else -> null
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
    private fun InitialMedallion(
        context: Context,
        initial: String,
        seed: String,
        fillArgb: Long,
        sizeDp: Int,
    ) {
        val fill = Color(fillArgb)
        val ink = widgetInkOn(fill)
        val px = (sizeDp * context.resources.displayMetrics.density).toInt().coerceAtLeast(24)
        Box(
            modifier = GlanceModifier.size(sizeDp.dp),
            contentAlignment = Alignment.Center,
        ) {
            Image(
                provider = ImageProvider(WidgetGraphics.subjectMedallionBitmap(px, seed, fill)),
                contentDescription = null,
                modifier = GlanceModifier.fillMaxSize(),
            )
            Label(
                context = context,
                text = initial,
                color = ink,
                sp = (sizeDp * 0.42f).toInt().coerceIn(10, 18),
                bold = true,
                align = TextAlign.Center,
            )
        }
    }

    @Composable
    private fun InitialCluster(context: Context, sizeDp: Int = 28) {
        val items = snapshot.featuredInitials.take(3)
        if (items.isEmpty()) return
        Row(verticalAlignment = Alignment.CenterVertically) {
            items.forEachIndexed { idx, (initial, tint) ->
                if (idx > 0) Spacer(GlanceModifier.width(4.dp))
                InitialMedallion(context, initial, "cluster-$initial-$idx", tint, sizeDp)
            }
        }
    }

    @Composable
    private fun CompactFriends(context: Context, root: GlanceModifier) {
        Row(root.padding(4.dp), verticalAlignment = Alignment.CenterVertically) {
            SurfaceTile(
                context = context,
                slot = FriendsSurfaceSlot.COMPACT_START,
                fill = heroSurface,
                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
            ) {
                Row(
                    modifier = GlanceModifier.fillMaxSize().padding(horizontal = 12.dp, vertical = 8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    val first = snapshot.featuredInitials.firstOrNull()
                    if (first != null) {
                        InitialMedallion(context, first.first, "cmp-${first.first}", first.second, 30)
                        Spacer(GlanceModifier.width(10.dp))
                    }
                    Column(GlanceModifier.defaultWeight()) {
                        Label(context, snapshot.headline, heroInk, sp = 14, bold = true, maxLines = 1)
                        Label(context, snapshot.subtitle, heroSubtleInk, sp = 11, maxLines = 1)
                    }
                }
            }
            Spacer(GlanceModifier.width(4.dp))
            SurfaceTile(
                context = context,
                slot = FriendsSurfaceSlot.COMPACT_END,
                fill = accentTile,
                modifier = GlanceModifier.width(84.dp).fillMaxHeight(),
            ) {
                Column(
                    modifier = GlanceModifier.fillMaxSize().padding(6.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Label(
                        context,
                        snapshot.countLabel,
                        onAccentTile,
                        sp = if (snapshot.countLabel.length > 3) 18 else 24,
                        bold = true,
                        align = TextAlign.Center,
                    )
                    Label(context, snapshot.countSublabel, onAccentTile, sp = 10, align = TextAlign.Center)
                }
            }
        }
    }

    @Composable
    private fun SquareFriends(context: Context, root: GlanceModifier) {
        SurfaceTile(
            context = context,
            slot = FriendsSurfaceSlot.OUTER_SHELL,
            fill = heroSurface,
            modifier = root,
        ) {
            Column(
                modifier = GlanceModifier.fillMaxSize().padding(14.dp),
                horizontalAlignment = Alignment.CenterHorizontally,
                verticalAlignment = Alignment.CenterVertically,
            ) {
                Label(context, snapshot.eyebrow.uppercase(), heroSubtleInk, sp = 10, bold = true, align = TextAlign.Center)
                Spacer(GlanceModifier.height(8.dp))
                val px = (96 * context.resources.displayMetrics.density).toInt().coerceAtLeast(64)
                Box(
                    modifier = GlanceModifier.size(96.dp),
                    contentAlignment = Alignment.Center,
                ) {
                    Image(
                        provider = ImageProvider(WidgetGraphics.cookie9Sided(px, accentTile)),
                        contentDescription = null,
                        modifier = GlanceModifier.fillMaxSize(),
                    )
                    Column(horizontalAlignment = Alignment.CenterHorizontally) {
                        Label(
                            context,
                            snapshot.countLabel,
                            onAccentTile,
                            sp = if (snapshot.countLabel.length > 3) 20 else 32,
                            bold = true,
                            align = TextAlign.Center,
                        )
                        Label(context, snapshot.countSublabel, onAccentTile, sp = 10, align = TextAlign.Center)
                    }
                }
                Spacer(GlanceModifier.height(10.dp))
                Label(context, snapshot.headline, heroInk, sp = 13, bold = true, maxLines = 1, align = TextAlign.Center)
                Label(context, snapshot.subtitle, heroSubtleInk, sp = 10, maxLines = 1, align = TextAlign.Center)
            }
        }
    }

    @Composable
    private fun SplitHeroRow(context: Context, heightDp: Float) {
        Row(
            modifier = GlanceModifier.fillMaxWidth().height(heightDp.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            SurfaceTile(
                context = context,
                slot = FriendsSurfaceSlot.TILE_START,
                fill = heroSurface,
                modifier = GlanceModifier.defaultWeight().fillMaxHeight(),
            ) {
                val wmPx = (78 * context.resources.displayMetrics.density).toInt().coerceAtLeast(64)
                val wmTint = heroInk.copy(alpha = if (dark) 0.07f else 0.06f)
                Box(GlanceModifier.fillMaxSize()) {
                    Box(
                        modifier = GlanceModifier.fillMaxSize().padding(end = 2.dp, top = 2.dp),
                        contentAlignment = Alignment.TopEnd,
                    ) {
                        Image(
                            provider = ImageProvider(WidgetGraphics.watermarkShapeBitmap(wmPx, snapshot.heroSeed, wmTint, 16f)),
                            contentDescription = null,
                            modifier = GlanceModifier.size(72.dp),
                        )
                    }
                    Column(
                        modifier = GlanceModifier.fillMaxSize().padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                    ) {
                        Label(context, snapshot.eyebrow, heroSubtleInk, sp = 11, bold = true)
                        Spacer(GlanceModifier.height(3.dp))
                        Label(context, snapshot.headline, heroInk, sp = 18, bold = true, maxLines = 2)
                        Spacer(GlanceModifier.height(3.dp))
                        Label(context, snapshot.subtitle, heroSubtleInk, sp = 11, maxLines = 1)
                        if (snapshot.featuredInitials.isNotEmpty()) {
                            Spacer(GlanceModifier.height(8.dp))
                            InitialCluster(context, sizeDp = 26)
                        }
                    }
                }
            }
            Spacer(GlanceModifier.width(4.dp))
            SurfaceTile(
                context = context,
                slot = FriendsSurfaceSlot.TILE_END,
                fill = accentTile,
                modifier = GlanceModifier.width(104.dp).fillMaxHeight(),
            ) {
                Column(
                    modifier = GlanceModifier.fillMaxSize().padding(8.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Label(
                        context,
                        snapshot.countLabel,
                        onAccentTile,
                        sp = if (snapshot.countLabel.length > 3) 22 else 36,
                        bold = true,
                        align = TextAlign.Center,
                    )
                    Label(context, snapshot.countSublabel, onAccentTile, sp = 12, bold = true, align = TextAlign.Center)
                }
            }
        }
    }

    @Composable
    private fun WideFriends(context: Context, root: GlanceModifier) {
        val heroHeight = (sizeSpec.heightDp - 50f).coerceAtLeast(96f)
        SurfaceTile(context, FriendsSurfaceSlot.OUTER_SHELL, outerSurface, modifier = root) {
            Column(GlanceModifier.fillMaxSize().padding(8.dp)) {
                SplitHeroRow(context, heroHeight)
                Spacer(GlanceModifier.height(8.dp))
                val next = snapshot.nextShared
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    if (next != null) {
                        val dotColor = if (next.isFree) freeAccent else scheme.primary
                        val dotPx = (14 * context.resources.displayMetrics.density).toInt().coerceAtLeast(16)
                        Image(
                            provider = ImageProvider(WidgetGraphics.subjectMedallionBitmap(dotPx, next.title, dotColor)),
                            contentDescription = null,
                            modifier = GlanceModifier.size(14.dp),
                        )
                        Spacer(GlanceModifier.width(8.dp))
                        Label(context, next.timeLabel, heroSubtleInk, sp = 12, bold = true)
                        Spacer(GlanceModifier.width(8.dp))
                        Label(
                            context,
                            "${next.title} · ${next.peopleSummary}",
                            heroInk,
                            sp = 12,
                            bold = true,
                            maxLines = 1,
                            modifier = GlanceModifier.defaultWeight(),
                        )
                    } else {
                        Label(context, "Tap to view friends & groups", heroSubtleInk, sp = 12, maxLines = 1)
                    }
                }
            }
        }
    }

    @Composable
    private fun ExpandedFriends(context: Context, root: GlanceModifier) {
        val visibleRows = snapshot.rows.take(3)
        val overflow = (snapshot.rows.size - visibleRows.size).coerceAtLeast(0)
        SurfaceTile(context, FriendsSurfaceSlot.OUTER_SHELL, outerSurface, modifier = root) {
            Column(GlanceModifier.fillMaxSize().padding(8.dp)) {
                SplitHeroRow(context, 142f)
                Spacer(GlanceModifier.height(10.dp))
                Row(
                    modifier = GlanceModifier.fillMaxWidth().padding(horizontal = 6.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Label(
                        context,
                        "Friends right now",
                        scheme.primary,
                        sp = 12,
                        bold = true,
                        modifier = GlanceModifier.defaultWeight(),
                    )
                    if (overflow > 0) {
                        Label(context, "+$overflow more", heroSubtleInk, sp = 11, bold = true)
                    }
                }
                Spacer(GlanceModifier.height(6.dp))
                visibleRows.forEachIndexed { idx, row ->
                    if (idx > 0) Spacer(GlanceModifier.height(4.dp))
                    val slot = when {
                        visibleRows.size == 1 -> FriendsSurfaceSlot.TILE_SINGLE
                        idx == 0 -> FriendsSurfaceSlot.TILE_TOP
                        idx == visibleRows.lastIndex -> FriendsSurfaceSlot.TILE_BOTTOM
                        else -> FriendsSurfaceSlot.TILE_MIDDLE
                    }
                    val fill = when {
                        row.isWithYou -> Color(0xFF283A22).takeIf { dark } ?: scheme.primaryContainer
                        row.isFree -> Color(0xFF13221F).takeIf { dark } ?: Color(0xFFE7F5F2)
                        else -> Color(0xFF1B201B).takeIf { dark } ?: scheme.surfaceContainerHigh
                    }
                    val titleInk = widgetInkOn(fill)
                    val metaInk = if (row.isWithYou) scheme.primary else if (row.isFree) freeAccent else heroSubtleInk
                    SurfaceTile(
                        context = context,
                        slot = slot,
                        fill = fill,
                        strokeColor = if (row.isFree) freeAccent else null,
                        dashedStroke = row.isFree,
                        modifier = GlanceModifier.fillMaxWidth().height(46.dp),
                    ) {
                        Row(
                            modifier = GlanceModifier.fillMaxSize().padding(horizontal = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            InitialMedallion(context, row.initial, "row-${row.name}", row.badgeTintArgb, 28)
                            Spacer(GlanceModifier.width(10.dp))
                            Column(GlanceModifier.defaultWeight()) {
                                Label(context, row.name, titleInk, sp = 13, bold = true, maxLines = 1)
                                Label(context, row.statusText, metaInk, sp = 11, maxLines = 1)
                            }
                            row.detailText?.let { detail ->
                                Spacer(GlanceModifier.width(6.dp))
                                Label(
                                    context,
                                    detail,
                                    metaInk,
                                    sp = 11,
                                    bold = row.isWithYou || row.isFree,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                }
                if (visibleRows.isEmpty()) {
                    val emptyFill = if (dark) Color(0xFF1B201B) else scheme.surfaceContainerHigh
                    SurfaceTile(
                        context = context,
                        slot = FriendsSurfaceSlot.TILE_SINGLE,
                        fill = emptyFill,
                        modifier = GlanceModifier.fillMaxWidth().height(46.dp),
                    ) {
                        Box(GlanceModifier.fillMaxSize().padding(horizontal = 12.dp), contentAlignment = Alignment.CenterStart) {
                            Label(context, "Add friends in Tempo to see live overlap", heroSubtleInk, sp = 12)
                        }
                    }
                }
            }
        }
    }
}
