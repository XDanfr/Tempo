package cc.xdan.tempo.design

import androidx.compose.material3.Typography
import androidx.compose.ui.text.TextStyle
import androidx.compose.ui.text.font.Font
import androidx.compose.ui.text.font.FontFamily
import androidx.compose.ui.text.font.FontWeight
import androidx.compose.ui.unit.sp
import cc.xdan.tempo.core.designsystem.R

private val outfit = FontFamily(
    Font(R.font.outfit, FontWeight.Normal),
    Font(R.font.outfit_medium, FontWeight.Medium),
    Font(R.font.outfit_semibold, FontWeight.SemiBold),
    Font(R.font.outfit_bold, FontWeight.Bold),
)

private val base = Typography()

/**
 * Editorial Material 3 Expressive type scale: bold, tightly tracked display/headline
 * styles paired against clean Normal-weight body copy so emphasized moments truly pop.
 */
val TempoTypography = Typography(
    displayLarge = base.displayLarge.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 57.sp,
        lineHeight = 62.sp,
        letterSpacing = (-1.5).sp,
        fontFeatureSettings = "tnum",
    ),
    displayMedium = base.displayMedium.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 45.sp,
        lineHeight = 50.sp,
        letterSpacing = (-1.0).sp,
        fontFeatureSettings = "tnum",
    ),
    displaySmall = base.displaySmall.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 36.sp,
        lineHeight = 42.sp,
        letterSpacing = (-0.5).sp,
        fontFeatureSettings = "tnum",
    ),
    headlineLarge = base.headlineLarge.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 32.sp,
        lineHeight = 38.sp,
        letterSpacing = (-0.4).sp,
    ),
    headlineMedium = base.headlineMedium.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 28.sp,
        lineHeight = 34.sp,
        letterSpacing = (-0.2).sp,
    ),
    headlineSmall = base.headlineSmall.copy(
        fontFamily = outfit,
        fontWeight = FontWeight.SemiBold,
        fontSize = 24.sp,
        lineHeight = 30.sp,
    ),
    titleLarge = base.titleLarge.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
    titleMedium = base.titleMedium.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
    titleSmall = base.titleSmall.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
    bodyLarge = base.bodyLarge.copy(fontFamily = outfit, fontWeight = FontWeight.Normal),
    bodyMedium = base.bodyMedium.copy(fontFamily = outfit, fontWeight = FontWeight.Medium, fontSize = 14.sp, lineHeight = 20.sp),
    bodySmall = base.bodySmall.copy(fontFamily = outfit, fontWeight = FontWeight.Medium, fontSize = 12.5.sp, lineHeight = 17.sp),
    labelLarge = base.labelLarge.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
    labelMedium = base.labelMedium.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
    labelSmall = base.labelSmall.copy(fontFamily = outfit, fontWeight = FontWeight.SemiBold),
)

/**
 * Opt-in emphasized styles for hero moments, oversized tabular stats, active selections,
 * and countdowns (used selectively alongside baseline [TempoTypography]).
 */
object TempoEmphasizedType {
    val heroClock = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 52.sp,
        lineHeight = 54.sp,
        letterSpacing = (-2.0).sp,
        fontFeatureSettings = "tnum",
    )
    val heroStat = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 38.sp,
        lineHeight = 42.sp,
        letterSpacing = (-1.0).sp,
        fontFeatureSettings = "tnum",
    )
    val headlineEmphasized = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 26.sp,
        lineHeight = 32.sp,
        letterSpacing = (-0.3).sp,
    )
    val titleEmphasized = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 17.sp,
        lineHeight = 22.sp,
    )
    val labelEmphasized = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 14.sp,
        lineHeight = 20.sp,
        letterSpacing = 0.1.sp,
    )
    val eyebrow = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.Bold,
        fontSize = 11.sp,
        lineHeight = 16.sp,
        letterSpacing = 0.8.sp,
    )
    val tabularLabel = TextStyle(
        fontFamily = outfit,
        fontWeight = FontWeight.SemiBold,
        fontSize = 13.sp,
        lineHeight = 18.sp,
        fontFeatureSettings = "tnum",
    )
}
