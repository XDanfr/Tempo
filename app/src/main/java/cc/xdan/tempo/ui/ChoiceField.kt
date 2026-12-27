package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.clickable
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.input.nestedscroll.nestedScroll
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.ExpressiveFeel
import kotlinx.coroutines.launch

/**
 * Read-only field that opens a bottom sheet of options, styled like Tempo's other sheets.
 * Deliberately avoids ExposedDropdownMenuBox, whose anchor gesture never expanded in R8 release builds.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun <T> ChoiceField(label: String, selected: T, options: List<T>, optionLabel: (T) -> String, select: (T) -> Unit,
    leading: (@Composable (T) -> Unit)? = null) {
    var open by remember { mutableStateOf(false) }
    val haptics = cc.xdan.tempo.design.rememberTempoHaptics()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    ExpressiveSurface(
        onClick = { haptics.press(); open = true },
        shape = RoundedCornerShape(if (expressive) 20.dp else 12.dp),
        color = MaterialTheme.colorScheme.surfaceContainerHigh,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
        modifier = Modifier
            .fillMaxWidth()
            .semantics { role = Role.DropdownList },
    ) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            leading?.invoke(selected)
            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                Text(label, style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                Text(optionLabel(selected), style = TempoEmphasizedType.titleEmphasized, maxLines = 1, overflow = TextOverflow.Ellipsis)
            }
            Surface(
                shape = if (expressive) RoundedCornerShape(10.dp) else CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHighest,
                modifier = Modifier.size(32.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.ExpandMore, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
    }
    if (open) ChoiceSheet(label, selected, options, optionLabel, leading, { open = false }) { select(it) }
}

@OptIn(ExperimentalMaterial3Api::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun <T> ChoiceSheet(title: String, selected: T, options: List<T>, optionLabel: (T) -> String,
    leading: (@Composable (T) -> Unit)?, dismiss: () -> Unit, select: (T) -> Unit) {
    val state = rememberModalBottomSheetState(skipPartiallyExpanded = true)
    val scope = rememberCoroutineScope()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val close: (T?) -> Unit = { choice ->
        scope.launch { state.hide() }.invokeOnCompletion { if (choice != null) select(choice); dismiss() }
    }
    ModalBottomSheet(onDismissRequest = dismiss, sheetState = state, shape = RoundedCornerShape(topStart = 36.dp, topEnd = 36.dp)) {
        Text(title, Modifier.padding(start = 24.dp, end = 24.dp, bottom = 14.dp), style = MaterialTheme.typography.headlineSmall)
        LazyColumn(Modifier.fillMaxWidth().nestedScroll(KeepFlingsInContent), contentPadding = PaddingValues(start = 20.dp, end = 20.dp, bottom = 24.dp),
            verticalArrangement = Arrangement.spacedBy(3.dp)) {
            itemsIndexed(options) { index, option ->
                val active = option == selected
                ExpressiveSegmentedRow(
                    index = index,
                    count = options.size,
                    onClick = { close(option) },
                    containerColor = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    modifier = Modifier.semantics { this.selected = active },
                ) {
                    leading?.invoke(option)
                    Text(optionLabel(option), Modifier.weight(1f), style = TempoEmphasizedType.titleEmphasized)
                    if (active) {
                        ExpressiveShapeMedallion(
                            shape = if (expressive) MaterialShapes.Cookie6Sided.toShape() else CircleShape,
                            containerColor = MaterialTheme.colorScheme.primary,
                            contentColor = MaterialTheme.colorScheme.onPrimary,
                            size = 30.dp,
                        ) {
                            Icon(Icons.Outlined.CheckCircle, "Selected", Modifier.size(18.dp))
                        }
                    }
                }
            }
        }
        Spacer(Modifier.navigationBarsPadding())
    }
}
