package cc.xdan.tempo.ui

import android.os.Build
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.model.*
import cc.xdan.tempo.design.presetColorScheme
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.platform.testTag

fun ThemePreset.label(): String = when (this) {
    ThemePreset.FOREST -> "Forest"; ThemePreset.OCEAN -> "Ocean"; ThemePreset.AMBER -> "Amber"
    ThemePreset.MATERIAL_YOU -> "Material You"; ThemePreset.RED -> "Red"
    ThemePreset.VIOLET -> "Violet"; ThemePreset.ROSE -> "Rose"
}

private val themePresetOptions = listOf(ThemePreset.FOREST, ThemePreset.MATERIAL_YOU, ThemePreset.OCEAN,
    ThemePreset.AMBER, ThemePreset.RED, ThemePreset.VIOLET, ThemePreset.ROSE)

@Composable
fun AppearanceControls(appearance: Appearance, change: (Appearance) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
        Text("Theme presets", style = MaterialTheme.typography.titleLarge)
        ThemeSelector(appearance, change)
        FeelSelector(appearance.feel) { change(appearance.copy(feel = it)) }
        PillChoiceField("Subject blocks", appearance.blockStyle, BlockStyle.entries,
            { if (it == BlockStyle.FILLED) "Filled" else "Outlines" },
            { change(appearance.copy(blockStyle = it, breakStyle = appearance.effectiveBreakStyle)) })
        PillChoiceField("Break blocks", appearance.effectiveBreakStyle, BlockStyle.entries,
            { if (it == BlockStyle.FILLED) "Filled" else "Outlines" },
            { change(appearance.copy(breakStyle = it)) })
        Row(verticalAlignment = Alignment.CenterVertically) { Text("Show icons", Modifier.weight(1f)); Switch(appearance.showIcons, { change(appearance.copy(showIcons = it)) }) }
        Row(verticalAlignment = Alignment.CenterVertically) { Text("Show locations", Modifier.weight(1f)); Switch(appearance.showLocations, { change(appearance.copy(showLocations = it)) }) }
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
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            ThemeMode.entries.forEach { mode ->
                val press = androidx.compose.runtime.remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                FilterChip(appearance.mode == mode, { change(appearance.copy(mode = mode)) },
                    label = { Text(mode.name.lowercase().replaceFirstChar { it.titlecase() }, Modifier.fillMaxWidth(), textAlign = androidx.compose.ui.text.style.TextAlign.Center) },
                    modifier = squishWeight(press), interactionSource = press)
            }
        }
    }
}

@Composable
private fun FeelSelector(feel: ExpressiveFeel, onSelect: (ExpressiveFeel) -> Unit) {
    Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
        Text("Motion & feel", style = MaterialTheme.typography.titleSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            listOf(
                Triple(ExpressiveFeel.EXPRESSIVE, "Expressive", "Bouncy springs & playful shapes"),
                Triple(ExpressiveFeel.CALM, "Calm", "Crisp motion & quieter surfaces"),
            ).forEach { (option, title, subtitle) ->
                val active = feel == option
                Surface(
                    onClick = { onSelect(option) },
                    modifier = Modifier.weight(1f).fillMaxHeight().semantics { selected = active },
                    color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    shape = MaterialTheme.shapes.large,
                    border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
                ) {
                    Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Text(title, style = MaterialTheme.typography.titleSmall)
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

@Composable
private fun ThemePresetCard(preset: ThemePreset, dark: Boolean, active: Boolean, modifier: Modifier, choose: () -> Unit) {
    val enabled = preset != ThemePreset.MATERIAL_YOU || Build.VERSION.SDK_INT >= 31
    val preview = if (preset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        val context = androidx.compose.ui.platform.LocalContext.current
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(preset, dark)
    val swatches = listOf(preview.primary, preview.tertiary, preview.surfaceContainerHigh)
    Surface(onClick = choose, enabled = enabled, modifier = modifier.semantics { selected = active },
        color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
        shape = MaterialTheme.shapes.large, border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null) {
        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
            Row(horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                swatches.forEach { colour -> Box(Modifier.size(26.dp).background(colour, CircleShape)) }
            }
            Text(preset.label(), style = MaterialTheme.typography.titleSmall)
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                Icon(if (active) Icons.Outlined.CheckCircleOutline else Icons.Outlined.Palette, null, Modifier.size(16.dp))
                Text(if (!enabled) "Android 12+" else if (active) "Selected" else if (preset == ThemePreset.MATERIAL_YOU) "Wallpaper" else "Preset", style = MaterialTheme.typography.labelSmall)
            }
        }
    }
}
