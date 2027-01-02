package cc.xdan.tempo.ui

import android.app.Activity
import android.content.Intent
import android.net.Uri
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.border
import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.AppShortcut
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.CalendarMonth
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Colorize
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Restore
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.Translate
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material.icons.outlined.WbSunny
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.BottomSheetDefaults
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.addOutline
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.BuildConfig
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.LocalIsDarkTheme
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.plus.AccountStatus
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.BadgeCatalog
import cc.xdan.tempo.plus.BadgeDefinition
import cc.xdan.tempo.plus.BadgeIconKind
import cc.xdan.tempo.plus.BadgeShapeKind
import cc.xdan.tempo.plus.PlusRegistry
import cc.xdan.tempo.plus.QaOverrideMode
import cc.xdan.tempo.plus.TempoPlusPlugin
import kotlinx.coroutines.launch

/**
 * Crisp solid-tonal Material 3 Expressive Tempo Plus palette pairing warm gold containers
 * with fresh emerald containers — bold, flat, and unmistakable in light and dark modes.
 */
object PlusColors {
    fun goldContainer(dark: Boolean): Color = if (dark) Color(0xFF3B2D00) else Color(0xFFFFE082)
    fun goldCard(dark: Boolean): Color = if (dark) Color(0xFF3B2D00) else Color(0xFFFFE082)
    fun goldAccent(dark: Boolean): Color = if (dark) Color(0xFFFFCA28) else Color(0xFFC78500)
    fun goldAccentBright(dark: Boolean): Color = if (dark) Color(0xFFFFE082) else Color(0xFFFFB703)
    fun emeraldAccent(dark: Boolean): Color = if (dark) Color(0xFFB7F397) else Color(0xFF1F6B2E)
    fun emeraldContainer(dark: Boolean): Color = if (dark) Color(0xFF14330C) else Color(0xFFB7F397)
    fun onGold(dark: Boolean): Color = if (dark) Color(0xFF2B1F00) else Color(0xFF2B1F00)
    fun onGoldContainer(dark: Boolean): Color = if (dark) Color(0xFFFFE082) else Color(0xFF3B2D00)
    fun onEmeraldContainer(dark: Boolean): Color = if (dark) Color(0xFFB7F397) else Color(0xFF14330C)
    fun subtleText(dark: Boolean): Color = if (dark) Color(0xFFE7CE8A) else Color(0xFF5D4600)
    fun border(dark: Boolean): Color = if (dark) Color(0xFF9C7B1C) else Color(0xFFD9A62E)

    fun badgeBrush(dark: Boolean): Brush = Brush.linearGradient(
        colors = listOf(goldAccentBright(dark), goldAccentBright(dark)),
    )

    fun cardBrush(dark: Boolean): Brush = Brush.linearGradient(
        colors = listOf(goldCard(dark), goldCard(dark)),
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
fun badgeShape(kind: BadgeShapeKind, expressive: Boolean): Shape = if (!expressive) {
    CircleShape
} else when (kind) {
    BadgeShapeKind.COOKIE_9 -> CachedExpressiveShapes.Cookie9Sided
    BadgeShapeKind.COOKIE_6 -> CachedExpressiveShapes.Cookie6Sided
    BadgeShapeKind.CLOVER_4 -> CachedExpressiveShapes.Clover4Leaf
    BadgeShapeKind.SUNNY -> CachedExpressiveShapes.Sunny
    BadgeShapeKind.SOFT_BURST -> CachedExpressiveShapes.SoftBurst
    BadgeShapeKind.ARCH -> CachedExpressiveShapes.Arch
    BadgeShapeKind.CIRCLE -> CircleShape
}

fun badgeIcon(kind: BadgeIconKind): ImageVector = when (kind) {
    BadgeIconKind.SHIELD -> Icons.Outlined.Shield
    BadgeIconKind.AUTO_AWESOME -> Icons.Outlined.AutoAwesome
    BadgeIconKind.FAVORITE -> Icons.Outlined.Favorite
    BadgeIconKind.STAR -> Icons.Outlined.Star
    BadgeIconKind.CODE -> Icons.Outlined.Code
    BadgeIconKind.BUG_REPORT -> Icons.Outlined.BugReport
    BadgeIconKind.TRANSLATE -> Icons.Outlined.Translate
    BadgeIconKind.VERIFIED -> Icons.Outlined.Verified
    BadgeIconKind.SCIENCE -> Icons.Outlined.Science
}

/**
 * Expressive sculpted `+` medallion placed right next to display names.
 * - Filled vibrant gold/emerald `+` when Tempo Plus is active and badge is shown.
 * - Subtle outlined sculpted `+` next to your own name when unentitled (`showWhenInactive = true`).
 * Always tappable to inspect or explore Tempo Plus.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PlusNameBadge(
    active: Boolean,
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    size: Dp = 24.dp,
    showWhenInactive: Boolean = false,
) {
    if (!active && !showWhenInactive) return
    val dark = LocalIsDarkTheme.current
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val shape = if (expressive) CachedExpressiveShapes.SoftBurst else CircleShape
    val desc = if (active) "Tempo Plus supporter" else "Explore Tempo Plus"

    Box(
        modifier = modifier
            .size(size)
            .clip(shape)
            .then(
                if (active) {
                    Modifier
                        .background(PlusColors.goldAccentBright(dark))
                        .border(1.5.dp, PlusColors.emeraldContainer(dark), shape)
                } else {
                    Modifier.background(PlusColors.goldContainer(dark).copy(alpha = if (dark) 0.42f else 0.34f))
                },
            )
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = desc },
        contentAlignment = Alignment.Center,
    ) {
        if (!active) {
            val outlineColor = if (dark) Color(0xFFFFD54F) else Color(0xFF9C6500)
            Canvas(Modifier.matchParentSize()) {
                val strokePx = 2.1.dp.toPx()
                val outline = shape.createOutline(this.size, layoutDirection, this)
                val path = Path().apply { addOutline(outline) }
                drawPath(
                    path = path,
                    color = outlineColor,
                    style = Stroke(
                        width = strokePx,
                        pathEffect = PathEffect.dashPathEffect(floatArrayOf(8f, 6f), 0f),
                    ),
                )
            }
        }
        Icon(
            imageVector = Icons.Rounded.Add,
            contentDescription = null,
            tint = if (active) PlusColors.onGold(dark) else if (dark) Color(0xFFFFD54F) else Color(0xFF9C6500),
            modifier = Modifier.size(size * 0.68f),
        )
    }
}

/**
 * Bigger sculpted icon-only profile badge medallions (38.dp).
 * Filters out `"plus"` because the expressive `+` medallion lives right next to the display name.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
fun BadgeRow(
    badgeIds: List<String>,
    modifier: Modifier = Modifier,
    medallionSize: Dp = 38.dp,
    onBadgeClick: (BadgeDefinition) -> Unit = {},
) {
    val badges = BadgeCatalog.sorted(badgeIds.filterNot { it == "plus" })
    if (badges.isEmpty()) return
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    FlowRow(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        badges.forEach { def ->
            val container = Color(def.containerArgb)
            val content = Color(def.contentArgb)
            val shape = badgeShape(def.shapeKind, expressive)
            Box(
                modifier = Modifier
                    .size(medallionSize)
                    .clip(shape)
                    .background(container)
                    .border(1.5.dp, Color.White.copy(alpha = 0.28f), shape)
                    .clickable(role = Role.Button) { onBadgeClick(def) }
                    .semantics { contentDescription = def.title },
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = badgeIcon(def.iconKind),
                    contentDescription = null,
                    tint = content,
                    modifier = Modifier.size(medallionSize * 0.56f),
                )
            }
        }
    }
}

/** Compact inline medallion row for friend list rows & chat headers (excludes `"plus"` by default). */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun CompactBadgeIcons(
    badgeIds: List<String>,
    modifier: Modifier = Modifier,
    size: Dp = 18.dp,
    maxVisible: Int = 3,
    includePlus: Boolean = false,
    onBadgeClick: ((BadgeDefinition) -> Unit)? = null,
) {
    val filtered = if (includePlus) badgeIds else badgeIds.filterNot { it == "plus" }
    val badges = BadgeCatalog.sorted(filtered).take(maxVisible)
    if (badges.isEmpty()) return
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    Row(
        modifier = modifier,
        horizontalArrangement = Arrangement.spacedBy(4.dp),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        badges.forEach { def ->
            val medallion: @Composable () -> Unit = {
                ExpressiveShapeMedallion(
                    shape = badgeShape(def.shapeKind, expressive),
                    containerColor = Color(def.containerArgb),
                    contentColor = Color(def.contentArgb),
                    size = size,
                ) {
                    Icon(badgeIcon(def.iconKind), contentDescription = def.title, Modifier.size(size * 0.6f))
                }
            }
            if (onBadgeClick != null) {
                Surface(onClick = { onBadgeClick(def) }, shape = CircleShape, color = Color.Transparent) {
                    medallion()
                }
            } else {
                medallion()
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun BadgeDetailDialog(badge: BadgeDefinition, onDismiss: () -> Unit) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val dark = LocalIsDarkTheme.current
    val isPlus = badge.id == "plus"
    AlertDialog(
        onDismissRequest = onDismiss,
        shape = RoundedCornerShape(28.dp),
        icon = {
            if (isPlus) {
                PlusNameBadge(active = true, onClick = {}, size = 60.dp)
            } else {
                ExpressiveShapeMedallion(
                    shape = badgeShape(badge.shapeKind, expressive),
                    containerColor = Color(badge.containerArgb),
                    contentColor = Color(badge.contentArgb),
                    size = 60.dp,
                ) {
                    Icon(badgeIcon(badge.iconKind), contentDescription = null, Modifier.size(30.dp))
                }
            }
        },
        title = {
            Text(
                badge.title,
                style = TempoEmphasizedType.headlineEmphasized,
                color = if (isPlus) PlusColors.onGoldContainer(dark) else MaterialTheme.colorScheme.onSurface,
            )
        },
        text = {
            Text(
                badge.description,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        },
        confirmButton = {
            Button(onClick = onDismiss, shape = CircleShape) {
                Text("Got it")
            }
        },
    )
}

/**
 * Signature Tempo Plus emblem linked directly to Tempo's 3-bar rhythm icon:
 * the bottom-right dot transforms into an unmistakable sculpted "+" mark.
 * Supports brushed gold and platinum finishes.
 */
@Composable
fun TempoPlusEmblem(
    size: Dp = 44.dp,
    platinum: Boolean = false,
    modifier: Modifier = Modifier,
) {
    val bg = if (platinum) Color(0xFF141821) else Color(0xFF241B07)
    val rim = if (platinum) Color(0xFFC7D2E8) else Color(0xFFE6B84C)
    val bar = if (platinum) Color(0xFFEDF2FA) else Color(0xFFF8D570)
    val barMid = if (platinum) Color(0xFFCBD5E1) else Color(0xFFF8D570)
    val barSoft = if (platinum) Color(0xFFB4C2D8) else Color(0xFF8CF2B5)
    val plusColor = if (platinum) Color(0xFFB8F7D6) else Color(0xFFFFE89A)
    Canvas(modifier = modifier.size(size)) {
        val unit = this.size.minDimension / 108f
        val inset = 1.5f * unit
        val rectSize = Size(105f * unit, 105f * unit)
        val corner = CornerRadius(24f * unit, 24f * unit)
        drawRoundRect(color = bg, topLeft = Offset(inset, inset), size = rectSize, cornerRadius = corner)
        val sheenPath = Path().apply {
            addRoundRect(
                androidx.compose.ui.geometry.RoundRect(
                    left = inset,
                    top = inset,
                    right = inset + rectSize.width,
                    bottom = inset + rectSize.height,
                    cornerRadius = corner,
                ),
            )
        }
        if (platinum) {
            drawPath(
                path = sheenPath,
                brush = Brush.linearGradient(
                    0.0f to Color.Transparent,
                    0.35f to Color.White.copy(alpha = 0.04f),
                    0.48f to Color.White.copy(alpha = 0.22f),
                    0.56f to Color(0xFFEDF2FA).copy(alpha = 0.14f),
                    0.70f to Color.Transparent,
                    1.0f to Color.Transparent,
                    start = Offset(0f, 0f),
                    end = Offset(this.size.width, this.size.height),
                ),
            )
        } else {
            drawPath(
                path = sheenPath,
                brush = Brush.linearGradient(
                    0.0f to Color.Transparent,
                    0.42f to Color.Transparent,
                    0.52f to Color(0xFFFFE89A).copy(alpha = 0.14f),
                    0.64f to Color.Transparent,
                    1.0f to Color.Transparent,
                    start = Offset(0f, 0f),
                    end = Offset(this.size.width, this.size.height),
                ),
            )
        }
        drawRoundRect(color = rim, topLeft = Offset(inset, inset), size = rectSize, cornerRadius = corner, style = Stroke(width = 3f * unit))
        // Left tall bar
        drawRoundRect(bar, Offset(30f * unit, 28f * unit), Size(14f * unit, 52f * unit), CornerRadius(5f * unit, 5f * unit))
        if (platinum) {
            drawRoundRect(barMid, Offset(30f * unit, 54f * unit), Size(14f * unit, 26f * unit), CornerRadius(5f * unit, 5f * unit))
        }
        // Middle split bars
        drawRoundRect(bar, Offset(47f * unit, 28f * unit), Size(14f * unit, 22f * unit), CornerRadius(5f * unit, 5f * unit))
        drawRoundRect(barSoft, Offset(47f * unit, 55f * unit), Size(14f * unit, 25f * unit), CornerRadius(5f * unit, 5f * unit))
        // Right upper bar
        drawRoundRect(barMid, Offset(64f * unit, 28f * unit), Size(14f * unit, 32f * unit), CornerRadius(5f * unit, 5f * unit))
        if (platinum) {
            drawRoundRect(bar, Offset(64f * unit, 28f * unit), Size(14f * unit, 12f * unit), CornerRadius(5f * unit, 5f * unit))
        }
        // Bottom-right dot transformed into a crisp sculpted "+"
        drawRoundRect(plusColor, Offset(67.5f * unit, 62.5f * unit), Size(7f * unit, 22f * unit), CornerRadius(3.5f * unit, 3.5f * unit))
        drawRoundRect(plusColor, Offset(60f * unit, 70f * unit), Size(22f * unit, 7f * unit), CornerRadius(3.5f * unit, 3.5f * unit))
        if (platinum) {
            drawRoundRect(Color(0xFFEFFFF7).copy(alpha = 0.88f), Offset(68.2f * unit, 63.3f * unit), Size(3.2f * unit, 11f * unit), CornerRadius(1.6f * unit, 1.6f * unit))
            drawRoundRect(Color(0xFFEFFFF7).copy(alpha = 0.82f), Offset(61.5f * unit, 70.8f * unit), Size(11f * unit, 2.8f * unit), CornerRadius(1.4f * unit, 1.4f * unit))
        }
    }
}

/**
 * Reusable vibrant Tempo Plus card for Settings and the You tab.
 * Warm gold/emerald sculpted aesthetic with an oversized rotating `+` SoftBurst medallion.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
fun TempoPlusCard(
    entitled: Boolean,
    status: AccountStatus,
    pluginInstalled: Boolean,
    onOpenUpgrade: () -> Unit,
    modifier: Modifier = Modifier,
    qaMode: QaOverrideMode = QaOverrideMode.AUTO,
    onOpenProfileTheme: (() -> Unit)? = null,
    onOpenAppIcon: (() -> Unit)? = null,
    onReplayWelcome: (() -> Unit)? = null,
    onToggleBadge: ((Boolean) -> Unit)? = null,
    compact: Boolean = false,
) {
    val dark = LocalIsDarkTheme.current
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val turn = rememberInfiniteTransition(label = "plusCardSpin")
    val spin by turn.animateFloat(
        initialValue = 0f,
        targetValue = if (expressive) 360f else 0f,
        animationSpec = infiniteRepeatable(tween(36_000, easing = LinearEasing)),
        label = "plusSpin",
    )

    val sourceLabel = when {
        qaMode == QaOverrideMode.FORCE_ON -> "QA"
        status.plus.source == "play" -> "Google Play"
        status.plus.source == "github" || status.plus.source == "sponsor" -> "GitHub Sponsors"
        status.plus.source == "admin" || status.isAdmin -> "Admin"
        status.plus.source == "web" -> "Tempo Web"
        else -> null
    }

    Surface(
        onClick = onOpenUpgrade,
        shape = RoundedCornerShape(if (expressive) 28.dp else 20.dp),
        color = if (entitled) PlusColors.emeraldContainer(dark) else PlusColors.goldContainer(dark),
        border = BorderStroke(
            width = 1.2.dp,
            color = if (entitled) PlusColors.emeraldAccent(dark).copy(alpha = 0.35f) else PlusColors.border(dark),
        ),
        modifier = modifier.fillMaxWidth(),
    ) {
        val cardContentColor = if (entitled) PlusColors.onEmeraldContainer(dark) else PlusColors.onGoldContainer(dark)
        val cardSubtleColor = if (entitled) PlusColors.onEmeraldContainer(dark).copy(alpha = 0.82f) else PlusColors.subtleText(dark)
        Box(Modifier.fillMaxWidth()) {
            // Oversized expressive + watermark
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = 26.dp, y = (-26).dp)
                    .size(116.dp)
                    .graphicsLayer { rotationZ = spin }
                    .clip(if (expressive) CachedExpressiveShapes.SoftBurst else CircleShape)
                    .background(
                        if (entitled) PlusColors.emeraldAccent(dark).copy(alpha = if (dark) 0.14f else 0.18f)
                        else PlusColors.goldAccent(dark).copy(alpha = if (dark) 0.18f else 0.22f),
                    ),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = null,
                    tint = cardContentColor.copy(alpha = 0.22f),
                    modifier = Modifier.size(64.dp),
                )
            }

            Column(
                modifier = Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = if (compact) 14.dp else 16.dp),
                verticalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    TempoPlusEmblem(
                        size = 46.dp,
                        platinum = false,
                        modifier = Modifier.clickable(onClick = onOpenUpgrade),
                    )
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Text(
                            text = if (entitled) "Tempo Plus active" else "More of what you love",
                            style = TempoEmphasizedType.titleEmphasized,
                            fontSize = 16.sp,
                            color = cardContentColor,
                        )
                        Text(
                            text = when {
                                entitled -> "Custom HEX, profile themes, holiday seasons, assignments, .ics sync & app icons unlocked."
                                pluginInstalled -> "Custom HEX, profile themes, holiday palettes, assignments, .ics sync & app icons."
                                else -> "Available on Google Play and Tempo Web (not included in this OSS build)."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = cardSubtleColor,
                        )
                    }
                    Icon(
                        Icons.Outlined.ChevronRight,
                        contentDescription = null,
                        tint = cardContentColor,
                    )
                }

                if (entitled) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        if (sourceLabel != null) {
                            Surface(
                                shape = CircleShape,
                                color = PlusColors.goldContainer(dark),
                                contentColor = PlusColors.onGoldContainer(dark),
                                border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.45f)),
                            ) {
                                Text(
                                    sourceLabel,
                                    style = TempoEmphasizedType.labelEmphasized,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                        if (status.plus.seq != null && status.plus.seq in 0..10) {
                            Surface(
                                shape = CircleShape,
                                color = PlusColors.goldContainer(dark),
                                contentColor = PlusColors.onGoldContainer(dark),
                                border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.45f)),
                            ) {
                                Text(
                                    "#${status.plus.seq} · Early Supporter",
                                    style = TempoEmphasizedType.labelEmphasized,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }

                    if (pluginInstalled && (onOpenProfileTheme != null || onOpenAppIcon != null || onReplayWelcome != null)) {
                        FlowRow(
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                            verticalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (onOpenProfileTheme != null) {
                                PlusQuickPill(Icons.Outlined.Palette, "Profile theme", dark, onOpenProfileTheme)
                            }
                            if (onOpenAppIcon != null) {
                                PlusQuickPill(Icons.Outlined.AppShortcut, "App icon", dark, onOpenAppIcon)
                            }
                            if (onReplayWelcome != null) {
                                PlusQuickPill(Icons.Outlined.Celebration, "Welcome tour", dark, onReplayWelcome)
                            }
                        }
                    }

                    if (onToggleBadge != null) {
                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            Text(
                                "Show + badge next to name",
                                style = MaterialTheme.typography.bodySmall,
                                color = cardContentColor,
                                modifier = Modifier.weight(1f),
                            )
                            Switch(
                                checked = status.plus.showBadge || qaMode == QaOverrideMode.FORCE_ON,
                                onCheckedChange = onToggleBadge,
                            )
                        }
                    }
                } else if (pluginInstalled) {
                    FlowRow(
                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        listOf("Custom HEX", "Profile themes", "Holiday palettes", "Assignments", ".ics sync", "App icons").forEach { chip ->
                            Surface(
                                shape = CircleShape,
                                color = if (dark) Color(0xFF4D3B00) else Color(0xFFFFEEB2),
                                contentColor = PlusColors.onGoldContainer(dark),
                                border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.4f)),
                            ) {
                                Text(
                                    chip,
                                    style = TempoEmphasizedType.labelEmphasized,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                                )
                            }
                        }
                    }
                    if (!compact) {
                        Button(
                            onClick = onOpenUpgrade,
                            shape = CircleShape,
                            colors = ButtonDefaults.buttonColors(
                                containerColor = PlusColors.goldAccentBright(dark),
                                contentColor = PlusColors.onGold(dark),
                            ),
                            contentPadding = PaddingValues(horizontal = 18.dp, vertical = 10.dp),
                        ) {
                            Icon(Icons.Rounded.Add, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(6.dp))
                            Text("Explore Tempo Plus", fontWeight = FontWeight.SemiBold)
                        }
                    }
                }
            }
        }
    }
}

@Composable
private fun PlusQuickPill(
    icon: ImageVector,
    label: String,
    dark: Boolean,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        shape = CircleShape,
        color = PlusColors.goldContainer(dark),
        contentColor = PlusColors.onGoldContainer(dark),
        border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.5f)),
    ) {
        Row(
            Modifier.padding(horizontal = 12.dp, vertical = 7.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            Icon(icon, null, Modifier.size(15.dp))
            Text(label, style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp)
        }
    }
}

/**
 * Persistent bottom bar shown whenever a non-Plus user is previewing a Tempo Plus theme,
 * holiday palette, profile style, or PNG export layout.
 */
@Composable
fun PlusPreviewBar(
    message: String = "Preview — Get Tempo Plus to keep",
    onGetPlus: () -> Unit,
    onClose: () -> Unit,
    modifier: Modifier = Modifier,
) {
    val dark = LocalIsDarkTheme.current
    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(24.dp),
        color = PlusColors.goldContainer(dark),
        contentColor = PlusColors.onGoldContainer(dark),
        border = BorderStroke(1.2.dp, PlusColors.border(dark)),
        shadowElevation = 6.dp,
    ) {
        Row(
            modifier = Modifier.fillMaxWidth().padding(start = 14.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Icon(
                Icons.Outlined.AutoAwesome,
                contentDescription = null,
                tint = PlusColors.goldAccent(dark),
                modifier = Modifier.size(18.dp),
            )
            Text(
                message,
                style = TempoEmphasizedType.labelEmphasized,
                fontSize = 12.sp,
                modifier = Modifier.weight(1f),
            )
            Button(
                onClick = onGetPlus,
                shape = CircleShape,
                colors = ButtonDefaults.buttonColors(
                    containerColor = PlusColors.goldAccentBright(dark),
                    contentColor = PlusColors.onGold(dark),
                ),
                contentPadding = PaddingValues(horizontal = 12.dp, vertical = 6.dp),
                modifier = Modifier.height(34.dp),
            ) {
                Text("Get Plus", fontSize = 12.sp, fontWeight = FontWeight.SemiBold, maxLines = 1)
            }
            androidx.compose.material3.IconButton(
                onClick = onClose,
                modifier = Modifier.size(34.dp),
            ) {
                Icon(Icons.Outlined.Close, contentDescription = "Exit preview", modifier = Modifier.size(18.dp))
            }
        }
    }
}

/**
 * Interactive shortcuts exposed by the Tempo Plus Hub sheet.
 * When any callback is provided, tapping that benefit row jumps directly to the feature
 * (or enters live preview mode for non-Plus users).
 */
data class PlusHubActions(
    val onOpenCustomHex: (() -> Unit)? = null,
    val onOpenProfileTheme: (() -> Unit)? = null,
    val onOpenHolidayThemes: (() -> Unit)? = null,
    val onOpenAppIcons: (() -> Unit)? = null,
    val onOpenAssignments: (() -> Unit)? = null,
    val onOpenIcsSync: (() -> Unit)? = null,
    val onOpenPngExport: (() -> Unit)? = null,
    val onOpenWelcomeTour: (() -> Unit)? = null,
)

/**
 * Convenience wrapper bound directly to [PlusRegistry.plugin] and [AccountStatusStore].
 */
@Composable
fun TempoPlusUpgradeSheet(
    onDismiss: () -> Unit,
    hubActions: PlusHubActions = PlusHubActions(),
) {
    val context = LocalContext.current
    val activity = context as? Activity
    val scope = rememberCoroutineScope()
    val plugin = PlusRegistry.plugin
    val status by AccountStatusStore.status.collectAsStateWithLifecycle()
    val entitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val busy by AccountStatusStore.busy.collectAsStateWithLifecycle()
    val message by AccountStatusStore.message.collectAsStateWithLifecycle()

    PlusUpgradeSheet(
        plugin = plugin,
        status = status,
        entitled = entitled,
        busy = busy,
        message = message,
        onPurchase = {
            if (activity != null) {
                scope.launch { AccountStatusStore.purchasePlus(activity) }
            }
        },
        onClaimSponsor = { githubUsername ->
            scope.launch { AccountStatusStore.claimSponsor(context, githubUsername) }
        },
        onRestore = {
            scope.launch { AccountStatusStore.restorePurchases(context) }
        },
        onToggleBadge = { show ->
            scope.launch { AccountStatusStore.setShowPlusBadge(context, show) }
        },
        onDismiss = {
            AccountStatusStore.clearMessage()
            onDismiss()
        },
        hubActions = hubActions,
    )
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PlusUpgradeSheet(
    plugin: TempoPlusPlugin,
    status: AccountStatus,
    entitled: Boolean,
    busy: Boolean,
    message: String?,
    onPurchase: () -> Unit,
    onClaimSponsor: (String) -> Unit = {},
    onRestore: () -> Unit,
    onToggleBadge: (Boolean) -> Unit,
    onDismiss: () -> Unit,
    hubActions: PlusHubActions = PlusHubActions(),
) {
    val context = LocalContext.current
    val priceLabel by plugin.priceLabel.collectAsStateWithLifecycle()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val dark = LocalIsDarkTheme.current
    var githubUsername by remember { mutableStateOf("") }

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        sheetGesturesEnabled = true,
        dragHandle = { BottomSheetDefaults.DragHandle() },
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        LazyColumn(
            modifier = Modifier.fillMaxWidth(),
            contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item(key = "header") {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                ) {
                    TempoPlusEmblem(size = 52.dp, platinum = false)
                    Column(Modifier.weight(1f)) {
                        Text("Tempo Plus", style = TempoEmphasizedType.headlineEmphasized)
                        Text(
                            if (entitled) "Unlocked on your account — thank you for supporting Tempo."
                            else "One-time unlock for custom themes, 7 holidays, live previews, assignments, .ics sync & app icons.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }

            if (plugin.isPluginInstalled) {
                item(key = "whatsNew") {
                    Surface(
                        shape = RoundedCornerShape(22.dp),
                        color = if (dark) Color(0xFF332707) else Color(0xFFFFF3C4),
                        contentColor = PlusColors.onGoldContainer(dark),
                        border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.65f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                            verticalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Row(
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Icon(Icons.Outlined.AutoAwesome, null, tint = PlusColors.goldAccent(dark), modifier = Modifier.size(16.dp))
                                Text("What's new in Plus", style = TempoEmphasizedType.labelEmphasized, color = PlusColors.goldAccent(dark))
                            }
                            Text(
                                "7 holiday palettes with authentic ambient effects, 21 Tempo-branded icons, live theme previews, Assignments & .ics calendar sync.",
                                style = MaterialTheme.typography.bodySmall,
                                color = PlusColors.onGoldContainer(dark).copy(alpha = 0.9f),
                            )
                        }
                    }
                }
            }

            if (status.plus.seq != null && status.plus.seq in 0..10) {
                item(key = "earlySupporter") {
                    Surface(
                        shape = RoundedCornerShape(18.dp),
                        color = PlusColors.goldContainer(dark),
                        contentColor = PlusColors.onGoldContainer(dark),
                        border = BorderStroke(1.dp, PlusColors.border(dark)),
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            Icon(Icons.Outlined.Favorite, null, tint = PlusColors.goldAccent(dark), modifier = Modifier.size(18.dp))
                            Text(
                                "#${status.plus.seq} · Early Supporter",
                                style = TempoEmphasizedType.labelEmphasized,
                            )
                        }
                    }
                }
            }

            val interactiveRows = if (plugin.isPluginInstalled) listOfNotNull(
                hubActions.onOpenCustomHex?.let { HubActionRow(Icons.Outlined.Colorize, "Custom HEX", if (entitled) "Pick any exact colour" else "Try live preview", it) },
                hubActions.onOpenProfileTheme?.let { HubActionRow(Icons.Outlined.Palette, "Profile theme & preview", if (entitled) "You tab palette & avatar" else "Preview on your profile", it) },
                hubActions.onOpenHolidayThemes?.let { HubActionRow(Icons.Outlined.WbSunny, "Holiday themes", "7 seasons year-round", it) },
                hubActions.onOpenAppIcons?.let { HubActionRow(Icons.Outlined.AppShortcut, "App icons", "21 Tempo-branded icons", it) },
                hubActions.onOpenAssignments?.let { HubActionRow(Icons.Outlined.Assignment, "Assignments", "Track homework & deadlines", it) },
                hubActions.onOpenIcsSync?.let { HubActionRow(Icons.Outlined.CalendarMonth, ".ics Sync", "Google, Apple & Outlook", it) },
                hubActions.onOpenPngExport?.let { HubActionRow(Icons.Outlined.Image, "Landscape 16:9 PNG", if (entitled) "Export dotted time-grids" else "Preview 16:9 & palettes", it) },
                hubActions.onOpenWelcomeTour?.let { HubActionRow(Icons.Outlined.Celebration, "Welcome tour", if (entitled) "Replay the Plus walkthrough" else "Preview the Plus tour", it) },
            ) else emptyList()

            if (interactiveRows.isNotEmpty()) {
                item(key = "hubActions") {
                    Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                        interactiveRows.forEachIndexed { idx, row ->
                            Surface(
                                onClick = {
                                    onDismiss()
                                    row.onClick()
                                },
                                shape = cc.xdan.tempo.design.TempoShapes.segmentedItemShape(idx, interactiveRows.size, outer = 22.dp, inner = 6.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                                modifier = Modifier.fillMaxWidth(),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(12.dp),
                                ) {
                                    ExpressiveShapeMedallion(
                                        shape = CachedExpressiveShapes.Cookie6Sided,
                                        containerColor = if (entitled) PlusColors.emeraldContainer(dark) else PlusColors.goldContainer(dark),
                                        contentColor = if (entitled) PlusColors.onEmeraldContainer(dark) else PlusColors.onGoldContainer(dark),
                                        size = 34.dp,
                                    ) {
                                        Icon(row.icon, null, modifier = Modifier.size(18.dp))
                                    }
                                    Column(Modifier.weight(1f)) {
                                        Text(row.title, style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                        Text(row.subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                    Icon(Icons.AutoMirrored.Outlined.ArrowForward, contentDescription = "Open", modifier = Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                }
                            }
                        }
                    }
                }
            }

            item(key = "features") {
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.55f)),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                        plugin.plusFeatures().forEach { feature ->
                            Row(
                                verticalAlignment = Alignment.Top,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                ExpressiveShapeMedallion(
                                    shape = CachedExpressiveShapes.Cookie6Sided,
                                    containerColor = if (entitled) PlusColors.emeraldContainer(dark) else PlusColors.goldContainer(dark),
                                    contentColor = if (entitled) PlusColors.onEmeraldContainer(dark) else PlusColors.onGoldContainer(dark),
                                    size = 30.dp,
                                ) {
                                    Icon(
                                        if (entitled) Icons.Outlined.CheckCircle else Icons.Outlined.Palette,
                                        null,
                                        modifier = Modifier.size(16.dp),
                                    )
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Row(
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Text(feature.title, style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                        if (feature.comingSoon) {
                                            Surface(
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.secondaryContainer,
                                                contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                            ) {
                                                Text(
                                                    "Soon",
                                                    style = MaterialTheme.typography.labelSmall,
                                                    modifier = Modifier.padding(horizontal = 6.dp, vertical = 2.dp),
                                                )
                                            }
                                        }
                                    }
                                    Text(
                                        feature.description,
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    }
                }
            }

            if (entitled) {
                item(key = "badgeToggle") {
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = PlusColors.emeraldContainer(dark),
                        contentColor = PlusColors.onEmeraldContainer(dark),
                        border = BorderStroke(1.dp, PlusColors.emeraldAccent(dark).copy(alpha = 0.35f)),
                        modifier = Modifier.fillMaxWidth(),
                    ) {
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Column(Modifier.weight(1f)) {
                                Text("Show Tempo Plus + badge", style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                Text(
                                    "Opt-in badge next to your name on your profile and for friends.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = PlusColors.onEmeraldContainer(dark).copy(alpha = 0.82f),
                                )
                            }
                            Switch(
                                checked = status.plus.showBadge,
                                onCheckedChange = onToggleBadge,
                                enabled = !busy,
                            )
                        }
                    }
                }
            }

            if (!message.isNullOrBlank()) {
                item(key = "message") {
                    Surface(
                        shape = RoundedCornerShape(16.dp),
                        color = MaterialTheme.colorScheme.secondaryContainer,
                        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                    ) {
                        Text(
                            message,
                            style = MaterialTheme.typography.bodySmall,
                            modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        )
                    }
                }
            }

            if (!plugin.isPluginInstalled) {
                item(key = "ossNote") {
                    Surface(
                        shape = RoundedCornerShape(20.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        Text(
                            "Tempo Plus features aren't included in this open-source build — available on Google Play and Tempo Web.",
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.fillMaxWidth().padding(14.dp),
                        )
                    }
                }
            } else if (!entitled) {
                if (BuildConfig.PLAY_BILLING_ENABLED) {
                    item(key = "purchase") {
                        Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Button(
                                onClick = onPurchase,
                                enabled = !busy && plugin.supportsPlayBilling,
                                shape = CircleShape,
                                colors = ButtonDefaults.buttonColors(
                                    containerColor = PlusColors.goldAccentBright(dark),
                                    contentColor = PlusColors.onGold(dark),
                                ),
                                modifier = Modifier.fillMaxWidth().height(52.dp),
                            ) {
                                if (busy) {
                                    CircularProgressIndicator(Modifier.size(20.dp), strokeWidth = 2.dp, color = PlusColors.onGold(dark))
                                    Spacer(Modifier.width(8.dp))
                                }
                                Text(
                                    if (!priceLabel.isNullOrBlank()) "Unlock Tempo Plus · $priceLabel" else "Unlock Tempo Plus",
                                    fontWeight = FontWeight.SemiBold,
                                )
                            }
                            Text(
                                "Already unlocked Tempo Plus on another platform? Sign in with your passkey and tap Restore purchases.",
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.fillMaxWidth().padding(horizontal = 4.dp),
                            )
                        }
                    }
                } else {
                    item(key = "sponsorClaim") {
                        Surface(
                            shape = RoundedCornerShape(22.dp),
                            color = PlusColors.goldContainer(dark).copy(alpha = if (dark) 0.55f else 0.7f),
                            border = BorderStroke(1.dp, PlusColors.border(dark).copy(alpha = 0.65f)),
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Column(
                                Modifier.fillMaxWidth().padding(14.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                    Text(
                                        "GitHub Sponsors · $5 one-time",
                                        style = TempoEmphasizedType.titleEmphasized,
                                        color = PlusColors.onGoldContainer(dark),
                                    )
                                    Text(
                                        "Sponsor on GitHub, then enter your GitHub username below to unlock Tempo Plus across all devices.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = PlusColors.onGoldContainer(dark).copy(alpha = 0.85f),
                                    )
                                }
                                OutlinedButton(
                                    onClick = {
                                        runCatching {
                                            context.startActivity(
                                                Intent(Intent.ACTION_VIEW, Uri.parse("https://github.com/sponsors/XDanfr")),
                                            )
                                        }
                                    },
                                    shape = CircleShape,
                                    modifier = Modifier.fillMaxWidth(),
                                ) {
                                    Icon(Icons.Outlined.Favorite, null, Modifier.size(16.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text("Open Sponsors")
                                }
                                OutlinedTextField(
                                    value = githubUsername,
                                    onValueChange = { githubUsername = it.trim().removePrefix("@") },
                                    label = { Text("GitHub username") },
                                    placeholder = { Text("octocat") },
                                    singleLine = true,
                                    shape = RoundedCornerShape(16.dp),
                                    modifier = Modifier.fillMaxWidth(),
                                )
                                Button(
                                    onClick = { onClaimSponsor(githubUsername.trim()) },
                                    enabled = !busy && githubUsername.isNotBlank(),
                                    shape = CircleShape,
                                    colors = ButtonDefaults.buttonColors(
                                        containerColor = PlusColors.goldAccentBright(dark),
                                        contentColor = PlusColors.onGold(dark),
                                    ),
                                    modifier = Modifier.fillMaxWidth().height(50.dp),
                                ) {
                                    if (busy) {
                                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp, color = PlusColors.onGold(dark))
                                        Spacer(Modifier.width(8.dp))
                                    }
                                    Text("Claim / Verify Sponsor", fontWeight = FontWeight.SemiBold)
                                }
                            }
                        }
                    }
                }
            }

            item(key = "actions") {
                Row(
                    Modifier.fillMaxWidth(),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    OutlinedButton(
                        onClick = onRestore,
                        enabled = !busy,
                        shape = CircleShape,
                        modifier = Modifier.weight(1f),
                    ) {
                        Icon(Icons.Outlined.Restore, null, Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text("Restore purchases", maxLines = 1)
                    }
                    TextButton(onClick = onDismiss, shape = CircleShape) {
                        Text("Close")
                    }
                }
            }
        }
    }
}

private data class HubActionRow(
    val icon: ImageVector,
    val title: String,
    val subtitle: String,
    val onClick: () -> Unit,
)
