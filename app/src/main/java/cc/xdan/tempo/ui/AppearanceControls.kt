package cc.xdan.tempo.ui

import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.*
import cc.xdan.tempo.design.presetColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.platform.testTag
import androidx.compose.ui.res.stringResource
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.labelRes

fun ThemePreset.label(): String = when (this) {
    ThemePreset.FOREST -> "Forest"; ThemePreset.OCEAN -> "Ocean"; ThemePreset.AMBER -> "Amber"
    ThemePreset.MATERIAL_YOU -> "Material You"; ThemePreset.RED -> "Red"
    ThemePreset.VIOLET -> "Violet"; ThemePreset.ROSE -> "Rose"
}

private val themePresetOptions = listOf(ThemePreset.FOREST, ThemePreset.MATERIAL_YOU, ThemePreset.OCEAN,
    ThemePreset.AMBER, ThemePreset.RED, ThemePreset.VIOLET, ThemePreset.ROSE)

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
        val entitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
        val plugin = PlusRegistry.plugin
        var showSeasonalPlusSheet by remember { mutableStateOf(false) }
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
        if (plugin.isPluginInstalled) {
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        "Seasonal theme",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    if (!entitled) {
                        PlusNameBadge(active = false, showWhenInactive = true, onClick = { showSeasonalPlusSheet = true }, size = 18.dp)
                    }
                }
                @OptIn(ExperimentalLayoutApi::class)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    val normalizedCurrent = (previewAppearance ?: appearance).seasonalTheme.normalized()
                    SeasonalTheme.selectableSeasons.forEach { theme ->
                        val label = theme.displayName()
                        val selected = normalizedCurrent == theme
                        val locked = !entitled && theme != SeasonalTheme.AUTO
                        FilterChip(
                            selected = selected,
                            onClick = {
                                if (locked) {
                                    if (onPreviewAppearance != null) {
                                        onPreviewAppearance(appearance.copy(seasonalTheme = theme))
                                    } else {
                                        showSeasonalPlusSheet = true
                                    }
                                } else {
                                    onPreviewAppearance?.invoke(null)
                                    change(appearance.copy(seasonalTheme = theme))
                                }
                            },
                            label = { Text(label) },
                            leadingIcon = if (locked) {
                                { Icon(Icons.Outlined.Lock, null, Modifier.size(15.dp)) }
                            } else null,
                        )
                    }
                }
            }
        }
        if (showSeasonalPlusSheet) {
            TempoPlusUpgradeSheet(onDismiss = { showSeasonalPlusSheet = false })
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
    val customSeed = (previewAppearance ?: appearance).customThemeSeed
    val customActive = (entitled || previewAppearance != null) && customSeed != null && !(previewAppearance ?: appearance).dynamicColour

    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.fillMaxWidth().testTag("theme-presets"), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            themePresetOptions.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { preset ->
                        ThemePresetCard(preset, dark, !customActive && appearance.selectedPreset == preset,
                            Modifier.weight(1f).fillMaxHeight()) {
                            onPreviewAppearance?.invoke(null)
                            change(appearance.copy(preset = preset, dynamicColour = false, customThemeSeed = null))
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
            } else {
                Text(
                    "Custom HEX themes are available with Tempo Plus on Google Play and Tempo Web.",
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
