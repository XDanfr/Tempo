package cc.xdan.tempo.ui

import android.content.ActivityNotFoundException
import android.graphics.Bitmap
import android.os.Build
import androidx.activity.compose.rememberLauncherForActivityResult
import androidx.activity.result.contract.ActivityResultContracts
import androidx.compose.animation.animateColorAsState
import androidx.compose.animation.core.animateDpAsState
import androidx.compose.foundation.Image
import androidx.compose.foundation.isSystemInDarkTheme
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Download
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Share
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.graphics.asImageBitmap
import androidx.compose.ui.layout.ContentScale
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.TempoMotion
import cc.xdan.tempo.design.presetColorScheme
import cc.xdan.tempo.design.seasonalColorScheme
import cc.xdan.tempo.design.seedColorScheme
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.*
import kotlinx.coroutines.CancellationException
import kotlinx.coroutines.Dispatchers
import kotlinx.coroutines.launch
import kotlinx.coroutines.withContext

private data class ImageRequest(val plan: ScheduleImagePlan, val palette: ImagePalette, val plusPalette: PlusExportPalette?)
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
    var preset by rememberSaveable { mutableStateOf(table.appearance.selectedPreset) }
    var mode by rememberSaveable { mutableStateOf(ThemeMode.SYSTEM) }
    var plusPaletteChoice by rememberSaveable { mutableStateOf<PlusExportPalette?>(null) }
    var showPlusSheet by rememberSaveable { mutableStateOf(false) }
    val plusEntitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val pluginInstalled = PlusRegistry.plugin.isPluginInstalled
    val appearance = table.appearance.copy(preset = preset, mode = mode, dynamicColour = false)
    val dark = when (mode) {
        ThemeMode.SYSTEM -> isSystemInDarkTheme()
        ThemeMode.LIGHT -> false
        ThemeMode.DARK -> true
    }
    val scheme = if (preset == ThemePreset.MATERIAL_YOU && Build.VERSION.SDK_INT >= 31) {
        if (dark) dynamicDarkColorScheme(context) else dynamicLightColorScheme(context)
    } else presetColorScheme(preset, dark)
    val palette = if (plusPaletteChoice != null) {
        plusExportPalette(plusPaletteChoice!!, dark)
    } else {
        imagePalette(scheme)
    }
    val isPlusPreview = !plusEntitled && (layoutStyle == ExportLayoutStyle.LANDSCAPE_GRID || plusPaletteChoice != null)
    var busy by remember { mutableStateOf(false) }
    var sharing by remember { mutableStateOf(false) }
    var pending by remember { mutableStateOf<Bitmap?>(null) }
    val date = validDate(dateText)
    val parsedWidth = widthText.toIntOrNull()
    val effectiveWidth = aspectPreset.width ?: parsedWidth
    val plan = remember(table, date, week, effectiveWidth, title, subjects, locations, notes, aspectPreset, layoutStyle, showIcons) {
        if (date != null && effectiveWidth != null && effectiveWidth in 480..2048) {
            scheduleImagePlan(
                table = table,
                date = date,
                week = week,
                width = effectiveWidth,
                privacy = ImagePrivacy(title, subjects, locations, notes),
                aspectPreset = aspectPreset,
                showFooter = true,
                layoutStyle = layoutStyle,
                showIcons = showIcons,
                showLegend = false,
            )
        } else null
    }
    val request = plan?.let { ImageRequest(it, palette, plusPaletteChoice) }
    val rendered by produceState<RenderedImage?>(null, request) {
        value = null
        if (request != null) {
            try {
                value = withContext(Dispatchers.Default) {
                    RenderedImage(request, runCatching { renderSchedulePng(context, request.plan, request.palette, request.plusPalette) })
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
        ExpressiveConnectedGroup(
            options = listOf(false, true),
            selectedOption = week,
            onSelect = { nextWeek ->
                week = nextWeek
                if (!layoutTouched) {
                    layoutStyle = if (nextWeek) ExportLayoutStyle.GRID else ExportLayoutStyle.LIST
                }
            },
            label = { if (it) weekLabel else dayLabel },
            minHeight = 44.dp,
        )
        DateField("Date", dateText) { dateText = it }

        if (week) {
            val listLabel = stringResource(R.string.png_layout_list)
            val gridLabel = stringResource(R.string.png_layout_grid)
            val layoutOptions = if (pluginInstalled) {
                listOf(ExportLayoutStyle.GRID, ExportLayoutStyle.LIST, ExportLayoutStyle.LANDSCAPE_GRID)
            } else {
                listOf(ExportLayoutStyle.GRID, ExportLayoutStyle.LIST)
            }
            ExpressiveConnectedGroup(
                options = layoutOptions,
                selectedOption = layoutStyle,
                onSelect = { nextLayout ->
                    layoutTouched = true
                    layoutStyle = nextLayout
                },
                label = {
                    when (it) {
                        ExportLayoutStyle.GRID -> gridLabel
                        ExportLayoutStyle.LANDSCAPE_GRID -> if (plusEntitled) "Landscape" else "Landscape +"
                        ExportLayoutStyle.LIST -> listLabel
                    }
                },
                minHeight = 42.dp,
            )
        }

        Text(stringResource(R.string.png_format), style = TempoEmphasizedType.titleEmphasized)
        FlowRow(
            horizontalArrangement = Arrangement.spacedBy(8.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
            val presets = listOf(
                ExportAspectPreset.AUTO to stringResource(R.string.png_format_auto),
                ExportAspectPreset.POST_4_5 to stringResource(R.string.png_format_post_4_5),
                ExportAspectPreset.SQUARE_1_1 to stringResource(R.string.png_format_square_1_1),
                ExportAspectPreset.STORY_9_16 to stringResource(R.string.png_format_story_9_16),
            )
            presets.forEach { (option, label) ->
                val picked = aspectPreset == option
                val corner by animateDpAsState(if (picked && expressive) 12.dp else 20.dp, TempoMotion.fastSpatial(), label = "exportFmtCorner")
                val bg by animateColorAsState(
                    if (picked) MaterialTheme.colorScheme.primaryContainer else MaterialTheme.colorScheme.surfaceContainerHigh,
                    TempoMotion.effects(),
                    label = "exportFmtBg",
                )
                val fg by animateColorAsState(
                    if (picked) MaterialTheme.colorScheme.onPrimaryContainer else MaterialTheme.colorScheme.onSurfaceVariant,
                    TempoMotion.effects(),
                    label = "exportFmtFg",
                )
                ExpressiveSurface(
                    onClick = { aspectPreset = option },
                    shape = RoundedCornerShape(corner),
                    color = bg,
                    contentColor = fg,
                ) {
                    Text(label, style = TempoEmphasizedType.labelEmphasized, modifier = Modifier.padding(horizontal = 14.dp, vertical = 9.dp))
                }
            }
        }

        if (aspectPreset == ExportAspectPreset.AUTO) {
            OutlinedTextField(
                value = widthText,
                onValueChange = { widthText = it },
                label = { Text(stringResource(R.string.export_width)) },
                supportingText = { Text(stringResource(R.string.png_width_hint)) },
                singleLine = true,
                shape = RoundedCornerShape(18.dp),
                isError = parsedWidth == null || parsedWidth !in 480..2048,
                modifier = Modifier.fillMaxWidth(),
            )
        }

        Text(stringResource(R.string.png_image_theme), style = TempoEmphasizedType.titleEmphasized)
        ThemeSelector(appearance) {
            plusPaletteChoice = null
            preset = it.selectedPreset
            mode = it.mode
        }
        if (pluginInstalled) {
            Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                Row(
                    verticalAlignment = Alignment.CenterVertically,
                    horizontalArrangement = Arrangement.spacedBy(6.dp),
                ) {
                    Text(
                        "Plus export palettes",
                        style = MaterialTheme.typography.labelLarge,
                        color = MaterialTheme.colorScheme.onSurfaceVariant,
                    )
                    PlusCornerBadge(size = 18.dp)
                }
                Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
                    PlusExportPalette.entries.chunked(2).forEach { row ->
                        Row(
                            Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                            horizontalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            row.forEach { choice ->
                                val picked = plusPaletteChoice == choice
                                val season = plusExportSeason(choice)
                                val previewScheme = season?.let { seasonalColorScheme(it, dark) }
                                    ?: seedColorScheme(0xFFFFCA28L, dark = true)
                                HolidayThemePreviewCard(
                                    label = choice.label,
                                    scheme = previewScheme,
                                    season = season,
                                    goldTheme = choice == PlusExportPalette.MIDNIGHT_GOLD,
                                    active = picked,
                                    isPreview = picked && !plusEntitled,
                                    dark = if (choice == PlusExportPalette.MIDNIGHT_GOLD) true else dark,
                                    modifier = Modifier.weight(1f).fillMaxHeight(),
                                    onClick = {
                                        plusPaletteChoice = if (picked) null else choice
                                    },
                                )
                            }
                            if (row.size == 1) Spacer(Modifier.weight(1f))
                        }
                    }
                }
            }
        }

        Text(stringResource(R.string.png_include_in_image), style = TempoEmphasizedType.titleEmphasized)
        val toggles = listOf(
            Triple(stringResource(R.string.png_timetable_name), title) { v: Boolean -> title = v },
            Triple(stringResource(R.string.export_subject_names), subjects) { v: Boolean -> subjects = v },
            Triple(stringResource(R.string.png_icons), showIcons) { v: Boolean -> showIcons = v },
            Triple(stringResource(R.string.export_locations), locations) { v: Boolean -> locations = v },
            Triple(stringResource(R.string.png_notes), notes) { v: Boolean -> notes = v },
        )
        Column(verticalArrangement = Arrangement.spacedBy(3.dp)) {
            toggles.forEachIndexed { idx, (lbl, checked, onChange) ->
                ExpressiveSegmentedRow(idx, toggles.size, onClick = { onChange(!checked) }, containerColor = MaterialTheme.colorScheme.surfaceContainerHigh) {
                    Text(lbl, style = TempoEmphasizedType.titleEmphasized, modifier = Modifier.weight(1f))
                    Switch(checked, null)
                }
            }
        }
        Text(stringResource(R.string.export_privacy_note), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)

        if (plan != null) {
            Text(
                bitmap?.let { stringResource(R.string.png_preview_dims, it.width, it.height) }
                    ?: stringResource(R.string.png_preview),
                style = TempoEmphasizedType.eyebrow,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
            Surface(
                shape = RoundedCornerShape(28.dp),
                color = MaterialTheme.colorScheme.surfaceContainerLow,
                modifier = Modifier.fillMaxWidth(),
            ) {
                Box(Modifier.fillMaxWidth().height(320.dp).padding(12.dp), contentAlignment = Alignment.Center) {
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
        }

        if (isPlusPreview) {
            PlusPreviewBar(
                message = "Preview — Get Tempo Plus to keep",
                onGetPlus = { showPlusSheet = true },
                onClose = {
                    if (layoutStyle == ExportLayoutStyle.LANDSCAPE_GRID) layoutStyle = ExportLayoutStyle.GRID
                    plusPaletteChoice = null
                },
            )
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
                enabled = !isPlusPreview && bitmap != null && !busy && !sharing && pending == null,
                shape = CircleShape,
                modifier = Modifier.weight(1f).height(50.dp),
            ) {
                Icon(Icons.Outlined.Download, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (busy) stringResource(R.string.png_saving) else stringResource(R.string.export_save_png), style = TempoEmphasizedType.labelEmphasized)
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
                enabled = !isPlusPreview && bitmap != null && !busy && !sharing && pending == null,
                shape = CircleShape,
                modifier = Modifier.weight(1f).height(50.dp),
            ) {
                Icon(Icons.Outlined.Share, null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp))
                Text(if (sharing) stringResource(R.string.png_sharing) else stringResource(R.string.png_share), style = TempoEmphasizedType.labelEmphasized)
            }
        }
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(onDismiss = { showPlusSheet = false })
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
