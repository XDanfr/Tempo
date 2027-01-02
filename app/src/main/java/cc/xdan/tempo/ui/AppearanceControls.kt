package cc.xdan.tempo.ui

import android.os.Build
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.shrinkVertically
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material.icons.rounded.Add
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.StrokeCap
import androidx.compose.ui.graphics.drawscope.DrawScope
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.LocalIsDarkTheme
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.design.seasonalColorScheme
import cc.xdan.tempo.design.seedColorScheme
import cc.xdan.tempo.i18n.labelRes
import cc.xdan.tempo.model.*
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import kotlin.math.PI
import kotlin.math.cos
import kotlin.math.sin

fun ThemePreset.label(): String = when (this) {
    ThemePreset.FOREST -> "Forest"; ThemePreset.OCEAN -> "Ocean"; ThemePreset.AMBER -> "Amber"
    ThemePreset.MATERIAL_YOU -> "Material You"; ThemePreset.RED -> "Red"
    ThemePreset.VIOLET -> "Violet"; ThemePreset.ROSE -> "Rose"
}

private val themePresetOptions = listOf(ThemePreset.FOREST, ThemePreset.MATERIAL_YOU, ThemePreset.OCEAN,
    ThemePreset.AMBER, ThemePreset.RED, ThemePreset.VIOLET, ThemePreset.ROSE)

private val holidayThemeOptions = listOf(
    SeasonalTheme.NEW_YEARS,
    SeasonalTheme.VALENTINES,
    SeasonalTheme.ST_PATRICKS,
    SeasonalTheme.EASTER,
    SeasonalTheme.HALLOWEEN,
    SeasonalTheme.BONFIRE,
    SeasonalTheme.CHRISTMAS,
)

@Composable
fun AppearanceControls(
    appearance: Appearance,
    previewAppearance: Appearance? = null,
    onPreviewAppearance: ((Appearance?) -> Unit)? = null,
    change: (Appearance) -> Unit,
) {
    val blockStyleLabels = BlockStyle.entries.associateWith { stringResource(it.labelRes()) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.appearance_theme), style = MaterialTheme.typography.titleLarge)
        ThemeSelector(
            appearance = appearance,
            previewAppearance = previewAppearance,
            onPreviewAppearance = onPreviewAppearance,
            change = change,
        )
        FeelSelector(appearance.feel) { change(appearance.copy(feel = it)) }
        PillChoiceField(stringResource(R.string.appearance_block_style), appearance.blockStyle, BlockStyle.entries,
            { blockStyleLabels.getValue(it) },
            { change(appearance.copy(blockStyle = it, breakStyle = appearance.effectiveBreakStyle)) })
        PillChoiceField(stringResource(R.string.appearance_break_style), appearance.effectiveBreakStyle, BlockStyle.entries,
            { blockStyleLabels.getValue(it) },
            { change(appearance.copy(breakStyle = it)) })
        Row(verticalAlignment = Alignment.CenterVertically) { Text(stringResource(R.string.appearance_show_icons), Modifier.weight(1f)); Switch(appearance.showIcons, { change(appearance.copy(showIcons = it)) }) }
        Row(verticalAlignment = Alignment.CenterVertically) { Text(stringResource(R.string.appearance_show_locations), Modifier.weight(1f)); Switch(appearance.showLocations, { change(appearance.copy(showLocations = it)) }) }
        val context = androidx.compose.ui.platform.LocalContext.current
        val seasonalTouches = rememberSeasonalTouchesEnabled()
        Row(
            modifier = Modifier
                .fillMaxWidth()
                .hapticToggleable(seasonalTouches, role = androidx.compose.ui.semantics.Role.Switch) {
                    SeasonalPrefs.setEnabled(context, it)
                }
                .padding(vertical = 4.dp),
            verticalAlignment = Alignment.CenterVertically,
        ) {
            Column(Modifier.weight(1f)) {
                Text(stringResource(R.string.appearance_seasonal_touches), style = MaterialTheme.typography.bodyLarge)
                Text(
                    "Auto-enables New Year's, Valentine's, St. Patrick's, Easter, Halloween, Bonfire & Christmas in season. Free for everyone.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Switch(checked = seasonalTouches, onCheckedChange = null)
        }
    }
}

@Composable
fun ThemeSelector(
    appearance: Appearance,
    previewAppearance: Appearance? = null,
    onPreviewAppearance: ((Appearance?) -> Unit)? = null,
    change: (Appearance) -> Unit,
) {
    val dark = when (appearance.mode) { ThemeMode.DARK -> true; ThemeMode.LIGHT -> false; ThemeMode.SYSTEM -> isSystemInDarkTheme() }
    val entitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val plugin = PlusRegistry.plugin
    var showHexPicker by remember { mutableStateOf(false) }
    var showPlusSheet by remember { mutableStateOf(false) }
    val effectiveAppearance = previewAppearance ?: appearance
    val customSeed = effectiveAppearance.customThemeSeed
    val customActive = (entitled || previewAppearance != null) && customSeed != null && !effectiveAppearance.dynamicColour
    val normalizedSeason = effectiveAppearance.seasonalTheme.normalized()
    val hasHolidayOverride = (entitled || previewAppearance != null) && normalizedSeason != SeasonalTheme.AUTO
    var holidaysExpanded by remember(hasHolidayOverride) { mutableStateOf(hasHolidayOverride) }

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.fillMaxWidth().testTag("theme-presets"), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            themePresetOptions.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { preset ->
                        ThemePresetCard(
                            preset,
                            dark,
                            !customActive && !hasHolidayOverride && appearance.selectedPreset == preset,
                            Modifier.weight(1f).fillMaxHeight(),
                        ) {
                            onPreviewAppearance?.invoke(null)
                            change(appearance.copy(preset = preset, dynamicColour = false, customThemeSeed = null, seasonalTheme = SeasonalTheme.AUTO))
                        }
                    }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
            // Custom HEX theme slot (live preview for non-Plus users when preview hook is present)
            if (plugin.isPluginInstalled) {
                Surface(
                    onClick = {
                        if (entitled || onPreviewAppearance != null) showHexPicker = true else showPlusSheet = true
                    },
                    modifier = Modifier.fillMaxWidth(),
                    shape = RoundedCornerShape(24.dp),
                    color = if (customActive) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = if (customActive) BorderStroke(2.dp, MaterialTheme.colorScheme.primary)
                    else BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Box(
                            Modifier
                                .size(34.dp)
                                .clip(CircleShape)
                                .background(
                                    if (customSeed != null) Color(customSeed)
                                    else MaterialTheme.colorScheme.secondaryContainer,
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                if (entitled) Icons.Outlined.Colorize else Icons.Outlined.Lock,
                                contentDescription = null,
                                modifier = Modifier.size(18.dp),
                                tint = if (customSeed != null) cc.xdan.tempo.design.subjectForeground(Color(customSeed))
                                else MaterialTheme.colorScheme.onSecondaryContainer,
                            )
                        }
                        Column(Modifier.weight(1f)) {
                            Text("Custom HEX theme", style = TempoEmphasizedType.titleEmphasized)
                            Text(
                                when {
                                    customActive && !entitled -> "#%06X · Preview".format(customSeed!! and 0xFFFFFFL)
                                    customActive -> "#%06X · Active".format(customSeed!! and 0xFFFFFFL)
                                    entitled -> "Pick any colour for your entire app"
                                    onPreviewAppearance != null -> "Tap to try live preview (Plus to keep)"
                                    else -> "Tempo Plus — unlock exact HEX themes"
                                },
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (customActive) {
                            IconButton(onClick = {
                                if (entitled) change(appearance.copy(customThemeSeed = null))
                                else onPreviewAppearance?.invoke(null)
                            }) {
                                Icon(Icons.Outlined.Close, contentDescription = "Clear custom theme")
                            }
                        } else {
                            Icon(
                                if (entitled) Icons.Outlined.ChevronRight else Icons.Outlined.StarOutline,
                                contentDescription = null,
                                tint = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }

                // Collapsible Holiday & Plus themes section with full preview cards & static motifs
                val chevronRot by animateFloatAsState(
                    targetValue = if (holidaysExpanded) 180f else 0f,
                    animationSpec = TempoMotion.fastSpatial(),
                    label = "holidayChevron",
                )
                Surface(
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(
                        1.dp,
                        if (hasHolidayOverride) MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                        else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.5f),
                    ),
                    modifier = Modifier.fillMaxWidth(),
                ) {
                    Column(Modifier.fillMaxWidth()) {
                        Surface(
                            onClick = { holidaysExpanded = !holidaysExpanded },
                            color = Color.Transparent,
                            shape = RoundedCornerShape(24.dp),
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                PlusCornerBadge(size = 22.dp)
                                Column(Modifier.weight(1f)) {
                                    Text("Holiday & Plus themes", style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp)
                                    Text(
                                        when {
                                            hasHolidayOverride && !entitled -> "${normalizedSeason.displayName()} · Preview"
                                            hasHolidayOverride -> "${normalizedSeason.displayName()} · Active"
                                            else -> "7 holiday themes year-round"
                                        },
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                Icon(
                                    Icons.Outlined.ExpandMore,
                                    contentDescription = if (holidaysExpanded) "Collapse" else "Expand",
                                    modifier = Modifier.graphicsLayer { rotationZ = chevronRot },
                                    tint = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                        AnimatedVisibility(
                            visible = holidaysExpanded,
                            enter = expandVertically(TempoMotion.fastSpatial()) + fadeIn(TempoMotion.effects()),
                            exit = shrinkVertically(TempoMotion.fastSpatial()) + fadeOut(TempoMotion.effects()),
                        ) {
                            Column(
                                Modifier.fillMaxWidth().padding(start = 12.dp, end = 12.dp, bottom = 12.dp),
                                verticalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (hasHolidayOverride) {
                                    OutlinedButton(
                                        onClick = {
                                            if (entitled) change(appearance.copy(seasonalTheme = SeasonalTheme.AUTO))
                                            else onPreviewAppearance?.invoke(null)
                                        },
                                        shape = CircleShape,
                                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 6.dp),
                                    ) {
                                        Icon(Icons.Outlined.AutoAwesome, null, Modifier.size(16.dp))
                                        Spacer(Modifier.width(6.dp))
                                        Text("Reset to Auto (in season)")
                                    }
                                }
                                holidayThemeOptions.chunked(2).forEach { row ->
                                    Row(
                                        Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        row.forEach { season ->
                                            val active = hasHolidayOverride && normalizedSeason == season
                                            HolidayThemePreviewCard(
                                                label = season.displayName(),
                                                scheme = seasonalColorScheme(season, dark) ?: presetColorScheme(ThemePreset.FOREST, dark),
                                                season = season,
                                                goldTheme = false,
                                                active = active,
                                                isPreview = active && !entitled,
                                                dark = dark,
                                                modifier = Modifier.weight(1f).fillMaxHeight(),
                                                onClick = {
                                                    if (!entitled) {
                                                        if (onPreviewAppearance != null) {
                                                            onPreviewAppearance(appearance.copy(seasonalTheme = season, customThemeSeed = null, dynamicColour = false))
                                                        } else {
                                                            showPlusSheet = true
                                                        }
                                                    } else {
                                                        onPreviewAppearance?.invoke(null)
                                                        change(appearance.copy(seasonalTheme = season, customThemeSeed = null, dynamicColour = false))
                                                    }
                                                },
                                            )
                                        }
                                        if (row.size == 1) Spacer(Modifier.weight(1f))
                                    }
                                }
                            }
                        }
                    }
                }
            } else {
                Text(
                    "Custom HEX and year-round holiday themes are available with Tempo Plus.",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.padding(horizontal = 4.dp),
                )
            }
        }
        ExpressiveConnectedGroup(
            options = ThemeMode.entries,
            selectedOption = appearance.mode,
            onSelect = { change(appearance.copy(mode = it)) },
            label = { stringResource(it.labelRes()) },
        )
    }
    if (showHexPicker && plugin.isPluginInstalled) {
        plugin.CustomHexPickerSheet(
            initialArgb = customSeed ?: 0xFF2E6F40L,
            title = if (entitled) "Custom HEX theme" else "Preview custom HEX theme",
            onPick = { picked ->
                if (entitled) {
                    change(appearance.copy(customThemeSeed = picked, dynamicColour = false))
                } else {
                    onPreviewAppearance?.invoke(appearance.copy(customThemeSeed = picked, dynamicColour = false))
                }
                showHexPicker = false
            },
            onDismiss = { showHexPicker = false },
        )
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(onDismiss = { showPlusSheet = false })
    }
}

@Composable
internal fun PlusCornerBadge(size: androidx.compose.ui.unit.Dp = 20.dp, modifier: Modifier = Modifier) {
    val dark = LocalIsDarkTheme.current
    Box(
        modifier = modifier
            .size(size)
            .clip(CircleShape)
            .background(PlusColors.goldAccentBright(dark)),
        contentAlignment = Alignment.Center,
    ) {
        Icon(
            Icons.Rounded.Add,
            contentDescription = "Tempo Plus",
            tint = PlusColors.onGold(dark),
            modifier = Modifier.size(size * 0.72f),
        )
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun HolidayThemePreviewCard(
    label: String,
    scheme: ColorScheme,
    season: SeasonalTheme?,
    goldTheme: Boolean,
    active: Boolean,
    isPreview: Boolean,
    dark: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val cardShape = RoundedCornerShape(if (expressive) 26.dp else 18.dp)
    val swatches = listOf(scheme.primary, scheme.tertiary, scheme.primaryContainer)
    val swatchShapes = if (expressive) {
        listOf(CachedExpressiveShapes.Cookie6Sided, CircleShape, CachedExpressiveShapes.Arch)
    } else listOf(CircleShape, CircleShape, CircleShape)

    Surface(
        onClick = onClick,
        modifier = modifier.semantics { selected = active },
        color = scheme.surfaceContainerLow,
        contentColor = scheme.onSurface,
        shape = cardShape,
        border = if (active) BorderStroke(2.2.dp, scheme.primary)
        else BorderStroke(1.dp, scheme.outlineVariant.copy(alpha = 0.6f)),
    ) {
        Box(Modifier.fillMaxSize()) {
            // Static holiday motif Canvas artwork across the card
            Canvas(Modifier.matchParentSize()) {
                drawStaticHolidayCardArtwork(season, goldTheme, dark, scheme.primary, scheme.tertiary)
            }
            PlusCornerBadge(
                size = 20.dp,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .padding(10.dp),
            )
            Column(
                Modifier.fillMaxWidth().padding(13.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(horizontalArrangement = Arrangement.spacedBy(5.dp)) {
                    swatches.forEachIndexed { idx, colour ->
                        Box(Modifier.size(22.dp).clip(swatchShapes[idx]).background(colour))
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(label, style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp, maxLines = 1)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(
                            if (active) Icons.Outlined.CheckCircleOutline else Icons.Outlined.AutoAwesome,
                            null,
                            Modifier.size(13.dp),
                            tint = scheme.primary,
                        )
                        Text(
                            when {
                                isPreview -> "Preview"
                                active -> "Selected"
                                else -> "Plus"
                            },
                            style = MaterialTheme.typography.labelSmall,
                            color = scheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

private fun DrawScope.drawStaticHolidayCardArtwork(
    season: SeasonalTheme?,
    goldTheme: Boolean,
    dark: Boolean,
    primary: Color,
    tertiary: Color,
) {
    val w = size.width
    val h = size.height
    val a = if (dark) 0.42f else 0.34f
    when {
        goldTheme -> {
            drawStarSparkle(Offset(w * 0.80f, h * 0.62f), 8f, Color(0xFFFFCA28).copy(alpha = a + 0.14f))
            drawStarSparkle(Offset(w * 0.62f, h * 0.80f), 5f, Color(0xFFFFE082).copy(alpha = a))
            drawCircle(Color(0xFFFFCA28).copy(alpha = a), 2.5f, Offset(w * 0.90f, h * 0.42f))
        }
        season == SeasonalTheme.NEW_YEARS -> {
            drawStarSparkle(Offset(w * 0.78f, h * 0.60f), 9f, Color(0xFFE8C97A).copy(alpha = a + 0.12f))
            drawStarSparkle(Offset(w * 0.60f, h * 0.78f), 5.5f, Color(0xFFD6DCE8).copy(alpha = a + 0.08f))
            drawDiamond(Offset(w * 0.90f, h * 0.46f), 4f, Color(0xFFE8C97A).copy(alpha = a))
            drawCircle(Color(0xFFD6DCE8).copy(alpha = a), 2.5f, Offset(w * 0.70f, h * 0.34f))
            drawCircle(Color(0xFFE8C97A).copy(alpha = a), 2.2f, Offset(w * 0.88f, h * 0.80f))
        }
        season == SeasonalTheme.VALENTINES -> {
            drawMiniHeart(Offset(w * 0.78f, h * 0.64f), 11f, Color(0xFFFF4D7D).copy(alpha = a + 0.08f))
            drawMiniHeart(Offset(w * 0.62f, h * 0.44f), 6.5f, Color(0xFFFF9EB5).copy(alpha = a))
            drawMiniHeart(Offset(w * 0.90f, h * 0.46f), 5.5f, Color(0xFFFFB6C6).copy(alpha = a))
        }
        season == SeasonalTheme.ST_PATRICKS -> {
            drawMiniClover(Offset(w * 0.78f, h * 0.62f), 11f, Color(0xFF1EC96B).copy(alpha = a + 0.08f))
            drawMiniClover(Offset(w * 0.60f, h * 0.44f), 6.5f, Color(0xFF4ADE80).copy(alpha = a))
            drawCircle(Color(0xFFB7F397).copy(alpha = a), 3f, Offset(w * 0.90f, h * 0.82f))
        }
        season == SeasonalTheme.EASTER -> {
            // Diagonal pastel stripes + egg accents
            val stripeCols = listOf(Color(0xFFC9A7FF), Color(0xFFFFE082), Color(0xFF9EEFD0), Color(0xFFFFB6C6))
            for (i in 0..3) {
                val x = w * (0.48f + i * 0.16f)
                drawLine(
                    color = stripeCols[i].copy(alpha = a * 0.55f),
                    start = Offset(x, h + 6f),
                    end = Offset(x + h * 0.55f, -6f),
                    strokeWidth = 7f,
                    cap = StrokeCap.Round,
                )
            }
            drawOval(Color(0xFFC9A7FF).copy(alpha = a + 0.1f), Offset(w * 0.72f, h * 0.48f), Size(14f, 18f))
            drawOval(Color(0xFFFFE082).copy(alpha = a + 0.1f), Offset(w * 0.84f, h * 0.58f), Size(11f, 14f))
        }
        season == SeasonalTheme.HALLOWEEN -> {
            // Mini pumpkin + warm embers
            val pCenter = Offset(w * 0.79f, h * 0.64f)
            drawRoundRect(Color(0xFF4D7C0F).copy(alpha = a + 0.1f), Offset(pCenter.x - 2f, pCenter.y - 13f), Size(4f, 6f))
            drawOval(Color(0xFFFF6D1A).copy(alpha = a + 0.14f), Offset(pCenter.x - 11f, pCenter.y - 8f), Size(22f, 17f))
            drawCircle(Color(0xFFFFB07A).copy(alpha = a), 3f, Offset(w * 0.64f, h * 0.42f))
            drawCircle(Color(0xFFFF8F40).copy(alpha = a), 2.2f, Offset(w * 0.88f, h * 0.42f))
        }
        season == SeasonalTheme.BONFIRE -> {
            drawFireworkBurst(Offset(w * 0.78f, h * 0.58f), 14f, Color(0xFFFFD166).copy(alpha = a + 0.12f))
            drawFireworkBurst(Offset(w * 0.60f, h * 0.40f), 8f, Color(0xFFFF6B2B).copy(alpha = a))
            drawCircle(Color(0xFFFFE8A8).copy(alpha = a), 2.2f, Offset(w * 0.89f, h * 0.82f))
        }
        season == SeasonalTheme.CHRISTMAS -> {
            drawSnowflake(Offset(w * 0.78f, h * 0.60f), 11f, Color(0xFFB8E6FF).copy(alpha = a + 0.14f))
            drawSnowflake(Offset(w * 0.60f, h * 0.42f), 6.5f, Color(0xFF7BCBFF).copy(alpha = a))
            drawCircle(Color.White.copy(alpha = a), 2.4f, Offset(w * 0.88f, h * 0.80f))
            drawCircle(primary.copy(alpha = a * 0.8f), 2f, Offset(w * 0.68f, h * 0.84f))
        }
        else -> {
            drawCircle(tertiary.copy(alpha = a * 0.5f), 18f, Offset(w * 0.82f, h * 0.72f))
        }
    }
}

private fun DrawScope.drawStarSparkle(center: Offset, r: Float, color: Color) {
    val p = Path().apply {
        moveTo(center.x, center.y - r)
        lineTo(center.x + r * 0.28f, center.y - r * 0.28f)
        lineTo(center.x + r, center.y)
        lineTo(center.x + r * 0.28f, center.y + r * 0.28f)
        lineTo(center.x, center.y + r)
        lineTo(center.x - r * 0.28f, center.y + r * 0.28f)
        lineTo(center.x - r, center.y)
        lineTo(center.x - r * 0.28f, center.y - r * 0.28f)
        close()
    }
    drawPath(p, color)
}

private fun DrawScope.drawDiamond(center: Offset, r: Float, color: Color) {
    val p = Path().apply {
        moveTo(center.x, center.y - r)
        lineTo(center.x + r, center.y)
        lineTo(center.x, center.y + r)
        lineTo(center.x - r, center.y)
        close()
    }
    drawPath(p, color)
}

private fun DrawScope.drawMiniHeart(center: Offset, r: Float, color: Color) {
    val p = Path().apply {
        moveTo(center.x, center.y + r * 0.75f)
        cubicTo(center.x - r * 1.1f, center.y + r * 0.05f, center.x - r * 0.95f, center.y - r * 0.9f, center.x - r * 0.42f, center.y - r * 0.9f)
        cubicTo(center.x - r * 0.15f, center.y - r * 0.9f, center.x, center.y - r * 0.65f, center.x, center.y - r * 0.55f)
        cubicTo(center.x, center.y - r * 0.65f, center.x + r * 0.15f, center.y - r * 0.9f, center.x + r * 0.42f, center.y - r * 0.9f)
        cubicTo(center.x + r * 0.95f, center.y - r * 0.9f, center.x + r * 1.1f, center.y + r * 0.05f, center.x, center.y + r * 0.75f)
        close()
    }
    drawPath(p, color)
}

private fun DrawScope.drawMiniClover(center: Offset, r: Float, color: Color) {
    val off = r * 0.36f
    val lr = r * 0.40f
    drawCircle(color, lr, Offset(center.x - off, center.y - off * 0.85f))
    drawCircle(color, lr, Offset(center.x + off, center.y - off * 0.85f))
    drawCircle(color, lr, Offset(center.x - off, center.y + off * 0.85f))
    drawCircle(color, lr, Offset(center.x + off, center.y + off * 0.85f))
}

private fun DrawScope.drawFireworkBurst(center: Offset, r: Float, color: Color) {
    for (i in 0 until 8) {
        val rad = (i * 45.0) * PI / 180.0
        drawLine(
            color = color,
            start = Offset(center.x + cos(rad).toFloat() * r * 0.25f, center.y + sin(rad).toFloat() * r * 0.25f),
            end = Offset(center.x + cos(rad).toFloat() * r, center.y + sin(rad).toFloat() * r),
            strokeWidth = 2.2f,
            cap = StrokeCap.Round,
        )
    }
}

private fun DrawScope.drawSnowflake(center: Offset, r: Float, color: Color) {
    for (i in 0 until 3) {
        val rad = (i * 60.0) * PI / 180.0
        val dx = cos(rad).toFloat() * r
        val dy = sin(rad).toFloat() * r
        drawLine(color, Offset(center.x - dx, center.y - dy), Offset(center.x + dx, center.y + dy), strokeWidth = 2f, cap = StrokeCap.Round)
    }
    drawCircle(color, r * 0.22f, center, style = Stroke(width = 1.6f))
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun FeelSelector(feel: ExpressiveFeel, onSelect: (ExpressiveFeel) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text(stringResource(R.string.appearance_feel), style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            listOf(
                Triple(ExpressiveFeel.EXPRESSIVE, stringResource(R.string.feel_expressive), stringResource(R.string.feel_expressive_desc)),
                Triple(ExpressiveFeel.CALM, stringResource(R.string.feel_calm), stringResource(R.string.feel_calm_desc)),
            ).forEach { (option, title, subtitle) ->
                val active = feel == option
                Surface(
                    onClick = { onSelect(option) },
                    modifier = Modifier.weight(1f).fillMaxHeight().semantics { selected = active },
                    color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    shape = RoundedCornerShape(28.dp),
                    border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
                ) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        Box(
                            Modifier
                                .size(30.dp)
                                .clip(if (option == ExpressiveFeel.EXPRESSIVE) CachedExpressiveShapes.Cookie9Sided else CircleShape)
                                .background(if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant),
                        )
                        Text(title, style = TempoEmphasizedType.titleEmphasized)
                        Text(
                            subtitle,
                            style = MaterialTheme.typography.bodySmall,
                            color = if (active) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f) else MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ThemePresetCard(preset: ThemePreset, dark: Boolean, active: Boolean, modifier: Modifier, choose: () -> Unit) {
    val enabled = preset != ThemePreset.MATERIAL_YOU || Build.VERSION.SDK_INT >= 31
    val preview = if (preset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        val context = androidx.compose.ui.platform.LocalContext.current
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(preset, dark)
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val swatches = listOf(preview.primary, preview.tertiary, preview.primaryContainer)
    val swatchShapes = if (expressive) {
        listOf(CachedExpressiveShapes.Cookie6Sided, CircleShape, CachedExpressiveShapes.Arch)
    } else listOf(CircleShape, CircleShape, CircleShape)
    Surface(
        onClick = choose,
        enabled = enabled,
        modifier = modifier.semantics { selected = active },
        color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = RoundedCornerShape(if (expressive) 28.dp else 20.dp),
        border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
    ) {
        Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                swatches.forEachIndexed { idx, colour ->
                    Box(Modifier.size(28.dp).clip(swatchShapes[idx]).background(colour))
                }
            }
            Text(stringResource(preset.labelRes()), style = TempoEmphasizedType.titleEmphasized)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(if (active) Icons.Outlined.CheckCircleOutline else Icons.Outlined.Palette, null, Modifier.size(16.dp))
                Text(if (!enabled) "Android 12+" else if (active) "Selected" else if (preset == ThemePreset.MATERIAL_YOU) "Wallpaper" else "Preset", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}
