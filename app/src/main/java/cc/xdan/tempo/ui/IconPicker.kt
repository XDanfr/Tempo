package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.grid.*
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
import cc.xdan.tempo.model.SubjectIcon

@Composable
fun IconPicker(selected: SubjectIcon, dismiss: () -> Unit, choose: (SubjectIcon) -> Unit) {
    var query by rememberSaveable { mutableStateOf("") }
    var category by rememberSaveable { mutableStateOf("All") }
    var pending by rememberSaveable { mutableStateOf(selected) }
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
            leadingIcon = { Icon(Icons.Outlined.Search, null) }, modifier = Modifier.fillMaxWidth(), singleLine = true,
            trailingIcon = { if (query.isNotEmpty()) IconButton(onClick = { query = "" }) { Icon(Icons.Outlined.Close, stringResource(R.string.icon_picker_clear)) } })
        ChoiceField(stringResource(R.string.icon_picker_category), category, listOf("All", "Study", "Creative", "Work", "Everyday"), { catLabels[it] ?: it }, { category = it })
        if (matches.isEmpty()) Text(stringResource(R.string.icon_picker_empty))
        LazyVerticalGrid(state = gridState, columns = GridCells.Adaptive(88.dp), modifier = Modifier.fillMaxWidth().weight(1f),
            horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            items(matches, key = { it.icon.name }) { option ->
                val active = pending == option.icon
                Surface(onClick = { pending = option.icon }, shape = MaterialTheme.shapes.medium,
                    color = if (active) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = if (active) BorderStroke(2.dp, MaterialTheme.colorScheme.primary) else null) {
                    Column(Modifier.heightIn(min = 88.dp).padding(12.dp), horizontalAlignment = Alignment.CenterHorizontally, verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        Icon(option.icon.vector() ?: Icons.Outlined.Block, null, Modifier.size(28.dp))
                        Text(option.title, style = MaterialTheme.typography.labelMedium, maxLines = 2)
                    }
                }
            }
        }
    }
}
