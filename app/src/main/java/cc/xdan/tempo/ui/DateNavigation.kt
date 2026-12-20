package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.ChevronLeft
import androidx.compose.material.icons.outlined.ChevronRight
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import java.time.LocalDate

fun validDate(text: String): LocalDate? = runCatching { LocalDate.parse(text) }.getOrNull()

@Composable
fun DateNavigation(date: LocalDate, select: (LocalDate) -> Unit) {
    var choosing by remember { mutableStateOf(false) }
    Row(Modifier.fillMaxWidth().padding(horizontal = 12.dp), verticalAlignment = Alignment.CenterVertically) {
        IconButton(onClick = { select(date.minusWeeks(1)) }) { Icon(Icons.Outlined.ChevronLeft, stringResource(R.string.date_nav_prev_week)) }
        TextButton(onClick = { choosing = true }, modifier = Modifier.weight(1f)) { Text(friendlyDate(date)) }
        TextButton(onClick = { select(cc.xdan.tempo.model.TempoClock.localDate()) }) { Text(stringResource(R.string.action_today)) }
        IconButton(onClick = { select(date.plusWeeks(1)) }) { Icon(Icons.Outlined.ChevronRight, stringResource(R.string.date_nav_next_week)) }
    }
    if (choosing) DateSelectionDialog(date, { choosing = false }, select)
}
