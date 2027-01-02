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
        title = "Seasonal themes & effects anytime",
        description = "Auto-themes in October & December stay free — unlock Winter, Halloween, Blossom & Solstice year-round.",
    ),
    PlusFeatureSummary(
        id = "launcher_icons",
        title = "Custom launcher icons",
        description = "8 themed Tempo icons including Ocean, Violet, Rose, Halloween, Winter, and Plus Gold.",
    ),
    PlusFeatureSummary(
        id = "supporter_badge",
        title = "Opt-in + supporter badge",
        description = "Show a vibrant Tempo Plus + medallion next to your name (toggleable anytime).",
    ),
    PlusFeatureSummary(
        id = "upcoming",
        title = "Future Plus perks included",
        description = "Extra export layouts, homework & assignments, .ics calendar sync, and Wear OS companion.",
        comingSoon = true,
    ),
)
