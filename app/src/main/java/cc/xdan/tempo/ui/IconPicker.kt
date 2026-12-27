package cc.xdan.tempo.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.SubjectIcon

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun IconPicker(selected: SubjectIcon, dismiss: () -> Unit, choose: (SubjectIcon) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("All") }
    var pending by rememberSaveable { mutableStateOf(selected) }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val matches = iconOptions.filter { option ->
        (category == "All" || option.category == category) &&
            (option.title + " " + option.keywords).contains(query.trim(), ignoreCase = true)
    }
    val gridState = rememberLazyGridState()
    LaunchedEffect(query, category) { gridState.scrollToItem(0) }
    val catLabels = mapOf(
        "All" to stringResource(R.string.icon_cat_all),
        "Study" to stringResource(R.string.icon_cat_study),
        "Creative" to stringResource(R.string.icon_cat_creative),
        "Work" to stringResource(R.string.icon_cat_work),
        "Everyday" to stringResource(R.string.icon_cat_everyday),
    )
    EditorSheet(stringResource(R.string.icon_picker_title), dismiss, confirm = { choose(pending) }, confirmLabel = stringResource(R.string.icon_picker_use), scrollContent = false) {
        OutlinedTextField(query, { query = it }, label = { Text(stringResource(R.string.icon_picker_search, iconOptions.size)) },
            leadingIcon = { Icon(Icons.Outlined.Search, null) }, shape = RoundedCornerShape(18.dp), modifier = Modifier.fillMaxWidth(), singleLine = true,
            trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, stringResource(R.string.icon_picker_clear)) } })
        Row(Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf("All", "Study", "Creative", "Work", "Everyday").forEach { cat ->
                val picked = category == cat
                val corner by animateDpAsState(if (picked && expressive) 12.dp else 20.dp, TempoMotion.fastSpatial(), label = "iconCatCorner")
                val bg by animateColorAsState(if (picked) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh, TempoMotion.effects(), label = "iconCatBg")
                val fg by animateColorAsState(if (picked) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant, TempoMotion.effects(), label = "iconCatFg")
                ExpressiveSurface(
                    onClick = { category = cat },
                    shape = RoundedCornerShape(corner),
                    color = bg,
                    contentColor = fg,
                ) {
                    Text(catLabels[cat] ?: cat, style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp))
                }
            }
        }
        if (matches.isEmpty()) Text(stringResource(R.string.icon_picker_empty), color = MaterialTheme.colorScheme.onSurfaceVariant)
        LazyVerticalGrid(state = gridState, columns = GridCells.Adaptive(88.dp), modifier = Modifier.fillMaxWidth().weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(matches, key = { it.icon.name }) { option ->
                val active = pending == option.icon
                ExpressiveSurface(
                    onClick = { pending = option.icon },
                    shape = RoundedCornerShape(if (expressive) 20.dp else 14.dp),
                    color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (active) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                    border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null,
                ) {
                    Column(Modifier.heightIn(min = 88.dp).padding(10.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        ExpressiveShapeMedallion(
                            shape = if (active && expressive) MaterialShapes.Cookie6Sided.toShape() else CircleShape,
                            containerColor = if (active) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                            contentColor = if (active) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            size = 40.dp,
                        ) {
                            Icon(option.icon.vector() ?: Icons.Outlined.Block, null, Modifier.size(22.dp))
                        }
                        Text(option.title, style = MaterialTheme.typography.labelMedium, maxLines = 2)
                    }
                }
            }
        }
    }
}
