package cc.xdan.tempo.ui

import android.content.Intent
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalClipboardManager
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.AnnotatedString
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.data.ShareCrypto
import cc.xdan.tempo.data.ShareOptions
import cc.xdan.tempo.data.SharedTimetable
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.sessionWord
import cc.xdan.tempo.model.subjectWord
import cc.xdan.tempo.share.OwnedShare
import cc.xdan.tempo.share.ShareClient
import cc.xdan.tempo.share.ShareStore
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

/**
 * Create, update or stop an encrypted share link for one of your timetables. Rooms and notes are
 * left out unless chosen; the link's key never reaches the server.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ShareSheet(timetableId: String, timetable: Timetable, profileName: String, setProfileName: (String) -> Unit, dismiss: () -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val clipboard = LocalClipboardManager.current
    var owned by remember { mutableStateOf(ShareStore.owned(context, timetableId)) }
    var name by rememberSaveable { mutableStateOf(profileName) }
    var rooms by rememberSaveable { mutableStateOf(owned?.rooms ?: false) }
    var notes by rememberSaveable { mutableStateOf(owned?.notes ?: false) }
    var busy by remember { mutableStateOf(false) }
    var message by remember { mutableStateOf<String?>(null) }
    fun run(action: suspend () -> Unit) = scope.launch {
        busy = true; message = null
        try { action() } catch (e: kotlinx.coroutines.CancellationException) { throw e } catch (e: Exception) { message = e.message ?: "Sharing didn't work. Try again." }
        finally { busy = false }
    }
    suspend fun encrypt(key: String) = withContext(Dispatchers.Default) { ShareCrypto.encrypt(name.trim(), timetable, ShareOptions(rooms, notes), key) }
    EditorSheet(stringResource(R.string.share_modal_title, timetable.name), dismiss) {
        Text(stringResource(R.string.share_modal_subtitle),
            style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
        OutlinedTextField(name, { name = it.take(40) }, label = { Text(stringResource(R.string.share_your_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth(),
            supportingText = { Text(stringResource(R.string.share_name_hint)) }, leadingIcon = { Icon(Icons.Outlined.Person, null) })
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            ExpressiveSegmentedRow(0, 2, onClick = { rooms = !rooms }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.share_include_rooms), style = cc.xdan.tempo.design.TempoEmphasizedType.titleEmphasized)
                    Text(stringResource(R.string.share_include_rooms_desc), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(rooms, null)
            }
            ExpressiveSegmentedRow(1, 2, onClick = { notes = !notes }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.share_include_notes), style = cc.xdan.tempo.design.TempoEmphasizedType.titleEmphasized)
                    Text(stringResource(R.string.share_include_notes_desc), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
                Switch(notes, null)
            }
        }
        AnimatedContent(owned, label = "share state", contentKey = { it != null }, transitionSpec = { fadeIn(TempoMotion.effects()) togetherWith fadeOut(TempoMotion.exit()) }) { share ->
            Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                if (share == null) {
                    Button(enabled = name.isNotBlank() && !busy, modifier = Modifier.fillMaxWidth().height(52.dp), onClick = { run {
                        if (name.trim() != profileName) setProfileName(name)
                        val key = ShareCrypto.newKey()
                        val (id, token) = ShareClient.create(encrypt(key))
                        OwnedShare(id, key, token, rooms, notes).also {
                            ShareStore.save(context, timetableId, it); owned = it
                            ShareStore.setUploadedHash(context, timetableId, cc.xdan.tempo.share.ShareSync.contentHash(name.trim(), timetable, it))
                            cc.xdan.tempo.share.ShareSync.ensureScheduled(context)
                        }
                    } }) { Icon(Icons.Outlined.Link, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.share_create_link)) }
                } else {
                    Surface(shape = RoundedCornerShape(20.dp), color = MaterialTheme.colorScheme.secondaryContainer) {
                        Text(share.link.url, Modifier.fillMaxWidth().padding(14.dp), style = MaterialTheme.typography.bodySmall, maxLines = 2)
                    }
                    Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                        val sharePress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        val copyPress = remember { androidx.compose.foundation.interaction.MutableInteractionSource() }
                        val copiedMsg = stringResource(R.string.share_copied)
                        Button(onClick = {
                            context.startActivity(Intent.createChooser(Intent(Intent.ACTION_SEND).setType("text/plain")
                                .putExtra(Intent.EXTRA_TEXT, "${name.trim().ifBlank { "My" }}'s timetable on Tempo: ${share.link.url}"), "Share timetable link"))
                        }, modifier = squishWeight(sharePress), interactionSource = sharePress) { Icon(Icons.Outlined.Share, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.action_share)) }
                        OutlinedButton(onClick = { clipboard.setText(AnnotatedString(share.link.url)); message = copiedMsg },
                            modifier = squishWeight(copyPress), interactionSource = copyPress) { Icon(Icons.Outlined.ContentCopy, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.share_copy_link)) }
                    }
                    OutlinedButton(enabled = !busy, modifier = Modifier.fillMaxWidth(), onClick = { run {
                        ShareClient.update(share.id, share.token, encrypt(share.key))
                        share.copy(rooms = rooms, notes = notes).also {
                            ShareStore.save(context, timetableId, it); owned = it
                            ShareStore.setUploadedHash(context, timetableId, cc.xdan.tempo.share.ShareSync.contentHash(name.trim(), timetable, it))
                        }
                        message = "Shared copy updated"
                    } }) { Icon(Icons.Outlined.Sync, null); Spacer(Modifier.width(8.dp)); Text(stringResource(R.string.share_update_now)) }
                    DeleteButton(stringResource(R.string.share_stop), { run {
                        ShareClient.delete(share.id, share.token)
                        ShareStore.forget(context, timetableId); owned = null
                        message = context.getString(R.string.share_stopped)
                    } })
                }
            }
        }
        if (busy) LinearWavyProgressIndicator(Modifier.fillMaxWidth())
        message?.let { Text(it, style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.primary) }
        Text(stringResource(R.string.share_privacy_note), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun ShareToggle(title: String, detail: String, value: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().hapticToggleable(value, role = Role.Switch, onValueChange = change), verticalAlignment = Alignment.CenterVertically) {
        Column(Modifier.weight(1f)) {
            Text(title, style = MaterialTheme.typography.bodyLarge)
            Text(detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
        }
        Switch(value, null)
    }
}

/** Preview of a timetable someone shared with you. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SharePreviewDialog(shared: SharedTimetable, addAsPerson: () -> Unit, importOwn: () -> Unit, dismiss: () -> Unit) {
    val name = shared.sharer.ifBlank { stringResource(R.string.share_preview_someone) }
    val expressive = cc.xdan.tempo.design.LocalExpressiveFeel.current == cc.xdan.tempo.model.ExpressiveFeel.EXPRESSIVE
    AlertDialog(
        onDismissRequest = dismiss,
        shape = RoundedCornerShape(32.dp),
        icon = {
            ExpressiveShapeMedallion(
                shape = if (expressive) MaterialShapes.Clover4Leaf.toShape() else CircleShape,
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                size = 48.dp,
            ) { Icon(Icons.Outlined.Group, null, Modifier.size(24.dp)) }
        },
        title = { Text(stringResource(R.string.share_preview_title, name)) },
        text = { Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Text(shared.timetable.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.Bold)
            Text(stringResource(R.string.import_summary_counts, shared.timetable.subjects.size, shared.timetable.sessions.size, shared.timetable.breaks.size),
                color = MaterialTheme.colorScheme.onSurfaceVariant)
            Text(stringResource(R.string.share_preview_desc))
            Button(onClick = addAsPerson, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(50.dp)) { Text(stringResource(R.string.share_preview_add, name)) }
            OutlinedButton(onClick = importOwn, shape = CircleShape, modifier = Modifier.fillMaxWidth().height(50.dp)) { Text(stringResource(R.string.share_preview_import_own)) }
        } },
        confirmButton = { TextButton(onClick = dismiss) { Text(stringResource(R.string.share_preview_not_now)) } },
    )
}
