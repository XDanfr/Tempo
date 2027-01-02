package cc.xdan.tempo.ui

import androidx.compose.animation.AnimatedContent
import androidx.compose.animation.fadeIn
import androidx.compose.animation.fadeOut
import androidx.compose.animation.slideInHorizontally
import androidx.compose.animation.slideOutHorizontally
import androidx.compose.animation.togetherWith
import androidx.compose.animation.core.tween
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxSize
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Assignment
import androidx.compose.material.icons.outlined.CollectionsBookmark
import androidx.compose.material.icons.outlined.Today
import androidx.compose.material.icons.outlined.ViewWeek
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.model.ScheduledBreak
import cc.xdan.tempo.model.Session
import cc.xdan.tempo.model.TimeSpan
import cc.xdan.tempo.model.Timetable
import java.time.LocalDate
import java.time.LocalDateTime

/**
 * Combined Timetable tab hosting an M3 Expressive Connected Button Group (Day | Week)
 * paired with a contrasting rounded-square Subjects action button.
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
    openAssignments: (() -> Unit)? = null,
) {
    val context = LocalContext.current
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    LaunchedEffect(isWeekView) {
        if (isWeekView) Achievements.mark(context, Achievement.WEEK_AT_A_GLANCE)
    }

    Column(Modifier.fillMaxSize()) {
        Row(
            Modifier.fillMaxWidth().padding(horizontal = 16.dp, vertical = 6.dp),
            verticalAlignment = Alignment.CenterVertically,
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            ExpressiveConnectedGroup(
                options = listOf(false, true),
                selectedOption = isWeekView,
                onSelect = { setIsWeekView(it) },
                label = { week -> stringResource(if (week) R.string.action_week else R.string.action_day) },
                icon = { week -> if (week) Icons.Outlined.ViewWeek else Icons.Outlined.Today },
                modifier = Modifier.weight(1f),
            )
            ExpressiveSurface(
                onClick = openSubjects,
                shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                color = MaterialTheme.colorScheme.secondaryContainer,
                contentColor = MaterialTheme.colorScheme.onSecondaryContainer,
                modifier = Modifier
                    .size(46.dp)
                    .seasonalSnowCap(cornerInset = 10.dp, maxHeight = 3.8.dp, seedBias = 37),
            ) {
                Box(contentAlignment = Alignment.Center) {
                    Icon(Icons.Outlined.CollectionsBookmark, stringResource(R.string.library_subjects), Modifier.size(20.dp))
                }
            }
            if (openAssignments != null) {
                ExpressiveSurface(
                    onClick = openAssignments,
                    shape = if (expressive) RoundedCornerShape(14.dp) else CircleShape,
                    color = MaterialTheme.colorScheme.tertiaryContainer,
                    contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                    modifier = Modifier.size(46.dp),
                ) {
                    Box(contentAlignment = Alignment.Center) {
                        Icon(Icons.Outlined.Assignment, "Assignments", Modifier.size(20.dp))
                    }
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
