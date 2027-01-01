package cc.xdan.tempo.ui

import androidx.compose.foundation.layout.*
import androidx.compose.foundation.shape.CircleShape
import androidx.compose.foundation.shape.RoundedCornerShape
import androidx.compose.material.icons.Icons
import androidx.compose.material.icons.outlined.FavoriteBorder
import androidx.compose.material.icons.outlined.PrivacyTip
import androidx.compose.material.icons.outlined.Schedule
import androidx.compose.material3.*
import androidx.compose.runtime.Composable
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.platform.LocalUriHandler
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.BuildConfig
import cc.xdan.tempo.R
import androidx.compose.ui.res.painterResource
import androidx.compose.ui.res.stringResource
import cc.xdan.tempo.design.LocalExpressiveFeel
import cc.xdan.tempo.design.TempoEmphasizedType
import cc.xdan.tempo.model.ExpressiveFeel

@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun AboutTempo() {
    val uri = LocalUriHandler.current
    val expressive = LocalExpressiveFeel.current == ExpressiveFeel.EXPRESSIVE
    Column(verticalArrangement = Arrangement.spacedBy(10.dp)) {
        Surface(
            shape = RoundedCornerShape(if (expressive) 24.dp else 18.dp),
            color = MaterialTheme.colorScheme.surfaceContainerHigh,
            modifier = Modifier.fillMaxWidth(),
        ) {
            Row(Modifier.padding(14.dp), verticalAlignment = Alignment.CenterVertically, horizontalArrangement = Arrangement.spacedBy(12.dp)) {
                ExpressiveShapeMedallion(
                    shape = if (expressive) CachedExpressiveShapes.Cookie9Sided else CircleShape,
                    containerColor = MaterialTheme.colorScheme.primaryContainer,
                    contentColor = MaterialTheme.colorScheme.onPrimaryContainer,
                    size = 44.dp,
                ) {
                    Icon(Icons.Outlined.Schedule, null, Modifier.size(22.dp))
                }
                Column(Modifier.weight(1f)) {
                    Text(stringResource(R.string.settings_about_author), style = TempoEmphasizedType.titleEmphasized)
                    Text(stringResource(R.string.about_tempo_version_axis, BuildConfig.VERSION_NAME), style = MaterialTheme.typography.bodySmall, color = MaterialTheme.colorScheme.onSurfaceVariant)
                }
            }
        }
        Row(Modifier.fillMaxWidth(), horizontalArrangement = Arrangement.spacedBy(8.dp)) {
            if (BuildConfig.SIDELOAD_UPDATES_ENABLED) {
                FilledTonalButton(onClick = { uri.openUri("https://github.com/sponsors/XDanfr") }, shape = CircleShape, modifier = Modifier.weight(1f).height(48.dp)) {
                    Icon(Icons.Outlined.FavoriteBorder, null, Modifier.size(18.dp))
                    Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.settings_sponsor), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
                }
            }
            OutlinedButton(onClick = { uri.openUri("https://github.com/XDanfr/Tempo") }, shape = CircleShape, modifier = Modifier.weight(1f).height(48.dp)) {
                Icon(painterResource(R.drawable.ic_github), null, Modifier.size(18.dp))
                Spacer(Modifier.width(6.dp)); Text(stringResource(R.string.about_github_btn), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
            }
        }
        OutlinedButton(
            onClick = { uri.openUri("https://xdan.cc/tempo/privacy/") },
            shape = CircleShape,
            modifier = Modifier.fillMaxWidth().height(48.dp),
        ) {
            Icon(Icons.Outlined.PrivacyTip, null, Modifier.size(18.dp))
            Spacer(Modifier.width(6.dp))
            Text(stringResource(R.string.settings_privacy), style = TempoEmphasizedType.labelEmphasized, maxLines = 1)
        }
    }
}
