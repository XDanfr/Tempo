package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.tween
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import java.time.DayOfWeek
import java.time.LocalDate
import java.time.LocalDateTime
import java.time.format.TextStyle
import java.util.Locale

/**
 * Combined Timetable tab (matching Stitch `timetable_day_week` & `timetable_week_view`)
 * hosting the Day | Week pill switch and Subjects management shortcut.
 */
@Composable
fun TimetableHubScreen(
    timetable: Timetable,
    now: LocalDateTime,
    selectedDate: LocalDate,
    selectDate: (LocalDate) -> Unit,
    isWeekView: Boolean,
    setIsWeekView: (Boolean) -> Unit,
    people: List<Pair<String, Timetable>>,
    groups: List<GroupSnapshot>,
    editSession: (Session) -> Unit,
    editFree: (LocalDate, TimeSpan) -> Unit,
    editBreak: (ScheduledBreak) -> Unit,
    checkIn: (LocalDate, Session, Boolean) -> Unit,
    onTopChanged: (Boolean) -> Unit,
    openSubjects: () -> Unit,
) {
    val context = LocalContext.current
    LaunchedEffect(isWeekView) {
        if (isWeekView) Achievements.mark(context, Achievement.WEEK_AT_A_GLANCE)
    }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            Surface(
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                modifier = Modifier.weight(1f).seasonalSnowCap(cornerInset = 20.dp, maxHeight = 4.dp, seedBias = 31),
            ) {
                Row(Modifier.fillMaxWidth().padding(4.dp), horizontalArrangement = Arrangement.spacedBy(4.dp)) {
                    val dayBg by animateColorAsState(
                        if (!isWeekView) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerLow,
                        TempoMotion.effects(),
                        label = "dayBg",
                    )
                    val dayFg by animateColorAsState(
                        if (!isWeekView) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        TempoMotion.effects(),
                        label = "dayFg",
                    )
                    val weekBg by animateColorAsState(
                        if (isWeekView) MaterialTheme.colorScheme.primary else MaterialTheme.colorScheme.surfaceContainerLow,
                        TempoMotion.effects(),
                        label = "weekBg",
                    )
                    val weekFg by animateColorAsState(
                        if (isWeekView) MaterialTheme.colorScheme.onPrimary else MaterialTheme.colorScheme.onSurfaceVariant,
                        TempoMotion.effects(),
                        label = "weekFg",
                    )
                    ExpressiveSurface(
                        onClick = { setIsWeekView(false) },
                        shape = CircleShape,
                        color = dayBg,
                        contentColor = dayFg,
                        modifier = Modifier.weight(1f),
                    ) {
                        Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
                            Text(stringResource(R.string.action_day), style = MaterialTheme.typography.labelLarge)
                        }
                    }
                    ExpressiveSurface(
                        onClick = { setIsWeekView(true) },
                        shape = CircleShape,
                        color = weekBg,
                        contentColor = weekFg,
                        modifier = Modifier.weight(1f),
                    ) {
                        Box(Modifier.fillMaxWidth().padding(vertical = 10.dp), contentAlignment = Alignment.Center) {
                            Text(stringResource(R.string.action_week), style = MaterialTheme.typography.labelLarge)
                        }
                    }
                }
            }
            ExpressiveSurface(
                onClick = openSubjects,
                shape = CircleShape,
                color = MaterialTheme.colorScheme.surfaceContainerHigh,
                modifier = Modifier.size(42.dp).seasonalSnowCap(cornerInset = 10.dp, maxHeight = 3.8.dp, seedBias = 37),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.CollectionsBookmark, stringResource(R.string.library_subjects), Modifier.size(18.dp))
                }
            }
        }

        Box(Modifier.weight(1f).fillMaxWidth()) {
            AnimatedContent(
                targetState = isWeekView,
                label = "dayWeekSwitch",
                transitionSpec = {
                    val dir = if (targetState) 1 else -1
                    (slideInHorizontally(TempoMotion.spatial()) { it * dir / 5 } + fadeIn(TempoMotion.effects())) togetherWith
                        (slideOutHorizontally(tween(140)) { -it * dir / 6 } + fadeOut(TempoMotion.exit()))
                },
            ) { week ->
                if (week) {
                    WeekScreen(
                        timetable = timetable,
                        now = now,
                        date = selectedDate,
                        selectDate = selectDate,
                        openDay = { day -> selectDate(day); setIsWeekView(false) },
                        people = people,
                        groups = groups,
                    )
                } else {
                    ScheduleScreen(
                        timetable = timetable,
                        now = now,
                        date = selectedDate,
                        selectDate = selectDate,
                        edit = editSession,
                        editFree = editFree,
                        editBreak = editBreak,
                        onTopChanged = onTopChanged,
                        people = people,
                        checkIn = checkIn,
                    )
                }
            }
        }
    }
}
