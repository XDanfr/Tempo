package cc.xdan.tempo.plus

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.Composable
import androidx.compose.runtime.LaunchedEffect
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow

/**
 * Default open-source implementation used by the `standard` build and whenever the private
 * `plus/android/` plugin is absent or disabled with `-PtempoDisablePlus=true`.
 */
object OssPlusPlugin : TempoPlusPlugin {
    private val emptyString = MutableStateFlow<String?>(null)
    private val falseFlow = MutableStateFlow(false)

    override val isPluginInstalled: Boolean = false
    override val supportsPlayBilling: Boolean = false
    override val priceLabel: StateFlow<String?> = emptyString.asStateFlow()
    override val qaOverrideActive: StateFlow<Boolean> = falseFlow.asStateFlow()

    override suspend fun initialize(context: Context) = Unit

    override suspend fun purchasePlus(activity: Activity): Result<String> =
        Result.failure(IllegalStateException("Tempo Plus isn't included in this open-source build."))

    override suspend fun queryExistingPlayPurchases(context: Context): Result<List<String>> =
        Result.success(emptyList())

    override fun activeLauncherIconPalette(context: Context): LauncherIconPalette? = null

    @Composable
    override fun CustomHexPickerSheet(
        initialArgb: Long,
        title: String,
        onPick: (Long) -> Unit,
        onDismiss: () -> Unit,
    ) {
        LaunchedEffect(Unit) { onDismiss() }
    }

    @Composable
    override fun PlusOnboardingSheet(config: PlusOnboardingSheetConfig) {
        LaunchedEffect(Unit) { config.onDismiss() }
    }

    @Composable
    override fun AppIconPickerSheet(onDismiss: () -> Unit) {
        LaunchedEffect(Unit) { onDismiss() }
    }

    @Composable
    override fun ProfileThemeSheet(config: ProfileThemeSheetConfig) {
        LaunchedEffect(Unit) { config.onDismiss() }
    }

    @Composable
    override fun QaEntitlementControls(
        onRefresh: () -> Unit,
        onPreviewOnboarding: () -> Unit,
    ) = Unit

    override fun plusFeatures(): List<PlusFeatureSummary> = defaultPlusFeatures()

    override fun qaOverrideMode(context: Context): QaOverrideMode = QaOverrideMode.AUTO
}

fun defaultPlusFeatures(): List<PlusFeatureSummary> = listOf(
    PlusFeatureSummary(
        id = "hex_themes",
        title = "Custom HEX themes & subject colours",
        description = "Pick any exact brand, school, or aesthetic colour for your whole app and subjects.",
    ),
    PlusFeatureSummary(
        id = "profile_themes",
        title = "Profile themes & avatar shapes",
        description = "Style your You tab with its own colour palette and sculpted avatar shape.",
    ),
    PlusFeatureSummary(
        id = "seasonal_anytime",
        title = "Holiday seasonal themes anytime",
        description = "Unlock New Year's, Valentine's, St. Patrick's, Easter, Halloween, Bonfire & Christmas year-round.",
    ),
    PlusFeatureSummary(
        id = "assignments",
        title = "Homework & assignments",
        description = "Track deadlines, overdue items, subject chips, and completion notes right inside Tempo.",
    ),
    PlusFeatureSummary(
        id = "ics_sync",
        title = ".ics calendar sync",
        description = "Import and export recurring sessions and open assignments with Google, Apple & Outlook calendars.",
    ),
    PlusFeatureSummary(
        id = "exports_widgets",
        title = "Landscape PNG & widget options",
        description = "Export 1920×1080 dotted time-grids, holiday palettes, custom HEX widget accents & free-friends filter.",
    ),
    PlusFeatureSummary(
        id = "launcher_icons",
        title = "21 custom launcher icons",
        description = "Tempo-branded Plus badges, Gift Wrap, Xmas Tree, Pumpkin, St. Patrick's, Easter, Bonfire, New Year's, Valentine's & theme colours.",
    ),
    PlusFeatureSummary(
        id = "supporter_badge",
        title = "Opt-in + supporter badge",
        description = "Show a solid-tonal Tempo Plus + medallion next to your name (toggleable anytime).",
    ),
    PlusFeatureSummary(
        id = "upcoming",
        title = "Wear OS companion",
        description = "Glanceable wrist timetable included in Tempo Plus when it ships.",
        comingSoon = true,
    ),
)
