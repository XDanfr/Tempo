package cc.xdan.tempo.ui

import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.WindowInsets
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.imePadding
import androidx.compose.foundation.layout.navigationBarsPadding
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.statusBarsPadding
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.BasicTextField
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowBack
import androidx.compose.material.icons.filled.Star
import androidx.compose.material.icons.outlined.CheckCircle
import androidx.compose.material.icons.outlined.Edit
import androidx.compose.material.icons.outlined.Group
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.Map
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LoadingIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedTextField
import androidx.compose.material3.Scaffold
import androidx.compose.material3.Surface
import androidx.compose.material3.Switch
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberCoroutineScope
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.SolidColor
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.window.Dialog
import androidx.compose.ui.window.DialogProperties
import cc.xdan.tempo.R
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.ChatPayload
import cc.xdan.tempo.account.FriendStore
import cc.xdan.tempo.account.MeetupPin
import cc.xdan.tempo.account.SignedIn
import cc.xdan.tempo.account.SocialSnapshot
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.ui.map.LONDON_CENTRE
import cc.xdan.tempo.ui.map.MapPickerScreen
import cc.xdan.tempo.ui.map.MapPlace
import cc.xdan.tempo.ui.map.SavedFavouritesSheet
import cc.xdan.tempo.ui.map.SavedSpotsStore
import cc.xdan.tempo.ui.map.SpotIcon
import cc.xdan.tempo.ui.map.readLastCoarseLocation
import cc.xdan.tempo.ui.map.spotIconTint
import kotlinx.coroutines.launch
import java.time.LocalDateTime
import java.time.ZoneId
import java.util.UUID

private data class RecipientTarget(
    val threadId: String,
    val label: String,
    val isGroup: Boolean,
    val key: String,
)

/**
 * Full-screen sheet matching Stitch `quick_meet_up_pin/code.html` for broadcasting a
 * meet-up location pin + time window + note into selected Groups or 1:1 DM threads.
 */
@OptIn(ExperimentalLayoutApi::class, ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun DropPinDialog(
    account: SignedIn,
    timetable: Timetable,
    snapshot: SocialSnapshot?,
    onDismiss: () -> Unit,
    onPinSent: (threadId: String) -> Unit,
    initialSpot: MapPlace? = null,
    initialSpan: TimeSpan? = null,
    initialThreadIds: Set<String> = emptySet(),
    initialKind: String = "meetup",
    asDialog: Boolean = true,
) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var savedSpots by remember { mutableStateOf(SavedSpotsStore.all(context)) }
    var chosenPlace by remember { mutableStateOf(initialSpot ?: savedSpots.firstOrNull()) }
    var locationText by remember { mutableStateOf(initialSpot?.name ?: chosenPlace?.name ?: "") }
    var pinKind by remember(initialKind) { mutableStateOf(initialKind) }
    var note by remember { mutableStateOf("") }
    var openingMap by remember { mutableStateOf(false) }
    var editingFavourites by remember { mutableStateOf(false) }
    var sending by remember { mutableStateOf(false) }
    var error by remember { mutableStateOf<String?>(null) }
    val deviceLocation = remember { readLastCoarseLocation(context) }

    val now = remember(cc.xdan.tempo.model.TempoClock.revision) { cc.xdan.tempo.model.TempoClock.localDateTime() }
    val today = now.toLocalDate()
    val minuteNow = now.hour * 60 + now.minute
    val todayBlocks = remember(timetable, today) { ScheduleResolver.resolve(timetable, today) }
    val activeOrNextFree = remember(initialSpan, todayBlocks, minuteNow) {
        initialSpan ?: todayBlocks.filterIsInstance<ScheduleBlock.Free>()
            .firstOrNull { it.time.end > minuteNow }?.time
    }
    val nextLesson = remember(todayBlocks, activeOrNextFree, minuteNow) {
        val after = activeOrNextFree?.end ?: minuteNow
        todayBlocks.filterIsInstance<ScheduleBlock.Lesson>()
            .firstOrNull { it.time.start >= after }?.subject?.name
    }

    var expiryMinutes by remember(activeOrNextFree, pinKind) {
        mutableStateOf<Int?>(
            if (pinKind == "meetup" && activeOrNextFree != null && activeOrNextFree.end > minuteNow) -1
            else 60,
        )
    }

    val targets = remember(snapshot, account.accountId) {
        val list = mutableListOf<RecipientTarget>()
        snapshot?.groups.orEmpty().forEach { g ->
            val key = cc.xdan.tempo.account.GroupStore.keyFor(context, g.id) ?: return@forEach
            val label = if (g.members.size > 1) "${g.name} (${g.members.size})" else g.name
            list += RecipientTarget(g.id, label, isGroup = true, key = key)
        }
        val friendKeys = FriendStore.keys(context)
        snapshot?.friends?.friends.orEmpty().forEach { person ->
            val key = ChatClient.dmKey(account, friendKeys[person.accountId]) ?: return@forEach
            val name = person.profile?.name?.ifBlank { null } ?: context.getString(R.string.as_friend)
            list += RecipientTarget(
                threadId = ChatClient.dmThreadId(account.accountId, person.accountId),
                label = name,
                isGroup = false,
                key = key,
            )
        }
        list
    }

    var selectedThreadIds by remember(targets, initialThreadIds) {
        val valid = initialThreadIds.filter { id -> targets.any { it.threadId == id } }.toSet()
        mutableStateOf(
            if (valid.isNotEmpty()) valid
            else targets.firstOrNull()?.let { setOf(it.threadId) } ?: emptySet(),
        )
    }

    val isCurrentFav = chosenPlace != null && savedSpots.any { it.id == chosenPlace?.id }

    val dropPinContent: @Composable () -> Unit = {
        Box(Modifier.fillMaxSize()) {
            Scaffold(
                containerColor = MaterialTheme.colorScheme.surface,
                contentWindowInsets = WindowInsets(0, 0, 0, 0),
                topBar = {
                    Row(
                        Modifier.fillMaxWidth().statusBarsPadding().padding(horizontal = 16.dp, vertical = 12.dp),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.spacedBy(12.dp),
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
                        Text(
                            if (pinKind == "spot") stringResource(R.string.as_broadcast_spot_title) else stringResource(R.string.as_drop_meetup_pin),
                            style = MaterialTheme.typography.headlineSmall,
                        )
                    }
                },
            bottomBar = {
                Column(
                    Modifier
                        .fillMaxWidth()
                        .navigationBarsPadding()
                        .imePadding()
                        .padding(horizontal = 16.dp, vertical = 12.dp),
                ) {
                    error?.let {
                        Text(
                            it,
                            style = MaterialTheme.typography.bodySmall,
                            color = MaterialTheme.colorScheme.error,
                            modifier = Modifier.padding(bottom = 8.dp),
                        )
                    }
                    if (sending) {
                        Box(Modifier.fillMaxWidth().padding(vertical = 8.dp), contentAlignment = Alignment.Center) {
                            LoadingIndicator(Modifier.size(32.dp))
                        }
                    } else {
                        Button(
                            onClick = {
                                val spotName = locationText.trim()
                                if (spotName.isEmpty() || selectedThreadIds.isEmpty()) return@Button
                                sending = true
                                error = null
                                scope.launch {
                                    try {
                                        val untilMs = when (val choice = expiryMinutes) {
                                            null -> 0L
                                            -1 -> if (activeOrNextFree != null && activeOrNextFree.end > minuteNow) {
                                                today.atTime(activeOrNextFree.end / 60, activeOrNextFree.end % 60)
                                                    .atZone(ZoneId.systemDefault()).toInstant().toEpochMilli()
                                            } else {
                                                cc.xdan.tempo.model.TempoClock.millis() + 60 * 60_000L
                                            }
                                            else -> cc.xdan.tempo.model.TempoClock.millis() + choice * 60_000L
                                        }
                                        val spanStart = if (pinKind == "meetup") activeOrNextFree?.start ?: minuteNow else null
                                        val spanEnd = when {
                                            pinKind != "meetup" -> null
                                            expiryMinutes == null -> null
                                            expiryMinutes == -1 -> activeOrNextFree?.end
                                            else -> minuteNow + (expiryMinutes ?: 60)
                                        }
                                        val pin = MeetupPin(
                                            id = UUID.randomUUID().toString(),
                                            name = spotName,
                                            detail = chosenPlace?.detail,
                                            latitude = chosenPlace?.latitude,
                                            longitude = chosenPlace?.longitude,
                                            iconKey = chosenPlace?.iconKey ?: "place",
                                            untilEpochMs = untilMs,
                                            note = note.trim(),
                                            spanStartMin = spanStart,
                                            spanEndMin = spanEnd,
                                            kind = pinKind,
                                        )
                                        val defaultText = if (pinKind == "spot") context.getString(R.string.as_default_spot_msg, spotName) else context.getString(R.string.as_default_meetup_msg, spotName)
                                        val chosenTargets = targets.filter { it.threadId in selectedThreadIds }
                                        chosenTargets.forEach { target ->
                                            ChatClient.send(
                                                context = context,
                                                account = account,
                                                threadId = target.threadId,
                                                payload = ChatPayload(
                                                    type = "pin",
                                                    text = note.trim().ifBlank { defaultText },
                                                    pin = pin,
                                                ),
                                                key = target.key,
                                            )
                                        }
                                        chosenTargets.firstOrNull()?.let { onPinSent(it.threadId) } ?: onDismiss()
                                    } catch (e: Exception) {
                                        if (e.message == "Signed out") AccountStore.clear(context)
                                        error = e.message ?: context.getString(R.string.as_couldnt_send_pin)
                                    } finally {
                                        sending = false
                                    }
                                }
                            },
                            enabled = locationText.isNotBlank() && selectedThreadIds.isNotEmpty(),
                            modifier = Modifier.fillMaxWidth(),
                            shape = CircleShape,
                            contentPadding = PaddingValues(vertical = 14.dp),
                        ) {
                            Icon(Icons.Outlined.NearMe, null, Modifier.size(18.dp))
                            Spacer(Modifier.width(8.dp))
                            Text(if (pinKind == "spot") stringResource(R.string.as_broadcast_spot) else stringResource(R.string.as_send_meetup_request))
                        }
                    }
                }
            },
        ) { innerPadding ->
            LazyColumn(
                Modifier.padding(innerPadding).fillMaxSize(),
                contentPadding = PaddingValues(horizontal = 16.dp, vertical = 6.dp),
                verticalArrangement = Arrangement.spacedBy(14.dp),
            ) {
                item(key = "kind") {
                    val spotLabel = stringResource(R.string.as_broadcast_spot)
                    val meetupLabel = stringResource(R.string.as_meetup_request)
                    ExpressiveConnectedGroup(
                        options = listOf("spot", "meetup"),
                        selectedOption = pinKind,
                        onSelect = { pinKind = it },
                        label = { if (it == "spot") spotLabel else meetupLabel },
                        minHeight = 46.dp,
                    )
                }

                item(key = "where") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(stringResource(R.string.as_where_are_you), style = MaterialTheme.typography.titleMedium)
                                Surface(
                                    onClick = { openingMap = true },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                ) {
                                    Row(
                                        Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(6.dp),
                                    ) {
                                        Icon(Icons.Outlined.Map, null, Modifier.size(16.dp), tint = meetupTeal())
                                        Text(stringResource(R.string.as_search_map), style = MaterialTheme.typography.labelLarge, color = meetupTeal())
                                    }
                                }
                            }

                            Surface(
                                shape = CircleShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    Icon(Icons.Outlined.LocationOn, null, Modifier.size(20.dp), tint = meetupTeal())
                                    Box(Modifier.weight(1f)) {
                                        if (locationText.isEmpty()) {
                                            Text(
                                                stringResource(R.string.as_spot_input_placeholder),
                                                style = MaterialTheme.typography.bodyMedium,
                                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                            )
                                        }
                                        BasicTextField(
                                            value = locationText,
                                            onValueChange = {
                                                locationText = it
                                                if (chosenPlace?.name != it) chosenPlace = null
                                            },
                                            singleLine = true,
                                            textStyle = MaterialTheme.typography.bodyMedium.copy(color = MaterialTheme.colorScheme.onSurface),
                                            cursorBrush = SolidColor(MaterialTheme.colorScheme.primary),
                                            modifier = Modifier.fillMaxWidth(),
                                        )
                                    }
                                    if (chosenPlace != null) {
                                        Surface(
                                            onClick = {
                                                savedSpots = SavedSpotsStore.toggle(context, chosenPlace!!)
                                            },
                                            shape = CircleShape,
                                            color = MaterialTheme.colorScheme.surfaceContainer,
                                            modifier = Modifier.size(32.dp),
                                        ) {
                                            Box(contentAlignment = Alignment.Center) {
                                                Icon(
                                                    if (isCurrentFav) Icons.Filled.Star else Icons.Outlined.StarOutline,
                                                    stringResource(R.string.as_favourite_spot),
                                                    Modifier.size(18.dp),
                                                    tint = if (isCurrentFav) breakAmber() else MaterialTheme.colorScheme.onSurfaceVariant,
                                                )
                                            }
                                        }
                                    }
                                }
                            }

                            Row(
                                Modifier.fillMaxWidth(),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.SpaceBetween,
                            ) {
                                Text(stringResource(R.string.as_favourite_spots), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.onSurfaceVariant)
                                Surface(onClick = { editingFavourites = true }, shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainer) {
                                    Row(Modifier.padding(horizontal = 10.dp, vertical = 4.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                        Icon(Icons.Outlined.Edit, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.primary)
                                        Text(stringResource(R.string.action_edit), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.primary)
                                    }
                                }
                            }

                            if (savedSpots.isEmpty()) {
                                Text(
                                    stringResource(R.string.as_saved_spots_empty_hint),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                                    items(savedSpots, key = { it.id }) { spot ->
                                        val selected = chosenPlace?.id == spot.id
                                        val icon = SpotIcon.fromKey(spot.iconKey)
                                        val tint = spotIconTint(icon)
                                        ExpressiveSurface(
                                            onClick = {
                                                chosenPlace = spot
                                                locationText = spot.name
                                            },
                                            shape = RoundedCornerShape(20.dp),
                                            color = if (selected) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                            contentColor = if (selected) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                        ) {
                                            Row(
                                                Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                ExpressiveShapeMedallion(
                                                    shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) MaterialShapes.Arch.toShape() else CircleShape,
                                                    containerColor = tint.copy(alpha = 0.22f),
                                                    contentColor = tint,
                                                    size = 30.dp,
                                                ) {
                                                    Icon(icon.vector, null, Modifier.size(16.dp))
                                                }
                                                Text(spot.name, style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "when") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(stringResource(R.string.as_expiry_timer), style = MaterialTheme.typography.titleMedium)
                            val freeOptionLabel = if (activeOrNextFree != null && activeOrNextFree.end > minuteNow) {
                                if (nextLesson != null) stringResource(R.string.as_until_next_lesson, nextLesson, minuteLabel(activeOrNextFree.end))
                                else stringResource(R.string.as_end_of_free, minuteLabel(activeOrNextFree.end))
                            } else null
                            val timerChoices: List<Pair<Int?, String>> = buildList {
                                if (freeOptionLabel != null) add(-1 to freeOptionLabel)
                                add(30 to stringResource(R.string.as_timer_30m))
                                add(60 to stringResource(R.string.as_timer_1h))
                                add(120 to stringResource(R.string.as_timer_2h))
                                add(null to stringResource(R.string.as_none))
                            }
                            FlowRow(
                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                verticalArrangement = Arrangement.spacedBy(8.dp),
                            ) {
                                val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
                                timerChoices.forEach { (mins, label) ->
                                    val picked = expiryMinutes == mins
                                    val corner by animateDpAsState(if (picked && expressive) 12.dp else 20.dp, TempoMotion.fastSpatial(), label = "timerCorner")
                                    val bg by animateColorAsState(
                                        if (picked) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                        TempoMotion.effects(),
                                        label = "timerBg",
                                    )
                                    val fg by animateColorAsState(
                                        if (picked) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                                        TempoMotion.effects(),
                                        label = "timerFg",
                                    )
                                    ExpressiveSurface(
                                        onClick = { expiryMinutes = mins },
                                        shape = RoundedCornerShape(corner),
                                        color = bg,
                                        contentColor = fg,
                                    ) {
                                        Text(label, style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp))
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "who") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                            Text(stringResource(R.string.as_who_can_see_it), style = MaterialTheme.typography.titleMedium)
                            if (targets.isEmpty()) {
                                Text(
                                    stringResource(R.string.as_no_targets_hint),
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            } else {
                                FlowRow(
                                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    verticalArrangement = Arrangement.spacedBy(8.dp),
                                ) {
                                    targets.forEach { target ->
                                        val picked = target.threadId in selectedThreadIds
                                        val pillBg by animateColorAsState(
                                            if (picked) MaterialTheme.colorScheme.secondaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                            TempoMotion.effects(),
                                            label = "targetBg",
                                        )
                                        val pillFg by animateColorAsState(
                                            if (picked) MaterialTheme.colorScheme.onSecondaryContainer else MaterialTheme.colorScheme.onSurface,
                                            TempoMotion.effects(),
                                            label = "targetFg",
                                        )
                                        ExpressiveSurface(
                                            onClick = {
                                                selectedThreadIds = if (picked && selectedThreadIds.size > 1) {
                                                    selectedThreadIds - target.threadId
                                                } else if (picked) selectedThreadIds
                                                else selectedThreadIds + target.threadId
                                            },
                                            shape = CircleShape,
                                            color = pillBg,
                                            contentColor = pillFg,
                                            border = BorderStroke(
                                                1.dp,
                                                if (picked) MaterialTheme.colorScheme.primary.copy(alpha = 0.5f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                                            ),
                                        ) {
                                            Row(
                                                Modifier.padding(start = 6.dp, end = 12.dp, top = 6.dp, bottom = 6.dp),
                                                verticalAlignment = Alignment.CenterVertically,
                                                horizontalArrangement = Arrangement.spacedBy(8.dp),
                                            ) {
                                                if (target.isGroup) {
                                                    ExpressiveShapeMedallion(
                                                        shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) MaterialShapes.Cookie6Sided.toShape() else CircleShape,
                                                        containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.18f),
                                                        contentColor = MaterialTheme.colorScheme.primary,
                                                        size = 26.dp,
                                                    ) {
                                                        Icon(Icons.Outlined.Group, null, Modifier.size(14.dp))
                                                    }
                                                } else {
                                                    ScallopedInitial(target.label, size = 24.dp)
                                                }
                                                Text(target.label, style = MaterialTheme.typography.labelLarge, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                }

                item(key = "note") {
                    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainerLow) {
                        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                            Text(stringResource(R.string.as_quick_note), style = MaterialTheme.typography.titleMedium)
                            OutlinedTextField(
                                value = note,
                                onValueChange = { note = it.take(180) },
                                placeholder = { Text(stringResource(R.string.as_quick_note_placeholder)) },
                                minLines = 2,
                                maxLines = 3,
                                shape = RoundedCornerShape(18.dp),
                                modifier = Modifier.fillMaxWidth(),
                            )
                        }
                    }
                }
            }
        }
            PredictiveOverlayHost(
                targetState = if (openingMap) Unit else null,
                onDismiss = { openingMap = false },
            ) {
                MapPickerScreen(
                    favourites = savedSpots,
                    onPlacePicked = { picked ->
                        chosenPlace = picked
                        locationText = picked.name
                        openingMap = false
                    },
                    onDismiss = { openingMap = false },
                    onFavouritesChanged = { savedSpots = it },
                )
            }
        }
    }

    if (asDialog) {
        Dialog(
            onDismissRequest = onDismiss,
            properties = DialogProperties(usePlatformDefaultWidth = false),
        ) {
            dropPinContent()
        }
    } else {
        dropPinContent()
    }

    if (editingFavourites) {
        SavedFavouritesSheet(
            spots = savedSpots,
            reference = deviceLocation ?: savedSpots.firstOrNull() ?: LONDON_CENTRE,
            onSpotsChanged = { savedSpots = it },
            onAddFromMap = { openingMap = true },
            onDismiss = { editingFavourites = false },
        )
    }
}
