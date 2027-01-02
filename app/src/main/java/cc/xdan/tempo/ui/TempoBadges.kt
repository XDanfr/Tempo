package cc.xdan.tempo.ui

import android.app.Activity
import androidx.compose.animation.core.LinearEasing
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.tween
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
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.verticalScroll
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AppShortcut
import androidx.compose.material.icons.outlined.AutoAwesome
import androidx.compose.material.icons.outlined.BugReport
import androidx.compose.material.icons.outlined.Celebration
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material.icons.outlined.Code
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.Palette
import androidx.compose.material.icons.outlined.Restore
import androidx.compose.material.icons.outlined.Science
import androidx.compose.material.icons.outlined.Shield
import androidx.compose.material.icons.outlined.Star
import androidx.compose.material.icons.outlined.Translate
import androidx.compose.material.icons.outlined.Verified
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3Api
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.ModalBottomSheet
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.rememberModalBottomSheetState
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Brush
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Shape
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
 * Vibrant, friendly, unmistakable Tempo Plus palette pairing warm gold/amber with bright
 * Tempo emerald-lime accents in both light and dark modes.
 */
object PlusColors {
    fun goldContainer(dark: Boolean): Color = if (dark) Color(0xFF3E2D07) else Color(0xFFFFE7A3)
    fun goldCard(dark: Boolean): Color = if (dark) Color(0xFF2B210A) else Color(0xFFFFF4CC)
    fun goldAccent(dark: Boolean): Color = if (dark) Color(0xFFFFC857) else Color(0xFFE09100)
    fun goldAccentBright(dark: Boolean): Color = if (dark) Color(0xFFFFE082) else Color(0xFFFFB703)
    fun emeraldAccent(dark: Boolean): Color = if (dark) Color(0xFF7BE495) else Color(0xFF1F7A3E)
    fun emeraldContainer(dark: Boolean): Color = if (dark) Color(0xFF123620) else Color(0xFFD5F5DF)
    fun onGold(dark: Boolean): Color = if (dark) Color(0xFF2A1B00) else Color(0xFF261700)
    fun onGoldContainer(dark: Boolean): Color = if (dark) Color(0xFFFFE5A0) else Color(0xFF422800)
    fun subtleText(dark: Boolean): Color = if (dark) Color(0xFFE7CE92) else Color(0xFF6B4800)
    fun border(dark: Boolean): Color = if (dark) Color(0xFF8A6518) else Color(0xFFE6B64B)

    fun badgeBrush(dark: Boolean): Brush = Brush.linearGradient(
        colors = listOf(goldAccentBright(dark), goldAccent(dark), emeraldAccent(dark)),
    )

    fun cardBrush(dark: Boolean): Brush = Brush.linearGradient(
        colors = if (dark) {
            listOf(Color(0xFF3A2B09), Color(0xFF183121))
        } else {
            listOf(Color(0xFFFFF0B8), Color(0xFFE2F7E7))
        },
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
                    Modifier.background(PlusColors.badgeBrush(dark))
                } else {
                    Modifier
                        .background(PlusColors.goldContainer(dark).copy(alpha = 0.28f))
                        .border(1.5.dp, PlusColors.border(dark).copy(alpha = 0.85f), shape)
                },
            )
            .clickable(role = Role.Button, onClick = onClick)
            .semantics { contentDescription = desc },
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            imageVector = Icons.Rounded.Add,
            contentDescription = null,
            tint = if (active) PlusColors.onGold(dark) else PlusColors.goldAccent(dark),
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
        color = Color.Transparent,
        border = BorderStroke(
            width = if (entitled) 1.5.dp else 1.2.dp,
            color = PlusColors.border(dark).copy(alpha = if (entitled) 0.9f else 0.7f),
        ),
        modifier = modifier.fillMaxWidth(),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .background(PlusColors.cardBrush(dark)),
        ) {
            // Oversized expressive + watermark
            Box(
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .offset(x = 26.dp, y = (-26).dp)
                    .size(116.dp)
                    .graphicsLayer { rotationZ = spin }
                    .clip(if (expressive) CachedExpressiveShapes.SoftBurst else CircleShape)
                    .background(PlusColors.goldAccent(dark).copy(alpha = if (dark) 0.14f else 0.22f)),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    imageVector = Icons.Rounded.Add,
                    contentDescription = null,
                    tint = PlusColors.onGoldContainer(dark).copy(alpha = 0.22f),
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
                    PlusNameBadge(active = entitled || pluginInstalled, onClick = onOpenUpgrade, size = 44.dp)
                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                        Row(
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                text = if (entitled) "Tempo Plus active" else "More of what you love",
                                style = TempoEmphasizedType.titleEmphasized,
                                fontSize = 16.sp,
                                color = PlusColors.onGoldContainer(dark),
                            )
                        }
                        Text(
                            text = when {
                                entitled -> "Custom HEX, profile themes, seasonal palettes & app icons unlocked."
                                pluginInstalled -> "Expressive stays free forever. Plus adds extra colour, style & joy."
                                else -> "Available on Google Play and Tempo Web (not included in this OSS build)."
                            },
                            style = MaterialTheme.typography.bodySmall,
                            color = PlusColors.subtleText(dark),
                        )
                    }
                    Icon(
                        Icons.Outlined.ChevronRight,
                        contentDescription = null,
                        tint = PlusColors.onGoldContainer(dark),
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
                                color = PlusColors.emeraldContainer(dark),
                                contentColor = PlusColors.emeraldAccent(dark),
                            ) {
                                Text(
                                    sourceLabel,
                                    style = TempoEmphasizedType.labelEmphasized,
                                    fontSize = 11.sp,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                )
                            }
                        }
                        if (status.plus.seq != null && status.plus.seq in 1..10) {
                            Surface(
                                shape = CircleShape,
                                color = PlusColors.goldContainer(dark),
                                contentColor = PlusColors.onGoldContainer(dark),
                            ) {
                                Text(
                                    "Early Supporter #${status.plus.seq}",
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
                                color = PlusColors.onGoldContainer(dark),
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
                        listOf("Custom HEX", "Profile themes", "Seasonal", "App icons").forEach { chip ->
                            Surface(
                                shape = CircleShape,
                                color = PlusColors.goldContainer(dark).copy(alpha = 0.72f),
                                contentColor = PlusColors.onGoldContainer(dark),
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
                                containerColor = PlusColors.goldAccent(dark),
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
 * Convenience wrapper bound directly to [PlusRegistry.plugin] and [AccountStatusStore].
 */
@Composable
fun TempoPlusUpgradeSheet(onDismiss: () -> Unit) {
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
    onRestore: () -> Unit,
    onToggleBadge: (Boolean) -> Unit,
    onDismiss: () -> Unit,
) {
    val priceLabel by plugin.priceLabel.collectAsStateWithLifecycle()
    val sheetState = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val dark = LocalIsDarkTheme.current

    ModalBottomSheet(
        onDismissRequest = onDismiss,
        sheetState = sheetState,
        shape = RoundedCornerShape(topStart = 28.dp, topEnd = 28.dp),
    ) {
        Column(
            Modifier
                .fillMaxWidth()
                .verticalScroll(rememberScrollState())
                .padding(horizontal = 20.dp)
                .padding(bottom = 28.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                PlusNameBadge(active = true, onClick = {}, size = 50.dp)
                Column(Modifier.weight(1f)) {
                    Text("Tempo Plus", style = TempoEmphasizedType.headlineEmphasized)
                    Text(
                        if (entitled) "Unlocked on your account — thank you for supporting Tempo."
                        else "One-time unlock. Expressive & all core timetable features stay free forever.",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }

            if (status.plus.seq != null && status.plus.seq in 1..10) {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = PlusColors.goldContainer(dark),
                    contentColor = PlusColors.onGoldContainer(dark),
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Outlined.Favorite, null, tint = PlusColors.goldAccent(dark), modifier = Modifier.size(18.dp))
                        Text(
                            "Early Supporter #${status.plus.seq} of 10",
                            style = TempoEmphasizedType.labelEmphasized,
                        )
                    }
                }
            }

            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    plugin.plusFeatures().forEach { feature ->
                        Row(
                            verticalAlignment = Alignment.Top,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            Icon(
                                if (entitled) Icons.Outlined.CheckCircle else Icons.Outlined.Palette,
                                null,
                                tint = if (entitled) PlusColors.emeraldAccent(dark) else PlusColors.goldAccent(dark),
                                modifier = Modifier.padding(top = 2.dp).size(18.dp),
                            )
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

            if (entitled) {
                Surface(
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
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
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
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

            if (!message.isNullOrBlank()) {
                Surface(
                    shape = RoundedCornerShape(16.dp),
                    color = MaterialTheme.colorScheme.secondaryContainer.copy(alpha = 0.7f),
                    contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                ) {
                    Text(
                        message,
                        style = MaterialTheme.typography.bodySmall,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                    )
                }
            }

            if (!plugin.isPluginInstalled) {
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
            } else if (!entitled) {
                Button(
                    onClick = onPurchase,
                    enabled = !busy && plugin.supportsPlayBilling,
                    shape = CircleShape,
                    colors = ButtonDefaults.buttonColors(
                        containerColor = PlusColors.goldAccent(dark),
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
