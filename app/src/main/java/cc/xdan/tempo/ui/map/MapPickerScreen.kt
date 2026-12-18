package cc.xdan.tempo.ui.map

import android.Manifest
import android.content.Context
import android.content.pm.PackageManager
import android.location.Location
import android.location.LocationManager
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.MyLocation
import androidx.compose.material.icons.outlined.PinDrop
import androidx.compose.material.icons.outlined.Place
import androidx.compose.material.icons.outlined.Search
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface as M3Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.graphics.Path
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalInspectionMode
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.ui.Button
import cc.xdan.tempo.ui.IconButton
import cc.xdan.tempo.ui.Surface
import cc.xdan.tempo.ui.breakAmber
import cc.xdan.tempo.ui.meetupTeal
import kotlinx.coroutines.launch

/** Best-effort one-shot coarse location without background tracking or Play Services dependency. */
internal fun readLastCoarseLocation(context: Context): MapPlace? {
    val hasCoarse = context.checkSelfPermission(Manifest.permission.ACCESS_COARSE_LOCATION) == PackageManager.PERMISSION_GRANTED
    if (!hasCoarse) return null
    val lm = context.getSystemService(Context.LOCATION_SERVICE) as? LocationManager ?: return null
    val providers = listOf(LocationManager.GPS_PROVIDER, LocationManager.NETWORK_PROVIDER, LocationManager.PASSIVE_PROVIDER)
    val best: Location = providers.mapNotNull { runCatching { lm.getLastKnownLocation(it) }.getOrNull() }
        .maxByOrNull { it.time } ?: return null
    return MapPlace("you", context.getString(R.string.as_current_area), best.latitude, best.longitude)
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun MapPickerScreen(
    favourites: List<MapPlace>,
    onPlacePicked: (MapPlace) -> Unit,
    onDismiss: () -> Unit,
    modifier: Modifier = Modifier,
    onFavouritesChanged: (List<MapPlace>) -> Unit = {},
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val keyboard = LocalSoftwareKeyboardController.current
    val inspecting = LocalInspectionMode.current

    var savedSpots by remember(favourites) { mutableStateOf(favourites) }
    var deviceLocation by remember { mutableStateOf(readLastCoarseLocation(context)) }
    val reference = deviceLocation ?: savedSpots.firstOrNull() ?: LONDON_CENTRE

    var query by remember { mutableStateOf("") }
    var searchResults by remember { mutableStateOf<List<MapPlace>>(emptyList()) }
    var isSearching by remember { mutableStateOf(false) }
    var searchError by remember { mutableStateOf<String?>(null) }
    var selected by remember { mutableStateOf<MapPlace?>(savedSpots.firstOrNull()) }
    var editingFavourites by remember { mutableStateOf(false) }
    var recenterEpoch by remember { mutableIntStateOf(0) }

    val registryOwner = LocalActivityResultRegistryOwner.current
    val locationLauncher = if (registryOwner != null) {
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) {
                deviceLocation = readLastCoarseLocation(context)
                recenterEpoch++
            }
        }
    } else null

    LaunchedEffect(favourites) { savedSpots = favourites }

    val shownPlaces = remember(query, savedSpots, searchResults, reference) {
        val base = if (query.isBlank()) savedSpots else searchResults
        base.sortedBy { distanceMetres(reference.latitude, reference.longitude, it.latitude, it.longitude) }
    }
    val allPins = remember(savedSpots, searchResults, selected) {
        (savedSpots + searchResults + listOfNotNull(selected)).distinctBy { it.id }
    }

    fun runSearch() {
        val text = query.trim()
        if (text.isEmpty()) return
        keyboard?.hide()
        isSearching = true
        searchError = null
        scope.launch {
            try {
                searchResults = searchPlaces(text, nearby = reference)
                if (searchResults.isEmpty()) searchError = context.getString(R.string.as_no_places_found)
                else if (selected == null || searchResults.none { it.id == selected?.id }) {
                    selected = searchResults.minByOrNull {
                        distanceMetres(reference.latitude, reference.longitude, it.latitude, it.longitude)
                    }
                }
            } catch (_: Exception) {
                searchError = context.getString(R.string.as_search_failed)
            } finally {
                isSearching = false
            }
        }
    }

    Scaffold(
        modifier = modifier.fillMaxSize(),
        containerColor = MaterialTheme.colorScheme.surface,
        topBar = {
            Row(
                Modifier
                    .fillMaxWidth()
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Surface(
                    onClick = onDismiss,
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    modifier = Modifier.size(40.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                    }
                }
                Text(stringResource(R.string.as_pick_a_spot), style = MaterialTheme.typography.headlineSmall)
                Surface(
                    onClick = { selected?.let(onPlacePicked) },
                    enabled = selected != null,
                    shape = CircleShape,
                    color = if (selected != null) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                    contentColor = if (selected != null) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                ) {
                    Text(
                        stringResource(R.string.as_use_spot),
                        style = MaterialTheme.typography.labelLarge,
                        modifier = Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                    )
                }
            }
        },
        bottomBar = {
            Box(Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp)) {
                Button(
                    onClick = { selected?.let(onPlacePicked) },
                    enabled = selected != null,
                    modifier = Modifier.fillMaxWidth(),
                    shape = CircleShape,
                    contentPadding = PaddingValues(vertical = 14.dp),
                ) {
                    Icon(Icons.Outlined.PinDrop, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(8.dp))
                    Text(selected?.let { stringResource(R.string.as_select_place_name, it.name) } ?: stringResource(R.string.as_select_a_place), maxLines = 1, overflow = TextOverflow.Ellipsis)
                }
            }
        },
    ) { innerPadding ->
        LazyColumn(
            modifier = Modifier.padding(innerPadding).fillMaxSize(),
            contentPadding = PaddingValues(horizontal = 16.dp, vertical = 4.dp),
            verticalArrangement = Arrangement.spacedBy(14.dp),
        ) {
            item(key = "search") {
                M3Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary),
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(start = 16.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Icon(Icons.Outlined.Search, null, tint = MaterialTheme.colorScheme.primary)
                        Box(Modifier.weight(1f)) {
                            if (query.isEmpty()) {
                                Text(
                                    stringResource(R.string.as_search_nearby_places),
                                    style = MaterialTheme.typography.bodyLarge,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                            BasicTextField(
                                value = query,
                                onValueChange = { query = it },
                                singleLine = true,
                                textStyle = MaterialTheme.typography.bodyLarge.copy(color = MaterialTheme.colorScheme.onSurface),
                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                keyboardOptions = KeyboardOptions(imeAction = ImeAction.Search),
                                keyboardActions = KeyboardActions(onSearch = { runSearch() }),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                        Surface(
                            onClick = {
                                if (deviceLocation != null) recenterEpoch++
                                else locationLauncher?.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                            },
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainer,
                        ) {
                            Text(
                                if (deviceLocation != null) stringResource(R.string.as_gps_active) else stringResource(R.string.as_nearby_first),
                                style = MaterialTheme.typography.labelMedium,
                                color = meetupTeal(),
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                            )
                        }
                    }
                }
            }

            item(key = "map") {
                M3Surface(
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                    modifier = Modifier.fillMaxWidth().height(210.dp),
                ) {
                    Box(Modifier.fillMaxSize()) {
                        val useStaticCanvas = inspecting || android.os.Build.FINGERPRINT.equals("robolectric", ignoreCase = true)
                        if (useStaticCanvas) {
                            PreviewMapCanvas(Modifier.fillMaxSize())
                        } else {
                            TempoMapView(
                                places = allPins,
                                selectedPlace = selected,
                                onPlaceSelected = { selected = it },
                                onMapTap = { lat, lng ->
                                    selected = MapPlace(
                                        id = "pin:%.4f,%.4f".format(lat, lng),
                                        name = context.getString(R.string.as_pinned_spot),
                                        latitude = lat,
                                        longitude = lng,
                                        detail = "%.4f, %.4f".format(lat, lng),
                                    )
                                },
                                initialCenter = reference,
                                recenterEpoch = recenterEpoch,
                                modifier = Modifier.fillMaxSize(),
                            )
                        }
                        Row(
                            Modifier.fillMaxWidth().padding(12.dp).align(Alignment.TopCenter),
                            horizontalArrangement = Arrangement.SpaceBetween,
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            M3Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Text(
                                    selected?.name ?: reference.name,
                                    style = MaterialTheme.typography.labelMedium,
                                    modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                )
                            }
                            Surface(
                                onClick = {
                                    if (deviceLocation == null) locationLauncher?.launch(Manifest.permission.ACCESS_COARSE_LOCATION)
                                    else recenterEpoch++
                                },
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.9f),
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                                modifier = Modifier.size(36.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.MyLocation, stringResource(R.string.as_recenter_map), Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                                }
                            }
                        }

                        selected?.let { sel ->
                            M3Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surface.copy(alpha = 0.92f),
                                modifier = Modifier.align(Alignment.BottomStart).padding(12.dp),
                            ) {
                                Row(
                                    Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                                ) {
                                    Box(Modifier.size(8.dp).clip(CircleShape).background(meetupTeal()))
                                    Text(
                                        formatDistance(reference, sel),
                                        style = MaterialTheme.typography.labelMedium,
                                        color = meetupTeal(),
                                    )
                                }
                            }
                        }
                    }
                }
            }

            item(key = "favHeader") {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        stringResource(R.string.as_favourite_spots),
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Surface(
                        onClick = { editingFavourites = true },
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                    ) {
                        Row(
                            Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Outlined.Edit, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(stringResource(R.string.action_edit), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }

            item(key = "favRow") {
                if (savedSpots.isEmpty()) {
                    Text(
                        stringResource(R.string.as_star_result_hint),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(savedSpots, key = { it.id }) { spot ->
                            val icon = SpotIcon.fromKey(spot.iconKey.takeIf { it != "place" } ?: SavedSpotsStore.guessIcon(spot).key)
                            val tint = spotIconTint(icon)
                            val isSelected = selected?.id == spot.id
                            Surface(
                                onClick = { selected = spot },
                                shape = RoundedCornerShape(24.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                border = BorderStroke(
                                    width = if (isSelected) 2.dp else 1.dp,
                                    color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.outlineVariant,
                                ),
                                modifier = Modifier.width(136.dp),
                            ) {
                                Column(
                                    Modifier.padding(12.dp),
                                    verticalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    M3Surface(
                                        shape = CircleShape,
                                        color = tint.copy(alpha = 0.2f),
                                        modifier = Modifier.size(40.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(icon.vector, null, tint = tint)
                                        }
                                    }
                                    Column {
                                        Text(
                                            spot.name,
                                            style = MaterialTheme.typography.labelLarge,
                                            fontWeight = FontWeight.SemiBold,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Text(
                                            formatDistance(reference, spot),
                                            style = MaterialTheme.typography.labelSmall,
                                            color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                }
                            }
                        }
                    }
                }
            }

            item(key = "resultsHeader") {
                Text(
                    if (query.isBlank()) stringResource(R.string.as_saved_closest_spots) else stringResource(R.string.as_closest_results_for, query.trim()),
                    style = MaterialTheme.typography.labelLarge,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }

            if (isSearching) {
                item(key = "loading") {
                    Box(Modifier.fillMaxWidth().padding(vertical = 12.dp), contentAlignment = Alignment.Center) {
                        LoadingIndicator(Modifier.size(32.dp))
                    }
                }
            }

            searchError?.let { err ->
                item(key = "err") {
                    Text(err, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.error)
                }
            }

            items(shownPlaces, key = { it.id }) { place ->
                val isSelected = selected?.id == place.id
                val isFav = savedSpots.any { it.id == place.id }
                val icon = SpotIcon.fromKey(place.iconKey.takeIf { it != "place" } ?: SavedSpotsStore.guessIcon(place).key)
                Surface(
                    onClick = { selected = place },
                    shape = RoundedCornerShape(24.dp),
                    color = if (isSelected) MaterialTheme.colorScheme.surfaceContainerHigh else MaterialTheme.colorScheme.surfaceContainerLow,
                    border = if (isSelected) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
                ) {
                    Row(
                        Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        M3Surface(
                            shape = CircleShape,
                            color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHigh,
                            contentColor = if (isSelected) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(40.dp),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                Icon(if (isFav) icon.vector else Icons.Outlined.Place, null, Modifier.size(20.dp))
                            }
                        }
                        Column(Modifier.weight(1f)) {
                            Text(
                                place.name,
                                style = MaterialTheme.typography.titleMedium,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                listOfNotNull(
                                    formatDistance(reference, place),
                                    place.detail?.substringBefore(",")?.takeIf { it != place.name },
                                ).joinToString(" · "),
                                style = MaterialTheme.typography.bodySmall,
                                color = if (isSelected) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                            )
                        }
                        IconButton(
                            onClick = {
                                val next = SavedSpotsStore.toggle(context, place)
                                savedSpots = next
                                onFavouritesChanged(next)
                            },
                            modifier = Modifier.size(36.dp),
                        ) {
                            Icon(
                                if (isFav) Icons.Filled.Star else Icons.Outlined.StarOutline,
                                if (isFav) stringResource(R.string.as_remove_from_favourites) else stringResource(R.string.as_save_to_favourites),
                                tint = if (isFav) breakAmber() else MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
    }

    if (editingFavourites) {
        SavedFavouritesSheet(
            spots = savedSpots,
            reference = reference,
            onSpotsChanged = { next -> savedSpots = next; onFavouritesChanged(next) },
            onAddFromMap = {},
            onDismiss = { editingFavourites = false },
        )
    }
}

@Composable
private fun PreviewMapCanvas(modifier: Modifier = Modifier) {
    val bg = MaterialTheme.colorScheme.surfaceContainerLow
    val park = MaterialTheme.colorScheme.surfaceContainer
    val road = MaterialTheme.colorScheme.surfaceContainerHigh
    val majorRoad = MaterialTheme.colorScheme.surfaceContainerHighest
    val rail = MaterialTheme.colorScheme.outlineVariant
    Canvas(modifier) {
        drawRect(bg)
        drawRoundRect(
            color = park,
            topLeft = Offset(size.width * 0.58f, size.height * 0.08f),
            size = androidx.compose.ui.geometry.Size(size.width * 0.36f, size.height * 0.36f),
            cornerRadius = androidx.compose.ui.geometry.CornerRadius(16.dp.toPx()),
        )
        drawLine(road, Offset(0f, size.height * 0.7f), Offset(size.width, size.height * 0.56f), 8.dp.toPx())
        drawLine(road, Offset(size.width * 0.32f, 0f), Offset(size.width * 0.42f, size.height), 7.dp.toPx())
        val curve = Path().apply {
            moveTo(0f, size.height * 0.48f)
            quadraticTo(size.width * 0.45f, size.height * 0.42f, size.width, size.height * 0.52f)
        }
        drawPath(curve, majorRoad, style = Stroke(10.dp.toPx()))
        drawLine(
            rail,
            Offset(0f, size.height * 0.84f),
            Offset(size.width, size.height * 0.78f),
            2.dp.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(14f, 14f)),
        )
    }
}
