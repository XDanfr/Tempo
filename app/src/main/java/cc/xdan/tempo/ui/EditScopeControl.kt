package cc.xdan.tempo.ui

import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.unit.dp
import java.time.LocalDate

@Composable
fun EditScopeControl(date: LocalDate, dated: Boolean, locked: Boolean, change: (Boolean) -> Unit) {
    val label = friendlyDate(date)
    if (locked) Text("Applies only to $label. This date has its own schedule.", style = MaterialTheme.typography.bodyMedium)
    else ExpressiveConnectedGroup(
        options = listOf(false, true),
        selectedOption = dated,
        onSelect = change,
        label = { if (it) "Only $label" else "Repeating" },
        minHeight = 42.dp,
    )
}
