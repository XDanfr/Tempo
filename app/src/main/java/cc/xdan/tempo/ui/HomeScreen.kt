package cc.xdan.tempo.ui

import androidx.compose.ui.res.stringResource
import cc.xdan.tempo.R
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.i18n.weekdayShortRes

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
import androidx.compose.material.icons.outlined.Share
import androidx.compose.runtime.rememberCoroutineScope
import kotlinx.coroutines.launch
import androidx.compose.material.icons.outlined.StarOutline
import androidx.compose.material3.CircularWavyProgressIndicator
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.LinearWavyProgressIndicator
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.TextButton
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.derivedStateOf
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.mutableStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.foundation.layout.offset
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.semantics.heading
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoShapes
import cc.xdan.tempo.model.ExpressiveFeel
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
import cc.xdan.tempo.model.TimetableCollection
import cc.xdan.tempo.model.minuteLabel
import cc.xdan.tempo.model.sessionWord
import cc.xdan.tempo.schedule.Progress
import cc.xdan.tempo.schedule.ScheduleBlock
import cc.xdan.tempo.schedule.ScheduleOverview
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
    collection: TimetableCollection? = null,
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

    val showcaseSession = cc.xdan.tempo.showcase.ShowcaseHooks.session
    val account = showcaseSession?.account ?: remember(profileName) { AccountStore.current(context) }
    val snapshot = showcaseSession?.socialSnapshot ?: account?.takeIf { it.vaultKey != null }?.let { SocialCache.forAccount(it.accountId) }
    val favouriteIds = remember(snapshot, people) { FriendStore.favourites(context) }
    val allActivePins by remember {
        derivedStateOf {
            ChatClient.threads.values
                .flatMap { ChatClient.activePins(it) }
                .sortedByDescending { it.createdAt }
                .distinctBy { Triple(it.creatorId, it.pin.name.trim().lowercase(), it.pin.note.trim()) }
        }
    }
    val memberNames = remember(snapshot, profileName) {
        buildMap {
            account?.accountId?.let { put(it, profileName.ifBlank { context.getString(R.string.profile_title) }) }
            snapshot?.friends?.friends.orEmpty().forEach { f ->
                put(f.accountId, f.profile?.name?.ifBlank { null } ?: f.displayName?.ifBlank { null } ?: f.handle?.let { "@$it" } ?: context.getString(R.string.ah_friend))
            }
            snapshot?.groups.orEmpty().forEach { g ->
                g.members.forEach { m ->
                    m.displayLabel().takeIf { it != "Member" || m.accountId !in this }?.let { put(m.accountId, it) }
                }
            }
        }
    }

    val peopleOverviews = remember(people, today, minute) {
        val minuteNow = today.atTime(now.hour, now.minute)
        java.util.IdentityHashMap<Timetable, ScheduleOverview>(people.size).apply {
            people.forEach { (_, tt) ->
                if (!containsKey(tt)) put(tt, overview(tt, minuteNow))
            }
        }
    }
    val freeRightNowNames = remember(people, peopleOverviews, profileName) {
        people.filter { (name, tt) ->
            (profileName.isBlank() || !name.equals(profileName, ignoreCase = true)) &&
                peopleOverviews[tt]?.current is ScheduleBlock.Free
        }.map { it.first }.distinct()
    }
    val unlockedAchievements = remember(timetable, now, achievementsEnabled) {
        if (achievementsEnabled && timetable.progress != ProgressMode.OFF) Achievements.unlocked(context) else emptyMap()
    }
    val youOverview = remember(timetable, today, minute) { overview(timetable, now) }
    val isDayDoneForYou = remember(blocks, minute, youOverview) {
        youOverview.current == null && blocks.any { it is ScheduleBlock.Lesson || it is ScheduleBlock.Break } && blocks.none { it.time.end > minute }
    }
    val anyoneActiveOrFree = remember(people, peopleOverviews, allActivePins) {
        allActivePins.isNotEmpty() || people.any { (_, tt) ->
            when (peopleOverviews[tt]?.current) {
                is ScheduleBlock.Lesson, is ScheduleBlock.Break, is ScheduleBlock.Free -> true
                null -> false
            }
        }
    }

    val liveThreadSnapshot by remember(snapshot) {
        derivedStateOf {
            snapshot?.groups.orEmpty().firstNotNullOfOrNull { g ->
                val raw = ChatClient.threads[g.id].orEmpty()
                val msgs = raw.filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }
                val pin = ChatClient.activePins(raw).firstOrNull()
                if (msgs.isEmpty() && pin == null) null else Triple(g, pin, msgs.takeLast(2))
            }
        }
    }
    val liveThreadId = liveThreadSnapshot?.first?.id
    val liveThreadMsgs by remember(liveThreadId) {
        derivedStateOf {
            if (liveThreadId == null) emptyList()
            else ChatClient.threads[liveThreadId].orEmpty().filter { it.payload.type != "rsvp" && it.payload.type != "pin_clear" }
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
            val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
            Column(Modifier.fillMaxWidth().padding(horizontal = 2.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
                Row(
                    Modifier.fillMaxWidth(),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(8.dp),
                ) {
                    Text(
                        stringResource(greetingShortRes(now)) + if (profileName.isNotBlank()) ", ${profileName.substringBefore(' ')}" else "",
                        style = MaterialTheme.typography.headlineSmall.copy(fontWeight = FontWeight.Bold),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.weight(1f).semantics { heading() },
                    )
                    if (timetable.progress == ProgressMode.STREAKS) {
                        val summary = remember(timetable, today) { Progress.summary(timetable, today) }
                        ExpressiveSurface(
                            onClick = openProfile,
                            shape = CircleShape,
                            color = MaterialTheme.colorScheme.tertiaryContainer,
                            contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                            modifier = Modifier.seasonalSnowCap(cornerInset = 14.dp, maxHeight = 4.6.dp, seedBias = 51, catchChance = 0.72f),
                        ) {
                            Row(
                                Modifier.padding(start = 5.dp, end = 10.dp, top = 4.dp, bottom = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(5.dp),
                            ) {
                                Box(
                                    Modifier
                                        .size(24.dp)
                                        .clip(if (expressive) MaterialShapes.Sunny.toShape() else CircleShape)
                                        .background(MaterialTheme.colorScheme.tertiary),
                                    contentAlignment = Alignment.Center,
                                ) {
                                    Icon(Icons.Outlined.LocalFireDepartment, null, Modifier.size(14.dp), tint = MaterialTheme.colorScheme.onTertiary)
                                }
                                Text(
                                    summary.streak.toString(),
                                    style = TempoEmphasizedType.labelEmphasized,
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                    ExpressiveSurface(onClick = openProfile, shape = CircleShape, color = Color.Transparent) {
                        ProfileAvatar(profileName, 40.dp)
                    }
                }
                Row(verticalAlignment = Alignment.CenterVertically) {
                    ExpressiveSurface(
                        onClick = openTimetableSwitcher,
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.4f)),
                    ) {
                        Row(
                            Modifier.padding(start = 12.dp, end = 8.dp, top = 6.dp, bottom = 6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                        ) {
                            Text(
                                compactDate,
                                style = TempoEmphasizedType.tabularLabel,
                                color = MaterialTheme.colorScheme.onSurfaceVariant,
                                maxLines = 1,
                            )
                            Text("·", style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.outline)
                            Text(
                                timetable.name,
                                style = TempoEmphasizedType.labelEmphasized,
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
                            Text(stringResource(R.string.ah_build_timetable), style = MaterialTheme.typography.titleLarge)
                            Text(stringResource(R.string.ah_build_timetable_desc, timetable.sessionWord), style = MaterialTheme.typography.bodyMedium)
                        }
                    }
                }
                if (building) EditorSheet(stringResource(R.string.ah_build_timetable), { building = false }) { WeekBuilder(timetable, update) }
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
                        Text(stringResource(R.string.ah_favourites), style = MaterialTheme.typography.titleMedium)
                        ExpressiveSurface(onClick = openPeopleTab, shape = CircleShape, color = Color.Transparent) {
                            Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                                Icon(Icons.Outlined.StarOutline, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                                Text(stringResource(R.string.ah_edit_favourites), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                            }
                        }
                    }
                    val favPeople = snapshot?.friends?.friends.orEmpty()
                        .filter { "f:${it.accountId}" in favouriteIds }
                        .mapNotNull { friend ->
                            val ttId = showcaseSession?.friendTimetableIds?.get(friend.accountId)
                                ?: FriendStore.timetableFor(context, friend.accountId)
                                ?: return@mapNotNull null
                            val saved = collection?.timetables?.firstOrNull {
                                it.id == ttId && it.id != collection.activeId && it.timetable.onboarded
                            } ?: return@mapNotNull null
                            val displayName = saved.timetable.person
                                ?: friend.profile?.name?.ifBlank { null }
                                ?: friend.displayName?.ifBlank { null }
                                ?: friend.handle?.let { "@$it" }
                                ?: return@mapNotNull null
                            Triple(friend.accountId, displayName, saved.timetable)
                        }
                    val favGroups = groups.filter { "g:${it.id}" in favouriteIds }

                    if (favPeople.isEmpty() && favGroups.isEmpty()) {
                        ExpressiveSurface(
                            onClick = openPeopleTab,
                            shape = RoundedCornerShape(22.dp),
                            color = MaterialTheme.colorScheme.surfaceContainerLow,
                            modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 22.dp),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(12.dp),
                            ) {
                                ExpressiveShapeMedallion(
                                    shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) MaterialShapes.Clover4Leaf.toShape() else CircleShape,
                                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                                    size = 34.dp,
                                ) {
                                    Icon(Icons.Outlined.StarOutline, null, Modifier.size(18.dp))
                                }
                                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                    Text(stringResource(R.string.ah_no_favourites_yet), style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp, lineHeight = 18.sp)
                                    Text(
                                        stringResource(R.string.ah_star_friends_hint),
                                        style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp, lineHeight = 16.sp),
                                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                                    )
                                }
                            }
                        }
                    } else {
                        LazyRow(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                            items(favPeople, key = { (accountId, _, _) -> "f:$accountId" }) { (_, personName, tt) ->
                                val ov = remember(peopleOverviews, tt, today, minute) {
                                    peopleOverviews[tt] ?: overview(tt, today.atTime(now.hour, now.minute))
                                }
                                val cur = ov.current
                                val endedForPerson = remember(tt, today, minute, cur) {
                                    cur == null && ScheduleResolver.resolve(tt, today).let { bs ->
                                        bs.any { it is ScheduleBlock.Lesson || it is ScheduleBlock.Break } && bs.none { it.time.end > minute }
                                    }
                                }
                                val status = when (cur) {
                                    is ScheduleBlock.Free -> stringResource(R.string.ah_free_now)
                                    is ScheduleBlock.Lesson -> minuteLabel(cur.time.end)
                                    is ScheduleBlock.Break -> minuteLabel(cur.time.end)
                                    null -> if (endedForPerson) stringResource(R.string.ah_done_today) else ov.next?.let { minuteLabel(it.lesson.time.start) } ?: stringResource(R.string.action_off)
                                }
                                val isFree = cur is ScheduleBlock.Free
                                val teal = meetupTeal()
                                ExpressiveSurface(
                                    onClick = { openDropPin(null) },
                                    shape = CircleShape,
                                    color = if (isFree) teal.copy(alpha = 0.14f) else MaterialTheme.colorScheme.surfaceContainerLow,
                                    border = BorderStroke(
                                        1.dp,
                                        if (isFree) teal.copy(alpha = 0.65f) else MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f),
                                    ),
                                ) {
                                    Row(
                                        Modifier.padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        ScallopedInitial(personName, size = 28.dp)
                                        Text(personName, style = TempoEmphasizedType.labelEmphasized)
                                        Text("·", style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.outlineVariant)
                                        Text(
                                            status,
                                            style = TempoEmphasizedType.tabularLabel,
                                            color = if (isFree) teal else MaterialTheme.colorScheme.onSurfaceVariant,
                                        )
                                    }
                                }
                            }
                            items(favGroups, key = { "g:${it.id}" }) { group ->
                                var favShed by remember { mutableIntStateOf(0) }
                                Surface(
                                    onClick = { favShed++; openThread(group.id) },
                                    shape = CircleShape,
                                    color = MaterialTheme.colorScheme.surfaceContainerLow,
                                    border = BorderStroke(1.dp, MaterialTheme.colorScheme.outlineVariant.copy(alpha = 0.6f)),
                                    modifier = Modifier.seasonalSnowCap(cornerInset = 14.dp, maxHeight = 5.dp, shedVersion = favShed, seedBias = group.id.hashCode(), catchChance = 0.72f),
                                ) {
                                    Row(
                                        Modifier.padding(start = 6.dp, end = 14.dp, top = 6.dp, bottom = 6.dp),
                                        verticalAlignment = Alignment.CenterVertically,
                                        horizontalArrangement = Arrangement.spacedBy(8.dp),
                                    ) {
                                        ScallopedInitial(group.name, size = 28.dp)
                                        Text(group.name, style = TempoEmphasizedType.labelEmphasized)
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
                    Text(stringResource(R.string.ah_whos_where), style = MaterialTheme.typography.titleMedium)
                    ExpressiveSurface(onClick = { openDropPin(null) }, shape = CircleShape, color = Color.Transparent) {
                        Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                            Icon(Icons.Outlined.AddLocationAlt, null, Modifier.size(16.dp), tint = MaterialTheme.colorScheme.primary)
                            Text(stringResource(R.string.ah_drop_pin), style = MaterialTheme.typography.labelLarge, color = MaterialTheme.colorScheme.primary)
                        }
                    }
                }
                if (allActivePins.isEmpty()) {
                    ExpressiveSurface(
                        onClick = { openDropPin(null) },
                        shape = RoundedCornerShape(22.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 22.dp),
                    ) {
                        Row(
                            Modifier.padding(horizontal = 14.dp, vertical = 10.dp),
                            verticalAlignment = Alignment.CenterVertically,
                            horizontalArrangement = Arrangement.spacedBy(12.dp),
                        ) {
                            ExpressiveShapeMedallion(
                                shape = if (LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE) MaterialShapes.Arch.toShape() else CircleShape,
                                containerColor = meetupTeal().copy(alpha = 0.18f),
                                contentColor = meetupTeal(),
                                size = 34.dp,
                            ) {
                                Icon(Icons.Outlined.NearMe, null, Modifier.size(18.dp))
                            }
                            Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                Text(stringResource(R.string.ah_no_pins_live), style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp, lineHeight = 18.sp)
                                Text(
                                    stringResource(R.string.ah_drop_pin_hint),
                                    style = MaterialTheme.typography.bodySmall.copy(fontSize = 12.sp, lineHeight = 16.sp),
                                    color = MaterialTheme.colorScheme.onSurfaceVariant,
                                )
                            }
                        }
                    }
                } else {
                    LazyRow(horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                        items(allActivePins, key = { "${it.threadId}:${it.pin.id}" }) { ap ->
                            LiveSpotCard(
                                activePin = ap,
                                creatorName = memberNames[ap.creatorId] ?: stringResource(R.string.ah_friend),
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
                                        "${pin.pin.name} · ${if (pin.pin.kind == "spot") stringResource(R.string.ah_spot) else stringResource(R.string.ah_going_count, pin.goingIds.size)}",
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
                                    val sender = if (isMe) stringResource(R.string.profile_title) else memberNames[msg.senderId] ?: stringResource(R.string.ah_friend)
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
                                                                if (attachedPin.kind == "spot") stringResource(R.string.ah_dot_spot) else stringResource(R.string.ah_dot_meetup),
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
                        ThreadCardActions(
                            threadId = group.id,
                            activePin = pin,
                            account = account?.takeIf { it.vaultKey != null },
                            messages = liveThreadMsgs,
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

@androidx.annotation.StringRes
private fun greetingShortRes(now: LocalDateTime) = when (now.hour) {
    in 5..11 -> R.string.greeting_morning
    in 12..17 -> R.string.greeting_afternoon
    else -> R.string.greeting_evening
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
        isDayDone -> stringResource(R.string.home_all_done)
        current is ScheduleBlock.Free -> stringResource(R.string.ah_free_right_now)
        else -> next?.subject?.name ?: stringResource(R.string.home_nothing_scheduled)
    }
    val timePill = when {
        currentLessonOrBreak != null -> "${minuteLabel(currentLessonOrBreak.time.start)}–${minuteLabel(currentLessonOrBreak.time.end)}"
        isDayDone -> nextUpcoming?.let { (lesson, starts) ->
            val dayWord = if (starts.toLocalDate() == today.plusDays(1)) stringResource(R.string.ah_tomorrow) else stringResource(weekdayShortRes(starts.dayOfWeek.value))
            "$dayWord · ${minuteLabel(lesson.time.start)}"
        }
        current is ScheduleBlock.Free -> next?.let { stringResource(R.string.ah_next_with_time, it.subject.name, minuteLabel(it.time.start)) }
            ?: "${minuteLabel(current.time.start)}–${minuteLabel(current.time.end)}"
        next != null -> stringResource(R.string.ah_next_at, minuteLabel(next.time.start))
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
            stringResource(R.string.ah_duration_left, durationLabel(mins))
        }
        isDayDone -> null
        next != null -> stringResource(R.string.ah_in_duration, durationLabel((next.time.start - minute).coerceAtLeast(1)))
        else -> null
    }
    val progress = if (current != null && current.time.minutes > 0) {
        ((seconds - current.time.start * 60f) / (current.time.minutes * 60f)).coerceIn(0f, 1f)
    } else 0f

    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val cardShape = RoundedCornerShape(if (expressive) 36.dp else 24.dp)
    val morphPair = when (current) {
        is ScheduleBlock.Lesson -> subjectMorphPair(current.subject.name, current.subject.icon)
        is ScheduleBlock.Break -> MaterialShapes.Bun to MaterialShapes.Cookie4Sided
        else -> next?.let { subjectMorphPair(it.subject.name, it.subject.icon) }
            ?: (MaterialShapes.SoftBurst to MaterialShapes.Cookie9Sided)
    }
    val activeSubjectShape = rememberAmbientMorphShape(morphPair.first, morphPair.second, enabled = expressive)
    var nowShed by remember { mutableIntStateOf(0) }
    Surface(
        onClick = { nowShed++; onClick() },
        modifier = modifier.seasonalSnowCap(cornerInset = 24.dp, maxHeight = 7.5.dp, shedVersion = nowShed, seedBias = 67, catchChance = 0.56f),
        shape = cardShape,
        color = container,
        contentColor = content,
    ) {
        val confettiColours = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary, MaterialTheme.colorScheme.secondary) +
            blocks.filterIsInstance<ScheduleBlock.Lesson>().map { Color(it.subject.colour) }.distinct()
        Box(Modifier.fillMaxWidth()) {
            ExpressiveWatermarkShape(
                shape = activeSubjectShape,
                tint = content.copy(alpha = 0.08f),
                size = 132.dp,
                rotationDegrees = 18f,
                ambientSway = true,
                modifier = Modifier.align(Alignment.TopEnd).offset(x = 34.dp, y = (-28).dp),
            )
            if (isDayDone && timetable.progress != ProgressMode.OFF) {
                DayCompleteConfetti(today, confettiColours, Modifier.matchParentSize())
            }
            Column(
                Modifier.fillMaxWidth().padding(16.dp),
                verticalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                    if (isDayDone) {
                        DoneBadge(content)
                    } else if (current != null) {
                        val icon = (current as? ScheduleBlock.Lesson)?.subject?.icon?.vector()
                            ?: (current as? ScheduleBlock.Break)?.let { it.symbol() }
                            ?: Icons.Outlined.EventNote
                        ExpressiveShapeMedallion(
                            shape = if (expressive) activeSubjectShape else CircleShape,
                            containerColor = content.copy(alpha = 0.16f),
                            contentColor = content,
                            size = 48.dp,
                            ambientSway = true,
                        ) {
                            Icon(icon, null, Modifier.size(23.dp))
                        }
                    } else {
                        val icon = next?.subject?.icon?.vector() ?: Icons.Outlined.EventNote
                        ExpressiveShapeMedallion(
                            shape = if (expressive) activeSubjectShape else CircleShape,
                            containerColor = content.copy(alpha = 0.16f),
                            contentColor = content,
                            size = 52.dp,
                            spinSlowly = next == null,
                            ambientSway = next != null,
                        ) {
                            Icon(icon, null, Modifier.size(25.dp))
                        }
                    }
                    leftText?.let { lt ->
                        Surface(shape = CircleShape, color = content.copy(alpha = 0.16f), contentColor = content) {
                            Row(
                                Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(3.dp),
                            ) {
                                Icon(Icons.Outlined.HourglassTop, null, Modifier.size(12.dp))
                                Text(lt, style = TempoEmphasizedType.tabularLabel, fontSize = 11.sp, fontWeight = FontWeight.Bold, maxLines = 1, softWrap = false)
                            }
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(8.dp)) {
                    Text(
                        title,
                        style = if (expressive) TempoEmphasizedType.headlineEmphasized.copy(fontSize = 20.sp, lineHeight = 24.sp) else MaterialTheme.typography.headlineSmall,
                        maxLines = 3,
                        overflow = TextOverflow.Ellipsis,
                    )
                    val isNarrowCover = androidx.compose.ui.platform.LocalConfiguration.current.screenWidthDp < 440
                    val metaPills: @Composable () -> Unit = {
                        timePill?.let { tp ->
                            Surface(shape = RoundedCornerShape(TempoShapes.nestedRadius(36.dp, 22.dp)), color = content.copy(alpha = 0.14f), contentColor = content) {
                                Row(
                                    Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                ) {
                                    Icon(Icons.Outlined.Schedule, null, Modifier.size(13.dp))
                                    Text(tp, style = TempoEmphasizedType.tabularLabel, fontSize = 12.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        roomPill?.let { rp ->
                            Surface(shape = RoundedCornerShape(TempoShapes.nestedRadius(36.dp, 22.dp)), color = content.copy(alpha = 0.14f), contentColor = content) {
                                Row(
                                    Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(3.dp),
                                ) {
                                    Icon(Icons.Outlined.MeetingRoom, null, Modifier.size(13.dp))
                                    Text(rp, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                }
                            }
                        }
                        if (current is ScheduleBlock.Free && friendsFreeCount > 0) {
                            Surface(shape = CircleShape, color = content.copy(alpha = 0.14f), contentColor = content) {
                                Text(
                                    stringResource(R.string.ah_count_free_too, friendsFreeCount),
                                    style = MaterialTheme.typography.labelSmall,
                                    modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                                    maxLines = 1,
                                )
                            }
                        }
                    }
                    if (isNarrowCover) {
                        Column(verticalArrangement = Arrangement.spacedBy(5.dp)) { metaPills() }
                    } else {
                        Row(
                            horizontalArrangement = Arrangement.spacedBy(6.dp),
                            verticalAlignment = Alignment.CenterVertically,
                        ) { metaPills() }
                    }
                    if (current != null) {
                        Column(verticalArrangement = Arrangement.spacedBy(4.dp), modifier = Modifier.padding(top = 2.dp)) {
                            LinearWavyProgressIndicator(
                                progress = { progress },
                                modifier = Modifier.fillMaxWidth(),
                                color = content,
                                trackColor = content.copy(alpha = 0.22f),
                            )
                            Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween) {
                                Text(minuteLabel(current.time.start), style = TempoEmphasizedType.tabularLabel, fontSize = 11.sp, color = content.copy(alpha = 0.8f))
                                Text(minuteLabel(current.time.end), style = TempoEmphasizedType.tabularLabel, fontSize = 11.sp, color = content.copy(alpha = 0.8f))
                            }
                        }
                    }
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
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
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val confettiColours = listOf(MaterialTheme.colorScheme.primary, MaterialTheme.colorScheme.tertiary, MaterialTheme.colorScheme.secondary) +
        blocks.filterIsInstance<ScheduleBlock.Lesson>().map { Color(it.subject.colour) }.distinct()
    var doneShed by remember { mutableIntStateOf(0) }
    Surface(
        onClick = { doneShed++; onClick() },
        shape = RoundedCornerShape(if (expressive) 36.dp else 24.dp),
        color = MaterialTheme.colorScheme.primaryContainer,
        contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
        modifier = Modifier
            .fillMaxWidth()
            .seasonalSnowCap(cornerInset = 24.dp, maxHeight = 7.5.dp, shedVersion = doneShed, seedBias = 71, catchChance = 0.56f),
    ) {
        Box {
            ExpressiveWatermarkShape(
                shape = MaterialShapes.Cookie12Sided.toShape(),
                tint = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.08f),
                size = 150.dp,
                rotationDegrees = -14f,
                modifier = Modifier.align(Alignment.TopEnd).offset(x = 36.dp, y = (-32).dp),
            )
            if (timetable.progress != ProgressMode.OFF) {
                DayCompleteConfetti(today, confettiColours, Modifier.matchParentSize())
            }
            Row(
                Modifier.fillMaxWidth().padding(22.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(16.dp),
            ) {
                Column(Modifier.weight(1f), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(
                        stringResource(R.string.ah_done_for_today),
                        style = MaterialTheme.typography.headlineMedium,
                    )
                    val subtitle = next?.let { (lesson, starts) ->
                        val whenWord = if (starts.toLocalDate() == today.plusDays(1)) stringResource(R.string.ah_tomorrow_lower) else stringResource(weekdayNameRes(starts.dayOfWeek.value))
                        stringResource(R.string.ah_next_session_when, lesson.subject.name, whenWord, minuteLabel(lesson.time.start))
                    } ?: stringResource(R.string.ah_nothing_else_scheduled)
                    Text(subtitle, style = MaterialTheme.typography.bodyMedium)
                    if (hasAccount) {
                        Surface(
                            onClick = onOpenMeetups,
                            shape = RoundedCornerShape(14.dp),
                            color = MaterialTheme.colorScheme.onPrimaryContainer.copy(alpha = 0.14f),
                            contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                            modifier = Modifier.padding(top = 6.dp),
                        ) {
                            Row(
                                Modifier.padding(horizontal = 14.dp, vertical = 8.dp),
                                verticalAlignment = Alignment.CenterVertically,
                                horizontalArrangement = Arrangement.spacedBy(6.dp),
                            ) {
                                Text(stringResource(R.string.ah_meetups_and_chat), style = TempoEmphasizedType.labelEmphasized)
                                Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(16.dp))
                            }
                        }
                    }
                }
                DoneBadge(MaterialTheme.colorScheme.onPrimaryContainer)
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun BentoPulseCard(
    freeNames: List<String>,
    livePinsCount: Int,
    hasAccount: Boolean,
    modifier: Modifier = Modifier,
    onClick: () -> Unit,
) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    var pulseShed by remember { mutableIntStateOf(0) }
    Surface(
        onClick = { pulseShed++; onClick() },
        modifier = modifier.seasonalSnowCap(cornerInset = 24.dp, maxHeight = 7.dp, shedVersion = pulseShed, seedBias = 73, catchChance = 0.60f),
        shape = RoundedCornerShape(if (expressive) 36.dp else 24.dp),
        color = MaterialTheme.colorScheme.tertiaryContainer,
        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
        border = BorderStroke(1.5.dp, MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.18f)),
    ) {
        Box(Modifier.fillMaxSize()) {
            ExpressiveWatermarkShape(
                shape = MaterialShapes.SoftBurst.toShape(),
                tint = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.10f),
                size = 112.dp,
                rotationDegrees = -16f,
                ambientSway = true,
                modifier = Modifier.align(Alignment.BottomEnd).offset(x = 28.dp, y = 26.dp),
            )
            Column(
                Modifier.fillMaxSize().padding(16.dp),
                verticalArrangement = Arrangement.SpaceBetween,
            ) {
                Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.SpaceBetween, verticalAlignment = Alignment.Top) {
                    if (freeNames.isNotEmpty()) {
                        Box {
                            freeNames.take(2).forEachIndexed { idx, name ->
                                Box(Modifier.padding(start = (idx * 18).dp)) {
                                    ScallopedInitial(name, size = 30.dp)
                                }
                            }
                        }
                    } else {
                        ExpressiveShapeMedallion(
                            shape = if (expressive) MaterialShapes.SoftBurst.toShape() else CircleShape,
                            containerColor = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.14f),
                            contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                            size = 42.dp,
                        ) {
                            Icon(Icons.Outlined.Explore, null, Modifier.size(22.dp))
                        }
                    }
                    Surface(
                        shape = RoundedCornerShape(12.dp),
                        color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.14f),
                        contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                        modifier = Modifier.size(30.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(16.dp))
                        }
                    }
                }
                Column(verticalArrangement = Arrangement.spacedBy(2.dp)) {
                    if (freeNames.isNotEmpty()) {
                        Text(
                            freeNames.size.toString(),
                            style = TempoEmphasizedType.heroStat,
                            maxLines = 1,
                        )
                    }
                    Text(
                        when {
                            freeNames.isNotEmpty() -> stringResource(R.string.ah_free_now)
                            hasAccount -> stringResource(R.string.meetups_title)
                            else -> stringResource(R.string.friends_title)
                        },
                        style = TempoEmphasizedType.titleEmphasized,
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                    Text(
                        when {
                            livePinsCount == 1 -> stringResource(R.string.ah_one_pin_live)
                            livePinsCount > 1 -> stringResource(R.string.ah_pins_live, livePinsCount)
                            !hasAccount && freeNames.isNotEmpty() -> stringResource(R.string.ah_shared_frees)
                            hasAccount -> stringResource(R.string.ah_pins_and_chat)
                            else -> stringResource(R.string.ah_set_up)
                        },
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onTertiaryContainer.copy(alpha = 0.90f),
                        maxLines = 1,
                        overflow = TextOverflow.Ellipsis,
                    )
                }
            }
        }
    }
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
private fun LiveSpotCard(activePin: ActivePin, creatorName: String, onClick: () -> Unit) {
    val teal = meetupTeal()
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Surface(
        onClick = onClick,
        shape = RoundedCornerShape(28.dp),
        color = MaterialTheme.colorScheme.surfaceContainerLow,
        border = BorderStroke(1.5.dp, teal.copy(alpha = 0.55f)),
        modifier = Modifier.widthIn(min = 248.dp, max = 290.dp),
    ) {
        Column(Modifier.padding(14.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(Modifier.fillMaxWidth(), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(10.dp)) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) MaterialShapes.Arch.toShape() else CircleShape,
                    containerColor = teal.copy(alpha = 0.2f),
                    contentColor = teal,
                    size = 38.dp,
                ) {
                    Icon(SpotIcon.fromKey(activePin.pin.iconKey).vector, null, Modifier.size(18.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(creatorName, style = TempoEmphasizedType.titleEmphasized, fontSize = 15.sp, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(3.dp)) {
                        Icon(Icons.Outlined.LocationOn, null, Modifier.size(14.dp), tint = teal)
                        Text(activePin.pin.name, style = MaterialTheme.typography.labelSmall, color = teal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                    }
                }
                Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Text(
                        remainingLabel(activePin.pin.untilEpochMs),
                        style = TempoEmphasizedType.tabularLabel,
                        fontSize = 11.sp,
                        color = MaterialTheme.colorScheme.primary,
                        modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                    )
                }
            }
            if (activePin.pin.note.isNotBlank()) {
                Surface(shape = RoundedCornerShape(TempoShapes.nestedRadius(28.dp, 14.dp)), color = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Text(
                        "\"${activePin.pin.note}\"",
                        style = MaterialTheme.typography.bodySmall,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                        maxLines = 2,
                        overflow = TextOverflow.Ellipsis,
                        modifier = Modifier.fillMaxWidth().padding(horizontal = 10.dp, vertical = 7.dp),
                    )
                }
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
    HomeCard(stringResource(R.string.ah_todays_rhythm), stringResource(R.string.ah_full_timetable), openSchedule) {
        if (upcoming.isEmpty()) {
            Surface(
                onClick = openSchedule,
                shape = RoundedCornerShape(20.dp),
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 20.dp),
            ) {
                Row(
                    Modifier.fillMaxWidth().padding(horizontal = 14.dp, vertical = 14.dp),
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.SpaceBetween,
                ) {
                    Text(
                        stringResource(R.string.home_nothing_scheduled),
                        style = MaterialTheme.typography.bodyMedium,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    Text(stringResource(R.string.ah_plan_day), style = TempoEmphasizedType.labelEmphasized, color = MaterialTheme.colorScheme.primary)
                }
            }
        } else {
            Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
                upcoming.forEachIndexed { index, block ->
                    val segShape = TempoShapes.segmentedItemShape(index, upcoming.size, outer = 20.dp, inner = 6.dp)
                    when (block) {
                        is ScheduleBlock.Lesson -> {
                            val fill = Color(block.subject.colour).compositeOver(MaterialTheme.colorScheme.surface)
                            val fg = subjectForeground(fill)
                            Surface(onClick = openSchedule, shape = segShape, color = fill, contentColor = fg) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    if (timetable.appearance.showIcons) {
                                        ExpressiveShapeMedallion(
                                            shape = subjectExpressiveShape(block.subject.name, block.subject.icon),
                                            containerColor = fg.copy(alpha = 0.14f),
                                            contentColor = fg,
                                            size = 34.dp,
                                        ) {
                                            Icon(block.subject.icon.vector() ?: Icons.Outlined.EventNote, null, Modifier.size(18.dp))
                                        }
                                    }
                                    Column(Modifier.weight(1f)) {
                                        Text(
                                            block.subject.name,
                                            style = TempoEmphasizedType.titleEmphasized,
                                            fontSize = 15.sp,
                                            maxLines = 2,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        if (timetable.appearance.showLocations && block.location.isNotBlank()) {
                                            Text(block.location, style = MaterialTheme.typography.labelSmall, color = fg.copy(alpha = 0.90f), maxLines = 1)
                                        }
                                    }
                                    Surface(shape = CircleShape, color = fg.copy(alpha = 0.14f), contentColor = fg) {
                                        Text(
                                            "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)}",
                                            style = TempoEmphasizedType.tabularLabel,
                                            fontSize = 11.sp,
                                            modifier = Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                        )
                                    }
                                }
                            }
                        }
                        is ScheduleBlock.Free -> {
                            val overlap = shared.filter { it.time.start < block.time.end && it.time.end > block.time.start }
                                .flatMap { it.people }.distinct()
                            val teal = meetupTeal()
                            Surface(
                                onClick = { onPinFree?.invoke(block.time) ?: openSchedule() },
                                shape = segShape,
                                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                                modifier = Modifier.fillMaxWidth().dashedBorder(
                                    if (overlap.isNotEmpty()) teal.copy(alpha = 0.7f) else MaterialTheme.colorScheme.outlineVariant,
                                    if (index == 0 || index == upcoming.lastIndex) 14.dp else 6.dp,
                                ),
                            ) {
                                Row(
                                    Modifier.fillMaxWidth().padding(horizontal = 12.dp, vertical = 10.dp),
                                    verticalAlignment = Alignment.CenterVertically,
                                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                                ) {
                                    Surface(
                                        shape = RoundedCornerShape(10.dp),
                                        color = if (overlap.isNotEmpty()) teal.copy(alpha = 0.2f) else MaterialTheme.colorScheme.primaryContainer,
                                        contentColor = if (overlap.isNotEmpty()) teal else MaterialTheme.colorScheme.onPrimaryContainer,
                                        modifier = Modifier.size(32.dp),
                                    ) {
                                        Box(contentAlignment = Alignment.Center) {
                                            Icon(Icons.Outlined.NearMe, null, Modifier.size(16.dp))
                                        }
                                    }
                                    Column(Modifier.weight(1f)) {
                                        Row(horizontalArrangement = Arrangement.spacedBy(6.dp), verticalAlignment = Alignment.CenterVertically) {
                                            Text(stringResource(R.string.ah_duration_free, durationLabel(block.time.minutes)), style = TempoEmphasizedType.titleEmphasized, fontSize = 14.sp)
                                            if (overlap.isNotEmpty()) {
                                                Text(stringResource(R.string.ah_people_too_dot, localizedPeopleList(overlap)), style = MaterialTheme.typography.labelMedium, color = teal, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                            }
                                        }
                                        Text(
                                            if (onPinFree != null) stringResource(R.string.ah_time_tap_to_pin, minuteLabel(block.time.start), minuteLabel(block.time.end))
                                            else "${minuteLabel(block.time.start)}–${minuteLabel(block.time.end)}",
                                            style = TempoEmphasizedType.tabularLabel,
                                            fontSize = 11.sp,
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
}

/** Last week in three numbers, shown Monday to Wednesday until hidden. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
internal fun WeekRecapCard(timetable: Timetable, today: LocalDate) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    val scheme = MaterialTheme.colorScheme
    val monday = today.with(DayOfWeek.MONDAY).minusWeeks(1)
    val prefs = remember { context.getSharedPreferences("home", android.content.Context.MODE_PRIVATE) }
    var hidden by remember(monday) { mutableStateOf(prefs.getString("recapHidden", null) == monday.toString()) }
    var sharing by remember { mutableStateOf(false) }
    val recap = remember(timetable, monday) { Progress.weekRecap(timetable, monday) }
    val summary = remember(timetable, today) { Progress.summary(timetable, today) }
    val bestDayLabel = recap.bestDay?.let { stringResource(weekdayShortRes(it.dayOfWeek.value)) } ?: "–"
    val weekRangeLabel = remember(monday, context) {
        val locale = context.resources.configuration.locales[0]
        "${cc.xdan.tempo.model.displayDate(monday, locale)} – ${cc.xdan.tempo.model.displayDate(monday.plusDays(6), locale)}"
    }
    AnimatedVisibility(!hidden && recap.scheduled > 0) {
        Surface(shape = RoundedCornerShape(28.dp), color = MaterialTheme.colorScheme.secondaryContainer, contentColor = MaterialTheme.colorScheme.onSecondaryContainer) {
            Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Row(verticalAlignment = Alignment.CenterVertically) {
                    Text(stringResource(R.string.ah_last_week), style = MaterialTheme.typography.titleMedium, modifier = Modifier.weight(1f))
                    TextButton(
                        enabled = !sharing,
                        onClick = {
                            sharing = true
                            val palette = imagePalette(scheme)
                            val storyData = WeekRecapStoryData(
                                attended = recap.attended,
                                scheduled = recap.scheduled,
                                xp = recap.xp,
                                streak = summary.streak,
                                bestDayLabel = bestDayLabel,
                                weekRangeLabel = weekRangeLabel,
                            )
                            scope.launch {
                                try {
                                    val bitmap = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.Default) {
                                        renderWeekRecapStoryPng(context, storyData, palette)
                                    }
                                    val uri = kotlinx.coroutines.withContext(kotlinx.coroutines.Dispatchers.IO) {
                                        writeShareablePng(context, bitmap, "Tempo-recap-$monday.png")
                                    }
                                    val chooser = android.content.Intent.createChooser(
                                        buildSharePngIntent(uri, context.getString(R.string.ah_last_week)),
                                        context.getString(R.string.png_share_chooser),
                                    ).apply { addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION) }
                                    context.startActivity(chooser)
                                } finally {
                                    sharing = false
                                }
                            }
                        },
                    ) {
                        Icon(Icons.Outlined.Share, null, Modifier.size(16.dp))
                        Spacer(Modifier.width(4.dp))
                        Text(if (sharing) stringResource(R.string.png_sharing) else stringResource(R.string.png_share))
                    }
                    TextButton(onClick = { prefs.edit().putString("recapHidden", monday.toString()).apply(); hidden = true }) { Text(stringResource(R.string.ah_hide)) }
                }
                Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
                    listOf(
                        "${recap.attended}/${recap.scheduled}" to stringResource(R.string.ah_checked_in_lower),
                        "+${recap.xp}" to stringResource(R.string.ah_xp),
                        bestDayLabel to stringResource(R.string.ah_best_day),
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
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Surface(shape = RoundedCornerShape(if (expressive) 32.dp else 24.dp), color = MaterialTheme.colorScheme.surfaceContainer) {
        Column(Modifier.fillMaxWidth().padding(18.dp), verticalArrangement = Arrangement.spacedBy(10.dp)) {
            Row(verticalAlignment = Alignment.CenterVertically) {
                Text(title, style = TempoEmphasizedType.titleEmphasized, modifier = Modifier.weight(1f))
                if (action != null && onAction != null) TextButton(onClick = onAction) {
                    Text(action, style = TempoEmphasizedType.labelEmphasized); Spacer(Modifier.width(4.dp)); Icon(Icons.AutoMirrored.Outlined.ArrowForward, null, Modifier.size(18.dp))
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
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    HomeCard(stringResource(R.string.ah_your_progress), stringResource(R.string.profile_title), openProfile) {
        Row(horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            val tiles = listOf(
                Triple(Icons.Outlined.LocalFireDepartment, stringResource(R.string.ah_day_streak, summary.streak), MaterialTheme.colorScheme.primaryContainer to MaterialTheme.colorScheme.onPrimaryContainer),
                Triple(Icons.Outlined.NearMe, stringResource(R.string.profile_level, summary.level), MaterialTheme.colorScheme.tertiaryContainer to MaterialTheme.colorScheme.onTertiaryContainer),
                Triple(Icons.Outlined.Schedule, stringResource(R.string.ah_xp_today_plus, summary.xpToday), MaterialTheme.colorScheme.secondaryContainer to MaterialTheme.colorScheme.onSecondaryContainer),
            )
            tiles.forEachIndexed { idx, (icon, label, colors) ->
                val badgeShape = if (expressive) when (idx) {
                    0 -> MaterialShapes.Sunny.toShape()
                    1 -> MaterialShapes.Cookie6Sided.toShape()
                    else -> MaterialShapes.Clover4Leaf.toShape()
                } else CircleShape
                Surface(
                    Modifier.weight(1f),
                    shape = RoundedCornerShape(TempoShapes.nestedRadius(32.dp, 12.dp)),
                    color = colors.first,
                    contentColor = colors.second,
                ) {
                    Column(Modifier.padding(10.dp), verticalArrangement = Arrangement.spacedBy(6.dp)) {
                        ExpressiveShapeMedallion(
                            shape = badgeShape,
                            containerColor = colors.second.copy(alpha = 0.14f),
                            contentColor = colors.second,
                            size = 32.dp,
                        ) {
                            Icon(icon, null, Modifier.size(16.dp))
                        }
                        Text(label, style = TempoEmphasizedType.labelEmphasized, fontSize = 12.sp, lineHeight = 16.sp, maxLines = 2, minLines = 2, overflow = TextOverflow.Ellipsis)
                    }
                }
            }
        }
        val fraction by animateFloatAsState(summary.levelXp.toFloat() / summary.levelGoal, TempoMotion.spatial(), label = "level")
        LinearWavyProgressIndicator(progress = { fraction }, modifier = Modifier.fillMaxWidth(), waveSpeed = 0.dp)
        Text(stringResource(R.string.ah_xp_to_level, summary.levelGoal - summary.levelXp, summary.level + 1), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}

@Composable
private fun AchievementsHomeCard(unlocked: Map<Achievement, Long>, openProfile: () -> Unit) {
    val latest = unlocked.maxByOrNull { it.value }?.key
    val next = Achievement.entries.firstOrNull { it !in unlocked }
    HomeCard(stringResource(R.string.ah_achievements_of, unlocked.size, Achievement.entries.size), stringResource(R.string.ah_all), openProfile) {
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
                        Text(if (done) stringResource(R.string.ah_latest) else stringResource(R.string.home_up_next), style = MaterialTheme.typography.labelMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                        Text(stringResource(achievement.titleRes), style = MaterialTheme.typography.titleSmall, maxLines = 2, overflow = TextOverflow.Ellipsis)
                        if (!done) Text(stringResource(achievement.detailRes), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant, maxLines = 2)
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
    HomeCard(stringResource(R.string.ah_shared_frees), if (nextMatch != null) stringResource(R.string.action_week) else stringResource(R.string.friends_title), if (nextMatch != null) openWeek else openPeople) {
        if (nextMatch == null) {
            Text(
                if (people.size == 1) stringResource(R.string.ah_no_shared_frees_one, people.size) else stringResource(R.string.ah_no_shared_frees_many, people.size),
                style = MaterialTheme.typography.bodyMedium,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        } else {
            val (date, free) = nextMatch
            val dayWord = if (date == today) stringResource(R.string.action_today) else if (date == today.plusDays(1)) stringResource(R.string.ah_tomorrow) else stringResource(weekdayNameRes(date.dayOfWeek.value))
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
                        stringResource(R.string.ah_free_with, localizedPeopleList(free.people)),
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
