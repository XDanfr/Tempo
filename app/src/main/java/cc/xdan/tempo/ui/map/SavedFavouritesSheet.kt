package cc.xdan.tempo.ui.map

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.ArrowDownward
import androidx.compose.material.icons.outlined.ArrowUpward
import androidx.compose.material.icons.outlined.Delete
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material3.AlertDialog
import androidx.compose.material3.Button
import androidx.compose.material3.FilledTonalButton
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Surface as M3Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.ui.EditorSheet
import cc.xdan.tempo.ui.IconButton
import cc.xdan.tempo.ui.Surface
import cc.xdan.tempo.ui.breakAmber
import cc.xdan.tempo.ui.meetupTeal

/** Colour accent pairing for each [SpotIcon] matching the Stitch saved favourites UI. */
@Composable
fun spotIconTint(icon: SpotIcon): Color = when (icon) {
    SpotIcon.CAFE -> breakAmber()
    SpotIcon.TRAIN -> meetupTeal()
    SpotIcon.SCHOOL -> MaterialTheme.colorScheme.secondary
    SpotIcon.FOOD -> MaterialTheme.colorScheme.tertiary
    else -> MaterialTheme.colorScheme.primary
}

/**
 * Modal popup matching Stitch's `saved_favourites_popup`: inspect, rename, reorder,
 * pick icons inline, delete, or add new spots from the map.
 */
@Composable
fun SavedFavouritesSheet(
    spots: List<MapPlace>,
    reference: MapPlace,
    onSpotsChanged: (List<MapPlace>) -> Unit,
    onAddFromMap: () -> Unit,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    var editingIconForId by remember { mutableStateOf<String?>(spots.firstOrNull()?.id) }
    var renamingSpot by remember { mutableStateOf<MapPlace?>(null) }
    var renameDraft by remember { mutableStateOf("") }

    EditorSheet(stringResource(R.string.as_saved_favourites), onDismiss) {
        Text(
            stringResource(R.string.as_saved_favourites_hint),
            style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant,
        )

        if (spots.isEmpty()) {
            M3Surface(
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
            ) {
                Text(
                    stringResource(R.string.as_no_saved_spots_yet),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    modifier = Modifier.fillMaxWidth().padding(16.dp),
                )
            }
        }

        spots.forEachIndexed { index, spot ->
            val icon = SpotIcon.fromKey(spot.iconKey)
            val tint = spotIconTint(icon)
            val iconPickerOpen = editingIconForId == spot.id
            M3Surface(
                shape = RoundedCornerShape(22.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                border = if (iconPickerOpen) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(12.dp),
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Column {
                            IconButton(
                                onClick = { onSpotsChanged(SavedSpotsStore.move(context, spot.id, -1)) },
                                enabled = index > 0,
                                modifier = Modifier.size(24.dp),
                            ) {
                                Icon(Icons.Outlined.ArrowUpward, stringResource(R.string.as_move_up), Modifier.size(15.dp))
                            }
                            IconButton(
                                onClick = { onSpotsChanged(SavedSpotsStore.move(context, spot.id, 1)) },
                                enabled = index < spots.lastIndex,
                                modifier = Modifier.size(24.dp),
                            ) {
                                Icon(Icons.Outlined.ArrowDownward, stringResource(R.string.as_move_down), Modifier.size(15.dp))
                            }
                        }

                        Surface(
                            onClick = { editingIconForId = if (iconPickerOpen) null else spot.id },
                            shape = CircleShape,
                            color = tint.copy(alpha = 0.2f),
                            border = if (iconPickerOpen) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
                            modifier = Modifier.size(44.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(icon.vector, stringResource(R.string.as_change_icon_for, spot.name), tint = tint)
                            }
                        }

                        Column(Modifier.weight(1f)) {
                            Text(
                                spot.name,
                                style = MaterialTheme.typography.titleSmall,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                listOfNotNull(
                                    spot.detail?.substringBefore(",")?.takeIf { it.isNotBlank() && it != spot.name },
                                    formatDistance(reference, spot),
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }

                        IconButton(
                            onClick = { renamingSpot = spot; renameDraft = spot.name },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(Icons.Outlined.Edit, stringResource(R.string.as_rename_name, spot.name), Modifier.size(18.dp))
                        }
                        IconButton(
                            onClick = { onSpotsChanged(SavedSpotsStore.remove(context, spot.id)) },
                            modifier = Modifier.size(34.dp),
                        ) {
                            Icon(
                                Icons.Outlined.Delete,
                                stringResource(R.string.as_remove_name, spot.name),
                                Modifier.size(18.dp),
                                tint = MaterialTheme.colorScheme.error,
                            )
                        }
                    }

                    if (iconPickerOpen) {
                        M3Surface(
                            shape = RoundedCornerShape(16.dp),
                            color = MaterialTheme.colorScheme.surfaceContainer,
                        ) {
                            Column(
                                Modifier.fillMaxWidth().padding(10.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                Text(
                                    stringResource(R.string.as_icon_for, spot.name),
                                    style = MaterialTheme.typography.labelMedium,
                                    color = MaterialTheme.colorScheme.primary,
                                )
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    SpotIcon.pickable.forEach { option ->
                                        val selected = option == icon
                                        Surface(
                                            onClick = {
                                                onSpotsChanged(SavedSpotsStore.setIcon(context, spot.id, option))
                                            },
                                            shape = CircleShape,
                                            color = if (selected) MaterialTheme.colorScheme.primary
                                            else MaterialTheme.colorScheme.surfaceContainerHigh,
                                            contentColor = if (selected) MaterialTheme.colorScheme.onPrimary
                                            else MaterialTheme.colorScheme.onSurfaceVariant,
                                            modifier = Modifier.size(36.dp),
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Icon(option.vector, option.label, Modifier.size(18.dp))
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        FilledTonalButton(
            onClick = { onDismiss(); onAddFromMap() },
            modifier = Modifier.fillMaxWidth(),
        ) {
            Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(18.dp))
            Spacer(Modifier.width(8.dp))
            Text(stringResource(R.string.as_add_spot_from_map))
        }
    }

    renamingSpot?.let { target ->
        AlertDialog(
            onDismissRequest = { renamingSpot = null },
            title = { Text(stringResource(R.string.as_rename_spot)) },
            text = {
                OutlinedTextField(
                    value = renameDraft,
                    onValueChange = { renameDraft = it.take(48) },
                    singleLine = true,
                    label = { Text(stringResource(R.string.library_name)) },
                    modifier = Modifier.fillMaxWidth(),
                )
            },
            confirmButton = {
                Button(
                    enabled = renameDraft.isNotBlank(),
                    onClick = {
                        onSpotsChanged(SavedSpotsStore.rename(context, target.id, renameDraft))
                        renamingSpot = null
                    },
                ) { Text(stringResource(R.string.action_save)) }
            },
            dismissButton = {
                TextButton(onClick = { renamingSpot = null }) { Text(stringResource(R.string.action_cancel)) }
            },
        )
    }
}
