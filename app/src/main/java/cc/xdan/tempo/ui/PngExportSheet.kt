package cc.xdan.tempo.ui

import android.graphics.Bitmap
import android.os.Build
import android.content.ActivityNotFoundException
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.selection.toggleable
import androidx.compose.foundation.layout.*
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.unit.dp
import androidx.compose.ui.semantics.Role
import cc.xdan.tempo.R
import cc.xdan.tempo.model.*
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.schedule.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext
import java.time.LocalDate

private data class ImageRequest(val plan: ScheduleImagePlan, val palette: ImagePalette)
private data class RenderedImage(val request: ImageRequest, val result: Result<Bitmap>)

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun PngExportSheet(table: Timetable, dismiss: () -> Unit, report: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var dateText by rememberSaveable { mutableStateOf(cc.xdan.tempo.model.TempoClock.localDate().toString()) }
    var week by rememberSaveable { mutableStateOf(false) }
    var widthText by rememberSaveable { mutableStateOf("1080") }
    var title by rememberSaveable { mutableStateOf(true) }
    var subjects by rememberSaveable { mutableStateOf(true) }
    var locations by rememberSaveable { mutableStateOf(false) }
    var notes by rememberSaveable { mutableStateOf(false) }
    var preset by rememberSaveable { mutableStateOf(table.appearance.selectedPreset) }
    var mode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }
    val appearance = table.appearance.copy(preset = preset, mode = mode, dynamicColour = false)
    val dark = when (mode) { ThemeMode.SYSTEM -> isSystemInDarkTheme(); ThemeMode.LIGHT -> false; ThemeMode.DARK -> true }
    val scheme = if (preset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(preset, dark)
    val palette = imagePalette(scheme)
    var busy by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Bitmap?>(null) }
    val date = validDate(dateText)
    val width = widthText.toIntOrNull()
    val plan = remember(table, date, week, width, title, subjects, locations, notes) {
        if (date != null && width != null && width in 480..2048) scheduleImagePlan(table, date, week, width, ImagePrivacy(title, subjects, locations, notes)) else null
    }
    val request = plan?.let { ImageRequest(it, palette) }
    val rendered by produceState<RenderedImage?>(null, request) {
        value = null
        if (request != null) {
            try { value = withContext(Dispatchers.Default) { RenderedImage(request, runCatching { renderSchedulePng(context, request.plan, request.palette) }) } }
            catch (e: CancellationException) { throw e }
        }
    }
    val rendering = rendered?.takeIf { it.request == request }?.result
    val bitmap = rendering?.getOrNull()
    val launcher = rememberLauncherForActivityResult(ActivityResultContracts.CreateDocument("image/png")) { uri ->
        val snapshot = pending
        pending = null
        if (uri != null) {
            if (snapshot == null) report("PNG export was interrupted. Open the preview and export again.")
            else scope.launch {
                busy = true
                try {
                    withContext(Dispatchers.IO) {
                        context.contentResolver.openOutputStream(uri, "wt")?.use { output ->
                            check(snapshot.compress(Bitmap.CompressFormat.PNG, 100, output)) { "Could not encode the PNG" }
                        } ?: error("Could not write to the chosen location")
                    }
                    report("Saved PNG (${snapshot.width} × ${snapshot.height})")
                } catch (e: CancellationException) { throw e }
                catch (e: Exception) { report("Could not save PNG: ${e.message ?: "Try another location."}") }
                finally { busy = false }
            }
        }
    }
    EditorSheet(stringResource(R.string.export_modal_title), dismiss) {
        val dayLabel = stringResource(R.string.action_day)
        val weekLabel = stringResource(R.string.action_week)
        ChoiceField("View", week, listOf(false, true), { if (it) weekLabel else dayLabel }, { week = it })
        DateField("Date", dateText) { dateText = it }
        Text(stringResource(R.string.png_image_theme), style = MaterialTheme.typography.titleMedium)
        ThemeSelector(appearance) { preset = it.selectedPreset; mode = it.mode }
        OutlinedTextField(widthText, { widthText = it }, label = { Text(stringResource(R.string.export_width)) }, supportingText = { Text(stringResource(R.string.png_width_hint)) }, singleLine = true,
            isError = width == null || width !in 480..2048, modifier = Modifier.fillMaxWidth())
        Text(stringResource(R.string.png_include_in_image), style = MaterialTheme.typography.titleMedium)
        PrivacyToggle(stringResource(R.string.png_timetable_name), title) { title = it }
        PrivacyToggle(stringResource(R.string.export_subject_names), subjects) { subjects = it }
        PrivacyToggle(stringResource(R.string.export_locations), locations) { locations = it }
        PrivacyToggle(stringResource(R.string.png_notes), notes) { notes = it }
        Text(stringResource(R.string.export_privacy_note), style = MaterialTheme.typography.bodySmall)
        if (plan != null) {
            Text(bitmap?.let { stringResource(R.string.png_preview_dims, it.width, it.height) } ?: stringResource(R.string.png_preview), style = MaterialTheme.typography.labelLarge)
            Box(Modifier.fillMaxWidth().height(300.dp), contentAlignment = Alignment.Center) {
                if (bitmap != null) Image(bitmap.asImageBitmap(), stringResource(R.string.export_preview_alt), Modifier.fillMaxSize(), contentScale = ContentScale.Fit)
                else if (rendering == null) Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                    LoadingIndicator(Modifier.size(32.dp)); Text(stringResource(R.string.png_rendering))
                }
                else Text(rendering?.exceptionOrNull()?.message ?: stringResource(R.string.png_render_error), color = MaterialTheme.colorScheme.error)
            }
        }
        Button(onClick = {
            pending = bitmap
            try { launcher.launch("Tempo-${if (week) "week" else "day"}-$dateText.png") }
            catch (e: ActivityNotFoundException) { pending = null; report("No file picker is available on this device. Install or enable a document provider to save PNGs.") }
        }, enabled = bitmap != null && !busy && pending == null, modifier = Modifier.fillMaxWidth()) { Text(if (busy) stringResource(R.string.png_saving) else stringResource(R.string.export_save_png)) }
    }
}

@Composable
private fun PrivacyToggle(label: String, checked: Boolean, change: (Boolean) -> Unit) {
    Row(Modifier.fillMaxWidth().hapticToggleable(checked, role = Role.Switch, onValueChange = change), verticalAlignment = Alignment.CenterVertically) {
        Text(label, Modifier.weight(1f)); Switch(checked, null)
    }
}
