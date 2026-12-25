package cc.xdan.tempo.ui

import androidx.compose.foundation.BorderStroke
import androidx.compose.foundation.background
import androidx.compose.foundation.interaction.MutableInteractionSource
import androidx.compose.foundation.layout.Box
import androidx.compose.foundation.layout.size
import androidx.compose.material3.ExperimentalMaterial3ExpressiveApi
import androidx.compose.material3.MaterialShapes
import androidx.compose.material3.MaterialTheme
import androidx.compose.material3.Surface
import androidx.compose.material3.Text
import androidx.compose.material3.contentColorFor
import androidx.compose.material3.toShape
import androidx.compose.runtime.Composable
import androidx.compose.runtime.getValue
import androidx.compose.runtime.mutableIntStateOf
import androidx.compose.runtime.remember
import androidx.compose.runtime.setValue
import androidx.compose.ui.Alignment
import androidx.compose.ui.Modifier
import androidx.compose.ui.draw.clip
import androidx.compose.ui.draw.drawWithContent
import androidx.compose.ui.geometry.CornerRadius
import androidx.compose.ui.geometry.Offset
import androidx.compose.ui.geometry.Size
import androidx.compose.ui.graphics.Color
import androidx.compose.ui.graphics.PathEffect
import androidx.compose.ui.graphics.Shape
import androidx.compose.ui.graphics.drawscope.Stroke
import androidx.compose.ui.graphics.luminance
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.Dp
import androidx.compose.ui.unit.dp
import cc.xdan.tempo.design.pressScale
import cc.xdan.tempo.design.subjectForeground

/** Semantic teal accent used by Tempo Stitch redesign for live meet-up pins and shared free windows. */
@Composable
fun meetupTeal(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color(0xFF7DD3DB) else Color(0xFF006874)

/** Amber accent token for break & café badges on dark/light surfaces. */
@Composable
fun breakAmber(): Color =
    if (MaterialTheme.colorScheme.background.luminance() < 0.5f) Color(0xFFF5C77E) else Color(0xFF825500)

/** Dashed outline matching Stitch free-slot cards and dashed action rows. */
fun Modifier.dashedBorder(
    color: Color,
    cornerRadius: Dp = 20.dp,
    strokeWidth: Dp = 1.5.dp,
    dashLength: Dp = 6.dp,
    gapLength: Dp = 5.dp,
): Modifier = drawWithContent {
    drawContent()
    val inset = strokeWidth.toPx() / 2f
    drawRoundRect(
        color = color,
        topLeft = Offset(inset, inset),
        size = Size(size.width - inset * 2f, size.height - inset * 2f),
        cornerRadius = CornerRadius(cornerRadius.toPx()),
        style = Stroke(
            width = strokeWidth.toPx(),
            pathEffect = PathEffect.dashPathEffect(floatArrayOf(dashLength.toPx(), gapLength.toPx())),
        ),
    )
}

/** Static 9-sided scalloped initial badge matching Stitch's expressive silhouette. */
@OptIn(ExperimentalMaterial3ExpressiveApi::class)
@Composable
fun ScallopedInitial(
    name: String,
    size: Dp = 40.dp,
    containerColor: Color = personColour(name.ifBlank { "Tempo" }),
    contentColor: Color = subjectForeground(containerColor),
) {
    Box(
        Modifier
            .size(size)
            .clip(MaterialShapes.Cookie9Sided.toShape())
            .background(containerColor),
        contentAlignment = Alignment.Center,
    ) {
        Text(
            text = name.ifBlank { "T" }.take(1).uppercase(),
            style = if (size >= 52.dp) MaterialTheme.typography.headlineSmall else MaterialTheme.typography.titleMedium,
            fontWeight = FontWeight.Bold,
            color = contentColor,
        )
    }
}

/** Expressive tactile clickable Surface with shared spring pressScale feedback. */
@Composable
fun ExpressiveSurface(
    onClick: () -> Unit,
    modifier: Modifier = Modifier,
    enabled: Boolean = true,
    shape: Shape = androidx.compose.ui.graphics.RectangleShape,
    color: Color = MaterialTheme.colorScheme.surface,
    contentColor: Color = contentColorFor(color),
    border: BorderStroke? = null,
    content: @Composable () -> Unit,
) {
    val interaction = remember { MutableInteractionSource() }
    var shed by remember { mutableIntStateOf(0) }
    val catchSnow = color != Color.Transparent
    Surface(
        onClick = { shed++; onClick() },
        modifier = modifier
            .pressScale(interaction)
            .then(
                if (catchSnow) Modifier.seasonalSnowCap(
                    cornerInset = 18.dp,
                    maxHeight = 6.dp,
                    shedVersion = shed,
                    seedBias = shape.hashCode(),
                    catchChance = 0.62f,
                ) else Modifier
            ),
        enabled = enabled,
        shape = shape,
        color = color,
        contentColor = contentColor,
        border = border,
        interactionSource = interaction,
        content = content,
    )
}
