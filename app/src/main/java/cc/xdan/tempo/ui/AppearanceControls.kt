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
fun AppearanceControls(appearance: Appearance, change: (Appearance) -> Unit) {
    val blockStyleLabels = BlockStyle.entries.associateWith { stringResource(it.labelRes()) }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text(stringResource(R.string.appearance_theme), style = MaterialTheme.typography.titleLarge)
        ThemeSelector(appearance, change)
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
                    stringResource(R.string.appearance_seasonal_touches_desc),
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            Switch(checked = seasonalTouches, onCheckedChange = null)
        }
    }
}

@Composable
fun ThemeSelector(appearance: Appearance, change: (Appearance) -> Unit) {
    val dark = when (appearance.mode) { ThemeMode.DARK -> true; ThemeMode.LIGHT -> false; ThemeMode.SYSTEM -> isSystemInDarkTheme() }
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Column(Modifier.fillMaxWidth().testTag("theme-presets"), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            themePresetOptions.chunked(2).forEach { row ->
                Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                    row.forEach { preset ->
                        ThemePresetCard(preset, dark, appearance.selectedPreset == preset,
                            Modifier.weight(1f).fillMaxHeight()) {
                            change(appearance.copy(preset = preset, dynamicColour = false))
                        }
                    }
                    if (row.size == 1) Spacer(Modifier.weight(1f))
                }
            }
        }
        ExpressiveConnectedGroup(
            options = ThemeMode.entries,
            selectedOption = appearance.mode,
            onSelect = { change(appearance.copy(mode = it)) },
            label = { stringResource(it.labelRes()) },
        )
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
                                .clip(if (option == ExpressiveFeel.EXPRESSIVE) MaterialShapes.Cookie9Sided.toShape() else CircleShape)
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
        listOf(MaterialShapes.Cookie6Sided.toShape(), CircleShape, MaterialShapes.Arch.toShape())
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
