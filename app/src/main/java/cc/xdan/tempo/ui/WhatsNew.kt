package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.vector.ImageVector
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.model.TimetableCollection

/** Version code whose changes the sheet describes; bump it when a release moves things around. */
private const val WHATS_NEW_VERSION = 13

/**
 * Shows "What's new" once to people updating from an older version, pointing to new features
 * and offering a direct CTA to set up an optional Tempo account. New installs never see it.
 */
@Composable
fun WhatsNewOnUpdate(collection: TimetableCollection?, onOpenAccount: () -> Unit = {}) {
    val context = LocalContext.current
    val prefs = remember { context.getSharedPreferences("tempo_ui", android.content.Context.MODE_PRIVATE) }
    var show by remember { mutableStateOf(false) }
    LaunchedEffect(collection != null) {
        if (collection == null) return@LaunchedEffect
        val seen = prefs.getInt("whatsNewSeen", 0)
        if (seen >= WHATS_NEW_VERSION) return@LaunchedEffect
        if (collection.timetables.any { it.timetable.onboarded }) show = true
        else prefs.edit().putInt("whatsNewSeen", WHATS_NEW_VERSION).apply()
    }
    fun dismiss() {
        prefs.edit().putInt("whatsNewSeen", WHATS_NEW_VERSION).apply()
        show = false
    }
    if (show) EditorSheet("What's new in Tempo 0.8", ::dismiss) {
        WhatsNewItems()
        Button(
            onClick = { dismiss(); onOpenAccount() },
            modifier = Modifier.fillMaxWidth().height(52.dp),
        ) { Text("Set up Tempo account") }
        OutlinedButton(
            onClick = ::dismiss,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) { Text("Maybe later") }
    }
}

/** The list of changes, shared by the sheet and screenshots. */
@Composable
fun WhatsNewItems() {
    Item(Icons.Outlined.Key, "Tempo accounts", "Optional passkey sign-in with end-to-end encrypted cloud sync across your devices.")
    Item(Icons.Outlined.Group, "Friends & groups", "Add friends by @handle or invite link, and join groups to find shared frees together.")
    Item(Icons.Outlined.ChatBubbleOutline, "Encrypted chat & pins", "Message friends and groups privately, or drop a map pin for meet-ups.")
    Item(Icons.Outlined.Home, "Bento Home & 4-tab layout", "Refreshed Home, Schedule, Meet-ups and Friends tabs with expressive motion.")
}

@Composable
private fun Item(icon: ImageVector, title: String, detail: String) {
    Row(horizontalArrangement = Arrangement.spacedBy(16.dp), verticalAlignment = Alignment.Top) {
        Surface(shape = MaterialTheme.shapes.medium, color = MaterialTheme.colorScheme.secondaryContainer, modifier = Modifier.size(44.dp)) {
            Box(contentAlignment = Alignment.Center) { Icon(icon, null) }
        }
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.titleMedium)
            Text(detail, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
    }
}
