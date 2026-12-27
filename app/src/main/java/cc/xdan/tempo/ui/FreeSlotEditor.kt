package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Coffee
import androidx.compose.material.icons.outlined.EventAvailable
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.i18n.weekdayNameRes
import cc.xdan.tempo.model.*

/** Two expressive bento choices: each opens its editor pre-filled with this gap's exact times. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FreeSlotEditor(day: Int, time: TimeSpan, dismiss: () -> Unit, session: () -> Unit, pause: () -> Unit,
    people: List<Pair<String, TimeSpan>> = emptyList(), readOnly: Boolean = false) {
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    EditorSheet(stringResource(R.string.ap_free_title, durationLabel(time.minutes)), dismiss) {
        Surface(shape = CircleShape, color = MaterialTheme.colorScheme.surfaceContainerHigh) {
            Text(
                "${stringResource(weekdayNameRes(day))} · ${minuteLabel(time.start)}–${minuteLabel(time.end)}",
                style = TempoEmphasizedType.tabularLabel,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
                modifier = Modifier.padding(horizontal = 12.dp, vertical = 6.dp),
            )
        }
        // Who else is free, each with the part of this gap they share.
        if (people.isNotEmpty()) Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            people.forEachIndexed { index, (name, span) ->
                ExpressiveSegmentedRow(index, people.size, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    ScallopedInitial(name, size = 34.dp)
                    Text(name, Modifier.weight(1f), style = TempoEmphasizedType.titleEmphasized)
                    if (span != time) Surface(shape = CircleShape, color = meetupTeal().copy(alpha = 0.16f), contentColor = meetupTeal()) {
                        Text(
                            "${minuteLabel(span.start)}–${minuteLabel(span.end)}",
                            style = TempoEmphasizedType.tabularLabel,
                            modifier = Modifier.padding(horizontal = 10.dp, vertical = 4.dp),
                        )
                    }
                }
            }
        }
        if (!readOnly) Row(Modifier.fillMaxWidth().height(IntrinsicSize.Min), horizontalArrangement = Arrangement.spacedBy(10.dp)) {
            ExpressiveSurface(
                onClick = session,
                shape = RoundedCornerShape(if (expressive) 26.dp else 18.dp),
                color = MaterialTheme.colorScheme.primaryContainer,
                contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ExpressiveShapeMedallion(
                        shape = if (expressive) MaterialShapes.Cookie7Sided.toShape() else CircleShape,
                        containerColor = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                        size = 44.dp,
                    ) {
                        Icon(Icons.Outlined.EventAvailable, null, Modifier.size(22.dp))
                    }
                    Text(stringResource(R.string.ap_free_session), style = TempoEmphasizedType.titleEmphasized)
                }
            }
            ExpressiveSurface(
                onClick = pause,
                shape = RoundedCornerShape(if (expressive) 26.dp else 18.dp),
                color = MaterialTheme.colorScheme.tertiaryContainer,
                contentColor = MaterialTheme.colorScheme.onTertiaryContainer,
                modifier = Modifier.weight(1f).fillMaxHeight(),
            ) {
                Column(Modifier.padding(16.dp), verticalArrangement = Arrangement.spacedBy(12.dp)) {
                    ExpressiveShapeMedallion(
                        shape = if (expressive) MaterialShapes.Bun.toShape() else CircleShape,
                        containerColor = MaterialTheme.colorScheme.tertiary,
                        contentColor = MaterialTheme.colorScheme.onTertiary,
                        size = 44.dp,
                    ) {
                        Icon(Icons.Outlined.Coffee, null, Modifier.size(22.dp))
                    }
                    Text(stringResource(R.string.ap_free_break_time), style = TempoEmphasizedType.titleEmphasized)
                }
            }
        }
        if (!readOnly) Text(stringResource(R.string.ap_free_hint), style = MaterialTheme.typography.bodySmall,
            color = MaterialTheme.colorScheme.onSurfaceVariant)
    }
}
