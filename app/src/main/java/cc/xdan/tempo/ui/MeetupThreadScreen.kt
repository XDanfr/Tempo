package cc.xdan.tempo.ui

import android.Manifest
import android.app.Person
import android.content.ClipData
import android.content.ClipboardManager
import android.content.Context
import android.content.Intent
import android.content.pm.PackageManager
import android.graphics.Bitmap
import android.net.Uri
import android.os.Build
import android.view.textclassifier.ConversationAction
import android.view.textclassifier.ConversationActions
import android.view.textclassifier.TextClassificationManager
import android.widget.Toast
import androidx.activity.compose.LocalActivityResultRegistryOwner
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.PickVisualMediaRequest
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.FastOutSlowInEasing
import androidx.compose.animation.core.RepeatMode
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloat
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.animation.core.infiniteRepeatable
import androidx.compose.animation.core.rememberInfiniteTransition
import androidx.compose.animation.core.spring
import androidx.compose.animation.core.tween
import androidx.compose.animation.expandHorizontally
import androidx.compose.animation.expandVertically
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.scaleIn
import androidx.compose.animation.scaleOut
import androidx.compose.animation.shrinkHorizontally
import androidx.compose.animation.shrinkVertically
import androidx.compose.animation.slideInVertically
import androidx.compose.animation.slideOutVertically
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.Canvas
import androidx.compose.foundation.ExperimentalFoundationApi
import androidx.compose.foundation.Image
import androidx.compose.foundation.background
import androidx.compose.foundation.clickable
import androidx.compose.foundation.combinedClickable
import androidx.compose.foundation.gestures.awaitEachGesture
import androidx.compose.foundation.gestures.awaitFirstDown
import androidx.compose.foundation.gestures.detectHorizontalDragGestures
import androidx.compose.foundation.gestures.detectTapGestures
import androidx.compose.foundation.gestures.detectTransformGestures
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.aspectRatio
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.heightIn
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.offset
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.lazy.itemsIndexed
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.Reply
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.BrokenImage
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.ContentCopy
import androidx.compose.material.icons.outlined.DeleteOutline
import androidx.compose.material.icons.outlined.Directions
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Image
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.Mic
import androidx.compose.material.icons.outlined.Pause
import androidx.compose.material.icons.outlined.PinDrop
import androidx.compose.material.icons.outlined.PlayArrow
import androidx.compose.material.icons.outlined.Poll
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.Stop
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.HorizontalDivider
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableFloatStateOf
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableLongStateOf
import androidx.compose.runtime.mutableStateListOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.runtime.setValue
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.graphics.lerp
import androidx.compose.ui.input.pointer.pointerInput
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.platform.LocalDensity
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.onClick
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.IntOffset
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import androidx.core.content.ContextCompat
import cc.xdan.tempo.R
import cc.xdan.tempo.account.ActivePin
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.ChatMedia
import cc.xdan.tempo.account.ChatMessage
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.ChatPoll
import cc.xdan.tempo.account.FreeSlotInvite
import cc.xdan.tempo.account.GroupStore
import cc.xdan.tempo.account.KeyExchange
import cc.xdan.tempo.account.MeetupPin
import cc.xdan.tempo.account.PollResult
import cc.xdan.tempo.account.PreparedImage
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.account.ThreadNotifications
import cc.xdan.tempo.account.VoiceNotePlayer
import cc.xdan.tempo.account.VoiceNoteRecorder
import cc.xdan.tempo.account.replyPreviewFor
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.pressScale
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.groupFrees
import cc.xdan.tempo.schedule.overview
import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.SpotIcon
import cc.xdan.tempo.ui.map.formatDistance
import cc.xdan.tempo.ui.map.readLastCoarseLocation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter
import java.util.UUID
import kotlin.math.abs
import kotlin.math.roundToInt

fun openDirections(context: Context, name: String, lat: Double?, lon: Double?) {
    val uri = if (lat != null && lon != null) {
        Uri.parse("geo:$lat,$lon?q=$lat,$lon(${Uri.encode(name)})")
    } else {
        Uri.parse("geo:0,0?q=${Uri.encode(name)}")
    }
    val intent = Intent(Intent.ACTION_VIEW, uri)
    runCatching { context.startActivity(intent) }.onFailure {
        val fallback = if (lat != null && lon != null) {
            "https://www.openstreetmap.org/?mlat=$lat&mlon=$lon#map=17/$lat/$lon"
        } else {
            "https://www.openstreetmap.org/search?query=${Uri.encode(name)}"
        }
        runCatching { context.startActivity(Intent(Intent.ACTION_VIEW, Uri.parse(fallback))) }
    }
}

private val timeFormatter = DateTimeFormatter.ofPattern("HH:mm")

internal fun formatEpochTime(epochMs: Long): String =
    Instant.ofEpochMilli(epochMs).atZone(ZoneId.systemDefault()).toLocalTime().format(timeFormatter)

internal fun remainingLabel(untilEpochMs: Long, nowMs: Long = cc.xdan.tempo.model.TempoClock.millis()): String {
    if (untilEpochMs <= 0L) return "No expiry"
    val mins = ((untilEpochMs - nowMs) / 60_000L).toInt().coerceAtLeast(0)
    return if (mins == 0) "Ending" else "${durationLabel(mins)} left"
}

/** Full-screen group workspace matching Stitch `group_detail_study_group/code.html`. */
@Composable
fun GroupDetailDialog(
    group: Accounts.Group,
    account: SignedIn,
    timetable: Timetable,
    collection: TimetableCollection?,
    profileName: String,
    snapshot: SocialSnapshot?,
    onOpenThread: () -> Unit,
    onOpenMemberTimetable: (String) -> Unit,
    onDropPin: (TimeSpan?) -> Unit,
    onGroupChanged: () -> Unit,
    modifier: Modifier = Modifier,
    asDialog: Boolean = true,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    var showGroupInfo by remember { mutableStateOf(false) }
    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val today = now.toLocalDate()
    val minuteNow = now.hour * 60 + now.minute
    val deviceLocation = remember { readLastCoarseLocation(context) }

    val byId = remember(collection) { collection?.timetables.orEmpty().associateBy { it.id } }
    val memberTimetables = remember(group, collection, showcaseSession) {
        val synced = showcaseSession?.groupMemberTimetableIds?.get(group.id)?.toList()
            ?: GroupStore.syncedMembers(context, group.id)
        synced.mapNotNull { (_, ttId) ->
            val saved = byId[ttId] ?: return@mapNotNull null
            if (!saved.timetable.onboarded || saved.id == collection?.activeId) return@mapNotNull null
            (saved.timetable.person ?: saved.timetable.name) to saved.timetable
        }
    }
    val todayGroupFrees = remember(timetable, memberTimetables, today, minuteNow) {
        if (memberTimetables.isEmpty()) emptyList()
        else groupFrees(timetable, memberTimetables, today).filter { it.time.end > minuteNow }
    }

    LaunchedEffect(group.id, showcaseSession) {
        if (showcaseSession == null) {
            runCatching { ChatClient.fetch(context, account, group.id, hydrate = true) }
        }
    }
    val messages = ChatClient.threads[group.id].orEmpty()
    val activePins = remember(messages) { ChatClient.activePins(messages) }
    // Without the group key, pins/messages can't be encrypted. Key wraps
    // repair this automatically once a member with the key has opened the
    // latest Tempo; until then say so and disable pinning instead of
    // failing at send time.
    val keyMissing = if (showcaseSession != null) false else GroupStore.keyFor(context, group.id) == null
    val latestPin = activePins.firstOrNull()

    val freeNowCount = remember(group, collection, minuteNow, showcaseSession) {
        val meFree = overview(timetable, now).current is ScheduleBlock.Free || overview(timetable, now).current == null
        var count = if (meFree) 1 else 0
        group.members.filter { it.accountId != account.accountId }.forEach { m ->
            val ttId = showcaseSession?.groupMemberTimetableIds?.get(group.id)?.get(m.accountId)
                ?: GroupStore.timetableFor(context, group.id, m.accountId)
            val tt = ttId?.let { byId[it]?.timetable }
            if (tt != null) {
                val cur = overview(tt, now).current
                if (cur is ScheduleBlock.Free || cur == null) count++
            }
        }
        count
    }

    val groupContent: @Composable () -> Unit = {
        Scaffold(
            modifier = modifier,
            containerColor = MaterialTheme.colorScheme.surface,
            topBar = {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    ExpressiveSurface(
                        onClick = onDismiss,
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        modifier = Modifier.size(40.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                        }
                    }
                    Column(Modifier.weight(1f)) {
                        Text(group.name, style = MaterialTheme.typography.headlineSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        Text(
                            stringResource(R.string.as_group_members_free_now, group.members.size, freeNowCount),
                            style = MaterialTheme.typography.labelMedium,
                            color = meetupTeal(),
                        )
                    }
                    Button(
                        onClick = { onDropPin(todayGroupFrees.firstOrNull()?.time) },
                        enabled = !keyMissing,
                        shape = CircleShape,
                        contentPadding = PaddingValues(horizontal = 14.dp, vertical = 8.dp),
                    ) {
                        Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp))
                        Spacer(Modifier.width(6.dp))
                        Text(stringResource(R.string.as_drop_pin))
                    }
                    IconButton(onClick = { showGroupInfo = true }) {
                        Icon(Icons.Outlined.Info, stringResource(R.string.as_group_info))
                    }
                }
            },
        ) { innerPadding ->
            LazyColumn(
                Modifier.padding(innerPadding).fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 8.dp),
                verticalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                if (keyMissing) {
                    item(key = "missingKey") {
                        Surface(
                            shape = RoundedCornerShape(20.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                            modifier = Modifier.fillMaxWidth(),
                        ) {
                            Text(
                                stringResource(R.string.as_waiting_keys),
                                style = MaterialTheme.typography.bodyMedium,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                modifier = Modifier.padding(16.dp),
                            )
                        }
                    }
                }
                item(key = "frees") {
                    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Text(
                            stringResource(R.string.as_shared_free_windows),
                            style = MaterialTheme.typography.titleMedium,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        if (todayGroupFrees.isEmpty()) {
                            Surface(
                                shape = RoundedCornerShape(20.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerLow,
                                modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 20.dp),
                            ) {
                                Text(
                                    stringResource(R.string.as_no_overlaps_today),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    modifier = Modifier.padding(16.dp),
                                )
                            }
                        } else {
                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                todayGroupFrees.take(2).forEachIndexed { idx, free ->
                                    val activeNow = minuteNow in free.time.start until free.time.end
                                    if (activeNow || idx == 0) {
                                        Surface(
                                            onClick = { onDropPin(free.time) },
                                                enabled = !keyMissing,
                                            modifier = Modifier.weight(1f),
                                            shape = RoundedCornerShape(22.dp),
                                            color = MaterialTheme.colorScheme.primaryContainer,
                                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                        ) {
                                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                    Text(if (activeNow) stringResource(R.string.as_active_now) else stringResource(R.string.as_next_overlap), style = MaterialTheme.typography.labelMedium)
                                                    Icon(Icons.Outlined.Bolt, null, Modifier.size(16.dp))
                                                }
                                                Text(
                                                    "${minuteLabel(free.time.start)}–${minuteLabel(free.time.end)}",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                Text(
                                                    stringResource(R.string.as_n_of_m_free, free.freePeople.size + 1, free.totalMembers + 1),
                                                    style = MaterialTheme.typography.labelMedium,
                                                )
                                            }
                                        }
                                    } else {
                                        Surface(
                                            onClick = { onDropPin(free.time) },
                                                enabled = !keyMissing,
                                            modifier = Modifier.weight(1f).dashedBorder(MaterialTheme.colorScheme.primary.copy(alpha = 0.6f), 22.dp),
                                            shape = RoundedCornerShape(22.dp),
                                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                                        ) {
                                            Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                    Text(stringResource(R.string.as_later_pin_spot), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                                    Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                                }
                                                Text(
                                                    "${minuteLabel(free.time.start)}–${minuteLabel(free.time.end)}",
                                                    style = MaterialTheme.typography.titleMedium,
                                                    fontWeight = FontWeight.Bold,
                                                )
                                                Text(
                                                    if (free.everyoneFree) stringResource(R.string.as_all_n_free, free.totalMembers + 1)
                                                    else stringResource(R.string.as_n_free, free.freePeople.size + 1),
                                                    style = MaterialTheme.typography.labelMedium,
                                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "threadPreview") {
                    val teal = meetupTeal()
                    Surface(
                        shape = RoundedCornerShape(28.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        border = if (latestPin != null) BorderStroke(1.5.dp, teal.copy(alpha = 0.6f)) else null,
                    ) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            if (latestPin != null) {
                                Row(
                                    Modifier.fillMaxWidth(),
                                    horizontalArrangement = Arrangement.SpaceBetween,
                                    verticalAlignment = Alignment.Top,
                                ) {
                                    Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                            Icon(Icons.Outlined.LocationOn, null, Modifier.size(16.dp), tint = teal)
                                            Text(
                                                stringResource(R.string.as_live_meetup_name, latestPin.pin.name),
                                                style = MaterialTheme.typography.labelLarge,
                                                color = teal,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        val timeMeta = if (latestPin.pin.untilEpochMs > 0) stringResource(R.string.as_until_time, formatEpochTime(latestPin.pin.untilEpochMs)) else stringResource(R.string.as_no_expiry)
                                        val distMeta = if (deviceLocation != null && latestPin.pin.latitude != null && latestPin.pin.longitude != null) {
                                            formatDistance(deviceLocation, MapPlace("p", latestPin.pin.name, latestPin.pin.latitude, latestPin.pin.longitude))
                                        } else null
                                        Text(
                                            listOfNotNull(
                                                timeMeta,
                                                distMeta,
                                                if (latestPin.pin.kind == "spot") stringResource(R.string.as_spot) else stringResource(R.string.as_n_going, latestPin.goingIds.size),
                                            ).joinToString(" · "),
                                            style = MaterialTheme.typography.labelMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            } else {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    Icon(Icons.AutoMirrored.Outlined.Chat, null, Modifier.size(20.dp), tint = MaterialTheme.colorScheme.primary)
                                    Text(stringResource(R.string.as_group_thread), style = MaterialTheme.typography.titleMedium)
                                }
                            }

                            val previewMsgs = messages.filter { !ChatClient.isHiddenPayloadType(it.payload.type) }.takeLast(3)
                            if (previewMsgs.isEmpty()) {
                                Text(
                                    stringResource(R.string.as_no_messages_yet),
                                    style = MaterialTheme.typography.bodyMedium,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                previewMsgs.forEach { msg ->
                                    val senderName = if (msg.senderId == account.accountId) stringResource(R.string.as_you)
                                    else group.members.firstOrNull { it.accountId == msg.senderId }?.displayLabel()?.takeIf { it != "Member" } ?: stringResource(R.string.as_member)
                                    val isMe = msg.senderId == account.accountId
                                    Column(
                                        Modifier.fillMaxWidth(),
                                        horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
                                    ) {
                                        Surface(
                                            shape = if (isMe) RoundedCornerShape(22.dp, 22.dp, 6.dp, 22.dp)
                                            else RoundedCornerShape(22.dp, 22.dp, 22.dp, 6.dp),
                                            color = if (isMe) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                            contentColor = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                            modifier = Modifier.widthIn(max = 360.dp),
                                        ) {
                                            Column(Modifier.padding(horizontal = 14.dp, vertical = 10.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                                    Text(senderName, style = TempoEmphasizedType.eyebrow, color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else personColour(senderName))
                                                    Spacer(Modifier.width(12.dp))
                                                    Text(formatEpochTime(msg.createdAt), style = TempoEmphasizedType.tabularLabel, color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.85f) else MaterialTheme.colorScheme.onSurfaceVariant)
                                                }
                                                Text(
                                                    msg.payload.text.ifBlank { replyPreviewFor(msg.payload) },
                                                    style = MaterialTheme.typography.bodyMedium,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            Row(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                Button(
                                    onClick = onOpenThread,
                                    modifier = Modifier.weight(1f),
                                    shape = CircleShape,
                                ) {
                                    Icon(Icons.AutoMirrored.Outlined.Chat, null, Modifier.size(18.dp))
                                    Spacer(Modifier.width(6.dp))
                                    Text(stringResource(R.string.as_open_thread))
                                }
                                if (latestPin != null) {
                                    Surface(
                                        onClick = { openDirections(context, latestPin.pin.name, latestPin.pin.latitude, latestPin.pin.longitude) },
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                        border = BorderStroke(1.dp, teal.copy(alpha = 0.6f)),
                                    ) {
                                        Row(
                                            Modifier.padding(horizontal = 16.dp, vertical = 10.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Icon(Icons.Outlined.Directions, null, Modifier.size(18.dp), tint = teal)
                                            Text(stringResource(R.string.as_directions), style = MaterialTheme.typography.labelLarge, color = teal)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "members") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(stringResource(R.string.as_members), style = TempoEmphasizedType.titleEmphasized)
                            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                                group.members.forEachIndexed { index, member ->
                                    val isMe = member.accountId == account.accountId
                                    val name = member.displayLabel().takeIf { it != "Member" } ?: if (isMe) profileName.ifBlank { stringResource(R.string.as_you) } else stringResource(R.string.as_member)
                                    val ttId = if (isMe) collection?.activeId else GroupStore.timetableFor(context, group.id, member.accountId)
                                    val memberTt = if (isMe) timetable else ttId?.let { byId[it]?.timetable }
                                    val curBlock = memberTt?.let { overview(it, now).current }
                                    val isFree = memberTt != null && (curBlock is ScheduleBlock.Free || curBlock == null)
                                    val statusText = when {
                                        memberTt == null -> stringResource(R.string.as_timetable_not_shared)
                                        else -> when (curBlock) {
                                            is ScheduleBlock.Lesson -> {
                                                if (curBlock.location.isNotBlank()) stringResource(R.string.as_in_subject_room, curBlock.subject.name, curBlock.location)
                                                else stringResource(R.string.as_in_subject, curBlock.subject.name)
                                            }
                                            is ScheduleBlock.Break -> stringResource(R.string.as_on_break, curBlock.scheduled.name.lowercase())
                                            is ScheduleBlock.Free -> stringResource(R.string.as_free_duration, durationLabel((curBlock.time.end - minuteNow).coerceAtLeast(1)))
                                            null -> stringResource(R.string.as_free_now)
                                        }
                                    }
                                    val going = latestPin?.goingIds?.contains(member.accountId) == true
                                    ExpressiveSegmentedRow(
                                        index = index,
                                        count = group.members.size,
                                        onClick = if (!isMe && ttId != null) ({ onOpenMemberTimetable(ttId) }) else null,
                                        containerColor = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    ) {
                                        ScallopedInitial(name, size = 38.dp)
                                        Column(Modifier.weight(1f)) {
                                            Text(if (isMe) stringResource(R.string.as_name_you, name) else name, style = TempoEmphasizedType.titleEmphasized, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            Text(
                                                statusText,
                                                style = MaterialTheme.typography.bodySmall,
                                                color = if (isFree) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 2,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        if (going) {
                                            Surface(
                                                shape = CircleShape,
                                                color = MaterialTheme.colorScheme.primaryContainer,
                                                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                            ) {
                                                Text(stringResource(R.string.as_going), style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp))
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
    }

    if (asDialog) {
        Dialog(
            onDismissRequest = onDismiss,
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            groupContent()
        }
    } else {
        groupContent()
    }

    if (showGroupInfo) {
        GroupInfoSheet(
            group = group,
            account = account,
            collection = collection,
            profileName = profileName,
            dismiss = { showGroupInfo = false },
            onGroupChanged = {
                showGroupInfo = false
                onGroupChanged()
                onDismiss()
            },
        )
    }
}

/**
 * Uses Android's on-device TextClassifier ConversationActions (API 29+) to generate
 * dynamic reply suggestions from recent incoming messages in the thread.
 */
internal suspend fun suggestConversationReplies(
    context: Context,
    messages: List<ChatMessage>,
    myAccountId: String,
    memberNames: Map<String, String>,
): List<String> = withContext(Dispatchers.Default) {
    if (Build.VERSION.SDK_INT < Build.VERSION_CODES.Q) return@withContext emptyList()
    val recent = messages.filter { it.payload.text.isNotBlank() }.takeLast(8)
    if (recent.isEmpty() || recent.last().senderId == myAccountId) return@withContext emptyList()
    runCatching {
        val manager = context.getSystemService(TextClassificationManager::class.java)
            ?: return@runCatching emptyList()
        val conversation = recent.map { msg ->
            val person = if (msg.senderId == myAccountId) {
                ConversationActions.Message.PERSON_USER_SELF
            } else {
                Person.Builder()
                    .setName(memberNames[msg.senderId] ?: context.getString(R.string.as_friend))
                    .setKey(msg.senderId)
                    .build()
            }
            ConversationActions.Message.Builder(person)
                .setText(msg.payload.text)
                .setReferenceTime(Instant.ofEpochMilli(msg.createdAt).atZone(ZoneId.systemDefault()))
                .build()
        }
        val request = ConversationActions.Request.Builder(conversation)
            .setMaxSuggestions(4)
            .setHints(listOf(ConversationActions.Request.HINT_FOR_IN_APP))
            .build()
        manager.textClassifier
            .suggestConversationActions(request)
            .conversationActions
            .mapNotNull { action ->
                action.textReply?.toString()?.trim()?.takeIf {
                    it.isNotEmpty() && action.type == ConversationAction.TYPE_TEXT_REPLY
                } ?: action.textReply?.toString()?.trim()?.takeIf { it.isNotEmpty() }
            }
            .distinct()
            .take(4)
    }.getOrDefault(emptyList())
}

@Composable
private fun AnimatedMessageBubble(
    isNew: Boolean,
    isMe: Boolean,
    modifier: Modifier = Modifier,
    content: @Composable () -> Unit,
) {
    val progress = remember { Animatable(if (isNew) 0f else 1f) }
    LaunchedEffect(isNew) {
        if (isNew && progress.value < 1f) {
            progress.animateTo(
                1f,
                spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
            )
        }
    }
    val p = progress.value.coerceIn(0f, 1.15f)
    val slideX = (if (isMe) 28f else -28f) * (1f - p.coerceAtMost(1f))
    val slideY = 20f * (1f - p.coerceAtMost(1f))
    val scale = 0.88f + 0.12f * p
    Box(
        modifier = modifier.graphicsLayer {
            alpha = p.coerceIn(0f, 1f)
            scaleX = scale
            scaleY = scale
            translationX = slideX
            translationY = slideY
            transformOrigin = TransformOrigin(if (isMe) 1f else 0f, 1f)
        },
    ) {
        content()
    }
}

internal fun isOmwQuickReply(text: String): Boolean {
    val lower = text.lowercase()
    return "on my way" in lower || "omw" in lower || "coming" in lower || "be there" in lower || "see you" in lower
}

/**
 * Shared thread card action row: Open thread + dynamic Android ConversationActions quick-reply button
 * (hidden unless an incoming reply suggestion is available).
 */
@Composable
internal fun ThreadCardActions(
    threadId: String,
    activePin: ActivePin?,
    account: SignedIn?,
    messages: List<ChatMessage>,
    memberNames: Map<String, String>,
    onOpenThread: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var quickReply by remember(threadId) { mutableStateOf<String?>(null) }
    var sendingQuick by remember(threadId) { mutableStateOf(false) }

    val lastMsgId = messages.lastOrNull()?.id
    LaunchedEffect(threadId, lastMsgId, account?.accountId) {
        val myId = account?.accountId ?: return@LaunchedEffect
        quickReply = suggestConversationReplies(context, messages, myId, memberNames).firstOrNull()
    }

    val openInteraction = remember { MutableInteractionSource() }
    val quickInteraction = remember { MutableInteractionSource() }

    Row(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalAlignment = Alignment.CenterVertically) {
        Button(
            onClick = onOpenThread,
            modifier = Modifier.weight(1f).heightIn(min = 44.dp).pressScale(openInteraction),
            interactionSource = openInteraction,
            shape = CircleShape,
        ) {
            Icon(Icons.AutoMirrored.Outlined.Chat, null, Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(stringResource(R.string.as_open_thread), style = TempoEmphasizedType.labelEmphasized, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
        }
        AnimatedVisibility(
            visible = quickReply != null && account != null,
            enter = fadeIn(TempoMotion.effects()) + expandHorizontally(TempoMotion.fastSpatial()),
            exit = fadeOut(TempoMotion.exit()) + shrinkHorizontally(TempoMotion.fastSpatial()),
        ) {
            val reply = quickReply.orEmpty()
            OutlinedButton(
                onClick = {
                    val signedIn = account ?: return@OutlinedButton
                    if (sendingQuick || reply.isBlank()) return@OutlinedButton
                    sendingQuick = true
                    scope.launch {
                        try {
                            runCatching {
                                if (activePin != null && isOmwQuickReply(reply)) {
                                    ChatClient.send(
                                        context,
                                        signedIn,
                                        threadId,
                                        ChatPayload(type = "rsvp", replyToPinId = activePin.pin.id, rsvp = "going"),
                                    )
                                }
                                ChatClient.send(
                                    context,
                                    signedIn,
                                    threadId,
                                    ChatPayload(type = "text", text = reply),
                                )
                            }.onSuccess {
                                quickReply = null
                            }
                        } finally {
                            sendingQuick = false
                        }
                    }
                },
                enabled = !sendingQuick,
                shape = CircleShape,
                interactionSource = quickInteraction,
                modifier = Modifier.pressScale(quickInteraction),
            ) {
                if (sendingQuick) {
                    CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                } else {
                    Text(reply, maxLines = 1, softWrap = false, overflow = TextOverflow.Ellipsis)
                }
            }
        }
    }
}

/**
 * Animated message bubble entrance for newly sent and received messages.
 */
private val QUICK_REACTIONS = listOf("👍", "❤️", "😂", "🔥", "😮", "🎉")
private const val GROUP_WINDOW_MS = 3L * 60_000L

@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalFoundationApi::class)
@Composable
fun MeetupThreadDialog(
    threadId: String,
    title: String,
    subtitle: String,
    account: SignedIn,
    memberNames: Map<String, String>,
    memberTimetables: List<Pair<String, Timetable>>,
    timetable: Timetable,
    snapshot: SocialSnapshot?,
    modifier: Modifier = Modifier,
    onOpenGroupInfo: (() -> Unit)? = null,
    asDialog: Boolean = true,
    onDismiss: () -> Unit,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val listState = rememberLazyListState()
    val haptics = rememberTempoHaptics()
    val density = LocalDensity.current

    var composer by remember { mutableStateOf("") }
    var droppingPin by remember { mutableStateOf(false) }
    var dropPinSpan by remember { mutableStateOf<TimeSpan?>(null) }
    var attachDockOpen by remember { mutableStateOf(false) }
    var showPollCreator by remember { mutableStateOf(false) }
    var showFreeSlotPicker by remember { mutableStateOf(false) }
    var sendError by remember { mutableStateOf<String?>(null) }
    var sending by remember { mutableStateOf(false) }
    var sendPulseTrigger by remember { mutableIntStateOf(0) }
    var suggestedReplies by remember { mutableStateOf<List<String>>(emptyList()) }
    var replyingTo by remember { mutableStateOf<ChatMessage?>(null) }
    var actionTargetMsg by remember { mutableStateOf<ChatMessage?>(null) }
    var highlightedMsgId by remember { mutableStateOf<String?>(null) }
    var pendingImage by remember { mutableStateOf<PreparedImage?>(null) }
    var preparingImage by remember { mutableStateOf(false) }
    var fullscreenImage by remember { mutableStateOf<Pair<Bitmap, String>?>(null) }
    var reactionPopEmoji by remember { mutableStateOf<Pair<String, String>?>(null) } // messageId to emoji

    // Voice recorder & player
    val recorder = remember(context) { VoiceNoteRecorder(context) }
    val voicePlayer = remember(context) { VoiceNotePlayer(context) }
    var recordingElapsedMs by remember { mutableLongStateOf(0L) }
    val liveWaveform = remember { FloatArray(ChatMedia.VOICE_WAVEFORM_BARS) { 8f } }
    var waveformTick by remember { mutableLongStateOf(0L) }
    var micDragX by remember { mutableFloatStateOf(0f) }
    var micCancelArmed by remember { mutableStateOf(false) }
    var micPressed by remember { mutableStateOf(false) }
    val cancelThresholdPx = with(density) { 72.dp.toPx() }

    fun resetRecordingUi() {
        recordingElapsedMs = 0L
        liveWaveform.fill(8f)
        waveformTick++
        micDragX = 0f
        micCancelArmed = false
    }

    DisposableEffect(Unit) {
        onDispose {
            recorder.cancel()
            voicePlayer.stop()
        }
    }

    // Update voice playback progress smoothly while playing
    LaunchedEffect(voicePlayer.isPlaying, voicePlayer.activeMessageId) {
        while (voicePlayer.isPlaying) {
            voicePlayer.updateProgress()
            delay(60L)
        }
    }

    val deviceLocation = remember { readLastCoarseLocation(context) }
    val showcaseActive = cc.xdan.tempo.showcase.ShowcaseHooks.isActive
    val accountStatus by AccountStatusStore.status.collectAsStateWithLifecycle()
    val socialBanned = accountStatus.ban?.active == true
    var keyMissing by remember(threadId, showcaseActive) {
        mutableStateOf(if (showcaseActive) false else ChatClient.threadKey(context, account, threadId) == null)
    }

    LaunchedEffect(threadId, showcaseActive) {
        if (showcaseActive) return@LaunchedEffect
        if (keyMissing && snapshot != null) {
            KeyExchange.run(context, account, snapshot.friends.friends, snapshot.groups, force = true)
            keyMissing = ChatClient.threadKey(context, account, threadId) == null
        }
    }

    // Poll every 6s while open using cursor + ETag (safe for Cloudflare Free Tier).
    LaunchedEffect(threadId, showcaseActive) {
        if (showcaseActive) return@LaunchedEffect
        while (true) {
            keyMissing = ChatClient.threadKey(context, account, threadId) == null
            runCatching { ChatClient.fetch(context, account, threadId, hydrate = true) }
                .onFailure { if (it.message == "Signed out") AccountStore.clear(context) }
            delay(6_000)
        }
    }

    val messages = ChatClient.threads[threadId].orEmpty()
    val activePins = remember(messages) { ChatClient.activePins(messages) }
    val reactionsByMessage = remember(messages) { ChatClient.resolveReactions(messages) }
    val pollsById = remember(messages) { ChatClient.resolvePolls(messages) }
    val messagesById = remember(messages) { messages.associateBy { it.id } }
    val displayMessages = remember(messages) {
        messages.filter { !ChatClient.isHiddenPayloadType(it.payload.type) }
    }
    val initialMessageIds = remember(threadId) { displayMessages.map { it.id }.toSet() }

    // Highlight fade-out after jumping to a quoted reply
    LaunchedEffect(highlightedMsgId) {
        if (highlightedMsgId != null) {
            delay(1_200L)
            highlightedMsgId = null
        }
    }

    // Clear reaction bounce marker shortly after firing
    LaunchedEffect(reactionPopEmoji) {
        if (reactionPopEmoji != null) {
            delay(500L)
            reactionPopEmoji = null
        }
    }

    DisposableEffect(threadId) {
        ThreadNotifications.setThreadOpen(context, threadId, messages)
        onDispose {
            if (ThreadNotifications.activeOpenThreadId == threadId) {
                ThreadNotifications.setThreadOpen(context, null)
            }
        }
    }
    LaunchedEffect(threadId, messages.size) {
        ThreadNotifications.markSeen(context, threadId, messages)
    }

    LaunchedEffect(displayMessages.lastOrNull()?.id) {
        suggestedReplies = suggestConversationReplies(context, displayMessages, account.accountId, memberNames)
    }

    LaunchedEffect(displayMessages.size) {
        if (displayMessages.isNotEmpty()) {
            listState.animateScrollToItem(displayMessages.lastIndex)
        }
    }

    fun buildReplyFields(replyMsg: ChatMessage?): Triple<String?, String?, String?> =
        if (replyMsg == null) Triple(null, null, null)
        else Triple(replyMsg.id, replyMsg.senderId, replyPreviewFor(replyMsg.payload))

    fun sendPayload(payload: ChatPayload, clearComposer: Boolean = false, clearReply: Boolean = false, onSuccess: (() -> Unit)? = null) {
        if (sending || keyMissing) return
        if (clearComposer) {
            composer = ""
            suggestedReplies = emptyList()
        }
        val activeReply = if (clearReply) replyingTo else null
        val (replyId, replySender, replyPreview) = buildReplyFields(activeReply)
        val enriched = if (clearReply && replyId != null) {
            payload.copy(
                replyToMessageId = replyId,
                replyToSenderId = replySender,
                replyToPreview = replyPreview,
            )
        } else payload
        if (clearReply) replyingTo = null
        sendError = null
        sending = true
        sendPulseTrigger++
        haptics.confirm()
        scope.launch {
            try {
                runCatching { ChatClient.send(context, account, threadId, enriched) }
                    .onSuccess { onSuccess?.invoke() }
                    .onFailure {
                        haptics.reject()
                        sendError = it.message ?: context.getString(R.string.as_couldnt_send_message)
                    }
            } finally {
                sending = false
            }
        }
    }

    fun sendText(text: String) {
        val clean = text.trim()
        if (clean.isEmpty()) return
        sendPayload(ChatPayload(type = "text", text = clean), clearComposer = true, clearReply = true)
    }

    fun sendVoiceRecording() {
        val note = recorder.stop()
        resetRecordingUi()
        if (note == null) {
            sendError = context.getString(R.string.chat_voice_too_short)
            haptics.reject()
            return
        }
        sendPayload(
            ChatPayload(
                type = "voice",
                audioB64 = note.base64,
                audioMime = note.mime,
                audioDurationMs = note.durationMs,
                waveform = note.waveform,
            ),
            clearReply = true,
        )
    }

    // Live amplitude sampling (~30fps) with fast attack / smooth decay & auto-stop at 15s cap
    LaunchedEffect(recorder.isRecording) {
        if (!recorder.isRecording) return@LaunchedEffect
        liveWaveform.fill(8f)
        waveformTick++
        var smoothedAmp = 8f
        while (recorder.isRecording) {
            recordingElapsedMs = recorder.elapsedMs()
            val target = recorder.pollAmplitude().toFloat().coerceIn(8f, 100f)
            smoothedAmp = if (target >= smoothedAmp) {
                smoothedAmp + (target - smoothedAmp) * 0.78f
            } else {
                smoothedAmp + (target - smoothedAmp) * 0.36f
            }
            System.arraycopy(liveWaveform, 1, liveWaveform, 0, ChatMedia.VOICE_WAVEFORM_BARS - 1)
            liveWaveform[ChatMedia.VOICE_WAVEFORM_BARS - 1] = smoothedAmp
            waveformTick++
            if (recordingElapsedMs >= ChatMedia.MAX_VOICE_DURATION_MS) {
                sendVoiceRecording()
                break
            }
            delay(33L)
        }
    }

    // Activity result launchers guarded safely for previews / tests without a registry owner
    val registryOwner = LocalActivityResultRegistryOwner.current
    val audioPermissionLauncher = if (registryOwner != null) {
        rememberLauncherForActivityResult(ActivityResultContracts.RequestPermission()) { granted ->
            if (granted) {
                if (!recorder.start()) {
                    sendError = context.getString(R.string.chat_voice_failed)
                } else {
                    haptics.tick()
                }
            } else {
                sendError = context.getString(R.string.chat_voice_permission_needed)
                haptics.reject()
            }
        }
    } else null

    val photoPickerLauncher = if (registryOwner != null) {
        rememberLauncherForActivityResult(ActivityResultContracts.PickVisualMedia()) { uri: Uri? ->
            if (uri == null) return@rememberLauncherForActivityResult
            preparingImage = true
            sendError = null
            scope.launch {
                val prepared = runCatching { ChatMedia.prepareImageForUpload(context, uri) }.getOrNull()
                preparingImage = false
                if (prepared == null) {
                    sendError = context.getString(R.string.chat_image_compress_failed)
                    haptics.reject()
                } else {
                    pendingImage = prepared
                }
            }
        }
    } else null

    fun startVoiceOrRequestPermission() {
        if (keyMissing || sending) return
        attachDockOpen = false
        sendError = null
        val granted = ContextCompat.checkSelfPermission(context, Manifest.permission.RECORD_AUDIO) == PackageManager.PERMISSION_GRANTED
        if (granted) {
            if (!recorder.start()) {
                sendError = context.getString(R.string.chat_voice_failed)
                haptics.reject()
            } else {
                haptics.tick()
            }
        } else {
            if (audioPermissionLauncher != null) {
                audioPermissionLauncher.launch(Manifest.permission.RECORD_AUDIO)
            } else {
                sendError = context.getString(R.string.chat_voice_permission_needed)
            }
        }
    }

    fun toggleReaction(targetMessageId: String, emoji: String) {
        val currentSenders = reactionsByMessage[targetMessageId]?.get(emoji).orEmpty()
        val hasMine = account.accountId in currentSenders
        reactionPopEmoji = targetMessageId to emoji
        haptics.tick()
        scope.launch {
            runCatching {
                ChatClient.send(
                    context,
                    account,
                    threadId,
                    ChatPayload(
                        type = "reaction",
                        targetMessageId = targetMessageId,
                        emoji = emoji,
                        reactionAction = if (hasMine) "remove" else "add",
                    ),
                )
            }.onFailure { sendError = it.message }
        }
    }

    fun votePoll(pollId: String, optionIndex: Int) {
        haptics.tick()
        scope.launch {
            runCatching {
                ChatClient.send(
                    context,
                    account,
                    threadId,
                    ChatPayload(
                        type = "poll_vote",
                        replyToPollId = pollId,
                        pollOptionIndex = optionIndex,
                    ),
                )
            }.onFailure { sendError = it.message }
        }
    }

    fun sendRsvp(pin: MeetupPin, status: String) {
        scope.launch {
            runCatching {
                ChatClient.send(
                    context,
                    account,
                    threadId,
                    ChatPayload(type = "rsvp", replyToPinId = pin.id, rsvp = status),
                )
            }.onFailure { sendError = it.message }
        }
    }

    fun clearPin(pin: MeetupPin) {
        scope.launch {
            runCatching {
                ChatClient.send(
                    context,
                    account,
                    threadId,
                    ChatPayload(type = "pin_clear", replyToPinId = pin.id),
                )
            }.onFailure { sendError = it.message }
        }
    }

    fun jumpToMessage(messageId: String) {
        val idx = displayMessages.indexOfFirst { it.id == messageId }
        if (idx >= 0) {
            scope.launch {
                listState.animateScrollToItem(idx)
                highlightedMsgId = messageId
            }
        }
    }

    fun copyMessageText(msg: ChatMessage) {
        val text = msg.payload.text.ifBlank { replyPreviewFor(msg.payload) }
        val cm = context.getSystemService(ClipboardManager::class.java)
        cm?.setPrimaryClip(ClipData.newPlainText("Tempo message", text))
        Toast.makeText(context, context.getString(R.string.chat_copied), Toast.LENGTH_SHORT).show()
    }

    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val minuteNow = now.hour * 60 + now.minute
    val finishingSoonNotice = remember(memberTimetables, minuteNow) {
        memberTimetables.firstNotNullOfOrNull { (name, tt) ->
            val cur = overview(tt, now).current as? ScheduleBlock.Lesson ?: return@firstNotNullOfOrNull null
            val left = cur.time.end - minuteNow
            if (left in 1..25) context.getString(R.string.as_lesson_ends_in, name, cur.subject.name, left) else null
        }
    }

    val teal = meetupTeal()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    // Send icon launch animation on pulse
    val sendIconLaunch = remember { Animatable(0f) }
    LaunchedEffect(sendPulseTrigger) {
        if (sendPulseTrigger > 0) {
            sendIconLaunch.snapTo(0f)
            sendIconLaunch.animateTo(1f, tween(160))
            sendIconLaunch.animateTo(0f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
        }
    }

    val screenContent: @Composable () -> Unit = {
        Box(modifier.fillMaxSize()) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.surface,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    Surface(
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        shape = RoundedCornerShape(
                            bottomStart = if (expressive) 28.dp else 0.dp,
                            bottomEnd = if (expressive) 28.dp else 0.dp,
                        ),
                        shadowElevation = 2.dp,
                    ) {
                        Row(
                            Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            ExpressiveSurface(
                                onClick = onDismiss,
                                shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
                                modifier = Modifier.size(40.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.AutoMirrored.Outlined.ArrowBack, stringResource(R.string.action_back))
                                }
                            }
                            val avatarLabels = remember(memberNames, account.accountId, title, onOpenGroupInfo) {
                                val others = memberNames
                                    .filterKeys { it != account.accountId }
                                    .values
                                    .filter { it.isNotBlank() && it != "You" }
                                    .distinct()
                                if (onOpenGroupInfo != null && others.isNotEmpty()) others.take(2) else listOf(title)
                            }
                            val avatarOverlapWidth = if (avatarLabels.size > 1) (30 + (avatarLabels.size - 1) * 20).dp else 38.dp
                            Box(Modifier.width(avatarOverlapWidth), contentAlignment = Alignment.CenterStart) {
                                avatarLabels.forEachIndexed { idx, label ->
                                    Box(Modifier.padding(start = (idx * 20).dp)) {
                                        ScallopedInitial(label, size = if (avatarLabels.size > 1) 30.dp else 38.dp)
                                    }
                                }
                            }
                            val titleHeader: @Composable () -> Unit = {
                                Column(Modifier.padding(horizontal = 2.dp, vertical = 2.dp)) {
                                    Text(
                                        title,
                                        style = TempoEmphasizedType.titleEmphasized,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                    Text(
                                        subtitle,
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            if (onOpenGroupInfo != null) {
                                ExpressiveSurface(
                                    onClick = onOpenGroupInfo,
                                    shape = RoundedCornerShape(14.dp),
                                    color = Color.Transparent,
                                    modifier = Modifier.weight(1f),
                                ) {
                                    titleHeader()
                                }
                            } else {
                                Box(Modifier.weight(1f)) {
                                    titleHeader()
                                }
                            }
                            ExpressiveSurface(
                                onClick = { dropPinSpan = null; droppingPin = true },
                                enabled = !keyMissing,
                                shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                color = teal.copy(alpha = 0.16f),
                                contentColor = teal,
                                modifier = Modifier.size(40.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.AddLocationAlt, stringResource(R.string.as_attach_location_pin), Modifier.size(20.dp))
                                }
                            }
                            if (onOpenGroupInfo != null) {
                                ExpressiveSurface(
                                    onClick = onOpenGroupInfo,
                                    shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    modifier = Modifier.size(40.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Outlined.Info, stringResource(R.string.as_group_info), Modifier.size(20.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }
                    }
                },
                bottomBar = {
                    Column(
                        Modifier
                            .fillMaxWidth()
                            .background(MaterialTheme.colorScheme.background.copy(alpha = 0.92f))
                            .navigationBarsPadding()
                            .imePadding()
                            .padding(horizontal = 14.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        sendError?.let {
                            Text(it, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
                        }
                        if (keyMissing) {
                            Text(
                                stringResource(R.string.as_waiting_keys),
                                style = MaterialTheme.typography.bodySmall,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                        if (preparingImage) {
                            Surface(
                                shape = RoundedCornerShape(16.dp),
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    CircularProgressIndicator(Modifier.size(16.dp), strokeWidth = 2.dp)
                                    Text(stringResource(R.string.chat_image_sending), style = MaterialTheme.typography.labelMedium)
                                }
                            }
                        }

                        // Smart reply chips
                        AnimatedVisibility(
                            visible = suggestedReplies.isNotEmpty() && !keyMissing && !recorder.isRecording && replyingTo == null,
                            enter = fadeIn(tween(200)) + expandVertically(spring(dampingRatio = Spring.DampingRatioMediumBouncy)) + slideInVertically { it / 2 },
                            exit = fadeOut(tween(150)) + shrinkVertically(),
                        ) {
                            LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                items(suggestedReplies, key = { it }) { quick ->
                                    val chipInteraction = remember { MutableInteractionSource() }
                                    Surface(
                                        onClick = { sendText(quick) },
                                        interactionSource = chipInteraction,
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.secondaryContainer,
                                        contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                                        modifier = Modifier
                                            .animateItem(
                                                fadeInSpec = spring(stiffness = Spring.StiffnessMediumLow),
                                                placementSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
                                                fadeOutSpec = spring(stiffness = Spring.StiffnessMediumLow),
                                            )
                                            .pressScale(chipInteraction),
                                    ) {
                                        Text(
                                            quick,
                                            style = TempoEmphasizedType.labelEmphasized,
                                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                                        )
                                    }
                                }
                            }
                        }

                        // Animated reply banner above composer
                        AnimatedVisibility(
                            visible = replyingTo != null,
                            enter = fadeIn(TempoMotion.effects()) + expandVertically(TempoMotion.fastSpatial()),
                            exit = fadeOut(TempoMotion.exit()) + shrinkVertically(TempoMotion.fastSpatial()),
                        ) {
                            replyingTo?.let { target ->
                                val targetSender = if (target.senderId == account.accountId) stringResource(R.string.as_you)
                                else memberNames[target.senderId] ?: stringResource(R.string.as_friend)
                                Surface(
                                    shape = RoundedCornerShape(18.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.35f)),
                                ) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(start = 10.dp, end = 6.dp, top = 8.dp, bottom = 8.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        Box(
                                            Modifier
                                                .width(3.dp)
                                                .height(30.dp)
                                                .clip(CircleShape)
                                                .background(MaterialTheme.colorScheme.primary),
                                        )
                                        Column(Modifier.weight(1f)) {
                                            Text(
                                                stringResource(R.string.chat_replying_to, targetSender),
                                                style = TempoEmphasizedType.eyebrow,
                                                color = MaterialTheme.colorScheme.primary,
                                            )
                                            Text(
                                                replyPreviewFor(target.payload),
                                                style = MaterialTheme.typography.bodySmall,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                maxLines = 1,
                                                overflow = TextOverflow.Ellipsis,
                                            )
                                        }
                                        IconButton(onClick = { replyingTo = null }, modifier = Modifier.size(32.dp)) {
                                            Icon(Icons.Outlined.Close, stringResource(R.string.chat_cancel_reply), Modifier.size(18.dp))
                                        }
                                    }
                                }
                            }
                        }

                        // Expandable M3 Expressive Attachment Dock
                        AnimatedVisibility(
                            visible = attachDockOpen && !keyMissing && !recorder.isRecording,
                            enter = fadeIn(TempoMotion.effects()) + expandVertically(TempoMotion.fastSpatial()),
                            exit = fadeOut(TempoMotion.exit()) + shrinkVertically(TempoMotion.fastSpatial()),
                        ) {
                            ExpressiveAttachmentDock(
                                onPin = {
                                    attachDockOpen = false
                                    dropPinSpan = null
                                    droppingPin = true
                                },
                                onPhoto = {
                                    attachDockOpen = false
                                    if (photoPickerLauncher != null) {
                                        photoPickerLauncher.launch(
                                            PickVisualMediaRequest(ActivityResultContracts.PickVisualMedia.ImageOnly),
                                        )
                                    }
                                },
                                onPoll = {
                                    attachDockOpen = false
                                    showPollCreator = true
                                },
                                onFreeSlot = {
                                    attachDockOpen = false
                                    showFreeSlotPicker = true
                                },
                            )
                        }

                        // Slide-to-cancel hint while recording
                        val isRecording = recorder.isRecording
                        val slideCancelProgress = ((-micDragX) / cancelThresholdPx).coerceIn(0f, 1f)
                        AnimatedVisibility(
                            visible = isRecording,
                            enter = fadeIn(tween(140)) + expandVertically(),
                            exit = fadeOut(tween(120)) + shrinkVertically(),
                        ) {
                            Row(
                                Modifier
                                    .fillMaxWidth()
                                    .padding(horizontal = 8.dp)
                                    .graphicsLayer {
                                        translationX = micDragX.coerceIn(-cancelThresholdPx, 0f) * 0.45f
                                    },
                                horizontalArrangement = Arrangement.Center,
                                verticalAlignment = Alignment.CenterVertically,
                            ) {
                                Text(
                                    "← ${stringResource(R.string.chat_voice_slide_cancel)}",
                                    style = TempoEmphasizedType.labelEmphasized,
                                    color = lerp(
                                        MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.78f),
                                        MaterialTheme.colorScheme.error,
                                        slideCancelProgress,
                                    ),
                                )
                            }
                        }

                        // Composer row (switches cleanly into live voice recording bar while recording)
                        val hasText = composer.isNotBlank()
                        val isSendMode = hasText || isRecording
                        val canInteract = !sending && !keyMissing && !socialBanned

                        Row(
                            Modifier.fillMaxWidth(),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (isRecording) {
                                // Cancel recording button
                                ExpressiveSurface(
                                    onClick = {
                                        recorder.cancel()
                                        resetRecordingUi()
                                        haptics.tick()
                                    },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.errorContainer,
                                    contentColor = MaterialTheme.colorScheme.onErrorContainer,
                                    modifier = Modifier.size(48.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Outlined.DeleteOutline, stringResource(R.string.chat_voice_cancel), Modifier.size(22.dp))
                                    }
                                }

                                // Live pulsing waveform capsule with slide-to-cancel visual feedback
                                val pulseTransition = rememberInfiniteTransition(label = "recPulse")
                                val dotAlpha by pulseTransition.animateFloat(
                                    initialValue = 1f,
                                    targetValue = 0.25f,
                                    animationSpec = infiniteRepeatable(tween(520, easing = FastOutSlowInEasing), RepeatMode.Reverse),
                                    label = "recDotAlpha",
                                )
                                val capsuleColor = lerp(
                                    MaterialTheme.colorScheme.surfaceContainerHighest,
                                    MaterialTheme.colorScheme.errorContainer,
                                    slideCancelProgress * 0.55f,
                                )
                                val capsuleBorder = lerp(
                                    MaterialTheme.colorScheme.error.copy(alpha = 0.55f),
                                    MaterialTheme.colorScheme.error,
                                    slideCancelProgress,
                                )
                                val activeBarColor = if (micCancelArmed || slideCancelProgress > 0.65f) {
                                    MaterialTheme.colorScheme.error
                                } else {
                                    MaterialTheme.colorScheme.primary
                                }
                                Surface(
                                    modifier = Modifier
                                        .weight(1f)
                                        .height(56.dp)
                                        .graphicsLayer {
                                            translationX = micDragX.coerceIn(-cancelThresholdPx, 0f)
                                        },
                                    shape = RoundedCornerShape(28.dp),
                                    color = capsuleColor,
                                    border = BorderStroke(1.5.dp, capsuleBorder),
                                ) {
                                    Row(
                                        Modifier.fillMaxSize().padding(horizontal = 12.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        Box(
                                            Modifier
                                                .size(10.dp)
                                                .graphicsLayer { alpha = dotAlpha }
                                                .clip(CircleShape)
                                                .background(MaterialTheme.colorScheme.error),
                                        )
                                        Text(
                                            "${ChatMedia.formatDuration(recordingElapsedMs)} / 0:15",
                                            style = TempoEmphasizedType.tabularLabel,
                                            color = MaterialTheme.colorScheme.onSurface,
                                            maxLines = 1,
                                            softWrap = false,
                                        )
                                        Canvas(
                                            modifier = Modifier.weight(1f).height(28.dp),
                                        ) {
                                            // Read tick so only the draw phase invalidates at ~30fps
                                            @Suppress("UNUSED_EXPRESSION")
                                            waveformTick
                                            val barCount = ChatMedia.VOICE_WAVEFORM_BARS
                                            val step = size.width / barCount.toFloat()
                                            val barWidth = (step * 0.58f).coerceAtLeast(1.dp.toPx())
                                            val corner = CornerRadius(barWidth / 2f, barWidth / 2f)
                                            val minH = 4.dp.toPx()
                                            val maxH = size.height
                                            for (i in 0 until barCount) {
                                                val frac = (liveWaveform[i] / 100f).coerceIn(0.08f, 1f)
                                                val h = (minH + (maxH - minH) * frac).coerceAtMost(maxH)
                                                val x = i * step + (step - barWidth) / 2f
                                                val y = (size.height - h) / 2f
                                                drawRoundRect(
                                                    color = activeBarColor.copy(alpha = 0.42f + 0.58f * (i.toFloat() / barCount)),
                                                    topLeft = Offset(x, y),
                                                    size = Size(barWidth, h),
                                                    cornerRadius = corner,
                                                )
                                            }
                                        }
                                    }
                                }
                            } else {
                                // Standard expressive composer pill
                                Surface(
                                    modifier = Modifier.weight(1f).heightIn(min = 56.dp),
                                    shape = RoundedCornerShape(28.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerHighest,
                                    border = BorderStroke(
                                        1.dp,
                                        if (attachDockOpen) MaterialTheme.colorScheme.primary.copy(alpha = 0.5f)
                                        else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                                    ),
                                    shadowElevation = 3.dp,
                                ) {
                                    Row(
                                        Modifier.fillMaxWidth().padding(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        val plusRotation by animateFloatAsState(
                                            targetValue = if (attachDockOpen) 45f else 0f,
                                            animationSpec = TempoMotion.fastSpatial(),
                                            label = "plusRot",
                                        )
                                        val plusBg by animateColorAsState(
                                            targetValue = if (attachDockOpen) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer,
                                            animationSpec = TempoMotion.effects(),
                                            label = "plusBg",
                                        )
                                        val plusFg by animateColorAsState(
                                            targetValue = if (attachDockOpen) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onPrimaryContainer,
                                            animationSpec = TempoMotion.effects(),
                                            label = "plusFg",
                                        )
                                        ExpressiveSurface(
                                            onClick = {
                                                haptics.tick()
                                                attachDockOpen = !attachDockOpen
                                            },
                                            enabled = !keyMissing && !socialBanned,
                                            shape = if (attachDockOpen && expressive) RoundedCornerShape(14.dp) else CircleShape,
                                            color = plusBg,
                                            contentColor = plusFg,
                                            modifier = Modifier.size(44.dp),
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Icon(
                                                    Icons.Outlined.Add,
                                                    stringResource(R.string.chat_attach_more),
                                                    Modifier.size(22.dp).graphicsLayer { rotationZ = plusRotation },
                                                )
                                            }
                                        }
                                        Box(Modifier.weight(1f).padding(vertical = 8.dp)) {
                                            if (composer.isEmpty()) {
                                                Text(
                                                    if (socialBanned) "Social features are paused on your account."
                                                    else stringResource(R.string.as_message_placeholder, title),
                                                    style = MaterialTheme.typography.bodyMedium,
                                                    color = if (socialBanned) MaterialTheme.colorScheme.error else MaterialTheme.colorScheme.onSurfaceVariant,
                                                    maxLines = 1,
                                                    overflow = TextOverflow.Ellipsis,
                                                )
                                            }
                                            BasicTextField(
                                                value = composer,
                                                enabled = !keyMissing && !socialBanned,
                                                onValueChange = {
                                                    composer = it.take(500)
                                                    if (it.isNotEmpty()) attachDockOpen = false
                                                },
                                                textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                                                cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                                maxLines = 4,
                                                modifier = Modifier.fillMaxWidth(),
                                            )
                                        }
                                    }
                                }
                            }

                            // Giant Expressive Morphing Send / Mic Button (hold-to-record + slide-to-cancel + tap-to-toggle)
                            val latestCanInteract by rememberUpdatedState(canInteract)
                            val latestHasText by rememberUpdatedState(hasText)
                            val latestIsRecording by rememberUpdatedState(isRecording)
                            val latestComposer by rememberUpdatedState(composer)
                            val latestSendText by rememberUpdatedState<(String) -> Unit> { sendText(it) }
                            val latestSendVoice by rememberUpdatedState<() -> Unit> { sendVoiceRecording() }
                            val latestStartVoiceOrPerm by rememberUpdatedState<() -> Unit> { startVoiceOrRequestPermission() }
                            val buttonActionLabel = when {
                                isRecording -> stringResource(R.string.chat_voice_send)
                                hasText -> stringResource(R.string.as_send)
                                else -> stringResource(R.string.chat_voice_record)
                            }
                            val buttonWidth by animateDpAsState(
                                targetValue = if (isSendMode) 72.dp else 56.dp,
                                animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
                                label = "giantSendWidth",
                            )
                            val buttonCorner by animateDpAsState(
                                targetValue = if (isSendMode && expressive) 18.dp else 28.dp,
                                animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                                label = "giantSendCorner",
                            )
                            val buttonColor by animateColorAsState(
                                targetValue = when {
                                    keyMissing || socialBanned -> MaterialTheme.colorScheme.surfaceContainerHighest
                                    micCancelArmed -> MaterialTheme.colorScheme.error
                                    isSendMode -> MaterialTheme.colorScheme.primary
                                    else -> MaterialTheme.colorScheme.secondaryContainer
                                },
                                animationSpec = TempoMotion.effects(),
                                label = "giantSendBg",
                            )
                            val buttonContentColor by animateColorAsState(
                                targetValue = when {
                                    keyMissing || socialBanned -> MaterialTheme.colorScheme.onSurfaceVariant
                                    micCancelArmed -> MaterialTheme.colorScheme.onError
                                    isSendMode -> MaterialTheme.colorScheme.onPrimary
                                    else -> MaterialTheme.colorScheme.onSecondaryContainer
                                },
                                animationSpec = TempoMotion.effects(),
                                label = "giantSendFg",
                            )
                            val buttonScale by animateFloatAsState(
                                targetValue = when {
                                    micPressed && canInteract -> 0.94f
                                    isSendMode && canInteract -> 1.04f
                                    else -> 1f
                                },
                                animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                                label = "giantSendScale",
                            )
                            Surface(
                                shape = RoundedCornerShape(buttonCorner),
                                color = buttonColor,
                                contentColor = buttonContentColor,
                                shadowElevation = if (isSendMode) 4.dp else 1.dp,
                                modifier = Modifier
                                    .width(buttonWidth)
                                    .height(56.dp)
                                    .graphicsLayer {
                                        scaleX = buttonScale
                                        scaleY = buttonScale
                                    }
                                    .semantics(mergeDescendants = true) {
                                        role = Role.Button
                                        contentDescription = buttonActionLabel
                                        onClick(label = buttonActionLabel) {
                                            if (!latestCanInteract) return@onClick false
                                            when {
                                                latestIsRecording -> latestSendVoice()
                                                latestHasText -> latestSendText(latestComposer)
                                                else -> latestStartVoiceOrPerm()
                                            }
                                            true
                                        }
                                    }
                                    .pointerInput(Unit) {
                                        awaitEachGesture {
                                            val down = awaitFirstDown(requireUnconsumed = false)
                                            if (!latestCanInteract) return@awaitEachGesture
                                            val pointerId = down.id
                                            val startX = down.position.x
                                            val startedAt = System.currentTimeMillis()
                                            val wasRecordingOnDown = latestIsRecording
                                            val wasTextOnDown = latestHasText
                                            var startedRecordingThisGesture = false
                                            var cancelledBySlide = false
                                            var releasedCleanly = false
                                            micPressed = true

                                            if (!wasTextOnDown && !wasRecordingOnDown) {
                                                val granted = ContextCompat.checkSelfPermission(
                                                    context,
                                                    Manifest.permission.RECORD_AUDIO,
                                                ) == PackageManager.PERMISSION_GRANTED
                                                if (granted) {
                                                    attachDockOpen = false
                                                    sendError = null
                                                    if (recorder.start()) {
                                                        startedRecordingThisGesture = true
                                                        micDragX = 0f
                                                        micCancelArmed = false
                                                        haptics.tick()
                                                    } else {
                                                        sendError = context.getString(R.string.chat_voice_failed)
                                                        haptics.reject()
                                                    }
                                                }
                                            }

                                            try {
                                                while (true) {
                                                    val event = awaitPointerEvent()
                                                    val change = event.changes.firstOrNull { it.id == pointerId } ?: break
                                                    if (startedRecordingThisGesture && !cancelledBySlide) {
                                                        val dx = (change.position.x - startX).coerceAtMost(0f)
                                                        micDragX = dx
                                                        val armed = dx < -cancelThresholdPx
                                                        if (armed && !micCancelArmed) {
                                                            micCancelArmed = true
                                                            cancelledBySlide = true
                                                            recorder.cancel()
                                                            resetRecordingUi()
                                                            haptics.reject()
                                                            change.consume()
                                                        }
                                                    }
                                                    if (!change.pressed) {
                                                        releasedCleanly = true
                                                        val heldMs = System.currentTimeMillis() - startedAt
                                                        when {
                                                            cancelledBySlide -> Unit
                                                            startedRecordingThisGesture -> {
                                                                micDragX = 0f
                                                                micCancelArmed = false
                                                                if (heldMs >= 400L) {
                                                                    latestSendVoice()
                                                                }
                                                                // Quick release (< 350ms / < 400ms): keep hands-free recording active!
                                                            }
                                                            wasRecordingOnDown -> latestSendVoice()
                                                            wasTextOnDown -> latestSendText(latestComposer)
                                                            else -> latestStartVoiceOrPerm()
                                                        }
                                                        break
                                                    }
                                                }
                                            } finally {
                                                micPressed = false
                                                if (!releasedCleanly) {
                                                    micDragX = 0f
                                                    micCancelArmed = false
                                                }
                                            }
                                        }
                                    },
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    AnimatedContent(
                                        targetState = when {
                                            sending -> "sending"
                                            isRecording -> "stop_send"
                                            hasText -> "send"
                                            else -> "mic"
                                        },
                                        transitionSpec = {
                                            (scaleIn(spring(dampingRatio = Spring.DampingRatioMediumBouncy)) + fadeIn()) togetherWith
                                                (scaleOut() + fadeOut())
                                        },
                                        label = "giantSendIcon",
                                    ) { state ->
                                        when (state) {
                                            "sending" -> CircularProgressIndicator(Modifier.size(22.dp), strokeWidth = 2.5.dp, color = buttonContentColor)
                                            "stop_send" -> Icon(
                                                Icons.AutoMirrored.Outlined.Send,
                                                stringResource(R.string.chat_voice_send),
                                                Modifier.size(24.dp),
                                            )
                                            "send" -> Icon(
                                                Icons.AutoMirrored.Outlined.Send,
                                                stringResource(R.string.as_send),
                                                Modifier
                                                    .size(24.dp)
                                                    .graphicsLayer {
                                                        translationX = sendIconLaunch.value * with(density) { 10.dp.toPx() }
                                                        val boost = 1f + sendIconLaunch.value * 0.22f
                                                        scaleX = boost
                                                        scaleY = boost
                                                    },
                                            )
                                            else -> Icon(
                                                Icons.Outlined.Mic,
                                                stringResource(R.string.chat_voice_record),
                                                Modifier.size(24.dp),
                                            )
                                        }
                                    }
                                }
                            }
                        }
                    }
                },
            ) { innerPadding ->
                Column(Modifier.padding(innerPadding).fillMaxSize()) {
                    StickyPinStack(
                        activePins = activePins,
                        account = account,
                        memberNames = memberNames,
                        deviceLocation = deviceLocation,
                        onRsvp = ::sendRsvp,
                        onClearPin = ::clearPin,
                        onDirections = { pin -> openDirections(context, pin.name, pin.latitude, pin.longitude) },
                    )
                    LazyColumn(
                        state = listState,
                        modifier = Modifier
                            .weight(1f)
                            .fillMaxWidth(),
                        contentPadding = PaddingValues(horizontal = 16.dp, vertical = 10.dp),
                        verticalArrangement = Arrangement.spacedBy(0.dp),
                    ) {
                        if (displayMessages.isEmpty()) {
                            item(key = "empty") {
                                val emptyShape = rememberAmbientMorphShape(MaterialShapes.Clover4Leaf, MaterialShapes.Flower, enabled = expressive)
                                Surface(
                                    shape = RoundedCornerShape(28.dp),
                                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                                    modifier = Modifier.fillMaxWidth().padding(top = 12.dp),
                                ) {
                                    Column(
                                        Modifier.padding(24.dp),
                                        horizontalAlignment = Alignment.CenterHorizontally,
                                        verticalArrangement = Arrangement.spacedBy(10.dp),
                                    ) {
                                        ExpressiveShapeMedallion(
                                            shape = emptyShape,
                                            containerColor = MaterialTheme.colorScheme.primaryContainer,
                                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                            size = 64.dp,
                                            ambientSway = true,
                                        ) {
                                            Icon(Icons.AutoMirrored.Outlined.Chat, null, Modifier.size(28.dp))
                                        }
                                        Text(stringResource(R.string.as_e2ee_thread_title), style = TempoEmphasizedType.titleEmphasized)
                                        Text(
                                            stringResource(R.string.as_e2ee_thread_desc),
                                            style = MaterialTheme.typography.bodySmall,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                        }

                        itemsIndexed(displayMessages, key = { _, msg -> msg.id }) { index, msg ->
                            val isMe = msg.senderId == account.accountId
                            val prev = displayMessages.getOrNull(index - 1)
                            val next = displayMessages.getOrNull(index + 1)
                            val groupedWithPrev = prev != null &&
                                prev.senderId == msg.senderId &&
                                abs(msg.createdAt - prev.createdAt) <= GROUP_WINDOW_MS
                            val groupedWithNext = next != null &&
                                next.senderId == msg.senderId &&
                                abs(next.createdAt - msg.createdAt) <= GROUP_WINDOW_MS
                            val isFirstInGroup = !groupedWithPrev
                            val isLastInGroup = !groupedWithNext

                            val senderName = if (isMe) stringResource(R.string.as_you)
                            else memberNames[msg.senderId] ?: stringResource(R.string.as_friend)
                            val reactions = reactionsByMessage[msg.id].orEmpty()
                            val isHighlighted = highlightedMsgId == msg.id
                            val highlightAlpha by animateFloatAsState(
                                targetValue = if (isHighlighted) 0.22f else 0f,
                                animationSpec = tween(if (isHighlighted) 180 else 650),
                                label = "replyHighlight",
                            )

                            val outerR = 24.dp
                            val seamR = 6.dp
                            val bubbleShape = if (isMe) {
                                RoundedCornerShape(
                                    topStart = outerR,
                                    topEnd = if (isFirstInGroup) outerR else seamR,
                                    bottomEnd = seamR,
                                    bottomStart = outerR,
                                )
                            } else {
                                RoundedCornerShape(
                                    topStart = if (isFirstInGroup) outerR else seamR,
                                    topEnd = outerR,
                                    bottomEnd = outerR,
                                    bottomStart = seamR,
                                )
                            }

                            AnimatedMessageBubble(
                                isNew = msg.id !in initialMessageIds,
                                isMe = isMe,
                                modifier = Modifier
                                    .padding(top = if (index == 0) 0.dp else if (groupedWithPrev) 3.dp else 12.dp)
                                    .animateItem(
                                        fadeInSpec = spring(stiffness = Spring.StiffnessMediumLow),
                                        placementSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
                                        fadeOutSpec = spring(stiffness = Spring.StiffnessMediumLow),
                                    ),
                            ) {
                                Box(
                                    Modifier
                                        .fillMaxWidth()
                                        .clip(RoundedCornerShape(18.dp))
                                        .background(MaterialTheme.colorScheme.primary.copy(alpha = highlightAlpha)),
                                ) {
                                    SwipeToReplyContainer(
                                        isMe = isMe,
                                        onTriggerReply = {
                                            haptics.tick()
                                            replyingTo = msg
                                        },
                                    ) {
                                        Row(
                                            Modifier.fillMaxWidth(),
                                            horizontalArrangement = if (isMe) Arrangement.End else Arrangement.Start,
                                            verticalAlignment = Alignment.Bottom,
                                        ) {
                                            if (!isMe) {
                                                Box(
                                                    Modifier
                                                        .width(34.dp)
                                                        .padding(end = 8.dp, bottom = if (isLastInGroup) 18.dp else 0.dp),
                                                    contentAlignment = Alignment.BottomCenter,
                                                ) {
                                                    if (isLastInGroup) {
                                                        ScallopedInitial(senderName, size = 26.dp)
                                                    }
                                                }
                                            }
                                            Column(
                                                horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
                                                verticalArrangement = Arrangement.spacedBy(4.dp),
                                            ) {
                                                if (!isMe && isFirstInGroup) {
                                                    Text(
                                                        senderName,
                                                        style = TempoEmphasizedType.eyebrow,
                                                        color = personColour(senderName),
                                                        modifier = Modifier.padding(start = 6.dp),
                                                    )
                                                }
                                                Surface(
                                                    shape = bubbleShape,
                                                    color = if (isMe) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                                    contentColor = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                                    modifier = Modifier
                                                        .widthIn(min = 64.dp, max = 264.dp)
                                                        .clip(bubbleShape)
                                                        .combinedClickable(
                                                            onClick = {},
                                                            onDoubleClick = { toggleReaction(msg.id, "❤️") },
                                                            onLongClick = {
                                                                haptics.press()
                                                                actionTargetMsg = msg
                                                            },
                                                        ),
                                                ) {
                                                    Column(
                                                        Modifier.padding(
                                                            horizontal = if (msg.payload.type == "image") 6.dp else 14.dp,
                                                            vertical = if (msg.payload.type == "image") 6.dp else 11.dp,
                                                        ),
                                                        verticalArrangement = Arrangement.spacedBy(8.dp),
                                                    ) {
                                                        // Quoted reply block
                                                        msg.payload.replyToMessageId?.let { refId ->
                                                            val refSender = msg.payload.replyToSenderId?.let { sid ->
                                                                if (sid == account.accountId) stringResource(R.string.as_you)
                                                                else memberNames[sid] ?: stringResource(R.string.as_friend)
                                                            } ?: messagesById[refId]?.let { orig ->
                                                                if (orig.senderId == account.accountId) stringResource(R.string.as_you)
                                                                else memberNames[orig.senderId] ?: stringResource(R.string.as_friend)
                                                            } ?: stringResource(R.string.as_someone)
                                                            val refPreview = msg.payload.replyToPreview
                                                                ?: messagesById[refId]?.let { replyPreviewFor(it.payload) }
                                                                ?: stringResource(R.string.chat_message_deleted)
                                                            Surface(
                                                                onClick = { jumpToMessage(refId) },
                                                                catchSnow = false,
                                                                shape = RoundedCornerShape(14.dp),
                                                                color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.09f)
                                                                else MaterialTheme.colorScheme.surfaceContainerHighest,
                                                                modifier = Modifier
                                                                    .fillMaxWidth()
                                                                    .padding(horizontal = if (msg.payload.type == "image") 4.dp else 0.dp),
                                                            ) {
                                                                Row(
                                                                    Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                                    verticalAlignment = Alignment.CenterVertically,
                                                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                                                ) {
                                                                    Box(
                                                                        Modifier
                                                                            .width(3.dp)
                                                                            .height(26.dp)
                                                                            .clip(CircleShape)
                                                                            .background(if (isMe) MaterialTheme.colorScheme.primary else teal),
                                                                    )
                                                                    Column(Modifier.weight(1f)) {
                                                                        Text(
                                                                            refSender,
                                                                            style = TempoEmphasizedType.eyebrow,
                                                                            color = if (isMe) MaterialTheme.colorScheme.primary else personColour(refSender),
                                                                            maxLines = 1,
                                                                            overflow = TextOverflow.Ellipsis,
                                                                        )
                                                                        Text(
                                                                            refPreview,
                                                                            style = MaterialTheme.typography.labelSmall,
                                                                            color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f)
                                                                            else MaterialTheme.colorScheme.onSurfaceVariant,
                                                                            maxLines = 1,
                                                                            overflow = TextOverflow.Ellipsis,
                                                                        )
                                                                    }
                                                                }
                                                            }
                                                        }

                                                        when (msg.payload.type) {
                                                            "voice" -> VoiceMessageBubbleContent(
                                                                msg = msg,
                                                                isMe = isMe,
                                                                player = voicePlayer,
                                                            )
                                                            "image" -> ImageMessageBubbleContent(
                                                                msg = msg,
                                                                account = account,
                                                                threadId = threadId,
                                                                onOpenFullscreen = { bmp, caption ->
                                                                    fullscreenImage = bmp to caption
                                                                },
                                                            )
                                                            "poll" -> {
                                                                val poll = msg.payload.poll
                                                                val pollResult = poll?.let { pollsById[it.id] }
                                                                if (poll != null && pollResult != null) {
                                                                    PollMessageBubbleContent(
                                                                        pollResult = pollResult,
                                                                        myAccountId = account.accountId,
                                                                        isMe = isMe,
                                                                        onVote = { idx -> votePoll(poll.id, idx) },
                                                                    )
                                                                } else {
                                                                    Text(msg.payload.text.ifBlank { stringResource(R.string.chat_poll_preview, poll?.question.orEmpty()) }, style = MaterialTheme.typography.bodyMedium)
                                                                }
                                                            }
                                                            "free_slot" -> msg.payload.freeSlot?.let { slot ->
                                                                FreeSlotBubbleContent(
                                                                    slot = slot,
                                                                    isMe = isMe,
                                                                    enabled = !keyMissing,
                                                                    onDropPin = {
                                                                        dropPinSpan = TimeSpan(slot.startMin, slot.endMin)
                                                                        droppingPin = true
                                                                    },
                                                                )
                                                            }
                                                            else -> {
                                                                if (msg.payload.text.isNotBlank()) {
                                                                    Text(msg.payload.text, style = MaterialTheme.typography.bodyMedium)
                                                                }
                                                                msg.payload.pin?.let { pin ->
                                                                    PinBubbleCard(
                                                                        pin = pin,
                                                                        teal = teal,
                                                                        expressive = expressive,
                                                                        deviceLocation = deviceLocation,
                                                                        onDirections = { openDirections(context, pin.name, pin.latitude, pin.longitude) },
                                                                    )
                                                                }
                                                            }
                                                        }
                                                    }
                                                }

                                                // Interactive reaction pills below bubble
                                                if (reactions.isNotEmpty()) {
                                                    ReactionPillsRow(
                                                        reactions = reactions,
                                                        myAccountId = account.accountId,
                                                        popEmoji = if (reactionPopEmoji?.first == msg.id) reactionPopEmoji?.second else null,
                                                        onToggle = { emoji -> toggleReaction(msg.id, emoji) },
                                                    )
                                                }

                                                if (isLastInGroup) {
                                                    Text(
                                                        formatEpochTime(msg.createdAt),
                                                        style = TempoEmphasizedType.tabularLabel,
                                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                                        modifier = Modifier.padding(horizontal = 6.dp),
                                                    )
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }

                        finishingSoonNotice?.let { notice ->
                            item(key = "notice") {
                                Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                                    Surface(
                                        shape = CircleShape,
                                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                                        modifier = Modifier.dashedBorder(MaterialTheme.colorScheme.outlineVariant, 999.dp, 1.dp),
                                    ) {
                                        Row(
                                            Modifier.padding(horizontal = 14.dp, vertical = 6.dp),
                                            verticalAlignment = Alignment.CenterVertically,
                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                        ) {
                                            Icon(Icons.Outlined.Schedule, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.primary)
                                            Text(notice, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                        }
                                    }
                                }
                            }
                        }
                    }
                }
            }

            // Long-press floating M3 Expressive Reaction Bar + Actions Sheet
            actionTargetMsg?.let { target ->
                MessageReactionMenuDialog(
                    message = target,
                    onReact = { emoji ->
                        actionTargetMsg = null
                        toggleReaction(target.id, emoji)
                    },
                    onReply = {
                        actionTargetMsg = null
                        replyingTo = target
                    },
                    onCopy = {
                        actionTargetMsg = null
                        copyMessageText(target)
                    },
                    onDismiss = { actionTargetMsg = null },
                )
            }

            // Pending photo caption & send confirmation dialog
            pendingImage?.let { prepared ->
                ImageCaptionDialog(
                    prepared = prepared,
                    sending = sending,
                    onDismiss = { pendingImage = null },
                    onSend = { caption ->
                        sendError = null
                        sending = true
                        scope.launch {
                            try {
                                val mediaId = ChatClient.uploadEphemeralMedia(account, threadId, prepared.encryptedBytes)
                                ChatClient.cacheDecryptedMedia(context, mediaId, prepared.plainBytes)
                                val (replyId, replySender, replyPreview) = buildReplyFields(replyingTo)
                                replyingTo = null
                                ChatClient.send(
                                    context,
                                    account,
                                    threadId,
                                    ChatPayload(
                                        type = "image",
                                        text = caption.trim(),
                                        mediaId = mediaId,
                                        mediaKey = prepared.mediaKey,
                                        mediaMime = prepared.mime,
                                        mediaWidth = prepared.width,
                                        mediaHeight = prepared.height,
                                        mediaSize = prepared.size,
                                        mediaSha256 = prepared.sha256,
                                        transferMode = "ephemeral",
                                        replyToMessageId = replyId,
                                        replyToSenderId = replySender,
                                        replyToPreview = replyPreview,
                                    ),
                                )
                                pendingImage = null
                                haptics.confirm()
                            } catch (e: Exception) {
                                haptics.reject()
                                sendError = e.message ?: context.getString(R.string.chat_image_upload_failed)
                            } finally {
                                sending = false
                            }
                        }
                    },
                )
            }

            // Quick Poll creator dialog
            if (showPollCreator) {
                QuickPollDialog(
                    onDismiss = { showPollCreator = false },
                    onCreate = { poll ->
                        showPollCreator = false
                        sendPayload(ChatPayload(type = "poll", poll = poll), clearReply = true)
                    },
                )
            }

            // Share Free Slot picker dialog
            if (showFreeSlotPicker) {
                FreeSlotPickerDialog(
                    timetable = timetable,
                    onDismiss = { showFreeSlotPicker = false },
                    onSend = { invite ->
                        showFreeSlotPicker = false
                        sendPayload(ChatPayload(type = "free_slot", freeSlot = invite), clearReply = true)
                    },
                )
            }

            // Fullscreen zoomable image viewer
            fullscreenImage?.let { (bitmap, caption) ->
                FullscreenImageDialog(
                    bitmap = bitmap,
                    caption = caption,
                    onDismiss = { fullscreenImage = null },
                )
            }

            PredictiveOverlayHost(
                targetState = if (droppingPin) Unit else null,
                onDismiss = { droppingPin = false },
            ) {
                DropPinDialog(
                    account = account,
                    timetable = timetable,
                    snapshot = snapshot,
                    onDismiss = { droppingPin = false },
                    onPinSent = { droppingPin = false },
                    initialSpan = dropPinSpan,
                    initialThreadIds = setOf(threadId),
                    asDialog = false,
                )
            }
        }
    }

    if (asDialog) {
        Dialog(
            onDismissRequest = onDismiss,
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            screenContent()
        }
    } else {
        screenContent()
    }
}

@Composable
private fun ExpressiveAttachmentDock(
    onPin: () -> Unit,
    onPhoto: () -> Unit,
    onPoll: () -> Unit,
    onFreeSlot: () -> Unit,
) {
    val teal = meetupTeal()
    LazyRow(
        horizontalArrangement = Arrangement.spacedBy(8.dp),
        modifier = Modifier.fillMaxWidth(),
    ) {
        item {
            AttachmentChip(
                icon = Icons.Outlined.AddLocationAlt,
                label = stringResource(R.string.chat_attach_pin),
                containerColor = teal.copy(alpha = 0.16f),
                contentColor = teal,
                onClick = onPin,
            )
        }
        item {
            AttachmentChip(
                icon = Icons.Outlined.Image,
                label = stringResource(R.string.chat_attach_photo),
                containerColor = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                onClick = onPhoto,
            )
        }
        item {
            AttachmentChip(
                icon = Icons.Outlined.Poll,
                label = stringResource(R.string.chat_attach_poll),
                containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                onClick = onPoll,
            )
        }
        item {
            AttachmentChip(
                icon = Icons.Outlined.Schedule,
                label = stringResource(R.string.chat_attach_free_slot),
                containerColor = MaterialTheme.colorScheme.secondaryContainer,
                contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                onClick = onFreeSlot,
            )
        }
    }
}

@Composable
private fun AttachmentChip(
    icon: androidx.compose.ui.graphics.vector.ImageVector,
    label: String,
    containerColor: Color,
    contentColor: Color,
    onClick: () -> Unit,
) {
    ExpressiveSurface(
        onClick = onClick,
        shape = RoundedCornerShape(18.dp),
        color = containerColor,
        contentColor = contentColor,
    ) {
        Row(
            Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(7.dp),
        ) {
            Icon(icon, null, Modifier.size(18.dp))
            Text(label, style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
        }
    }
}

@Composable
private fun SwipeToReplyContainer(
    isMe: Boolean,
    onTriggerReply: () -> Unit,
    content: @Composable () -> Unit,
) {
    val density = LocalDensity.current
    val thresholdPx = with(density) { 48.dp.toPx() }
    val maxDragPx = with(density) { 72.dp.toPx() }
    val offsetX = remember { Animatable(0f) }
    val scope = rememberCoroutineScope()
    var triggered by remember { mutableStateOf(false) }

    Box(Modifier.fillMaxWidth()) {
        val progress = (abs(offsetX.value) / thresholdPx).coerceIn(0f, 1f)
        if (progress > 0.05f) {
            Box(
                Modifier
                    .align(if (isMe) Alignment.CenterEnd else Alignment.CenterStart)
                    .padding(horizontal = 8.dp)
                    .graphicsLayer {
                        alpha = progress
                        scaleX = 0.6f + 0.4f * progress
                        scaleY = 0.6f + 0.4f * progress
                    }
                    .size(34.dp)
                    .clip(CircleShape)
                    .background(MaterialTheme.colorScheme.secondaryContainer),
                contentAlignment = Alignment.Center,
            ) {
                Icon(
                    Icons.AutoMirrored.Outlined.Reply,
                    stringResource(R.string.chat_reply),
                    Modifier.size(18.dp),
                    tint = MaterialTheme.colorScheme.onSecondaryContainer,
                )
            }
        }
        Box(
            Modifier
                .fillMaxWidth()
                .offset { IntOffset(offsetX.value.roundToInt(), 0) }
                .pointerInput(isMe) {
                    detectHorizontalDragGestures(
                        onDragStart = { triggered = false },
                        onDragEnd = {
                            if (triggered) onTriggerReply()
                            triggered = false
                            scope.launch {
                                offsetX.animateTo(0f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
                            }
                        },
                        onDragCancel = {
                            triggered = false
                            scope.launch {
                                offsetX.animateTo(0f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
                            }
                        },
                        onHorizontalDrag = { _, dragAmount ->
                            val next = if (isMe) {
                                (offsetX.value + dragAmount).coerceIn(-maxDragPx, 0f)
                            } else {
                                (offsetX.value + dragAmount).coerceIn(0f, maxDragPx)
                            }
                            if (abs(next) >= thresholdPx) triggered = true
                            scope.launch { offsetX.snapTo(next) }
                        },
                    )
                },
        ) {
            content()
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun PinBubbleCard(
    pin: MeetupPin,
    teal: Color,
    expressive: Boolean,
    deviceLocation: MapPlace?,
    onDirections: () -> Unit,
) {
    val context = LocalContext.current
    Surface(
        shape = RoundedCornerShape(TempoShapes.nestedRadius(24.dp, 12.dp)),
        color = MaterialTheme.colorScheme.surfaceContainer,
        border = BorderStroke(1.dp, teal.copy(alpha = 0.55f)),
    ) {
        Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Arch else CircleShape,
                    containerColor = teal.copy(alpha = 0.18f),
                    contentColor = teal,
                    size = 34.dp,
                ) {
                    Icon(Icons.Outlined.PinDrop, null, Modifier.size(18.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(pin.name, style = TempoEmphasizedType.titleEmphasized, maxLines = 2, overflow = TextOverflow.Ellipsis)
                    val meta = listOfNotNull(
                        pin.detail?.substringBefore(",")?.takeIf { it != pin.name },
                        if (deviceLocation != null && pin.latitude != null && pin.longitude != null) formatDistance(
                            deviceLocation,
                            MapPlace("p", pin.name, pin.latitude, pin.longitude),
                        ) else null,
                    ).joinToString(" · ")
                    if (meta.isNotBlank()) {
                        Text(meta, style = MaterialTheme.typography.labelSmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    }
                }
            }
            ExpressiveSurface(
                onClick = onDirections,
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHighest,
                catchSnow = false,
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.Directions, null, Modifier.size(16.dp), tint = teal)
                    Spacer(Modifier.width(6.dp))
                    Text(stringResource(R.string.as_directions), style = TempoEmphasizedType.labelEmphasized, color = teal)
                }
            }
        }
    }
}

@Composable
private fun VoiceMessageBubbleContent(
    msg: ChatMessage,
    isMe: Boolean,
    player: VoiceNotePlayer,
) {
    val audioB64 = msg.payload.audioB64
    val isActive = player.activeMessageId == msg.id
    val isPlaying = isActive && player.isPlaying
    val progress = if (isActive) player.progress else 0f
    val durationMs = msg.payload.audioDurationMs ?: 0L
    val bars = remember(msg.payload.waveform) {
        val raw = msg.payload.waveform
        if (!raw.isNullOrEmpty()) raw.take(32).map { it.coerceIn(10, 100) }
        else List(ChatMedia.VOICE_WAVEFORM_BARS) { idx -> 20 + ((idx * 17) % 60) }
    }
    val corner by animateDpAsState(
        targetValue = if (isPlaying) 12.dp else 21.dp,
        animationSpec = TempoMotion.fastSpatial(),
        label = "voicePlayCorner",
    )
    val accent = if (isMe) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primary
    val inactiveBar = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.28f)
    else MaterialTheme.colorScheme.onSurfaceVariant.copy(alpha = 0.3f)

    Row(
        Modifier.widthIn(min = 210.dp, max = 272.dp),
        verticalAlignment = Alignment.CenterVertically,
        horizontalArrangement = Arrangement.spacedBy(10.dp),
    ) {
        ExpressiveSurface(
            onClick = { if (!audioB64.isNullOrBlank()) player.toggle(msg.id, audioB64, msg.payload.audioMime) },
            enabled = !audioB64.isNullOrBlank(),
            shape = RoundedCornerShape(corner),
            color = if (isMe) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.primaryContainer,
            contentColor = if (isMe) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onPrimaryContainer,
            modifier = Modifier.size(42.dp),
        ) {
            Box(contentAlignment = Alignment.Center) {
                Icon(
                    if (isPlaying) Icons.Outlined.Pause else Icons.Outlined.PlayArrow,
                    if (isPlaying) stringResource(R.string.chat_voice_pause) else stringResource(R.string.chat_voice_play),
                    Modifier.size(22.dp),
                )
            }
        }
        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .height(28.dp)
                    .pointerInput(msg.id, isActive) {
                        detectTapGestures { offset ->
                            if (isActive && size.width > 0) {
                                player.seekTo(msg.id, (offset.x / size.width.toFloat()).coerceIn(0f, 1f))
                            }
                        }
                    },
                horizontalArrangement = Arrangement.spacedBy(2.dp),
                verticalAlignment = Alignment.CenterVertically,
            ) {
                bars.forEachIndexed { idx, value ->
                    val frac = idx.toFloat() / bars.size.coerceAtLeast(1).toFloat()
                    val barColor = if (frac <= progress && isActive) accent else inactiveBar
                    val hDp = (6f + (value / 100f) * 20f).dp
                    Box(
                        Modifier
                            .weight(1f)
                            .height(hDp)
                            .clip(CircleShape)
                            .background(barColor),
                    )
                }
            }
            Text(
                if (isActive && progress > 0f) {
                    "${ChatMedia.formatDuration((durationMs * progress).toLong())} / ${ChatMedia.formatDuration(durationMs)}"
                } else {
                    ChatMedia.formatDuration(durationMs)
                },
                style = TempoEmphasizedType.tabularLabel,
                color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.8f)
                else MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
    }
}

@Composable
private fun ImageMessageBubbleContent(
    msg: ChatMessage,
    account: SignedIn,
    threadId: String,
    onOpenFullscreen: (Bitmap, String) -> Unit,
) {
    val context = LocalContext.current
    val mediaId = msg.payload.mediaId
    val mediaKey = msg.payload.mediaKey
    val isP2p = msg.payload.transferMode == "p2p" || mediaId?.startsWith("p2p:") == true
    val aspectRatio = remember(msg.payload.mediaWidth, msg.payload.mediaHeight) {
        val w = msg.payload.mediaWidth ?: 4
        val h = msg.payload.mediaHeight ?: 3
        if (w > 0 && h > 0) (w.toFloat() / h.toFloat()).coerceIn(0.65f, 1.8f) else 1.33f
    }
    var bitmap by remember(mediaId) { mutableStateOf<Bitmap?>(null) }
    var failed by remember(mediaId) { mutableStateOf(false) }

    LaunchedEffect(mediaId, mediaKey, threadId) {
        if (mediaId.isNullOrBlank() || mediaKey.isNullOrBlank() || isP2p) {
            failed = true
            return@LaunchedEffect
        }
        val bytes = ChatClient.downloadEphemeralMedia(
            context = context,
            account = account,
            threadId = threadId,
            mediaId = mediaId,
            mediaKey = mediaKey,
            sha256 = msg.payload.mediaSha256,
        )
        val decoded = bytes?.let { ChatMedia.decodeBitmapSafely(it) }
        if (decoded != null) {
            bitmap = decoded
            failed = false
        } else {
            failed = true
        }
    }

    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
        Box(
            Modifier
                .widthIn(min = 210.dp, max = 276.dp)
                .aspectRatio(aspectRatio)
                .clip(RoundedCornerShape(18.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHighest)
                .clickable(enabled = bitmap != null) {
                    bitmap?.let { onOpenFullscreen(it, msg.payload.text) }
                },
            contentAlignment = Alignment.Center,
        ) {
            when {
                bitmap != null -> {
                    Image(
                        bitmap = bitmap!!.asImageBitmap(),
                        contentDescription = stringResource(R.string.chat_image_tap_to_view),
                        contentScale = ContentScale.Crop,
                        modifier = Modifier.fillMaxSize(),
                    )
                    Surface(
                        shape = CircleShape,
                        color = Color.Black.copy(alpha = 0.56f),
                        contentColor = Color.White,
                        modifier = Modifier.align(Alignment.TopStart).padding(8.dp),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(4.dp),
                        ) {
                            Icon(Icons.Outlined.Lock, null, Modifier.size(11.dp))
                            Text(
                                stringResource(R.string.chat_image_e2ee_badge),
                                style = MaterialTheme.typography.labelSmall,
                                fontSize = 10.sp,
                            )
                        }
                    }
                }
                failed -> {
                    Column(
                        Modifier.padding(16.dp),
                        horizontalAlignment = Alignment.CenterHorizontally,
                        verticalArrangement = Arrangement.spacedBy(6.dp),
                    ) {
                        Icon(
                            if (isP2p) Icons.Outlined.Image else Icons.Outlined.BrokenImage,
                            null,
                            Modifier.size(28.dp),
                            tint = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                        Text(
                            if (isP2p) stringResource(R.string.chat_image_p2p_notice)
                            else stringResource(R.string.chat_image_unavailable),
                            style = MaterialTheme.typography.labelSmall,
                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                        )
                    }
                }
                else -> CircularProgressIndicator(Modifier.size(24.dp), strokeWidth = 2.dp)
            }
        }
        if (msg.payload.text.isNotBlank()) {
            Text(
                msg.payload.text,
                style = MaterialTheme.typography.bodyMedium,
                modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
            )
        }
    }
}

@Composable
private fun PollMessageBubbleContent(
    pollResult: PollResult,
    myAccountId: String,
    isMe: Boolean,
    onVote: (Int) -> Unit,
) {
    val poll = pollResult.poll
    val totalVotes = pollResult.votesByOption.values.sumOf { it.size }.coerceAtLeast(1)
    Column(
        Modifier.widthIn(min = 220.dp, max = 276.dp),
        verticalArrangement = Arrangement.spacedBy(8.dp),
    ) {
        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
            Icon(
                Icons.Outlined.Poll,
                null,
                Modifier.size(16.dp),
                tint = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.primary,
            )
            Text(
                if (poll.multi) stringResource(R.string.chat_poll_multi) else stringResource(R.string.chat_poll_single),
                style = TempoEmphasizedType.eyebrow,
                color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.78f)
                else MaterialTheme.colorScheme.primary,
            )
        }
        Text(poll.question, style = TempoEmphasizedType.titleEmphasized)
        Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
            poll.options.forEachIndexed { idx, option ->
                val voters = pollResult.votesByOption[idx].orEmpty()
                val isSelected = myAccountId in voters
                val fractionTarget = if (pollResult.totalVoters == 0) 0f else voters.size.toFloat() / totalVotes.toFloat()
                val animatedFill by animateFloatAsState(
                    targetValue = fractionTarget.coerceIn(0f, 1f),
                    animationSpec = TempoMotion.spatial(),
                    label = "pollFill",
                )
                val barBorder = if (isSelected) MaterialTheme.colorScheme.primary
                else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.45f)
                Surface(
                    onClick = { onVote(idx) },
                    shape = RoundedCornerShape(14.dp),
                    color = MaterialTheme.colorScheme.surfaceContainer,
                    border = BorderStroke(if (isSelected) 1.5.dp else 1.dp, barBorder),
                ) {
                    Box(Modifier.fillMaxWidth()) {
                        if (animatedFill > 0.005f) {
                            Box(
                                Modifier
                                    .matchParentSize()
                                    .graphicsLayer {
                                        scaleX = animatedFill
                                        transformOrigin = TransformOrigin(0f, 0.5f)
                                    }
                                    .background(
                                        if (isSelected) MaterialTheme.colorScheme.primary.copy(alpha = 0.28f)
                                        else MaterialTheme.colorScheme.secondary.copy(alpha = 0.16f),
                                    ),
                            )
                        }
                        Row(
                            Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(8.dp),
                        ) {
                            if (isSelected) {
                                Icon(Icons.Outlined.Check, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                            }
                            Text(
                                option,
                                style = if (isSelected) TempoEmphasizedType.labelEmphasized else MaterialTheme.typography.bodyMedium,
                                modifier = Modifier.weight(1f),
                                maxLines = 2,
                                overflow = TextOverflow.Ellipsis,
                            )
                            Text(
                                "${voters.size}",
                                style = TempoEmphasizedType.tabularLabel,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                            )
                        }
                    }
                }
            }
        }
        Text(
            contextPluralPollVotes(pollResult.totalVoters),
            style = MaterialTheme.typography.labelSmall,
            color = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.72f)
            else MaterialTheme.colorScheme.onSurfaceVariant,
        )
    }
}

@Composable
private fun contextPluralPollVotes(count: Int): String =
    LocalContext.current.resources.getQuantityString(R.plurals.chat_poll_votes, count, count)

@Composable
private fun FreeSlotBubbleContent(
    slot: FreeSlotInvite,
    isMe: Boolean,
    enabled: Boolean,
    onDropPin: () -> Unit,
) {
    val teal = meetupTeal()
    val durationMin = (slot.endMin - slot.startMin).coerceAtLeast(1)
    Surface(
        shape = RoundedCornerShape(TempoShapes.nestedRadius(24.dp, 12.dp)),
        color = MaterialTheme.colorScheme.surfaceContainer,
        border = BorderStroke(1.dp, teal.copy(alpha = 0.55f)),
    ) {
        Column(
            Modifier.widthIn(min = 210.dp, max = 268.dp).padding(12.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                Box(
                    Modifier.size(32.dp).clip(CircleShape).background(teal.copy(alpha = 0.18f)),
                    contentAlignment = Alignment.Center,
                ) {
                    Icon(Icons.Outlined.Schedule, null, Modifier.size(18.dp), tint = teal)
                }
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.chat_free_slot_badge), style = TempoEmphasizedType.eyebrow, color = teal)
                    Text(
                        "${minuteLabel(slot.startMin)}–${minuteLabel(slot.endMin)} · ${durationLabel(durationMin)}",
                        style = TempoEmphasizedType.titleEmphasized,
                    )
                }
            }
            if (slot.note.isNotBlank()) {
                Text(slot.note, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
            }
            ExpressiveSurface(
                onClick = onDropPin,
                enabled = enabled,
                shape = CircleShape,
                color = teal.copy(alpha = 0.18f),
                contentColor = teal,
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(vertical = 8.dp),
                    horizontalArrangement = Arrangement.Center,
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp))
                    Spacer(Modifier.width(6.dp))
                    Text(stringResource(R.string.chat_free_slot_drop_pin), style = TempoEmphasizedType.labelEmphasized)
                }
            }
        }
    }
}

@Composable
private fun ReactionPillsRow(
    reactions: Map<String, List<String>>,
    myAccountId: String,
    popEmoji: String?,
    onToggle: (String) -> Unit,
) {
    Row(
        horizontalArrangement = Arrangement.spacedBy(5.dp),
        verticalAlignment = Alignment.CenterVertically,
        modifier = Modifier.padding(horizontal = 4.dp),
    ) {
        reactions.forEach { (emoji, senderIds) ->
            val mine = myAccountId in senderIds
            val scale by animateFloatAsState(
                targetValue = if (popEmoji == emoji) 1.24f else 1f,
                animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                label = "reactionBounce",
            )
            ExpressiveSurface(
                onClick = { onToggle(emoji) },
                shape = CircleShape,
                color = if (mine) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHighest,
                contentColor = if (mine) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                border = BorderStroke(1.dp, if (mine) MaterialTheme.colorScheme.primary.copy(alpha = 0.5f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
                modifier = Modifier.graphicsLayer { scaleX = scale; scaleY = scale },
            ) {
                Row(
                    Modifier.padding(horizontal = 9.dp, vertical = 4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                ) {
                    Text(emoji, fontSize = 13.sp)
                    Text("${senderIds.size}", style = TempoEmphasizedType.tabularLabel, fontSize = 12.sp)
                }
            }
        }
    }
}

@Composable
private fun MessageReactionMenuDialog(
    message: ChatMessage,
    onReact: (String) -> Unit,
    onReply: () -> Unit,
    onCopy: () -> Unit,
    onDismiss: () -> Unit,
) {
    Dialog(onDismissRequest = onDismiss) {
        Column(
            horizontalAlignment = Alignment.CenterHorizontally,
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            // Floating M3 Expressive reaction pill bar with staggered entrance
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shadowElevation = 6.dp,
                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
            ) {
                Row(
                    Modifier.padding(horizontal = 10.dp, vertical = 8.dp),
                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                    verticalAlignment = Alignment.CenterVertically,
                ) {
                    QUICK_REACTIONS.forEachIndexed { idx, emoji ->
                        val enterAnim = remember { Animatable(0f) }
                        LaunchedEffect(Unit) {
                            delay(idx * 28L)
                            enterAnim.animateTo(1f, spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium))
                        }
                        Box(
                            Modifier
                                .size(40.dp)
                                .graphicsLayer {
                                    alpha = enterAnim.value.coerceIn(0f, 1f)
                                    scaleX = 0.4f + 0.6f * enterAnim.value
                                    scaleY = 0.4f + 0.6f * enterAnim.value
                                    translationY = (1f - enterAnim.value.coerceAtMost(1f)) * 18f
                                }
                                .clip(CircleShape)
                                .clickable { onReact(emoji) },
                            contentAlignment = Alignment.Center,
                        ) {
                            Text(emoji, fontSize = 22.sp)
                        }
                    }
                }
            }

            // Action menu pill card
            Surface(
                shape = RoundedCornerShape(24.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                shadowElevation = 6.dp,
                modifier = Modifier.widthIn(min = 220.dp),
            ) {
                Column(Modifier.padding(vertical = 6.dp)) {
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onReply)
                            .padding(horizontal = 18.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Icon(Icons.AutoMirrored.Outlined.Reply, null, Modifier.size(20.dp))
                        Text(stringResource(R.string.chat_reply), style = MaterialTheme.typography.titleSmall)
                    }
                    HorizontalDivider(color = MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.35f))
                    Row(
                        Modifier
                            .fillMaxWidth()
                            .clickable(onClick = onCopy)
                            .padding(horizontal = 18.dp, vertical = 14.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
                    ) {
                        Icon(Icons.Outlined.ContentCopy, null, Modifier.size(20.dp))
                        Text(stringResource(R.string.chat_copy), style = MaterialTheme.typography.titleSmall)
                    }
                }
            }
        }
    }
}

@Composable
private fun ImageCaptionDialog(
    prepared: PreparedImage,
    sending: Boolean,
    onDismiss: () -> Unit,
    onSend: (String) -> Unit,
) {
    var caption by remember { mutableStateOf("") }
    val preview = remember(prepared.plainBytes) { ChatMedia.decodeBitmapSafely(prepared.plainBytes, 720) }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    EditorSheet(
        title = stringResource(R.string.chat_image_preview),
        dismiss = { if (!sending) onDismiss() },
        confirm = { onSend(caption) },
        enabled = !sending,
        confirmLabel = stringResource(R.string.chat_image_send),
    ) {
        Box(
            Modifier
                .fillMaxWidth()
                .heightIn(max = 260.dp)
                .clip(RoundedCornerShape(if (expressive) 24.dp else 18.dp))
                .background(MaterialTheme.colorScheme.surfaceContainerHigh),
            contentAlignment = Alignment.Center,
        ) {
            preview?.let { bmp ->
                Image(
                    bitmap = bmp.asImageBitmap(),
                    contentDescription = null,
                    contentScale = ContentScale.Crop,
                    modifier = Modifier.fillMaxWidth().heightIn(max = 260.dp),
                )
            }
            Surface(
                shape = CircleShape,
                color = Color.Black.copy(alpha = 0.58f),
                contentColor = Color.White,
                modifier = Modifier.align(Alignment.TopStart).padding(12.dp),
            ) {
                Row(
                    Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(5.dp),
                ) {
                    Icon(Icons.Outlined.Lock, null, Modifier.size(13.dp))
                    Text(
                        stringResource(R.string.chat_image_e2ee_badge),
                        style = TempoEmphasizedType.labelEmphasized,
                        fontSize = 11.sp,
                    )
                }
            }
            if (sending) {
                CircularProgressIndicator(
                    Modifier.size(28.dp),
                    strokeWidth = 2.5.dp,
                    color = MaterialTheme.colorScheme.primary,
                )
            }
        }
        OutlinedTextField(
            value = caption,
            onValueChange = { caption = it.take(240) },
            placeholder = { Text(stringResource(R.string.chat_image_caption_hint)) },
            singleLine = true,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        )
    }
}

@Composable
private fun FullscreenImageDialog(
    bitmap: Bitmap,
    caption: String,
    onDismiss: () -> Unit,
) {
    var scale by remember { mutableFloatStateOf(1f) }
    var offsetX by remember { mutableFloatStateOf(0f) }
    var offsetY by remember { mutableFloatStateOf(0f) }

    Dialog(
        onDismissRequest = onDismiss,
        properties = DialogProperties(usePlatformDefaultWidth = false),
    ) {
        Box(
            Modifier
                .fillMaxSize()
                .background(Color.Black.copy(alpha = 0.96f))
                .pointerInput(Unit) {
                    detectTapGestures(
                        onDoubleTap = {
                            if (scale > 1.2f) {
                                scale = 1f; offsetX = 0f; offsetY = 0f
                            } else {
                                scale = 2.5f
                            }
                        },
                    )
                }
                .pointerInput(Unit) {
                    detectTransformGestures { _, pan, zoom, _ ->
                        val nextScale = (scale * zoom).coerceIn(1f, 4f)
                        scale = nextScale
                        if (nextScale > 1f) {
                            offsetX += pan.x
                            offsetY += pan.y
                        } else {
                            offsetX = 0f; offsetY = 0f
                        }
                    }
                },
            contentAlignment = Alignment.Center,
        ) {
            Image(
                bitmap = bitmap.asImageBitmap(),
                contentDescription = caption.ifBlank { stringResource(R.string.chat_image_preview) },
                contentScale = ContentScale.Fit,
                modifier = Modifier
                    .fillMaxWidth()
                    .graphicsLayer {
                        scaleX = scale
                        scaleY = scale
                        translationX = offsetX
                        translationY = offsetY
                    },
            )
            Surface(
                onClick = onDismiss,
                shape = CircleShape,
                color = Color.White.copy(alpha = 0.16f),
                contentColor = Color.White,
                modifier = Modifier
                    .align(Alignment.TopEnd)
                    .statusBarsPadding()
                    .padding(16.dp)
                    .size(42.dp),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.Close, stringResource(R.string.action_close), Modifier.size(22.dp))
                }
            }
            if (caption.isNotBlank()) {
                Surface(
                    shape = RoundedCornerShape(18.dp),
                    color = Color.Black.copy(alpha = 0.62f),
                    contentColor = Color.White,
                    modifier = Modifier
                        .align(Alignment.BottomCenter)
                        .navigationBarsPadding()
                        .padding(16.dp),
                ) {
                    Text(caption, style = MaterialTheme.typography.bodyMedium, modifier = Modifier.padding(horizontal = 16.dp, vertical = 10.dp))
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun QuickPollDialog(
    onDismiss: () -> Unit,
    onCreate: (ChatPoll) -> Unit,
) {
    var question by remember { mutableStateOf("") }
    val options = remember { mutableStateListOf("", "") }
    var multi by remember { mutableStateOf(false) }
    val validOptions = options.map { it.trim() }.filter { it.isNotEmpty() }
    val canCreate = question.trim().isNotEmpty() && validOptions.size >= 2
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    EditorSheet(
        title = stringResource(R.string.chat_poll_create_title),
        dismiss = onDismiss,
        confirm = {
            onCreate(
                ChatPoll(
                    id = UUID.randomUUID().toString(),
                    question = question.trim(),
                    options = validOptions,
                    multi = multi,
                ),
            )
        },
        enabled = canCreate,
        confirmLabel = stringResource(R.string.chat_poll_send),
    ) {
        Surface(
            shape = RoundedCornerShape(if (expressive) 22.dp else 16.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Cookie7Sided else CircleShape,
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    size = 44.dp,
                ) {
                    Icon(Icons.Outlined.Poll, null, Modifier.size(22.dp))
                }
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    Text(
                        stringResource(if (multi) R.string.chat_poll_multi else R.string.chat_poll_single),
                        style = TempoEmphasizedType.titleEmphasized,
                    )
                    Text(
                        stringResource(R.string.chat_poll_question_hint),
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        }
        OutlinedTextField(
            value = question,
            onValueChange = { question = it.take(140) },
            label = { Text(stringResource(R.string.chat_poll_question)) },
            placeholder = { Text(stringResource(R.string.chat_poll_question_hint)) },
            singleLine = true,
            shape = RoundedCornerShape(18.dp),
            modifier = Modifier.fillMaxWidth(),
        )
        Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
            options.forEachIndexed { idx, value ->
                OutlinedTextField(
                    value = value,
                    onValueChange = { options[idx] = it.take(80) },
                    label = { Text(stringResource(R.string.chat_poll_option_n, idx + 1)) },
                    singleLine = true,
                    shape = RoundedCornerShape(18.dp),
                    trailingIcon = if (idx >= 2 && options.size > 2) {
                        {
                            IconButton(onClick = { options.removeAt(idx) }) {
                                Icon(
                                    Icons.Outlined.Close,
                                    stringResource(R.string.action_delete),
                                    Modifier.size(18.dp),
                                )
                            }
                        }
                    } else null,
                    modifier = Modifier.fillMaxWidth(),
                )
            }
        }
        if (options.size < 5) {
            FilledTonalButton(
                onClick = { options.add("") },
                shape = CircleShape,
            ) {
                Icon(Icons.Outlined.Add, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(stringResource(R.string.chat_poll_add_option), style = TempoEmphasizedType.labelEmphasized)
            }
        }
        Surface(
            shape = RoundedCornerShape(22.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier
                    .fillMaxWidth()
                    .hapticToggleable(multi) { multi = it }
                    .padding(horizontal = 16.dp, vertical = 12.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.SpaceBetween,
            ) {
                Text(stringResource(R.string.chat_poll_multi_choice), style = TempoEmphasizedType.titleEmphasized)
                Switch(checked = multi, onCheckedChange = null)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun FreeSlotPickerDialog(
    timetable: Timetable,
    onDismiss: () -> Unit,
    onSend: (FreeSlotInvite) -> Unit,
) {
    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val today = now.toLocalDate()
    val minuteNow = now.hour * 60 + now.minute
    val freeSlots = remember(timetable, today, minuteNow) {
        ScheduleResolver.resolve(timetable, today)
            .filterIsInstance<ScheduleBlock.Free>()
            .filter { it.time.end > minuteNow }
            .map { it.time }
    }
    var selectedIdx by remember { mutableIntStateOf(0) }
    var note by remember { mutableStateOf("") }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val teal = meetupTeal()
    val todayLabel = remember(today) { today.format(DateTimeFormatter.ofPattern("EEE, d MMM")) }

    EditorSheet(
        title = stringResource(R.string.chat_free_slot_title),
        dismiss = onDismiss,
        confirm = {
            val slot = freeSlots.getOrNull(selectedIdx) ?: return@EditorSheet
            onSend(
                FreeSlotInvite(
                    dateIso = today.toString(),
                    startMin = slot.start,
                    endMin = slot.end,
                    note = note.trim(),
                ),
            )
        },
        enabled = freeSlots.isNotEmpty(),
        confirmLabel = stringResource(R.string.chat_free_slot_send),
    ) {
        Surface(
            shape = RoundedCornerShape(if (expressive) 22.dp else 16.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(
                Modifier.padding(14.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Sunny else CircleShape,
                    containerColor = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    size = 44.dp,
                ) {
                    Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp))
                }
                Text(
                    stringResource(R.string.chat_free_slot_badge),
                    style = TempoEmphasizedType.titleEmphasized,
                    modifier = Modifier.weight(1f),
                )
                Surface(
                    shape = CircleShape,
                    color = MaterialTheme.colorScheme.surfaceContainerHighest,
                ) {
                    Text(
                        todayLabel,
                        style = TempoEmphasizedType.tabularLabel,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 5.dp),
                    )
                }
            }
        }
        if (freeSlots.isEmpty()) {
            Surface(
                shape = RoundedCornerShape(if (expressive) 24.dp else 18.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Column(
                    Modifier.fillMaxWidth().padding(24.dp),
                    horizontalAlignment = Alignment.CenterHorizontally,
                    verticalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    ExpressiveShapeMedallion(
                        shape = if (expressive) CachedExpressiveShapes.Sunny else CircleShape,
                        containerColor = MaterialTheme.colorScheme.surfaceContainerHighest,
                        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        size = 48.dp,
                    ) {
                        Icon(Icons.Outlined.Schedule, null, Modifier.size(24.dp))
                    }
                    Text(
                        stringResource(R.string.chat_free_slot_empty),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                freeSlots.forEachIndexed { idx, span ->
                    val selected = idx == selectedIdx
                    val checkScale by animateFloatAsState(
                        targetValue = if (selected) 1f else 0f,
                        animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMedium),
                        label = "freeSlotCheck",
                    )
                    ExpressiveSegmentedRow(
                        index = idx,
                        count = freeSlots.size,
                        onClick = { selectedIdx = idx },
                        containerColor = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                        border = if (selected) BorderStroke(1.5.dp, MaterialTheme.colorScheme.primary) else null,
                    ) {
                        Box(
                            Modifier
                                .size(26.dp)
                                .clip(CircleShape)
                                .background(
                                    if (selected) MaterialTheme.colorScheme.primary
                                    else MaterialTheme.colorScheme.surfaceContainerHighest,
                                ),
                            contentAlignment = Alignment.Center,
                        ) {
                            Icon(
                                Icons.Outlined.Check,
                                null,
                                Modifier.size(16.dp).graphicsLayer {
                                    scaleX = checkScale
                                    scaleY = checkScale
                                    alpha = checkScale.coerceIn(0f, 1f)
                                },
                                tint = MaterialTheme.colorScheme.onPrimary,
                            )
                        }
                        Text(
                            "${minuteLabel(span.start)}–${minuteLabel(span.end)}",
                            style = TempoEmphasizedType.titleEmphasized,
                            modifier = Modifier.weight(1f),
                        )
                        Surface(
                            shape = CircleShape,
                            color = teal.copy(alpha = 0.16f),
                            contentColor = teal,
                        ) {
                            Text(
                                durationLabel(span.minutes),
                                style = TempoEmphasizedType.tabularLabel,
                                modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                            )
                        }
                    }
                }
            }
            OutlinedTextField(
                value = note,
                onValueChange = { note = it.take(120) },
                placeholder = { Text(stringResource(R.string.chat_free_slot_note_hint)) },
                singleLine = true,
                shape = RoundedCornerShape(18.dp),
                modifier = Modifier.fillMaxWidth(),
            )
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun StickyPinStack(
    activePins: List<ActivePin>,
    account: SignedIn,
    memberNames: Map<String, String>,
    deviceLocation: MapPlace?,
    onRsvp: (MeetupPin, String) -> Unit,
    onClearPin: (MeetupPin) -> Unit,
    onDirections: (MeetupPin) -> Unit,
) {
    val teal = meetupTeal()
    var selectedIdx by remember(activePins.size) { mutableIntStateOf(0) }
    AnimatedVisibility(
        visible = activePins.isNotEmpty(),
        enter = fadeIn(TempoMotion.effects()) + expandVertically(TempoMotion.spatial()),
        exit = fadeOut(TempoMotion.exit()) + shrinkVertically(TempoMotion.spatial()),
    ) {
        if (activePins.isEmpty()) return@AnimatedVisibility
        val safeIdx = selectedIdx.coerceIn(0, activePins.lastIndex)
        val backLayers = (activePins.size - 1).coerceAtMost(2)

        Box(
            Modifier
                .fillMaxWidth()
                .padding(start = 16.dp, end = 16.dp, top = 4.dp, bottom = 8.dp + (backLayers * 8).dp),
        ) {
            for (layer in backLayers downTo 1) {
                Surface(
                    onClick = { selectedIdx = (safeIdx + layer) % activePins.size },
                    shape = RoundedCornerShape(24.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh.copy(alpha = 0.7f - layer * 0.15f),
                    border = BorderStroke(1.dp, teal.copy(alpha = 0.25f)),
                    modifier = Modifier
                        .matchParentSize()
                        .padding(horizontal = (layer * 8).dp)
                        .offset(y = (layer * 8).dp),
                ) {}
            }
            AnimatedContent(
                targetState = activePins[safeIdx],
                label = "stickyPinCard",
                transitionSpec = {
                    (fadeIn(TempoMotion.effects()) + scaleIn(initialScale = 0.96f, animationSpec = TempoMotion.fastSpatial())) togetherWith
                        (fadeOut(TempoMotion.exit()) + scaleOut(targetScale = 0.96f))
                },
            ) { ap ->
                val creatorName = if (ap.creatorId == account.accountId) stringResource(R.string.as_you)
                else memberNames[ap.creatorId] ?: stringResource(R.string.as_someone)
                val isSpot = ap.pin.kind == "spot"
                val myRsvp = when (account.accountId) {
                    in ap.goingIds -> "going"
                    in ap.maybeIds -> "maybe"
                    in ap.cantGoIds -> "cant_go"
                    else -> null
                }
                val distMeta = if (deviceLocation != null && ap.pin.latitude != null && ap.pin.longitude != null) {
                    formatDistance(deviceLocation, MapPlace("p", ap.pin.name, ap.pin.latitude, ap.pin.longitude))
                } else null
                val spanLabel = if (!isSpot && ap.pin.spanStartMin != null && ap.pin.spanEndMin != null) {
                    "${minuteLabel(ap.pin.spanStartMin)}–${minuteLabel(ap.pin.spanEndMin)}"
                } else null
                val goingNames = ap.goingIds.map { id ->
                    if (id == account.accountId) stringResource(R.string.as_you) else memberNames[id] ?: stringResource(R.string.as_member)
                }

                val expressivePin = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
                Surface(
                    shape = RoundedCornerShape(if (expressivePin) 28.dp else 22.dp),
                    color = MaterialTheme.colorScheme.surfaceContainer,
                    border = BorderStroke(1.dp, teal.copy(alpha = 0.55f)),
                    shadowElevation = 2.dp,
                ) {
                    Column(Modifier.fillMaxWidth().padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) {
                            ExpressiveShapeMedallion(
                                shape = if (expressivePin) CachedExpressiveShapes.Arch else CircleShape,
                                containerColor = teal.copy(alpha = 0.18f),
                                contentColor = teal,
                                size = 40.dp,
                            ) {
                                Icon(SpotIcon.fromKey(ap.pin.iconKey).vector, null, Modifier.size(20.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                                    Text(
                                        ap.pin.name,
                                        style = TempoEmphasizedType.titleEmphasized,
                                        maxLines = 2,
                                        overflow = TextOverflow.Ellipsis,
                                        modifier = Modifier.weight(1f, fill = false),
                                    )
                                    Surface(
                                        shape = CircleShape,
                                        color = teal.copy(alpha = 0.16f),
                                        contentColor = teal,
                                    ) {
                                        Text(
                                            if (isSpot) stringResource(R.string.as_spot) else stringResource(R.string.as_n_going, ap.goingIds.size),
                                            style = TempoEmphasizedType.tabularLabel,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 2.dp),
                                        )
                                    }
                                }
                                val remText = if (ap.pin.untilEpochMs <= 0L) stringResource(R.string.as_no_expiry)
                                else {
                                    val mins = ((ap.pin.untilEpochMs - cc.xdan.tempo.model.TempoClock.millis()) / 60_000L).toInt().coerceAtLeast(0)
                                    if (mins == 0) stringResource(R.string.as_ending) else stringResource(R.string.as_duration_left, durationLabel(mins))
                                }
                                Text(
                                    listOfNotNull(spanLabel, distMeta, remText, stringResource(R.string.as_by_creator, creatorName)).joinToString(" · "),
                                    style = MaterialTheme.typography.labelSmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    maxLines = 2,
                                    overflow = TextOverflow.Ellipsis,
                                )
                            }
                            if (!isSpot && goingNames.isNotEmpty()) {
                                PeopleFree(goingNames, showText = false)
                            }
                            ExpressiveSurface(
                                onClick = { onDirections(ap.pin) },
                                shape = if (expressivePin) RoundedCornerShape(12.dp) else CircleShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                border = BorderStroke(1.dp, teal.copy(alpha = 0.5f)),
                                modifier = Modifier.size(36.dp),
                            ) {
                                Box(contentAlignment = Alignment.Center) {
                                    Icon(Icons.Outlined.Directions, stringResource(R.string.as_directions), Modifier.size(16.dp), tint = teal)
                                }
                            }
                            if (ap.creatorId == account.accountId) {
                                ExpressiveSurface(
                                    onClick = { onClearPin(ap.pin) },
                                    shape = if (expressivePin) RoundedCornerShape(12.dp) else CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                    modifier = Modifier.size(36.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Outlined.Close, stringResource(R.string.as_remove_pin), Modifier.size(16.dp), tint = MaterialTheme.colorScheme.onSurfaceVariant)
                                    }
                                }
                            }
                        }

                        if (!isSpot) {
                            val goingLabel = stringResource(R.string.as_going)
                            val maybeLabel = stringResource(R.string.as_maybe)
                            val cantGoLabel = stringResource(R.string.as_cant_go)
                            ExpressiveConnectedGroup(
                                options = listOf("going", "maybe", "cant_go"),
                                selectedOption = myRsvp ?: "",
                                onSelect = { status -> onRsvp(ap.pin, status) },
                                label = { key ->
                                    when (key) {
                                        "going" -> goingLabel
                                        "maybe" -> maybeLabel
                                        else -> cantGoLabel
                                    }
                                },
                                minHeight = 38.dp,
                            )
                        }

                        if (activePins.size > 1) {
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.End) {
                                ExpressiveSurface(
                                    onClick = { selectedIdx = (safeIdx + 1) % activePins.size },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                ) {
                                    Text(
                                        stringResource(R.string.as_n_of_m_next, safeIdx + 1, activePins.size),
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.primary,
                                        modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    )
                                }
                            }
                        }
                    }
                }
            }
        }
    }
}
