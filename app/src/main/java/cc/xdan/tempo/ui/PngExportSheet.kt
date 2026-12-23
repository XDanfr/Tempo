package cc.xdan.tempo.ui

import android.content.ActivityNotFoundException
import android.graphics.Bitmap
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class ImageRequest(val plan: ScheduleImagePlan, val palette: ImagePalette)
private data class RenderedImage(val request: ImageRequest, val result: Result<Bitmap>)

@OptIn(ExperimentalMaterial3ExpressiveApi::class, ExperimentalLayoutApi::class)
@Composable
fun PngExportSheet(table: Timetable, dismiss: () -> Unit, report: (String) -> Unit) {
    val context = LocalContext.current
    val scope = rememberCoroutineScope()
    var dateText by rememberSaveable { mutableStateOf(TempoClock.localDate().toString()) }
    var week by rememberSaveable { mutableStateOf(false) }
    var aspectPreset by rememberSaveable { mutableStateOf(ExportAspectPreset.AUTO) }
    var layoutStyle by rememberSaveable { mutableStateOf(ExportLayoutStyle.LIST) }
    var layoutTouched by rememberSaveable { mutableStateOf(false) }
    var widthText by rememberSaveable { mutableStateOf("1080") }
    var title by rememberSaveable { mutableStateOf(true) }
    var subjects by rememberSaveable { mutableStateOf(true) }
    var locations by rememberSaveable { mutableStateOf(false) }
    var notes by rememberSaveable { mutableStateOf(false) }
    var showIcons by rememberSaveable { mutableStateOf(true) }
    var showLegend by rememberSaveable { mutableStateOf(false) }
    var legendTouched by rememberSaveable { mutableStateOf(false) }
    var showFooter by rememberSaveable { mutableStateOf(false) }
    var footerTouched by rememberSaveable { mutableStateOf(false) }
    var preset by rememberSaveable { mutableStateOf(table.appearance.selectedPreset) }
    var mode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }
    val appearance = table.appearance.copy(preset = preset, mode = mode, dynamicColour = false)
    val dark = when (mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    val scheme = if (preset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(preset, dark)
    val palette = imagePalette(scheme)
    var busy by remember { mutableStateOf(false) }
    var sharing by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Bitmap?>(null) }
    val date = validDate(dateText)
    val parsedWidth = widthText.toIntOrNull()
    val effectiveWidth = aspectPreset.width ?: parsedWidth
    val plan = remember(table, date, week, effectiveWidth, title, subjects, locations, notes, aspectPreset, showFooter, layoutStyle, showIcons, showLegend) {
        if (date != null && effectiveWidth != null && effectiveWidth in 480..2048) {
            scheduleImagePlan(
                table = table,
                date = date,
                week = week,
                width = effectiveWidth,
                privacy = ImagePrivacy(title, subjects, locations, notes),
                aspectPreset = aspectPreset,
                showFooter = showFooter,
                layoutStyle = layoutStyle,
                showIcons = showIcons,
                showLegend = showLegend,
            )
        } else null
    }
    val request = plan?.let { ImageRequest(it, palette) }
    val rendered by produceState<RenderedImage?>(null, request) {
        value = null
        if (request != null) {
            try {
                value = withContext(Dispatchers.Default) {
                    RenderedImage(request, runCatching { renderSchedulePng(context, request.plan, request.palette) })
                }
            } catch (e: CancellationException) {
                throw e
            }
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
                } catch (e: CancellationException) {
                    throw e
                } catch (e: Exception) {
                    report("Could not save PNG: ${e.message ?: "Try another location."}")
                } finally {
                    busy = false
                }
            }
        }
    }
    EditorSheet(stringResource(R.string.export_modal_title), dismiss) {
        val subtitle = bitmap?.let { stringResource(R.string.export_modal_subtitle_dims, it.width, it.height) }
            ?: stringResource(R.string.export_modal_subtitle)
        Text(subtitle, style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

        val dayLabel = stringResource(R.string.action_day)
        val weekLabel = stringResource(R.string.action_week)
        ChoiceField(
            "View",
            week,
            listOf(false, true),
            { if (it) weekLabel else dayLabel },
            { nextWeek ->
                week = nextWeek
                if (!layoutTouched) {
                    val nextLayout = if (nextWeek) ExportLayoutStyle.GRID else ExportLayoutStyle.LIST
                    layoutStyle = nextLayout
                    if (!legendTouched) showLegend = nextLayout == ExportLayoutStyle.GRID
                }
            },
        )
        DateField("Date", dateText) { dateText = it }

        if (week) {
            val listLabel = stringResource(R.string.png_layout_list)
            val gridLabel = stringResource(R.string.png_layout_grid)
            ChoiceField(
                stringResource(R.string.png_layout),
                layoutStyle,
                listOf(ExportLayoutStyle.GRID, ExportLayoutStyle.LIST),
                { if (it == ExportLayoutStyle.GRID) gridLabel else listLabel },
                { nextLayout ->
                    layoutTouched = true
                    layoutStyle = nextLayout
                    if (!legendTouched) showLegend = nextLayout == ExportLayoutStyle.GRID
                },
            )
        }

        Text(stringResource(R.string.png_format), style = MaterialTheme.typography.titleMedium)
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(6.dp),
        ) {
            val presets = listOf(
                ExportAspectPreset.AUTO to stringResource(R.string.png_format_auto),
                ExportAspectPreset.POST_4_5 to stringResource(R.string.png_format_post_4_5),
                ExportAspectPreset.SQUARE_1_1 to stringResource(R.string.png_format_square_1_1),
                ExportAspectPreset.STORY_9_16 to stringResource(R.string.png_format_story_9_16),
            )
            presets.forEach { (option, label) ->
                FilterChip(
                    selected = aspectPreset == option,
                    onClick = {
                        aspectPreset = option
                        if (!footerTouched) {
                            showFooter = option != ExportAspectPreset.AUTO
                        }
                    },
                    label = { Text(label) },
                )
            }
        }

        if (aspectPreset == ExportAspectPreset.AUTO) {
            OutlinedTextField(
                value = widthText,
                onValueChange = { widthText = it },
                label = { Text(stringResource(R.string.export_width)) },
                supportingText = { Text(stringResource(R.string.png_width_hint)) },
                singleLine = true,
                isError = parsedWidth == null || parsedWidth !in 480..2048,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        Text(stringResource(R.string.png_image_theme), style = MaterialTheme.typography.titleMedium)
        ThemeSelector(appearance) { preset = it.selectedPreset; mode = it.mode }

        Text(stringResource(R.string.png_include_in_image), style = MaterialTheme.typography.titleMedium)
        PrivacyToggle(stringResource(R.string.png_timetable_name), title) { title = it }
        PrivacyToggle(stringResource(R.string.export_subject_names), subjects) { subjects = it }
        PrivacyToggle(stringResource(R.string.png_icons), showIcons) { showIcons = it }
        PrivacyToggle(stringResource(R.string.png_legend), showLegend) {
            legendTouched = true
            showLegend = it
        }
        PrivacyToggle(stringResource(R.string.export_locations), locations) { locations = it }
        PrivacyToggle(stringResource(R.string.png_notes), notes) { notes = it }
        PrivacyToggle(stringResource(R.string.png_tempo_footer), showFooter) {
            footerTouched = true
            showFooter = it
        }
        Text(stringResource(R.string.export_privacy_note), style = MaterialTheme.typography.bodySmall)

        if (plan != null) {
            Text(
                bitmap?.let { stringResource(R.string.png_preview_dims, it.width, it.height) }
                    ?: stringResource(R.string.png_preview),
                style = MaterialTheme.typography.labelLarge,
            )
            Box(Modifier.fillMaxWidth().height(320.dp), contentAlignment = Alignment.Center) {
                if (bitmap != null) {
                    Image(
                        bitmap = bitmap.asImageBitmap(),
                        contentDescription = stringResource(R.string.export_preview_alt),
                        modifier = Modifier.fillMaxSize(),
                        contentScale = ContentScale.Fit,
                    )
                } else if (rendering == null) {
                    Row(verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                        LoadingIndicator(Modifier.size(32.dp))
                        Text(stringResource(R.string.png_rendering))
                    }
                } else {
                    Text(
                        rendering.exceptionOrNull()?.message ?: stringResource(R.string.png_render_error),
                        color = MaterialTheme.colorScheme.error,
                    )
                }
            }
        }

        val exportFilename = "Tempo-${if (week) "week" else "day"}-$dateText.png"
        Row(
            modifier = Modifier.fillMaxWidth(),
            horizontalArrangement = Arrangement.spacedBy(10.dp),
        ) {
            FilledTonalButton(
                onClick = {
                    pending = bitmap
                    try {
                        launcher.launch(exportFilename)
                    } catch (e: ActivityNotFoundException) {
                        pending = null
                        report("No file picker is available on this device. Install or enable a document provider to save PNGs.")
                    }
                },
                enabled = bitmap != null && !busy && !sharing && pending == null,
                modifier = Modifier.weight(1f),
            ) {
                Icon(Icons.Outlined.Download, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (busy) stringResource(R.string.png_saving) else stringResource(R.string.export_save_png))
            }
            Button(
                onClick = {
                    val snapshot = bitmap ?: return@Button
                    sharing = true
                    scope.launch {
                        try {
                            val result = withContext(Dispatchers.IO) {
                                writeShareablePng(context, snapshot, exportFilename)
                            }
                            val sendIntent = buildSharePngIntent(result, plan?.title)
                            val chooser = android.content.Intent.createChooser(sendIntent, context.getString(R.string.png_share_chooser)).apply {
                                addFlags(android.content.Intent.FLAG_GRANT_READ_URI_PERMISSION)
                            }
                            context.startActivity(chooser)
                        } catch (e: CancellationException) {
                            throw e
                        } catch (e: Exception) {
                            report("Could not share PNG: ${e.message ?: "Try saving instead."}")
                        } finally {
                            sharing = false
                        }
                    }
                },
                enabled = bitmap != null && !busy && !sharing && pending == null,
                modifier = Modifier.weight(1f),
            ) {
                Icon(Icons.Outlined.Share, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (sharing) stringResource(R.string.png_sharing) else stringResource(R.string.png_share))
            }
        }
    }
}

@Composable
private fun PrivacyToggle(label: String, checked: Boolean, change: (Boolean) -> Unit) {
    Row(
        Modifier.fillMaxWidth().hapticToggleable(checked, role = Role.Switch, onValueChange = change),
        verticalAlignment = Alignment.CenterVertically,
    ) {
        Text(label, Modifier.weight(1f))
        Switch(checked, null)
    }
}
