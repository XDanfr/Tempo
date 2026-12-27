package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.widthIn
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Check
import androidx.compose.material.icons.outlined.Close
import androidx.compose.material.icons.outlined.Info
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.SnackbarDuration
import androidx.compose.material3.SnackbarHost
import androidx.compose.material3.SnackbarHostState
import androidx.compose.material3.SnackbarResult
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import androidx.compose.runtime.getValue
import androidx.compose.runtime.remember
import androidx.compose.runtime.rememberUpdatedState
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.text.style.TextOverflow
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.Feedback
import cc.xdan.tempo.R
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.design.rememberTempoHaptics
import cc.xdan.tempo.model.ExpressiveFeel

/** Text shown for a piece of feedback, and the action it offers. */
internal fun Feedback.presentation(): Pair<String, String?> = when (this) {
    is Feedback.Changed -> label to "Undo"
    is Feedback.Undone -> "Undone: $label" to "Redo"
    is Feedback.Info -> text to null
}

/**
 * Shows one expressive floating pill snackbar at a time for committed actions. A newer piece of
 * feedback replaces the visible one. Undo/Redo carry the history revision they describe, and
 * timing out or closing the snackbar never erases history: the top-bar menu still offers Undo and Redo.
 */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun FeedbackHost(feedback: Feedback?, undo: (Int) -> Unit, redo: (Int) -> Unit, dismiss: (Long) -> Unit, modifier: Modifier = Modifier) {
    val context = LocalContext.current
    val host = remember { SnackbarHostState() }
    val haptics = rememberTempoHaptics()
    val latestUndo by rememberUpdatedState(undo)
    val latestRedo by rememberUpdatedState(redo)
    val latestDismiss by rememberUpdatedState(dismiss)
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    LaunchedEffect(feedback?.id) {
        val shown = feedback ?: return@LaunchedEffect
        val (text, action) = when (shown) {
            is Feedback.Changed -> shown.label to context.getString(R.string.action_undo)
            is Feedback.Undone -> context.getString(R.string.feedback_undone_prefix, shown.label) to context.getString(R.string.action_redo)
            is Feedback.Info -> shown.text to null
        }
        if (shown !is Feedback.Info) haptics.confirm()
        // Actionable snackbars stay longer; Material extends them further for accessibility services.
        val result = host.showSnackbar(text, actionLabel = action, withDismissAction = true,
            duration = if (action != null) SnackbarDuration.Long else SnackbarDuration.Short)
        if (result == SnackbarResult.ActionPerformed) when (shown) {
            is Feedback.Changed -> latestUndo(shown.revision)
            is Feedback.Undone -> latestRedo(shown.revision)
            is Feedback.Info -> Unit
        }
        latestDismiss(shown.id)
    }
    SnackbarHost(host, modifier) { data ->
        val actionLabel = data.visuals.actionLabel
        Surface(
            shape = RoundedCornerShape(if (expressive) 28.dp else 18.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHighest,
            contentColor = MaterialTheme.colorScheme.onSurface,
            shadowElevation = 8.dp,
            border = BorderStroke(1.dp, MaterialTheme.colorScheme.primary.copy(alpha = 0.40f)),
            modifier = Modifier.widthIn(max = 520.dp).fillMaxWidth(),
        ) {
            Row(
                Modifier.fillMaxWidth().padding(start = 10.dp, end = 8.dp, top = 8.dp, bottom = 8.dp),
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) MaterialShapes.Cookie6Sided.toShape() else CircleShape,
                    containerColor = MaterialTheme.colorScheme.primary.copy(alpha = 0.22f),
                    contentColor = MaterialTheme.colorScheme.primary,
                    size = 30.dp,
                ) {
                    Icon(
                        if (actionLabel != null) Icons.Outlined.Check else Icons.Outlined.Info,
                        null,
                        Modifier.size(17.dp),
                    )
                }
                Text(
                    data.visuals.message,
                    style = TempoEmphasizedType.labelEmphasized,
                    maxLines = 2,
                    overflow = TextOverflow.Ellipsis,
                    modifier = Modifier.weight(1f),
                )
                if (actionLabel != null) {
                    ExpressiveSurface(
                        onClick = { data.performAction() },
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.primary,
                        contentColor = MaterialTheme.colorScheme.onPrimary,
                    ) {
                        Text(
                            actionLabel,
                            style = TempoEmphasizedType.labelEmphasized,
                            maxLines = 1,
                            modifier = Modifier.padding(horizontal = 14.dp, vertical = 7.dp),
                        )
                    }
                }
                if (data.visuals.withDismissAction) {
                    ExpressiveSurface(
                        onClick = { data.dismiss() },
                        shape = CircleShape,
                        color = MaterialTheme.colorScheme.surfaceContainerHigh,
                        contentColor = MaterialTheme.colorScheme.onSurfaceVariant,
                        modifier = Modifier.size(30.dp),
                    ) {
                        Box(contentAlignment = Alignment.Center) {
                            Icon(Icons.Outlined.Close, "Dismiss", Modifier.size(16.dp))
                        }
                    }
                }
            }
        }
    }
}
