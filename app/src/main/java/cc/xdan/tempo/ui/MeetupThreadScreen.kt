package cc.xdan.tempo.ui

import android.app.Person
import android.content.Context
import android.content.Intent
import android.net.Uri
import android.os.Build
import android.view.textclassifier.ConversationAction
import android.view.textclassifier.ConversationActions
import android.view.textclassifier.TextClassificationManager
import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.Animatable
import androidx.compose.animation.core.Spring
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.animation.core.animateFloatAsState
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
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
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
import androidx.compose.foundation.lazy.rememberLazyListState
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.automirrored.outlined.Chat
import androidx.compose.material.icons.automirrored.outlined.Send
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.Bolt
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Directions
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.PinDrop
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.ButtonDefaults
import androidx.compose.material3.CircularProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.DisposableEffect
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.graphics.TransformOrigin
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.R
import cc.xdan.tempo.account.ActivePin
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.ChatMessage
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.GroupStore
import cc.xdan.tempo.account.KeyExchange
import cc.xdan.tempo.account.MeetupPin
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.account.ThreadNotifications
import cc.xdan.tempo.model.TempoClock
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.groupFrees
import cc.xdan.tempo.schedule.overview
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.design.pressScale
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.SpotIcon
import cc.xdan.tempo.ui.map.formatDistance
import cc.xdan.tempo.ui.map.readLastCoarseLocation
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.delay
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.Instant
import java.time.LocalDateTime
import java.time.ZoneId
import java.time.format.DateTimeFormatter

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

                            val previewMsgs = messages.filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }.takeLast(3)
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
                                                Text(msg.payload.text.ifBlank { msg.payload.pin?.name.orEmpty() }, style = MaterialTheme.typography.bodyMedium)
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
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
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
    var composer by remember { mutableStateOf("") }
    var droppingPin by remember { mutableStateOf(false) }
    var sendError by remember { mutableStateOf<String?>(null) }
    var sending by remember { mutableStateOf(false) }
    var suggestedReplies by remember { mutableStateOf<List<String>>(emptyList()) }
    val deviceLocation = remember { readLastCoarseLocation(context) }
    // No thread key yet (e.g. handle-added friend who hasn't updated, or a
    // group key still in transit): composer and pin are disabled with an
    // explicit notice instead of a greyed button + send-time error. Key
    // wraps repair this automatically; the reconciler runs on open and the
    // poll below re-checks, so the thread lights up without remounting.
    val showcaseActive = cc.xdan.tempo.showcase.ShowcaseHooks.isActive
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
    val displayMessages = remember(messages) {
        messages.filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }
    }
    val initialMessageIds = remember(threadId) { displayMessages.map { it.id }.toSet() }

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

    val now = remember(TempoClock.revision) { TempoClock.localDateTime() }
    val minuteNow = now.hour * 60 + now.minute
    val finishingSoonNotice = remember(memberTimetables, minuteNow) {
        memberTimetables.firstNotNullOfOrNull { (name, tt) ->
            val cur = overview(tt, now).current as? ScheduleBlock.Lesson ?: return@firstNotNullOfOrNull null
            val left = cur.time.end - minuteNow
            if (left in 1..25) context.getString(R.string.as_lesson_ends_in, name, cur.subject.name, left) else null
        }
    }

    fun sendText(text: String) {
        val clean = text.trim()
        if (clean.isEmpty() || sending || keyMissing) return
        composer = ""
        suggestedReplies = emptyList()
        sendError = null
        sending = true
        scope.launch {
            try {
                runCatching { ChatClient.send(context, account, threadId, ChatPayload(type = "text", text = clean)) }
                    .onFailure { sendError = it.message ?: context.getString(R.string.as_couldnt_send_message) }
            } finally {
                sending = false
            }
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

    val teal = meetupTeal()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE

    val screenContent: @Composable () -> Unit = {
        Box(modifier.fillMaxSize()) {
        Scaffold(
            containerColor = MaterialTheme.colorScheme.surface,
            contentWindowInsets = WindowInsets(0, 0, 0, 0),
            topBar = {
                Surface(
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    shape = RoundedCornerShape(bottomStart = if (expressive) 28.dp else 0.dp, bottomEnd = if (expressive) 28.dp else 0.dp),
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
                        val avatarLabels = remember(memberNames, title, onOpenGroupInfo) {
                            val others = memberNames.values.filter { it.isNotBlank() && it != "You" }.distinct()
                            if (onOpenGroupInfo != null && others.isNotEmpty()) others.take(3) else listOf(title)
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
                            onClick = { droppingPin = true },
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
                        .background(MaterialTheme.colorScheme.background.copy(alpha = 0.88f))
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
                    AnimatedVisibility(
                        visible = suggestedReplies.isNotEmpty() && !keyMissing,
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
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                    ) {
                        Surface(
                            modifier = Modifier.weight(1f),
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainerHighest,
                            border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                            shadowElevation = 3.dp,
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(start = 6.dp, end = 16.dp, top = 6.dp, bottom = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                ExpressiveSurface(
                                    onClick = { droppingPin = true },
                                    enabled = !keyMissing,
                                    shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                                    color = teal.copy(alpha = 0.16f),
                                    contentColor = teal,
                                    modifier = Modifier.size(36.dp),
                                ) {
                                    Box(contentAlignment = Alignment.Center) {
                                        Icon(Icons.Outlined.AddLocationAlt, stringResource(R.string.as_attach_location_pin), Modifier.size(18.dp))
                                    }
                                }
                                Box(Modifier.weight(1f)) {
                                    if (composer.isEmpty()) {
                                        Text(
                                            stringResource(R.string.as_message_placeholder, title),
                                            style = MaterialTheme.typography.bodyMedium,
                                            color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            maxLines = 1,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                    }
                                    BasicTextField(
                                        value = composer,
                                        enabled = !keyMissing,
                                        onValueChange = { composer = it.take(500) },
                                        textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                                        cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                        maxLines = 3,
                                        modifier = Modifier.fillMaxWidth(),
                                    )
                                }
                            }
                        }
                        val sendInteraction = remember { MutableInteractionSource() }
                        val canSend = composer.isNotBlank() && !sending && !keyMissing
                        val sendScale by animateFloatAsState(
                            targetValue = if (canSend) 1f else 0.92f,
                            animationSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy),
                            label = "sendScale",
                        )
                        val sendCorner by animateDpAsState(
                            targetValue = if (canSend && expressive) 14.dp else 23.dp,
                            animationSpec = TempoMotion.fastSpatial(),
                            label = "sendCorner",
                        )
                        Surface(
                            onClick = { sendText(composer) },
                            enabled = canSend,
                            interactionSource = sendInteraction,
                            shape = RoundedCornerShape(sendCorner),
                            color = if (canSend) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerHighest,
                            contentColor = if (canSend) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier
                                .size(46.dp)
                                .graphicsLayer { scaleX = sendScale; scaleY = sendScale }
                                .pressScale(sendInteraction),
                        ) {
                            Box(contentAlignment = Alignment.Center) {
                                AnimatedContent(
                                    targetState = sending,
                                    transitionSpec = { (scaleIn() + fadeIn()) togetherWith (scaleOut() + fadeOut()) },
                                    label = "sendIcon",
                                ) { isSending ->
                                    if (isSending) {
                                        CircularProgressIndicator(Modifier.size(18.dp), strokeWidth = 2.dp)
                                    } else {
                                        Icon(Icons.AutoMirrored.Outlined.Send, stringResource(R.string.as_send), Modifier.size(20.dp))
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
                    verticalArrangement = Arrangement.spacedBy(12.dp),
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

                items(displayMessages, key = { it.id }) { msg ->
                    val isMe = msg.senderId == account.accountId
                    val senderName = if (isMe) stringResource(R.string.as_you) else memberNames[msg.senderId] ?: stringResource(R.string.as_friend)
                    AnimatedMessageBubble(
                        isNew = msg.id !in initialMessageIds,
                        isMe = isMe,
                        modifier = Modifier.animateItem(
                            fadeInSpec = spring(stiffness = Spring.StiffnessMediumLow),
                            placementSpec = spring(dampingRatio = Spring.DampingRatioMediumBouncy, stiffness = Spring.StiffnessMediumLow),
                            fadeOutSpec = spring(stiffness = Spring.StiffnessMediumLow),
                        ),
                    ) {
                        Row(
                            Modifier.fillMaxWidth(),
                            horizontalArrangement = if (isMe) Arrangement.End else Arrangement.Start,
                            verticalAlignment = Alignment.Bottom,
                        ) {
                            if (!isMe) {
                                Box(Modifier.padding(end = 8.dp, bottom = 18.dp)) {
                                    ScallopedInitial(senderName, size = 26.dp)
                                }
                            }
                            Column(
                                horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
                                verticalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                if (!isMe) {
                                    Text(
                                        senderName,
                                        style = TempoEmphasizedType.eyebrow,
                                        color = personColour(senderName),
                                        modifier = Modifier.padding(start = 6.dp),
                                    )
                                }
                                Surface(
                                    shape = if (isMe) RoundedCornerShape(24.dp, 24.dp, 6.dp, 24.dp)
                                    else RoundedCornerShape(24.dp, 24.dp, 24.dp, 6.dp),
                                    color = if (isMe) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                    contentColor = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                    modifier = Modifier.widthIn(max = 300.dp),
                                ) {
                                    Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                                        if (msg.payload.text.isNotBlank()) {
                                            Text(msg.payload.text, style = MaterialTheme.typography.bodyMedium)
                                        }
                                        msg.payload.pin?.let { pin ->
                                            Surface(
                                                shape = RoundedCornerShape(TempoShapes.nestedRadius(24.dp, 12.dp)),
                                                color = MaterialTheme.colorScheme.surfaceContainer,
                                                border = BorderStroke(1.dp, teal.copy(alpha = 0.55f)),
                                            ) {
                                                Column(Modifier.fillMaxWidth().padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                                                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                                                        ExpressiveShapeMedallion(
                                                            shape = if (expressive) MaterialShapes.Arch.toShape() else CircleShape,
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
                                                        onClick = { openDirections(context, pin.name, pin.latitude, pin.longitude) },
                                                        shape = CircleShape,
                                                        color = MaterialTheme.colorScheme.surfaceContainerHighest,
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
                                    }
                                }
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

                finishingSoonNotice?.let { notice ->
                    item(key = "notice") {
                        Box(Modifier.fillMaxWidth().padding(vertical = 4.dp), contentAlignment = Alignment.Center) {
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
                                shape = if (expressivePin) MaterialShapes.Arch.toShape() else CircleShape,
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
