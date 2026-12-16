package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedVisibility
import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.ExperimentalLayoutApi
import androidx.compose.foundation.layout.FlowRow
import androidx.compose.foundation.layout.IntrinsicSize
import androidx.compose.foundation.layout.PaddingValues
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxHeight
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.height
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.LazyRow
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.automirrored.outlined.ArrowForward
import androidx.compose.material.icons.outlined.AddLocationAlt
import androidx.compose.material.icons.outlined.Chat
import androidx.compose.material.icons.outlined.DirectionsWalk
import androidx.compose.material.icons.outlined.EditCalendar
import androidx.compose.material.icons.outlined.EventNote
import androidx.compose.material.icons.outlined.Explore
import androidx.compose.material.icons.outlined.ExpandMore
import androidx.compose.material.icons.outlined.HourglassTop
import androidx.compose.material.icons.outlined.LocalFireDepartment
import androidx.compose.material.icons.outlined.LocationOn
import androidx.compose.material.icons.outlined.MeetingRoom
import androidx.compose.material.icons.outlined.NearMe
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.Button
import androidx.compose.material3.CircularWavyProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.ActivePin
import cc.xdan.tempo.account.ChatClient
import cc.xdan.tempo.account.FriendStore
import cc.xdan.tempo.account.SocialCache
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.subjectForeground
import cc.xdan.tempo.model.ProgressMode
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.model.sessionWord
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleResolver
import cc.xdan.tempo.schedule.overview
import cc.xdan.tempo.schedule.sharedFrees
import cc.xdan.tempo.ui.map.SpotIcon
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime

/**
 * Now tab (matching Stitch `home_redesigned_now/code.html`):
 * Compact greeting header, 3:2 Bento Hero (wavy Now card + Campus Pulse), Favourites strip,
 * live meet-up pins, Today's rhythm with dashed shared-free pin CTAs, and live thread snapshot.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun HomeScreen(
    timetable: Timetable,
    now: LocalDateTime,
    profileName: String,
    people: List<Pair<String, Timetable>>,
    openSchedule: (LocalDate?) -> Unit,
    openWeek: () -> Unit,
    openProfile: () -> Unit,
    openFriends: () -> Unit,
    edit: (Session) -> Unit,
    editFree: (TimeSpan) -> Unit,
    editBreak: (ScheduledBreak) -> Unit,
    update: ((Timetable) -> Timetable) -> Unit = {},
    groups: List<GroupSnapshot> = emptyList(),
    openTimetableSwitcher: () -> Unit = {},
    openDropPin: (TimeSpan?) -> Unit = { openFriends() },
    openThread: (String) -> Unit = { openFriends() },
    openPeopleTab: () -> Unit = openFriends,
    achievementsEnabled: Boolean = true,
) {
    val context = LocalContext.current
    val today = now.toLocalDate()
    val minute = now.hour * 60 + now.minute
    val blocks = remember(timetable, today) { ScheduleResolver.resolve(timetable, today) }
    val shared = remember(timetable, people, today) { if (people.isEmpty()) emptyList() else sharedFrees(timetable, people, today) }

    val account = remember(profileName) { AccountStore.current(context) }
    val snapshot = account?.takeIf { it.vaultKey != null }?.let { SocialCache.forAccount(it.accountId) }
    val favouriteIds = remember(snapshot, people) { FriendStore.favourites(context) }
    val threadMap = ChatClient.threads.toMap()
    val allActivePins = remember(threadMap) {
        threadMap.values.flatMap { ChatClient.activePins(it) }.sortedByDescending { it.createdAt }
    }
    val memberNames = remember(snapshot, profileName) {
        buildMap {
            account?.accountId?.let { put(it, profileName.ifBlank { "You" }) }
            snapshot?.friends?.friends.orEmpty().forEach { f ->
                put(f.accountId, f.profile?.name?.ifBlank { null } ?: f.displayName?.ifBlank { null } ?: f.handle?.let { "@$it" } ?: "Friend")
            }
            snapshot?.groups.orEmpty().forEach { g ->
                g.members.forEach { m ->
                    m.displayLabel().takeIf { it != "Member" || m.accountId !in this }?.let { put(m.accountId, it) }
                }
            }
        }
    }

    val freeRightNowNames = remember(people, minute, now, profileName) {
        people.filter { (name, tt) ->
            (profileName.isBlank() || !name.equals(profileName, ignoreCase = true)) &&
                overview(tt, now).current is ScheduleBlock.Free
        }.map { it.first }.distinct()
    }
    val unlockedAchievements = remember(timetable, now, achievementsEnabled) {
        if (achievementsEnabled && timetable.progress != ProgressMode.OFF) Achievements.unlocked(context) else emptyMap()
    }
    val youOverview = remember(timetable, now) { overview(timetable, now) }
    val isDayDoneForYou = remember(blocks, minute, youOverview) {
        youOverview.current == null && blocks.any { it is ScheduleBlock.Lesson || it is ScheduleBlock.Break } && blocks.none { it.time.end > minute }
    }
    val anyoneActiveOrFree = remember(people, now, allActivePins) {
        allActivePins.isNotEmpty() || people.any { (_, tt) ->
            when (overview(tt, now).current) {
                is ScheduleBlock.Lesson, is ScheduleBlock.Break, is ScheduleBlock.Free -> true
                null -> false
            }
        }
    }

    val liveThreadSnapshot = remember(snapshot, threadMap) {
        snapshot?.groups.orEmpty().firstNotNullOfOrNull { g ->
            val msgs = threadMap[g.id].orEmpty().filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }
            val pin = ChatClient.activePins(threadMap[g.id].orEmpty()).firstOrNull()
            if (msgs.isEmpty() && pin == null) null else Triple(g, pin, msgs.takeLast(2))
        }
    }

    LazyColumn(
        Modifier.fillMaxSize(),
        contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 8.dp, bottom = 112.dp),
        verticalArrangement = Arrangement.spacedBy(16.dp),
    ) {
        item(key = "header") {
            val locale = androidx.compose.ui.platform.LocalConfiguration.current.locales[0]
            val compactDate = remember(today, locale) {
                java.time.format.DateTimeFormatter.ofPattern("EEE, d MMM", locale).format(today)
            }
            Column(Modifier.fillMaxWidth().padding(horizontal = 2.dp), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        greetingShort(now) + if (profileName.isNotBlank()) ", ${profileName.substringBefore(' ')}" else "",
                        style = MaterialTheme.typography.headlineSmall,
                        fontWeight = FontWeight.Bold,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (timetable.progress == ProgressMode.STREAKS) {
                        val summary = remember(timetable, today) { Progress.summary(timetable, today) }
                        Surface(
                            onClick = openProfile,
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        ) {
                            Row(
                                Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(Icons.Outlined.LocalFireDepartment, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                Text(summary.streak.toString(), style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold)
                            }
                        }
                    }
                    ExpressiveSurface(onClick = openProfile, shape = CircleShape, color = Color.Transparent) {
                        ProfileAvatar(profileName, 36.dp)
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        compactDate,
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                    )
                    Text("·", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.outline)
                    ExpressiveSurface(onClick = openTimetableSwitcher, shape = CircleShape, color = Color.Transparent) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(2.dp)) {
                            Text(
                                timetable.name,
                                style = MaterialTheme.typography.labelLarge,
                                color = MaterialTheme.colorScheme.primary,
                                maxLines = 1,
                                overflow = TextOverflow.Ellipsis,
                                modifier = Modifier.weight(1f, fill = false),
                            )
                            Icon(Icons.Outlined.ExpandMore, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
            }
        }

        if (timetable.sessions.isEmpty() && timetable.person == null) {
            item(key = "build") {
                var building by remember { mutableStateOf(false) }
                Surface(
                    onClick = { building = true },
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                ) {
                    Row(Modifier.fillMaxWidth().padding(20.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(16.dp)) {
                        SpinningShapeBadge(Icons.Outlined.EditCalendar)
                        Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                            Text("Build your timetable", style = MaterialTheme.typography.titleLarge)
                            Text("Add your ${timetable.sessionWord}s to see what's next, your week and who's free with you.", style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                if (building) EditorSheet("Build your timetable", { building = false }) { WeekBuilder(timetable, update) }
            }
        }

        item(key = "bentoHero") {
            if (isDayDoneForYou && !anyoneActiveOrFree) {
                DoneForTodayHeroCard(
                    timetable = timetable,
                    blocks = blocks,
                    today = today,
                    next = youOverview.next,
                    hasAccount = account?.vaultKey != null,
                    onClick = { openSchedule(today) },
                    onOpenMeetups = openFriends,
                )
            } else if (freeRightNowNames.isNotEmpty() || allActivePins.isNotEmpty()) {
                Row(
                    Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    BentoNowHeroCard(
                        timetable = timetable,
                        blocks = blocks,
                        today = today,
                        now = now,
                        isDayDone = isDayDoneForYou,
                        nextUpcoming = youOverview.next,
                        friendsFreeCount = freeRightNowNames.size,
                        modifier = Modifier.weight(3f).fillMaxHeight(),
                        onClick = { openSchedule(today) },
                    )
                    BentoPulseCard(
                        freeNames = freeRightNowNames,
                        livePinsCount = allActivePins.size,
                        hasAccount = account?.vaultKey != null,
                        modifier = Modifier.weight(2f).fillMaxHeight(),
                        onClick = if (account?.vaultKey != null) openFriends else openPeopleTab,
                    )
                }
            } else {
                BentoNowHeroCard(
                    timetable = timetable,
                    blocks = blocks,
                    today = today,
                    now = now,
                    isDayDone = isDayDoneForYou,
                    nextUpcoming = youOverview.next,
                    friendsFreeCount = freeRightNowNames.size,
                    modifier = Modifier.fillMaxWidth(),
                    onClick = { openSchedule(today) },
                )
            }
        }

        if (account?.vaultKey != null && (people.isNotEmpty() || groups.isNotEmpty() || snapshot != null)) {
            item(key = "favourites") {
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Row(
                        Modifier.fillMaxWidth(),
                        verticalAlignment = Alignment.CenterVertically,
                        horizontalArrangement = Arrangement.SpaceBetween,
                    ) {
                        Text("Favourites", style = MaterialTheme.typography.titleMedium)
                        ExpressiveSurface(onClick = openPeopleTab, shape = CircleShape, color = Color.Transparent) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.StarOutline, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                Text("Edit favourites", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                    val favPeople = people.filter { (name, _) ->
                        snapshot?.friends?.friends?.any {
                            it.profile?.name == name && "f:${it.accountId}" in favouriteIds
                        } == true
                    }
                    val favGroups = groups.filter { "g:${it.id}" in favouriteIds }

                    if (favPeople.isEmpty() && favGroups.isEmpty()) {
                        ExpressiveSurface(
                            onClick = openPeopleTab,
                            shape = RoundedCornerShape(24.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                            modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 24.dp),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                Icon(Icons.Outlined.StarOutline, null, tint = MaterialTheme.colorScheme.primary)
                                Column(Modifier.weight(1f)) {
                                    Text("No favourites yet", style = MaterialTheme.typography.titleSmall)
                                    Text(
                                        "Star friends in Meet-ups to pin them here.",
                                        style = MaterialTheme.typography.bodySmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    } else {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(favPeople, key = { it.first }) { (personName, tt) ->
                                val ov = remember(tt, now) { overview(tt, now) }
                                val cur = ov.current
                                val endedForPerson = remember(tt, now, cur) {
                                    cur == null && ScheduleResolver.resolve(tt, today).let { bs ->
                                        bs.any { it is ScheduleBlock.Lesson || it is ScheduleBlock.Break } && bs.none { it.time.end > minute }
                                    }
                                }
                                val status = when (cur) {
                                    is ScheduleBlock.Free -> "Free now"
                                    is ScheduleBlock.Lesson -> minuteLabel(cur.time.end)
                                    is ScheduleBlock.Break -> minuteLabel(cur.time.end)
                                    null -> if (endedForPerson) "Done today" else ov.next?.let { minuteLabel(it.lesson.time.start) } ?: "Off"
                                }
                                val isFree = cur is ScheduleBlock.Free
                                ExpressiveSurface(
                                    onClick = { openDropPin(null) },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                                    border = BorderStroke(
                                        1.dp,
                                        if (isFree) meetupTeal().copy(alpha = 0.65f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                                    ),
                                ) {
                                    Row(
                                        Modifier.padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        PersonAvatar(personName)
                                        Text(personName, style = MaterialTheme.typography.labelLarge)
                                        Text("·", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outlineVariant)
                                        Text(
                                            status,
                                            style = MaterialTheme.typography.labelMedium,
                                            color = if (isFree) meetupTeal() else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                            items(favGroups, key = { "g:${it.id}" }) { group ->
                                Surface(
                                    onClick = { openThread(group.id) },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                ) {
                                    Row(
                                        Modifier.padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        PersonAvatar(group.name)
                                        Text(group.name, style = MaterialTheme.typography.labelLarge)
                                    }
                                }
                            }
                        }
                    }
                }
            }
        }

        if (account?.vaultKey != null || allActivePins.isNotEmpty()) {
            item(key = "whosWhere") {
            Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text("Who's where right now", style = MaterialTheme.typography.titleMedium)
                    ExpressiveSurface(onClick = { openDropPin(null) }, shape = CircleShape, color = Color.Transparent) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                            Text("Drop pin", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                if (allActivePins.isEmpty()) {
                    ExpressiveSurface(
                        onClick = { openDropPin(null) },
                        shape = RoundedCornerShape(24.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 24.dp),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 16.dp, vertical = 14.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            Icon(Icons.Outlined.NearMe, null, tint = meetupTeal())
                            Column(Modifier.weight(1f)) {
                                Text("No pins live right now", style = MaterialTheme.typography.titleSmall)
                                Text(
                                    "Drop a quick spot for coffee or lunch when you're free.",
                                    style = MaterialTheme.typography.bodySmall,
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(allActivePins, key = { it.pin.id }) { ap ->
                            LiveSpotCard(
                                activePin = ap,
                                creatorName = memberNames[ap.creatorId] ?: "Friend",
                                onClick = { openThread(ap.threadId) },
                            )
                        }
                    }
                }
            }
        }
        }

        if (!isDayDoneForYou) {
            item(key = "rhythm") {
                TodayRhythmCard(
                    timetable = timetable,
                    blocks = blocks,
                    shared = shared,
                    minute = minute,
                    openSchedule = { openSchedule(today) },
                    onPinFree = if (account?.vaultKey != null) { span -> openDropPin(span) } else null,
                )
            }
        }

        liveThreadSnapshot?.let { (group, pin, recentMsgs) ->
            item(key = "threadSnapshot") {
                val teal = meetupTeal()
                ExpressiveSurface(
                    onClick = { openThread(group.id) },
                    shape = RoundedCornerShape(28.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                    border = BorderStroke(1.dp, teal.copy(alpha = 0.45f)),
                ) {
                    Column(Modifier.fillMaxWidth().padding(16.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
                        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.CenterVertically) {
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(2.dp)) {
                                Text(group.name, style = MaterialTheme.typography.titleMedium, fontWeight = FontWeight.SemiBold, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                if (pin != null) {
                                    Text(
                                        "${pin.pin.name} · ${if (pin.pin.kind == "spot") "Spot" else "${pin.goingIds.size} going"}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = teal,
                                        maxLines = 1,
                                        overflow = TextOverflow.Ellipsis,
                                    )
                                }
                            }
                            Icon(Icons.Outlined.Chat, null, Modifier.size(18.dp), tint = teal)
                        }
                        if (recentMsgs.isNotEmpty()) {
                            Column(Modifier.fillMaxWidth(), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                recentMsgs.forEach { msg ->
                                    val isMe = msg.senderId == account?.accountId
                                    val sender = if (isMe) "You" else memberNames[msg.senderId] ?: "Friend"
                                    Column(
                                        Modifier.fillMaxWidth(),
                                        horizontalAlignment = if (isMe) Alignment.End else Alignment.Start,
                                        verticalArrangement = Arrangement.spacedBy(2.dp),
                                    ) {
                                        if (!isMe) {
                                            Text(sender, style = MaterialTheme.typography.labelSmall, color = personColour(sender), modifier = Modifier.padding(start = 4.dp))
                                        }
                                        Surface(
                                            shape = if (isMe) RoundedCornerShape(16.dp, 16.dp, 4.dp, 16.dp)
                                            else RoundedCornerShape(16.dp, 16.dp, 16.dp, 4.dp),
                                            color = if (isMe) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                                            contentColor = if (isMe) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurface,
                                        ) {
                                            Column(
                                                Modifier.padding(horizontal = 12.dp, vertical = 8.dp),
                                                verticalArrangement = Arrangement.spacedBy(6.dp),
                                            ) {
                                                if (msg.payload.text.isNotBlank()) {
                                                    Text(
                                                        msg.payload.text,
                                                        style = MaterialTheme.typography.bodySmall,
                                                        maxLines = 2,
                                                        overflow = TextOverflow.Ellipsis,
                                                    )
                                                }
                                                msg.payload.pin?.let { attachedPin ->
                                                    Surface(
                                                        shape = RoundedCornerShape(12.dp),
                                                        color = MaterialTheme.colorScheme.surfaceContainer,
                                                        border = BorderStroke(1.dp, teal.copy(alpha = 0.4f)),
                                                    ) {
                                                        Row(
                                                            Modifier.padding(horizontal = 10.dp, vertical = 6.dp),
                                                            verticalAlignment = Alignment.CenterVertically,
                                                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                                                        ) {
                                                            Icon(SpotIcon.fromKey(attachedPin.iconKey).vector, null, Modifier.size(14.dp), tint = teal)
                                                            Text(
                                                                attachedPin.name,
                                                                style = MaterialTheme.typography.labelMedium,
                                                                maxLines = 1,
                                                                overflow = TextOverflow.Ellipsis,
                                                            )
                                                            Text(
                                                                if (attachedPin.kind == "spot") "· Spot" else "· Meet-up",
                                                                style = MaterialTheme.typography.labelSmall,
                                                                color = teal,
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
                        val threadMsgs = remember(threadMap, group.id) {
                            threadMap[group.id].orEmpty().filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }
                        }
                        ThreadCardActions(
                            threadId = group.id,
                            activePin = pin,
                            account = account?.takeIf { it.vaultKey != null },
                            messages = threadMsgs,
                            memberNames = memberNames,
                            onOpenThread = { openThread(group.id) },
                        )
                    }
                }
            }
        }

        if (account?.vaultKey == null && people.isNotEmpty()) {
            item(key = "sharedFrees") {
                SharedFreesHomeCard(timetable, people, shared, today, openWeek, openPeopleTab)
            }
        }
        if (timetable.progress == ProgressMode.STREAKS && today.dayOfWeek.value <= 3) {
            item(key = "recap") { WeekRecapCard(timetable, today) }
        }
        if (timetable.progress == ProgressMode.STREAKS) {
            item(key = "progress") { ProgressCard(timetable, today, openProfile) }
        }
        if (achievementsEnabled && timetable.progress != ProgressMode.OFF && unlockedAchievements.isNotEmpty()) {
            item(key = "achievements") { AchievementsHomeCard(unlockedAchievements, openProfile) }
        }
    }
}

private fun greetingShort(now: LocalDateTime) = when (now.hour) {
    in 5..11 -> "Morning"
    in 12..17 -> "Afternoon"
    else -> "Evening"
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
private fun BentoNowHeroCard(
    timetable: Timetable,
    blocks: List<ScheduleBlock>,
    today: LocalDate,
    now: LocalDateTime,
    isDayDone: Boolean = false,
    nextUpcoming: cc.xdan.tempo.schedule.UpcomingLesson? = null,
    friendsFreeCount: Int = 0,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val minute = now.hour * 60 + now.minute
    val seconds = now.toLocalTime().toSecondOfDay()
    val current = ScheduleResolver.current(blocks, minute)
    val next = ScheduleResolver.nextLesson(blocks, minute)
    val currentLessonOrBreak = current as? ScheduleBlock.Lesson ?: current as? ScheduleBlock.Break
    val colour = when (current) {
        is ScheduleBlock.Lesson -> Color(current.subject.colour)
        is ScheduleBlock.Break -> breakColour(current.scheduled.kind)
        else -> if (isDayDone) null else next?.let { Color(it.subject.colour) }
    }
    val container = when {
        isDayDone -> MaterialTheme.colorScheme.primaryContainer
        colour != null -> colour.compositeOver(MaterialTheme.colorScheme.surface)
        else -> MaterialTheme.colorScheme.secondaryContainer
    }
    val content = when {
        isDayDone -> MaterialTheme.colorScheme.onPrimaryContainer
        colour != null -> subjectForeground(container)
        else -> MaterialTheme.colorScheme.onSecondaryContainer
    }

    val title = when {
        current is ScheduleBlock.Lesson -> current.subject.name
        current is ScheduleBlock.Break -> current.scheduled.name
        isDayDone -> "Done for today"
        current is ScheduleBlock.Free -> "Free right now"
        else -> next?.subject?.name ?: "Nothing scheduled"
    }
    val timePill = when {
        currentLessonOrBreak != null -> "${minuteLabel(currentLessonOrBreak.time.start)}–${minuteLabel(currentLessonOrBreak.time.end)}"
        isDayDone -> nextUpcoming?.let { (lesson, starts) ->
            val dayWord = if (starts.toLocalDate() == today.plusDays(1)) "Tomorrow" else weekdayNames[starts.dayOfWeek.value - 1].take(3)
            "$dayWord · ${minuteLabel(lesson.time.start)}"
        }
        current is ScheduleBlock.Free -> next?.let { "Next: ${it.subject.name} · ${minuteLabel(it.time.start)}" }
            ?: "${minuteLabel(current.time.start)}–${minuteLabel(current.time.end)}"
        next != null -> "Next ${minuteLabel(next.time.start)}"
        else -> null
    }
    val roomPill = when {
        current is ScheduleBlock.Lesson && timetable.appearance.showLocations && current.location.isNotBlank() -> current.location
        current !is ScheduleBlock.Lesson && !isDayDone && next != null && timetable.appearance.showLocations && next.location.isNotBlank() -> next.location
        else -> null
    }
    val leftText = when {
        current != null -> {
            val mins = ((current.time.end * 60 - seconds) / 60).coerceAtLeast(1)
            "${durationLabel(mins)} left"
        }
        isDayDone -> null
        next != null -> "In ${durationLabel((next.time.start - minute).coerceAtLeast(1))}"
        else -> null
    }
    val progress = if (current != null && current.time.minutes > 0) {
        ((seconds - current.time.start * 60f) / (current.time.minutes * 60f)).coerceIn(0f, 1f)
    } else 0f

    Surface(
        onClick = onClick,
        modifier = modifier,
        shape = RoundedCornerShape(28.dp),
        color = container,
        contentColor = content,
    ) {
        val confettiColours = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary, MaterialTheme.colorScheme.secondary) +
            blocks.filterIsInstance<ScheduleBlock.Lesson>().map { Color(it.subject.colour) }.distinct()
        Box(Modifier.fillMaxSize()) {
            if (isDayDone && timetable.progress != ProgressMode.OFF) {
                DayCompleteConfetti(today, confettiColours, Modifier.matchParentSize())
            }
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                if (isDayDone) {
                    DoneBadge(content)
                } else {
                    Box(Modifier.size(64.dp), contentAlignment = Alignment.Center) {
                        if (current != null) {
                            CircularWavyProgressIndicator(
                                progress = { progress },
                                modifier = Modifier.fillMaxSize(),
                                color = content,
                                trackColor = content.copy(alpha = 0.22f),
                            )
                        }
                        val icon = (current as? ScheduleBlock.Lesson ?: next)?.subject?.icon?.vector() ?: Icons.Outlined.EventNote
                        Icon(icon, null, Modifier.size(26.dp), tint = content)
                    }
                }
                leftText?.let { lt ->
                    Surface(shape = CircleShape, color = content.copy(alpha = 0.14f), contentColor = content) {
                        Row(
                            Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(3.dp),
                        ) {
                            Icon(Icons.Outlined.HourglassTop, null, Modifier.size(12.dp))
                            Text(lt, style = MaterialTheme.typography.labelSmall, fontWeight = FontWeight.Bold, maxLines = 1)
                        }
                    }
                }
            }
            Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                Text(title, style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold, maxLines = 2, overflow = TextOverflow.Ellipsis)
                FlowRow(
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                    verticalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    timePill?.let { tp ->
                        Surface(shape = CircleShape, color = content.copy(alpha = 0.12f), contentColor = content) {
                            Row(
                                Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Icon(Icons.Outlined.Schedule, null, Modifier.size(12.dp))
                                Text(tp, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    roomPill?.let { rp ->
                        Surface(shape = CircleShape, color = content.copy(alpha = 0.12f), contentColor = content) {
                            Row(
                                Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Icon(Icons.Outlined.MeetingRoom, null, Modifier.size(12.dp))
                                Text(rp, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                            }
                        }
                    }
                    if (current is ScheduleBlock.Free && friendsFreeCount > 0) {
                        Surface(shape = CircleShape, color = content.copy(alpha = 0.12f), contentColor = content) {
                            Text(
                                "$friendsFreeCount free too",
                                style = MaterialTheme.typography.labelSmall,
                                modifier = Modifier.padding(horizontal = 8.dp, vertical = 3.dp),
                                maxLines = 1,
                            )
                        }
                    }
                }
            }
        }
        }
    }
}

@Composable
private fun DoneForTodayHeroCard(
    timetable: Timetable,
    blocks: List<ScheduleBlock>,
    today: LocalDate,
    next: cc.xdan.tempo.schedule.UpcomingLesson?,
    hasAccount: Boolean,
    onClick: () -> Unit,
    onOpenMeetups: () -> Unit,
) {
    val confettiColours = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary, MaterialTheme.colorScheme.secondary) +
        blocks.filterIsInstance<ScheduleBlock.Lesson>().map { Color(it.subject.colour) }.distinct()
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
        modifier = Modifier.fillMaxWidth(),
    ) {
        Box {
            if (timetable.progress != ProgressMode.OFF) {
                DayCompleteConfetti(today, confettiColours, Modifier.matchParentSize())
            }
            Row(
                Modifier.fillMaxWidth().padding(20.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text("Done for today", style = MaterialTheme.typography.headlineSmall, fontWeight = FontWeight.Bold)
                    val subtitle = next?.let { (lesson, starts) ->
                        val whenWord = if (starts.toLocalDate() == today.plusDays(1)) "tomorrow" else weekdayNames[starts.dayOfWeek.value - 1]
                        "Next: ${lesson.subject.name}, $whenWord at ${minuteLabel(lesson.time.start)}"
                    } ?: "Nothing else scheduled"
                    Text(subtitle, style = MaterialTheme.typography.bodyMedium)
                    if (hasAccount) {
                        Surface(
                            onClick = onOpenMeetups,
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.12f),
                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.padding(top = 4.dp),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(4.dp),
                            ) {
                                Text("Meet-ups & chat", style = MaterialTheme.typography.labelMedium)
                                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(14.dp))
                            }
                        }
                    }
                }
                DoneBadge(MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
    }
}

@Composable
private fun BentoPulseCard(
    freeNames: List<String>,
    livePinsCount: Int,
    hasAccount: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    Surface(
        onClick = onClick,
        modifier = modifier,
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
    ) {
        Column(
            Modifier.fillMaxSize().padding(16.dp),
            verticalArrangement = Arrangement.SpaceBetween,
        ) {
            if (freeNames.isNotEmpty()) {
                PeopleFree(freeNames, showText = false)
            } else {
                Icon(Icons.Outlined.Explore, null, Modifier.size(26.dp))
            }
            Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                Text(
                    when {
                        freeNames.isNotEmpty() -> "${freeNames.size} free"
                        hasAccount -> "Meet-ups"
                        else -> "Friends"
                    },
                    style = MaterialTheme.typography.titleLarge,
                    fontWeight = FontWeight.Bold,
                    maxLines = 1,
                )
                Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    Text(
                        when {
                            livePinsCount > 0 -> "$livePinsCount pin${if (livePinsCount == 1) "" else "s"} live"
                            !hasAccount && freeNames.isNotEmpty() -> "Shared frees"
                            hasAccount -> "Pins & chat"
                            else -> "Set up"
                        },
                        style = MaterialTheme.typography.labelMedium,
                    )
                    Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(14.dp))
                }
            }
        }
    }
}

@Composable
private fun LiveSpotCard(activePin: ActivePin, creatorName: String, onClick: () -> Unit) {
    val teal = meetupTeal()
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(24.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.dp, teal.copy(alpha = 0.6f)),
        modifier = Modifier.widthIn(min = 248.dp, max = 290.dp),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                PersonAvatar(creatorName)
                Column(Modifier.weight(1f)) {
                    Text(creatorName, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        Icon(Icons.Outlined.LocationOn, null, Modifier.size(14.dp), tint = teal)
                        Text(activePin.pin.name, style = MaterialTheme.typography.labelSmall, color = teal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Text(
                        remainingLabel(activePin.pin.untilEpochMs),
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
            if (activePin.pin.note.isNotBlank()) {
                Text(
                    "\"${activePin.pin.note}\"",
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                )
            }
        }
    }
}

@Composable
private fun TodayRhythmCard(
    timetable: Timetable,
    blocks: List<ScheduleBlock>,
    shared: List<cc.xdan.tempo.schedule.SharedFree>,
    minute: Int,
    openSchedule: () -> Unit,
    onPinFree: ((TimeSpan) -> Unit)?,
) {
    val upcoming = remember(blocks, minute) {
        blocks.filter { it.time.end > minute }.filter { it is ScheduleBlock.Lesson || it is ScheduleBlock.Free }.take(4)
    }
    HomeCard("Today's rhythm", "Full timetable", openSchedule) {
        if (upcoming.isEmpty()) {
            Surface(
                onClick = openSchedule,
                shape = RoundedCornerShape(14.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 14.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 12.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        "Nothing scheduled today",
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text("Plan day", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                }
            }
        } else {
            upcoming.forEach { block ->
                when (block) {
                    is ScheduleBlock.Lesson -> {
                        val fill = Color(block.subject.colour).compositeOver(MaterialTheme.colorScheme.surface)
                        Surface(onClick = openSchedule, shape = RoundedCornerShape(14.dp), color = fill, contentColor = subjectForeground(fill)) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (timetable.appearance.showIcons) block.subject.icon.vector()?.let { Icon(it, null, Modifier.size(18.dp)) }
                                Text(
                                    listOfNotNull(
                                        block.subject.name,
                                        block.location.takeIf { timetable.appearance.showLocations && it.isNotBlank() },
                                    ).joinToString(" · "),
                                    Modifier.weight(1f),
                                    style = MaterialTheme.typography.titleSmall,
                                    maxLines = 1,
                                    overflow = TextOverflow.Ellipsis,
                                )
                                Text("${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)}", style = MaterialTheme.typography.labelMedium)
                            }
                        }
                    }
                    is ScheduleBlock.Free -> {
                        val overlap = shared.filter { it.time.start < block.time.end && it.time.end > block.time.start }
                            .flatMap { it.people }.distinct()
                        val teal = meetupTeal()
                        Surface(
                            onClick = { onPinFree?.invoke(block.time) ?: openSchedule() },
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerHigh,
                            modifier = Modifier.fillMaxWidth().dashedBorder(
                                if (overlap.isNotEmpty()) MaterialTheme.colorScheme.primary.copy(alpha = 0.7f) else MaterialTheme.colorScheme.outlineVariant,
                                14.dp,
                            ),
                        ) {
                            Row(
                                Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 11.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(10.dp),
                            ) {
                                if (onPinFree != null) {
                                    Icon(Icons.Outlined.NearMe, null, Modifier.size(18.dp), tint = MaterialTheme.colorScheme.primary)
                                }
                                Column(Modifier.weight(1f)) {
                                    Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                        Text("${durationLabel(block.time.minutes)} free", style = MaterialTheme.typography.titleSmall)
                                        if (overlap.isNotEmpty()) {
                                            Text("· ${peopleList(overlap)} too", style = MaterialTheme.typography.labelMedium, color = teal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                        }
                                    }
                                    Text(
                                        if (onPinFree != null) "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)} · Tap to pin spot"
                                        else "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)}",
                                        style = MaterialTheme.typography.labelSmall,
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                                if (overlap.isNotEmpty()) PeopleFree(overlap, showText = false)
                            }
                        }
                    }
                    is ScheduleBlock.Break -> Unit
                }
            }
        }
    }
}

/** Last week in three numbers, shown Monday to Wednesday until hidden. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun WeekRecapCard(timetable: Timetable, today: LocalDate) {
    val context = LocalContext.current
    val monday = today.with(DayOfWeek.MONDAY).minusWeeks(1)
    val prefs = remember { context.getSharedPreferences("home", android.content.Context.MODE_PRIVATE) }
    var hidden by remember(monday) { mutableStateOf(prefs.getString("recapHidden", null) == monday.toString()) }
    val recap = remember(timetable, monday) { Progress.weekRecap(timetable, monday) }
    AnimatedVisibility(!hidden && recap.scheduled > 0) {
        Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text("Last week", style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    TextButton(onClick = { prefs.edit().putString("recapHidden", monday.toString()).apply(); hidden = true }) { Text("Hide") }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "${recap.attended}/${recap.scheduled}" to "checked in",
                        "+${recap.xp}" to "XP",
                        (recap.bestDay?.let { weekdayNames[it.dayOfWeek.value - 1].take(3) } ?: "–") to "best day",
                    ).forEach { (value, label) ->
                        Surface(Modifier.weight(1f), shape = RoundedCornerShape(18.dp), color = MaterialTheme.colorScheme.surfaceContainerLowest.copy(alpha = .5f)) {
                            Column(Modifier.padding(12.dp)) {
                                Text(value, style = MaterialTheme.typography.titleLarge, fontWeight = FontWeight.Bold, maxLines = 1)
                                Text(label, style = MaterialTheme.typography.labelMedium, maxLines = 1)
                            }
                        }
                    }
                }
                LinearWavyProgressIndicator(
                    progress = { recap.attended.toFloat() / recap.scheduled },
                    modifier = Modifier.fillMaxWidth(),
                    waveSpeed = 0.dp,
                    color = MaterialTheme.colorScheme.onSecondaryContainer,
                    trackColor = MaterialTheme.colorScheme.onSecondaryContainer.copy(alpha = .2f),
                )
            }
        }
    }
}

@Composable
private fun HomeCard(title: String, action: String?, onAction: (() -> Unit)?, content: @Composable androidx.compose.foundation.layout.ColumnScope.() -> Unit) {
    Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                if (action != null && onAction != null) TextButton(onClick = onAction) {
                    Text(action); Spacer(Modifier.width(4.dp)); Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp))
                }
            }
            content()
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun ProgressCard(timetable: Timetable, today: LocalDate, openProfile: () -> Unit) {
    val summary = remember(timetable, today) { Progress.summary(timetable, today) }
    HomeCard("Your progress", "You", openProfile) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            listOf(
                Icons.Outlined.LocalFireDepartment to "${summary.streak}-day streak",
                Icons.Outlined.NearMe to "Level ${summary.level}",
                Icons.Outlined.Schedule to "+${summary.xpToday} today",
            ).forEach { (icon, label) ->
                Surface(
                    Modifier.weight(1f),
                    shape = RoundedCornerShape(18.dp),
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
                        Icon(icon, null, Modifier.size(20.dp))
                        Text(label, style = MaterialTheme.typography.labelLarge, fontWeight = FontWeight.Bold, maxLines = 2, minLines = 2)
                    }
                }
            }
        }
        val fraction by animateFloatAsState(summary.levelXp.toFloat() / summary.levelGoal, TempoMotion.spatial(), label = "level")
        LinearWavyProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth(), waveSpeed = 0.dp)
        Text("${summary.levelGoal - summary.levelXp} XP to level ${summary.level + 1}", style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun AchievementsHomeCard(unlocked: Map<Achievement, Long>, openProfile: () -> Unit) {
    val latest = unlocked.maxByOrNull { it.value }?.key
    val next = Achievement.entries.firstOrNull { it !in unlocked }
    HomeCard("Achievements · ${unlocked.size} of ${Achievement.entries.size}", "All", openProfile) {
        Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            listOfNotNull(latest?.let { it to true }, next?.let { it to false }).forEach { (achievement, done) ->
                Surface(
                    onClick = openProfile,
                    modifier = Modifier.weight(1f),
                    shape = RoundedCornerShape(20.dp),
                    color = MaterialTheme.colorScheme.surfaceContainerHigh,
                ) {
                    Column(Modifier.padding(12.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                        AchievementBadge(achievement, done, size = 44.dp)
                        Text(if (done) "Latest" else "Up next", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(achievement.title, style = MaterialTheme.typography.titleSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                        if (!done) Text(achievement.detail, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
                    }
                }
            }
        }
    }
}

@Composable
private fun SharedFreesHomeCard(
    timetable: Timetable,
    people: List<Pair<String, Timetable>>,
    todayShared: List<cc.xdan.tempo.schedule.SharedFree>,
    today: LocalDate,
    openWeek: () -> Unit,
    openPeople: () -> Unit,
) {
    val nextMatch = remember(timetable, people, today, todayShared) {
        if (todayShared.isNotEmpty()) today to todayShared.first()
        else (1L..6L).firstNotNullOfOrNull { offset ->
            val date = today.plusDays(offset)
            sharedFrees(timetable, people, date).firstOrNull()?.let { date to it }
        }
    }
    HomeCard("Shared frees", if (nextMatch != null) "Week" else "Friends", if (nextMatch != null) openWeek else openPeople) {
        if (nextMatch == null) {
            Text(
                "No overlapping free slots this week with your ${people.size} saved friend${if (people.size == 1) "" else "s"}.",
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            val (date, free) = nextMatch
            val dayWord = if (date == today) "Today" else if (date == today.plusDays(1)) "Tomorrow" else weekdayNames[date.dayOfWeek.value - 1]
            Row(
                Modifier.fillMaxWidth(),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(12.dp),
            ) {
                PeopleFree(free.people, showText = false)
                Column(Modifier.weight(1f)) {
                    Text(
                        "$dayWord · ${minuteLabel(free.time.start)}–${minuteLabel(free.time.end)}",
                        style = MaterialTheme.typography.titleSmall,
                    )
                    Text(
                        "Free with ${peopleList(free.people)}",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}
