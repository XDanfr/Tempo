package cc.xdan.tempo.ui.map

import androidx.compose.foundation.clickable
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Favorite
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material3.Button
import androidx.compose.material3.Icon
import androidx.compose.material3.ListItem
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.unit.dp
import kotlinx.coroutines.launch

@Composable
fun MapPickerScreen(
    favourites: List<MapPlace>,
    onPlacePicked: (MapPlace) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
) {
    var query by remember { mutableStateOf("") }
    var searchResults by remember { mutableStateOf<List<MapPlace>>(emptyList()) }
    var isSearching by remember { mutableStateOf(false) }
    var searchError by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<MapPlace?>(null) }
    val scope = rememberCoroutineScope()

    // Search results replace the list while a search is active; otherwise
    // the screen shows favourites, nearest first.
    val shownPlaces = if (query.isBlank()) {
        favourites.sortedBy {
            distanceMetres(
                LONDON_CENTRE.latitude,
                LONDON_CENTRE.longitude,
                it.latitude,
                it.longitude,
            )
        }
    } else {
        searchResults
    }
    val allPins = (favourites + searchResults).distinctBy { it.id }

    fun runSearch() {
        val text = query.trim()
        if (text.isEmpty()) return
        isSearching = true
        searchError = null
        scope.launch {
            try {
                searchResults = searchPlaces(text)
                if (searchResults.isEmpty()) searchError = "No places found"
            } catch (e: Exception) {
                searchError = "Search failed — check your connection and try again"
            } finally {
                isSearching = false
            }
        }
    }

    Column(modifier = modifier.fillMaxSize()) {
        OutlinedTextField(
            value = query,
            onValueChange = { query = it },
            modifier = Modifier
                .fillMaxWidth()
                .padding(horizontal = 16.dp, vertical = 12.dp),
            label = { Text("Search for a place") },
            leadingIcon = { Icon(Icons.Outlined.Search, contentDescription = null) },
            singleLine = true,
            keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
            keyboardActions = KeyboardActions(onSearch = { runSearch() }),
        )

        TempoMapView(
            places = allPins,
            selectedPlace = selected,
            onPlaceSelected = { selected = it },
            onMapTap = { _, _ -> },
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
        )

        if (searchError != null) {
            Text(
                text = searchError!!,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.error,
                modifier = Modifier.padding(horizontal = 16.dp, vertical = 8.dp),
            )
        }

        LazyColumn(
            modifier = Modifier
                .fillMaxWidth()
                .weight(1f),
            verticalArrangement = Arrangement.Top,
        ) {
            items(shownPlaces, key = { it.id }) { place ->
                ListItem(
                    headlineContent = { Text(place.name) },
                    supportingContent = {
                        Text(
                            listOfNotNull(
                                place.detail,
                                formatDistance(LONDON_CENTRE, place),
                            ).joinToString(" · "),
                        )
                    },
                    leadingContent = {
                        Icon(
                            if (place.isFavourite) Icons.Outlined.Favorite
                            else Icons.Outlined.Place,
                            contentDescription = null,
                        )
                    },
                    modifier = Modifier.clickable { selected = place },
                )
            }
            if (isSearching) {
                item {
                    Text(
                        text = "Searching…",
                        style = MaterialTheme.typography.bodyMedium,
                        modifier = Modifier.padding(16.dp),
                    )
                }
            }
        }

        Row(
            modifier = Modifier
                .fillMaxWidth()
                .padding(16.dp),
            horizontalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            Button(
                onClick = onDismiss,
                modifier = Modifier.weight(1f),
            ) { Text("Cancel") }
            Button(
                onClick = { selected?.let(onPlacePicked) },
                enabled = selected != null,
                modifier = Modifier.weight(1f),
            ) { Text("Use this place") }
        }
    }
}
