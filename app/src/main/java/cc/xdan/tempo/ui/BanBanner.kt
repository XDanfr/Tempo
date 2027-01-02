package cc.xdan.tempo.ui

import android.content.Intent
import android.net.Uri
import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.layout.Arrangement
import androidx.compose.foundation.layout.Column
import androidx.compose.foundation.layout.Row
import androidx.compose.foundation.layout.Spacer
import androidx.compose.foundation.layout.fillMaxWidth
import androidx.compose.foundation.layout.padding
import androidx.compose.foundation.layout.size
import androidx.compose.foundation.layout.width
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.Email
import androidx.compose.material.icons.outlined.PauseCircleOutline
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.Icon
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.OutlinedButton
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalContext
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.ExpressiveFeel
import cc.xdan.tempo.plus.BanStatus
import java.text.DateFormat
import java.util.Date

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun BanBanner(
    ban: BanStatus,
    modifier: Modifier = Modifier,
) {
    if (!ban.active) return
    val context = LocalContext.current
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    val isFull = ban.scope == "full"
    val expiryText = ban.expiresAt?.let { millis ->
        "Until ${DateFormat.getDateInstance(DateFormat.MEDIUM).format(Date(millis))}"
    } ?: "Permanent"

    Surface(
        modifier = modifier.fillMaxWidth(),
        shape = RoundedCornerShape(if (expressive) 26.dp else 20.dp),
        color = MaterialTheme.colorScheme.errorContainer.copy(alpha = 0.65f),
        contentColor = MaterialTheme.colorScheme.onErrorContainer,
        border = BorderStroke(1.dp, MaterialTheme.colorScheme.error.copy(alpha = 0.3f)),
    ) {
        Column(
            Modifier.fillMaxWidth().padding(16.dp),
            verticalArrangement = Arrangement.spacedBy(8.dp),
        ) {
            Row(
                verticalAlignment = Alignment.CenterVertically,
                horizontalArrangement = Arrangement.spacedBy(10.dp),
            ) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Cookie6Sided else CircleShape,
                    containerColor = MaterialTheme.colorScheme.error.copy(alpha = 0.16f),
                    contentColor = MaterialTheme.colorScheme.error,
                    size = 38.dp,
                ) {
                    Icon(Icons.Outlined.PauseCircleOutline, null, Modifier.size(20.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(
                        if (isFull) "Cloud & social features are paused" else "Social features are paused",
                        style = TempoEmphasizedType.titleEmphasized,
                    )
                    Text(
                        expiryText,
                        style = MaterialTheme.typography.labelSmall,
                        color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.8f),
                    )
                }
            }
            if (ban.reason.isNotBlank()) {
                Text(
                    ban.reason,
                    style = MaterialTheme.typography.bodySmall,
                    color = MaterialTheme.colorScheme.onErrorContainer,
                )
            }
            Text(
                "Your local timetables, .tempo.json exports, and account deletion remain completely accessible.",
                style = MaterialTheme.typography.bodySmall,
                color = MaterialTheme.colorScheme.onErrorContainer.copy(alpha = 0.82f),
            )
            OutlinedButton(
                onClick = {
                    val mail = Intent(Intent.ACTION_SENDTO, Uri.parse("mailto:support@xdan.cc")).apply {
                        putExtra(Intent.EXTRA_SUBJECT, "Tempo account appeal")
                    }
                    runCatching { context.startActivity(mail) }
                },
                shape = CircleShape,
            ) {
                Icon(Icons.Outlined.Email, null, Modifier.size(16.dp))
                Spacer(Modifier.width(6.dp))
                Text("Appeal via support@xdan.cc")
            }
        }
    }
}
