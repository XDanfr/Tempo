package cc.xdan.tempo.ui

import androidx.compose.animation.core.animateFloatAsState
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.layout.*
import androidx.compose.foundation.lazy.LazyColumn
import androidx.compose.foundation.lazy.items
import androidx.compose.foundation.selection.selectableGroup
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.foundation.text.KeyboardActions
import androidx.compose.foundation.text.KeyboardOptions
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Add
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Colorize
import androidx.compose.material.icons.outlined.GridView
import androidx.compose.material.icons.outlined.Lock
import androidx.compose.material.icons.outlined.Place
import androidx.lifecycle.compose.collectAsStateWithLifecycle
import cc.xdan.tempo.plus.AccountStatusStore
import cc.xdan.tempo.plus.PlusRegistry
import androidx.compose.material3.*
import androidx.compose.runtime.*
import androidx.compose.runtime.saveable.rememberSaveable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.compositeOver
import androidx.compose.ui.graphics.graphicsLayer
import androidx.compose.ui.input.InputMode
import androidx.compose.ui.platform.LocalFocusManager
import androidx.compose.ui.platform.LocalInputModeManager
import androidx.compose.ui.platform.LocalSoftwareKeyboardController
import androidx.compose.ui.res.pluralStringResource
import androidx.compose.ui.res.stringResource
import androidx.compose.ui.semantics.Role
import androidx.compose.ui.semantics.contentDescription
import androidx.compose.ui.semantics.role
import androidx.compose.ui.semantics.selected
import androidx.compose.ui.semantics.semantics
import androidx.compose.ui.text.input.ImeAction
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.R
import cc.xdan.tempo.design.*
import cc.xdan.tempo.model.*
import cc.xdan.tempo.schedule.removeSubject
import java.util.UUID

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun LibraryScreen(timetable: Timetable, readOnly: Boolean = false, update: (label: String?, (Timetable) -> Timetable) -> Unit) {
    var editor by remember { mutableStateOf(false) }
    var selected by remember { mutableStateOf<Subject?>(null) }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val outlined = timetable.appearance.blockStyle == BlockStyle.OUTLINED

    BoxWithConstraints(Modifier.fillMaxSize()) {
        val columns = if (maxWidth >= 600.dp) 3 else 2
        val rows = remember(timetable.subjects, columns) { timetable.subjects.chunked(columns) }
        LazyColumn(
            Modifier.fillMaxSize(),
            contentPadding = PaddingValues(start = 16.dp, end = 16.dp, top = 16.dp, bottom = 120.dp),
            verticalArrangement = Arrangement.spacedBy(12.dp),
        ) {
            item(key = "header") {
                Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                    Text(stringResource(R.string.library_hero_title), style = MaterialTheme.typography.headlineLarge)
                    Text(stringResource(R.string.library_hero_subtitle), style = MaterialTheme.typography.bodyMedium, color = MaterialTheme.colorScheme.onSurfaceVariant)
                    if (!readOnly) {
                        Button(
                            onClick = { selected = null; editor = true },
                            shape = if (expressive) RoundedCornerShape(20.dp) else CircleShape,
                            modifier = Modifier.padding(top = 10.dp).height(52.dp),
                        ) {
                            Icon(Icons.Outlined.Add, null)
                            Spacer(Modifier.width(8.dp))
                            Text(stringResource(R.string.library_add_subject), style = TempoEmphasizedType.labelEmphasized)
                        }
                    }
                }
            }
            if (timetable.subjects.isEmpty()) {
                item(key = "empty") {
                    Surface(
                        shape = RoundedCornerShape(28.dp),
                        color = MaterialTheme.colorScheme.surfaceContainerLow,
                        modifier = Modifier.fillMaxWidth().dashedBorder(MaterialTheme.colorScheme.outlineVariant, 28.dp),
                    ) {
                        Column(
                            Modifier.fillMaxWidth().padding(28.dp),
                            horizontalAlignment = Alignment.CenterHorizontally,
                            verticalArrangement = Arrangement.spacedBy(10.dp),
                        ) {
                            SpinningShapeBadge(Icons.Outlined.GridView)
                            Text(stringResource(R.string.library_empty_hint), color = MaterialTheme.colorScheme.onSurfaceVariant)
                        }
                    }
                }
            }
            items(rows, key = { row -> row.joinToString("-") { it.id } }) { row ->
                Row(
                    Modifier.fillMaxWidth().height(IntrinsicSize.Min),
                    horizontalArrangement = Arrangement.spacedBy(10.dp),
                ) {
                    row.forEach { subject ->
                        val rawColor = Color(subject.colour)
                        val surface = MaterialTheme.colorScheme.surface
                        val accent = subjectOutline(rawColor, surface)
                        val cardFill = if (outlined) MaterialTheme.colorScheme.surfaceContainerLow else rawColor.compositeOver(surface)
                        val fg = if (outlined) MaterialTheme.colorScheme.onSurface else subjectForeground(cardFill)
                        val shape = subjectExpressiveShape(subject.name, subject.icon)
                        val count = timetable.sessions.count { it.subjectId == subject.id }
                        ExpressiveSurface(
                            onClick = { selected = subject; editor = true },
                            enabled = !readOnly,
                            shape = RoundedCornerShape(if (expressive) 28.dp else 20.dp),
                            color = cardFill,
                            contentColor = fg,
                            border = if (outlined) BorderStroke(1.5.dp, accent) else null,
                            modifier = Modifier.weight(1f).fillMaxHeight(),
                        ) {
                            Box(Modifier.fillMaxSize()) {
                                ExpressiveWatermarkShape(
                                    shape = shape,
                                    tint = (if (outlined) accent else fg).copy(alpha = 0.08f),
                                    size = 96.dp,
                                    rotationDegrees = 18f,
                                    modifier = Modifier.align(Alignment.TopEnd).offset(x = 22.dp, y = (-18).dp),
                                )
                                Column(
                                    Modifier.fillMaxSize().padding(16.dp),
                                    verticalArrangement = Arrangement.SpaceBetween,
                                ) {
                                    ExpressiveShapeMedallion(
                                        shape = shape,
                                        containerColor = if (outlined) accent.copy(alpha = 0.16f) else fg.copy(alpha = 0.14f),
                                        contentColor = if (outlined) accent else fg,
                                        size = 52.dp,
                                    ) {
                                        if (timetable.appearance.showIcons) {
                                            Icon(subject.icon.vector() ?: Icons.Outlined.GridView, null, Modifier.size(24.dp))
                                        } else {
                                            Text(subject.name.take(1).uppercase(), style = TempoEmphasizedType.titleEmphasized)
                                        }
                                    }
                                    Spacer(Modifier.height(14.dp))
                                    Column(verticalArrangement = Arrangement.spacedBy(6.dp)) {
                                        Text(
                                            subject.name,
                                            style = if (columns == 2) TempoEmphasizedType.titleEmphasized.copy(fontSize = 15.sp, lineHeight = 19.sp) else TempoEmphasizedType.titleEmphasized,
                                            maxLines = 4,
                                            overflow = TextOverflow.Ellipsis,
                                        )
                                        Surface(
                                            shape = RoundedCornerShape(TempoShapes.nestedRadius(28.dp, 16.dp)),
                                            color = (if (outlined) accent else fg).copy(alpha = 0.14f),
                                            contentColor = fg,
                                        ) {
                                            if (columns == 2 && subject.location.isNotBlank()) {
                                                Column(Modifier.padding(horizontal = 8.dp, vertical = 5.dp), verticalArrangement = Arrangement.spacedBy(1.dp)) {
                                                    Text(
                                                        pluralStringResource(R.plurals.count_sessions, count, count),
                                                        style = TempoEmphasizedType.tabularLabel,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                    )
                                                    Text(subject.location, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                }
                                            } else {
                                                Row(
                                                    Modifier.padding(horizontal = 8.dp, vertical = 4.dp),
                                                    verticalAlignment = Alignment.CenterVertically,
                                                    horizontalArrangement = Arrangement.spacedBy(4.dp),
                                                ) {
                                                    Text(
                                                        pluralStringResource(R.plurals.count_sessions, count, count),
                                                        style = TempoEmphasizedType.tabularLabel,
                                                        fontSize = 11.sp,
                                                        maxLines = 1,
                                                    )
                                                    if (subject.location.isNotBlank()) {
                                                        Text("·", style = MaterialTheme.typography.labelSmall)
                                                        Text(subject.location, style = MaterialTheme.typography.labelSmall, maxLines = 1, overflow = TextOverflow.Ellipsis)
                                                    }
                                                }
                                            }
                                        }
                                    }
                                }
                            }
                        }
                    }
                    repeat(columns - row.size) { Spacer(Modifier.weight(1f)) }
                }
            }
        }
    }
    if (editor) SubjectEditor(
        selected,
        (timetable.sessions + timetable.exceptions.flatMap { it.sessions }).count { it.subjectId == selected?.id },
        { editor = false },
        { subject ->
            update("${if (timetable.subjects.any { it.id == subject.id }) "Updated" else "Added"} ${subject.name}") {
                it.copy(subjects = it.subjects.filterNot { s -> s.id == subject.id } + subject)
            }
            editor = false
        },
        { id ->
            update("Deleted ${timetable.subjects.firstOrNull { it.id == id }?.name ?: "subject"}") { it.removeSubject(id) }
            editor = false
        },
    )
}

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun SubjectEditor(existing: Subject?, sessionCount: Int, onDismiss: () -> Unit, onSave: (Subject) -> Unit, onDelete: (String) -> Unit) {
    val id = rememberSaveable { existing?.id ?: UUID.randomUUID().toString() }
    var name by rememberSaveable { mutableStateOf(existing?.name ?: "") }
    var location by rememberSaveable { mutableStateOf(existing?.location ?: "") }
    var colour by rememberSaveable { mutableLongStateOf(existing?.colour ?: 0xFFB7F397) }
    var icon by rememberSaveable { mutableStateOf(existing?.icon ?: SubjectIcon.NONE) }
    var manualIcon by rememberSaveable { mutableStateOf(existing != null) }
    var showIcons by remember { mutableStateOf(false) }
    var showCustomHex by remember { mutableStateOf(false) }
    var showPlusSheet by remember { mutableStateOf(false) }
    val entitled by AccountStatusStore.isPlusEntitled.collectAsStateWithLifecycle()
    val plugin = PlusRegistry.plugin
    val draft = listOf(name.trim(), location.trim(), colour, icon)
    val initial = remember { draft }
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    EditorSheet(if (existing == null) stringResource(R.string.library_add_subject) else stringResource(R.string.action_edit), onDismiss,
        confirm = { onSave(Subject(id, name.trim(), colour, icon, location.trim())) }, enabled = name.isNotBlank(), dirty = draft != initial) {
        val focus = LocalFocusManager.current
        val keyboard = LocalSoftwareKeyboardController.current
        val inputMode = LocalInputModeManager.current
        val done = KeyboardActions(onDone = { focus.clearFocus(); keyboard?.hide() })
        val textOptions = KeyboardOptions(imeAction = ImeAction.Done)
        OutlinedTextField(name, { name = it; if (!manualIcon) icon = suggestedSubjectIcon(it) }, label = { Text(stringResource(R.string.library_name)) }, singleLine = true, modifier = Modifier.fillMaxWidth(), keyboardOptions = textOptions, keyboardActions = done)
        OutlinedTextField(location, { location = it }, label = { Text(stringResource(R.string.library_default_location)) }, singleLine = true, modifier = Modifier.fillMaxWidth(), keyboardOptions = textOptions, keyboardActions = done)
        Text(stringResource(R.string.appearance_colour), style = MaterialTheme.typography.labelLarge)
        FlowRow(Modifier.selectableGroup(), horizontalArrangement = Arrangement.spacedBy(8.dp), verticalArrangement = Arrangement.spacedBy(8.dp)) {
            subjectColours.forEach { option ->
                val isSelected = colour == option.argb
                val scale by animateFloatAsState(if (isSelected) 1.08f else 1f, TempoMotion.fastSpatial(), label = "swatchScale")
                val swatchShape = when {
                    isSelected && expressive -> CachedExpressiveShapes.Cookie9Sided
                    isSelected -> RoundedCornerShape(14.dp)
                    else -> CircleShape
                }
                Surface(
                    onClick = { if (inputMode.inputMode == InputMode.Touch) focus.clearFocus(); keyboard?.hide(); colour = option.argb },
                    color = Color(option.argb),
                    shape = swatchShape,
                    modifier = Modifier
                        .graphicsLayer { scaleX = scale; scaleY = scale }
                        .semantics { contentDescription = "${option.name} subject colour"; selected = isSelected; role = Role.RadioButton },
                    border = BorderStroke(if (isSelected) 3.dp else 1.dp, subjectOutline(Color(option.argb), MaterialTheme.colorScheme.surface)),
                ) {
                    Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                        if (isSelected) Icon(Icons.Outlined.Check, null, tint = subjectForeground(Color(option.argb)))
                    }
                }
            }
            if (plugin.isPluginInstalled) {
                val isCustomActive = subjectColours.none { it.argb == colour }
                Surface(
                    onClick = {
                        if (inputMode.inputMode == InputMode.Touch) focus.clearFocus()
                        keyboard?.hide()
                        if (entitled) showCustomHex = true else showPlusSheet = true
                    },
                    color = if (isCustomActive) Color(colour) else MaterialTheme.colorScheme.surfaceContainerHigh,
                    shape = if (isCustomActive && expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape,
                    border = BorderStroke(
                        if (isCustomActive) 3.dp else 1.dp,
                        if (isCustomActive) subjectOutline(Color(colour), MaterialTheme.colorScheme.surface)
                        else MaterialTheme.colorScheme.outlineVariant,
                    ),
                    modifier = Modifier.semantics { contentDescription = "Custom HEX subject colour" },
                ) {
                    Box(Modifier.size(48.dp), contentAlignment = Alignment.Center) {
                        Icon(
                            if (entitled) Icons.Outlined.Colorize else Icons.Outlined.Lock,
                            contentDescription = null,
                            tint = if (isCustomActive) subjectForeground(Color(colour))
                            else MaterialTheme.colorScheme.onSurfaceVariant,
                            modifier = Modifier.size(20.dp),
                        )
                    }
                }
            }
        }
        Text(subjectColours.firstOrNull { it.argb == colour }?.name ?: stringResource(R.string.library_colour_custom), style = MaterialTheme.typography.bodySmall)
        if (!plugin.isPluginInstalled) {
            Text(
                "Custom HEX colours are available with Tempo Plus on Google Play and Tempo Web.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onSurfaceVariant,
            )
        }
        OutlinedButton(onClick = { focus.clearFocus(); keyboard?.hide(); showIcons = true }, modifier = Modifier.fillMaxWidth()) {
            Icon(icon.vector() ?: Icons.Outlined.GridView, null)
            Text(stringResource(R.string.library_icon_label, icon.label()), Modifier.padding(start = 12.dp))
        }
        if (!manualIcon && icon != SubjectIcon.NONE) Text(stringResource(R.string.library_icon_suggested), style = MaterialTheme.typography.bodySmall)
        if (existing != null) {
            if (sessionCount > 0) Text(stringResource(R.string.library_delete_warning, sessionCount), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.error)
            DeleteButton(stringResource(R.string.action_delete), { onDelete(id) })
        }
    }
    if (showIcons) IconPicker(icon, { showIcons = false }, { icon = it; manualIcon = true; showIcons = false })
    if (showCustomHex && plugin.isPluginInstalled) {
        plugin.CustomHexPickerSheet(
            initialArgb = colour,
            title = "Custom subject colour",
            onPick = { picked ->
                colour = picked
                showCustomHex = false
            },
            onDismiss = { showCustomHex = false },
        )
    }
    if (showPlusSheet) {
        TempoPlusUpgradeSheet(onDismiss = { showPlusSheet = false })
    }
}
