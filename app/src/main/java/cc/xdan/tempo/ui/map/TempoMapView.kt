package cc.xdan.tempo.ui.map

import android.content.Context
import android.graphics.Bitmap
import android.graphics.Canvas
import android.graphics.Color
import android.graphics.Paint
import android.graphics.Path
import android.graphics.PointF
import android.util.LruCache
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.compose.ui.Modifier
import androidx.lifecycle.compose.LocalLifecycleOwner
import androidx.compose.material3.MaterialTheme
import androidx.compose.ui.graphics.toArgb
import androidx.compose.ui.viewinterop.AndroidView
import androidx.lifecycle.Lifecycle
import androidx.lifecycle.LifecycleEventObserver
import cc.xdan.tempo.design.LocalIsDarkTheme
import org.maplibre.geojson.Feature
import org.maplibre.geojson.FeatureCollection
import org.maplibre.geojson.Point
import org.maplibre.android.MapLibre
import org.maplibre.android.camera.CameraPosition
import org.maplibre.android.camera.CameraUpdateFactory
import org.maplibre.android.geometry.LatLng
import org.maplibre.android.maps.MapLibreMap
import org.maplibre.android.maps.MapView
import org.maplibre.android.maps.Style
import org.maplibre.android.style.layers.PropertyFactory
import org.maplibre.android.style.layers.SymbolLayer
import org.maplibre.android.style.sources.GeoJsonSource

private const val PLACES_SOURCE_ID = "tempo-places"
private const val PLACES_LAYER_ID = "tempo-places-layer"
private const val PIN_IMAGE_ID = "tempo-pin"

private val pinBitmapCache = LruCache<Int, Bitmap>(8)

/** Draws the lime pin used for places. Swap the colour for your Forest
 *  lime token from the design system when integrating. */
private fun drawPinBitmap(pinColor: Int): Bitmap {
    pinBitmapCache.get(pinColor)?.let { return it }
    val size = 96
    val bitmap = Bitmap.createBitmap(size, size, Bitmap.Config.ARGB_8888)
    val canvas = Canvas(bitmap)
    val paint = Paint(Paint.ANTI_ALIAS_FLAG).apply {
        color = pinColor
        style = Paint.Style.FILL
    }
    // Teardrop: circle with a point at the bottom.
    canvas.drawCircle(48f, 40f, 28f, paint)
    val point = Path().apply {
        moveTo(26f, 52f)
        lineTo(48f, 92f)
        lineTo(70f, 52f)
        close()
    }
    canvas.drawPath(point, paint)
    paint.color = Color.WHITE
    canvas.drawCircle(48f, 40f, 11f, paint)
    pinBitmapCache.put(pinColor, bitmap)
    return bitmap
}

private fun placesToFeatures(places: List<MapPlace>): List<Feature> =
    places.map { place ->
        Feature.fromGeometry(
            Point.fromLngLat(place.longitude, place.latitude),
        ).apply {
            addStringProperty("id", place.id)
            addStringProperty("name", place.name)
        }
    }

/** Applies the pins to a loaded style: image, source, and one symbol layer. */
private fun applyPins(style: Style, places: List<MapPlace>, pinColor: Int) {
    style.addImage(PIN_IMAGE_ID, drawPinBitmap(pinColor))
    val source = style.getSourceAs<GeoJsonSource>(PLACES_SOURCE_ID)
        ?: GeoJsonSource(PLACES_SOURCE_ID).also { style.addSource(it) }
    source.setGeoJson(FeatureCollection.fromFeatures(placesToFeatures(places)))
    if (style.getLayer(PLACES_LAYER_ID) == null) {
        style.addLayer(
            SymbolLayer(PLACES_LAYER_ID, PLACES_SOURCE_ID).withProperties(
                PropertyFactory.iconImage(PIN_IMAGE_ID),
                PropertyFactory.iconAllowOverlap(true),
                PropertyFactory.iconIgnorePlacement(true),
                PropertyFactory.iconSize(1.0f),
            ),
        )
    }
}

internal fun findPlaceById(places: List<MapPlace>, id: String?): MapPlace? =
    id?.let { targetId -> places.firstOrNull { it.id == targetId } }

@Composable
fun TempoMapView(
    places: List<MapPlace>,
    selectedPlace: MapPlace?,
    onPlaceSelected: (MapPlace) -> Unit,
    onMapTap: (latitude: Double, longitude: Double) -> Unit,
    modifier: Modifier = Modifier,
    initialCenter: MapPlace = LONDON_CENTRE,
    recenterEpoch: Int = 0,
) {
    val lifecycleOwner = LocalLifecycleOwner.current
    val isDark = LocalIsDarkTheme.current
    val pinArgb = MaterialTheme.colorScheme.primary.toArgb()
    val currentPlaces by rememberUpdatedState(places)
    val currentOnPlaceSelected by rememberUpdatedState(onPlaceSelected)
    val currentOnMapTap by rememberUpdatedState(onMapTap)
    val currentPinArgb by rememberUpdatedState(pinArgb)
    val currentSelectedPlace by rememberUpdatedState(selectedPlace)
    val currentInitialCenter by rememberUpdatedState(initialCenter)
    var map by remember { mutableStateOf<MapLibreMap?>(null) }
    var mapView by remember { mutableStateOf<MapView?>(null) }
    var hasAnimatedInitialCamera by remember { mutableStateOf(false) }

    fun destroyMapView() {
        val view = mapView ?: return
        mapView = null
        map = null
        view.onDestroy()
    }

    // Forward the lifecycle to the MapView, the way MapLibre requires.
    DisposableEffect(lifecycleOwner) {
        val observer = LifecycleEventObserver { _, event ->
            when (event) {
                Lifecycle.Event.ON_START -> mapView?.onStart()
                Lifecycle.Event.ON_RESUME -> mapView?.onResume()
                Lifecycle.Event.ON_PAUSE -> mapView?.onPause()
                Lifecycle.Event.ON_STOP -> mapView?.onStop()
                Lifecycle.Event.ON_DESTROY -> destroyMapView()
                else -> Unit
            }
        }
        lifecycleOwner.lifecycle.addObserver(observer)
        onDispose {
            lifecycleOwner.lifecycle.removeObserver(observer)
            destroyMapView()
        }
    }

    AndroidView(
        modifier = modifier.fillMaxSize(),
        factory = { ctx: Context ->
            MapLibre.getInstance(ctx)
            MapView(ctx).also { view ->
                mapView = view
                view.onCreate(null)
                view.getMapAsync { readyMap ->
                    if (mapView !== view) return@getMapAsync
                    map = readyMap
                    readyMap.addOnMapClickListener { latLng ->
                        // Did the tap land on a pin? Query the places layer
                        // at the tapped screen point first.
                        val point: PointF =
                            readyMap.projection.toScreenLocation(latLng)
                        val tapped = readyMap.queryRenderedFeatures(
                            point,
                            PLACES_LAYER_ID,
                        )
                        val hit = findPlaceById(
                            places = currentPlaces,
                            id = tapped.firstOrNull()?.getStringProperty("id"),
                        )
                        if (hit != null) {
                            currentOnPlaceSelected(hit)
                        } else {
                            currentOnMapTap(latLng.latitude, latLng.longitude)
                        }
                        true
                    }
                }
            }
        },
    )

    // Load the style on initial mount and reload when the theme flips, then re-apply the pins.
    LaunchedEffect(isDark, map) {
        val readyMap = map ?: return@LaunchedEffect
        readyMap.setStyle(
            Style.Builder().fromUri(TempoMapStyle.styleUrl(isDark)),
        ) { style ->
            applyPins(style, currentPlaces, currentPinArgb)
            if (!hasAnimatedInitialCamera) {
                hasAnimatedInitialCamera = true
                val startTarget = currentSelectedPlace ?: currentInitialCenter
                readyMap.animateCamera(
                    CameraUpdateFactory.newCameraPosition(
                        CameraPosition.Builder()
                            .target(
                                LatLng(
                                    startTarget.latitude,
                                    startTarget.longitude,
                                ),
                            )
                            .zoom(14.5)
                            .build(),
                    ),
                    800,
                )
            }
        }
    }

    // Keep the pins in sync when the list changes.
    LaunchedEffect(places, map, pinArgb) {
        val readyMap = map ?: return@LaunchedEffect
        readyMap.getStyle { style -> applyPins(style, places, pinArgb) }
    }

    LaunchedEffect(recenterEpoch) {
        if (recenterEpoch == 0) return@LaunchedEffect
        map?.animateCamera(
            CameraUpdateFactory.newCameraPosition(
                CameraPosition.Builder()
                    .target(LatLng(initialCenter.latitude, initialCenter.longitude))
                    .zoom(14.5)
                    .build(),
            ),
            600,
        )
    }

    // Move the camera when a place is selected from the list.
    LaunchedEffect(selectedPlace) {
        val place = selectedPlace ?: return@LaunchedEffect
        map?.animateCamera(
            CameraUpdateFactory.newCameraPosition(
                CameraPosition.Builder()
                    .target(LatLng(place.latitude, place.longitude))
                    .zoom(15.0)
                    .build(),
            ),
            600,
        )
    }
}
