package cc.xdan.tempo.ui

import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.TempoState
import cc.xdan.tempo.TempoViewModel

data class TimetableFileActions(
    val import: () -> Unit,
    val export: () -> Unit,
    val importIcs: () -> Unit = {},
    val exportIcs: () -> Unit = {},
)

@Composable
fun timetableFileActions(model: TempoViewModel, state: TempoState): TimetableFileActions {
    val resolver = LocalContext.current.contentResolver
    val open = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { model.readImport(resolver, it) }
    val save = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("application/json")) { model.writeExport(resolver, it) }
    val openIcs = rememberLauncherForActivityResult(ActivityResultContracts.OpenDocument()) { model.readIcsImport(resolver, it) }
    val saveIcs = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("text/calendar")) { model.writeIcsExport(resolver, it) }
    state.importPreview?.let { preview ->
        val timetable = preview.timetable
        val target = state.collection?.timetables?.firstOrNull { it.id == preview.targetId }?.timetable
        var confirmReplace by remember(preview) { mutableStateOf(false) }
        if (confirmReplace) AlertDialog(onDismissRequest = { confirmReplace = false },
            title = { Text(stringResource(R.string.import_replace_title, target?.name ?: stringResource(R.string.import_this_timetable))) },
            text = { Text(stringResource(R.string.import_replace_body, timetable.name)) },
            confirmButton = { TextButton(onClick = { model.acceptImport(true) }) { Text(stringResource(R.string.import_replace_confirm)) } },
            dismissButton = { TextButton(onClick = { confirmReplace = false }) { Text(stringResource(R.string.import_keep_current)) } })
        else AlertDialog(onDismissRequest = model::dismissImport,
            title = { Text(stringResource(R.string.import_title, timetable.name)) },
            text = { Column(verticalArrangement = Arrangement.spacedBy(12.dp)) {
                Text(stringResource(R.string.import_summary_counts, timetable.subjects.size, timetable.sessions.size, timetable.breaks.size))
                Text(stringResource(R.string.import_includes))
                Text(stringResource(R.string.import_summary_meta, timetable.cycle.weeks, timetable.holidays.size, timetable.exceptions.size))
                Button(onClick = { model.acceptImport(false) }, modifier = Modifier.fillMaxWidth()) { Text(stringResource(R.string.import_add_new)) }
                if (target != null) OutlinedButton(onClick = {
                    if (!target.onboarded && target.subjects.isEmpty() && target.sessions.isEmpty() && target.breaks.isEmpty()) model.acceptImport(true)
                    else confirmReplace = true
                }, modifier = Modifier.fillMaxWidth()) { Text(if (!target.onboarded) stringResource(R.string.import_use_setup) else stringResource(R.string.import_replace_named, target.name)) }
            } },
            confirmButton = { TextButton(onClick = model::dismissImport) { Text(stringResource(R.string.action_cancel)) } })
    }
    return TimetableFileActions(
        import = { if (!state.fileBusy) { model.beginImport(); open.launch(arrayOf("application/json", "application/octet-stream", "text/plain")) } },
        export = { if (!state.fileBusy) model.beginExport()?.let(save::launch) },
        importIcs = { if (!state.fileBusy) { model.beginImport(); openIcs.launch(arrayOf("text/calendar", "application/octet-stream", "text/plain")) } },
        exportIcs = { if (!state.fileBusy) model.beginIcsExport()?.let(saveIcs::launch) },
    )
}
