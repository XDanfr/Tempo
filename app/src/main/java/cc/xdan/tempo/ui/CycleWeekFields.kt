package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Modifier
import androidx.compose.ui.text.input.KeyboardType
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R

@Composable
fun CycleWeekFields(weeks: String, change: (String) -> Unit) {
    val focus = LocalFocusManager.current
    val keyboard = LocalSoftwareKeyboardController.current
    FlowRow(horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(4.dp)) {
        listOf(1, 2, 4).forEach { suggestion ->
            FilterChip(weeks == suggestion.toString(), { change(suggestion.toString()) }, label = { Text(if (suggestion == 1) stringResource(R.string.cycle_one_week) else stringResource(R.string.cycle_n_weeks, suggestion)) })
        }
    }
    OutlinedTextField(weeks, change, label = { Text(stringResource(R.string.cycle_num_weeks)) }, supportingText = { Text(stringResource(R.string.cycle_num_weeks_hint)) },
        keyboardOptions = KeyboardOptions(keyboardType = KeyboardType.Number, imeAction = ImeAction.Done),
        keyboardActions = KeyboardActions(onDone = { focus.clearFocus(); keyboard?.hide() }),
        singleLine = true, modifier = Modifier.fillMaxWidth())
}
