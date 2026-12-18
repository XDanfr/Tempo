package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.model.*

fun validSpan(start: String, end: String): TimeSpan? {
    val a = parseMinute(start) ?: return null
    val b = parseMinute(end) ?: return null
    return if (a in 0..1439 && b > a) TimeSpan(a, b) else null
}

@Composable
fun TimeFields(start: String, end: String, changeStart: (String) -> Unit, changeEnd: (String) -> Unit) {
    val startLabel = stringResource(R.string.time_start)
    val endLabel = stringResource(R.string.time_end)
    BoxWithConstraints(Modifier.fillMaxWidth()) {
        if (maxWidth < 300.dp) Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
            TimeField(startLabel, start, changeStart, Modifier.fillMaxWidth())
            TimeField(endLabel, end, changeEnd, Modifier.fillMaxWidth(), allowEndOfDay = true)
        } else Row(horizontalArrangement = Arrangement.spacedBy(12.dp)) {
            TimeField(startLabel, start, changeStart, Modifier.weight(1f))
            TimeField(endLabel, end, changeEnd, Modifier.weight(1f), allowEndOfDay = true)
        }
    }
    if (validSpan(start, end) == null) Text(stringResource(R.string.time_end_after_start), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
}
