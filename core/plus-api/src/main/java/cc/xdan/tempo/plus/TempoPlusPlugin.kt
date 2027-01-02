package cc.xdan.tempo.plus

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.Composable
import cc.xdan.tempo.model.Appearance
import kotlinx.coroutines.flow.StateFlow

enum class QaOverrideMode { AUTO, FORCE_ON, FORCE_OFF }

data class ProfileThemeSheetConfig(
    val appearance: Appearance,
    val onUpdateAppearance: (Appearance) -> Unit,
    val onDismiss: () -> Unit,
    val profileName: String = "",
    val handle: String? = null,
    val level: Int = 1,
    val xpLabel: String = "",
    val showBadge: Boolean = false,
    val isPreview: Boolean = false,
    val onGetPlus: (() -> Unit)? = null,
)

data class PlusOnboardingSheetConfig(
    val appearance: Appearance,
    val onUpdateAppearance: (Appearance) -> Unit,
    val onToggleBadge: (Boolean) -> Unit,
    val showBadge: Boolean,
    val onDismiss: () -> Unit,
    val profileName: String = "",
    val handle: String? = null,
    val level: Int = 1,
    val xpLabel: String = "",
    val onOpenAssignments: (() -> Unit)? = null,
    val onOpenIcsSync: (() -> Unit)? = null,
    val onOpenPngExport: (() -> Unit)? = null,
    val onOpenProfileTheme: (() -> Unit)? = null,
    val onOpenAppIcon: (() -> Unit)? = null,
)

data class LauncherIconPalette(
    val backingArgb: Long,
    val primaryBarArgb: Long,
    val secondaryBarArgb: Long,
)

/**
 * Clean open-source seam implemented by `OssPlusPlugin` in the public repo and
 * `cc.xdan.tempo.plus.play.PlayPlusPlugin` inside the private `plus/android/` plugin.
 */
interface TempoPlusPlugin {
    val isPluginInstalled: Boolean
    val supportsPlayBilling: Boolean
    val priceLabel: StateFlow<String?>
    val qaOverrideActive: StateFlow<Boolean>

    suspend fun initialize(context: Context)

    suspend fun purchasePlus(activity: Activity): Result<String>

    suspend fun queryExistingPlayPurchases(context: Context): Result<List<String>>

    fun activeLauncherIconPalette(context: Context): LauncherIconPalette?

    @Composable
    fun CustomHexPickerSheet(
        initialArgb: Long,
        title: String,
        onPick: (Long) -> Unit,
        onDismiss: () -> Unit,
    )

    @Composable
    fun PlusOnboardingSheet(config: PlusOnboardingSheetConfig)

    @Composable
    fun AppIconPickerSheet(onDismiss: () -> Unit)

    @Composable
    fun ProfileThemeSheet(config: ProfileThemeSheetConfig)

    @Composable
    fun QaEntitlementControls(
        onRefresh: () -> Unit,
        onPreviewOnboarding: () -> Unit,
    )

    fun plusFeatures(): List<PlusFeatureSummary>

    fun qaOverrideMode(context: Context): QaOverrideMode = QaOverrideMode.AUTO

    fun isQaOverrideEnabled(context: Context): Boolean = qaOverrideMode(context) == QaOverrideMode.FORCE_ON
}
