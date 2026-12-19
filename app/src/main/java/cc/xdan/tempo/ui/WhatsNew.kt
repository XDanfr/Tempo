package cc.xdan.tempo.ui

import android.content.Context
import androidx.compose.foundation.horizontalScroll
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.rememberScrollState
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.model.TimetableCollection
import kotlinx.serialization.Serializable
import kotlinx.serialization.json.Json
import java.time.LocalDate
import java.time.format.DateTimeFormatter
import java.util.Locale

@Serializable
data class ReleasesManifest(
    val releases: List<ReleaseEntry> = emptyList(),
)

@Serializable
data class ReleaseEntry(
    val versionName: String,
    val androidVersionCode: Int = 0,
    val date: String = "",
    val headline: String = "",
    val compatibility: String = "",
    val highlights: List<ReleaseHighlight> = emptyList(),
)

@Serializable
data class ReleaseHighlight(
    val icon: String = "new_releases",
    val title: String,
    val detail: String,
    val platforms: String = "all",
)

private val releasesJson = Json { ignoreUnknownKeys = true }

/** Parses the shared releases.json manifest into typed models. */
fun parseReleasesManifest(rawJson: String): ReleasesManifest =
    runCatching { releasesJson.decodeFromString<ReleasesManifest>(rawJson) }
        .getOrElse { ReleasesManifest() }

/** Loads releases.json bundled into Android assets during the build. */
fun loadReleasesManifest(context: Context): ReleasesManifest =
    runCatching {
        context.assets.open("releases.json").bufferedReader(Charsets.UTF_8).use { reader ->
            parseReleasesManifest(reader.readText())
        }
    }.getOrElse { ReleasesManifest() }

/** Filters release highlights relevant to Android (`android` or `all`). */
fun ReleaseEntry.highlightsForAndroid(): List<ReleaseHighlight> =
    highlights.filter { it.platforms == "all" || it.platforms == "android" }

/** Returns the highest Android versionCode declared in the manifest. */
fun latestAndroidVersionCode(manifest: ReleasesManifest): Int =
    manifest.releases.maxOfOrNull { it.androidVersionCode } ?: 0

/** Maps releases.json icon keys to Material icons with a safe default fallback. */
fun whatsNewIcon(key: String): ImageVector = when (key) {
    "key" -> Icons.Outlined.Key
    "devices" -> Icons.Outlined.Devices
    "group" -> Icons.Outlined.Group
    "link" -> Icons.Outlined.Link
    "lock" -> Icons.Outlined.Lock
    "shield" -> Icons.Outlined.Shield
    "delete" -> Icons.Outlined.DeleteOutline
    "chat" -> Icons.Outlined.ChatBubbleOutline
    "home" -> Icons.Outlined.Home
    else -> Icons.Outlined.NewReleases
}

/** Formats an ISO release date (e.g. `2026-12-18`) as `December 2026`. */
fun formatReleaseMonthYear(isoDate: String, locale: Locale = Locale.ENGLISH): String {
    if (isoDate.isBlank()) return ""
    return runCatching {
        LocalDate.parse(isoDate).format(DateTimeFormatter.ofPattern("MMMM yyyy", locale))
    }.getOrElse { isoDate }
}

/**
 * Shows "What's new" once to people updating from an older version, and allows
 * reopening on demand from Settings via [forceOpen] (even on fresh installs).
 * New installs never see the automatic popup on first launch.
 */
@Composable
fun WhatsNewOnUpdate(
    collection: TimetableCollection?,
    forceOpen: Boolean = false,
    onDismiss: () -> Unit = {},
    onOpenAccount: () -> Unit = {},
    manifestOverride: ReleasesManifest? = null,
) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("tempo_ui", Context.MODE_PRIVATE) }
    val manifest = remember(manifestOverride) { manifestOverride ?: loadReleasesManifest(context) }
    val latestCode = remember(manifest) { latestAndroidVersionCode(manifest) }
    var autoShow by remember { mutableStateOf(false) }

    LaunchedEffect(collection != null, latestCode) {
        if (collection == null || latestCode <= 0) return@LaunchedEffect
        val seen = prefs.getInt("whatsNewSeen", 0)
        if (seen >= latestCode) return@LaunchedEffect
        if (collection.timetables.any { it.timetable.onboarded }) {
            autoShow = true
        } else {
            prefs.edit().putInt("whatsNewSeen", latestCode).apply()
        }
    }

    val visible = (autoShow || forceOpen) && manifest.releases.isNotEmpty()
    var selectedVersion by remember(manifest) {
        mutableStateOf(manifest.releases.firstOrNull()?.versionName ?: "")
    }
    LaunchedEffect(visible, manifest) {
        if (visible && manifest.releases.isNotEmpty()) {
            selectedVersion = manifest.releases.first().versionName
        }
    }

    fun dismiss() {
        if (latestCode > 0) {
            prefs.edit().putInt("whatsNewSeen", latestCode).apply()
        }
        autoShow = false
        onDismiss()
    }

    if (visible) {
        val activeRelease = manifest.releases.firstOrNull { it.versionName == selectedVersion }
            ?: manifest.releases.first()
        EditorSheet(
            title = stringResource(R.string.whats_new_title_version, activeRelease.versionName),
            dismiss = ::dismiss,
        ) {
            val formattedDate = formatReleaseMonthYear(activeRelease.date)
            if (formattedDate.isNotBlank()) {
                Text(
                    text = stringResource(R.string.whats_new_released_subtitle, formattedDate),
                    style = MaterialTheme.typography.bodyMedium,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                )
            }
            if (manifest.releases.size > 1) {
                Row(
                    modifier = Modifier.fillMaxWidth().horizontalScroll(rememberScrollState()),
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    manifest.releases.forEach { release ->
                        val selected = release.versionName == activeRelease.versionName
                        FilterChip(
                            selected = selected,
                            onClick = { selectedVersion = release.versionName },
                            label = { Text(release.versionName) },
                        )
                    }
                }
            }
            WhatsNewItems(activeRelease.highlightsForAndroid())
            Button(
                onClick = ::dismiss,
                modifier = Modifier.fillMaxWidth().height(52.dp),
            ) {
                Text(stringResource(R.string.as_got_it))
            }
        }
    }
}

/** The list of release highlight rows, shared by the sheet and previews. */
@Composable
fun WhatsNewItems(highlights: List<ReleaseHighlight>) {
    highlights.forEach { highlight ->
        Item(whatsNewIcon(highlight.icon), highlight.title, highlight.detail)
    }
}

@Composable
private fun Item(icon: ImageVector, title: String, detail: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) {
        Surface(
            shape = MaterialTheme.shapes.medium,
            color = MaterialTheme.colorScheme.secondaryContainer,
            modifier = Modifier.size(44.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(icon, null, tint = MaterialTheme.colorScheme.onSecondaryContainer)
            }
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(
                detail,
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}
