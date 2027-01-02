package cc.xdan.tempo.plus

import android.app.Activity
import android.content.Context
import androidx.compose.runtime.Composable
import cc.xdan.tempo.model.Appearance
import kotlinx.coroutines.flow.StateFlow

enum class QaOverrideMode { AUTO, FORCE_ON, FORCE_OFF }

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

    @Composable
    fun CustomHexPickerSheet(
        initialArgb: Long,
        title: String,
        onPick: (Long) -> Unit,
        onDismiss: () -> Unit,
    )

    @Composable
    fun PlusOnboardingSheet(
        appearance: Appearance,
        onUpdateAppearance: (Appearance) -> Unit,
        onToggleBadge: (Boolean) -> Unit,
        showBadge: Boolean,
        onDismiss: () -> Unit,
        profileName: String = "",
        handle: String? = null,
        level: Int = 1,
        xpLabel: String = "",
        onOpenAssignments: (() -> Unit)? = null,
        onOpenIcsSync: (() -> Unit)? = null,
        onOpenPngExport: (() -> Unit)? = null,
    ) {}

    @Composable
    fun AppIconPickerSheet(onDismiss: () -> Unit) {}

    @Composable
    fun ProfileThemeSheet(
        appearance: Appearance,
        onUpdateAppearance: (Appearance) -> Unit,
        onDismiss: () -> Unit,
        profileName: String = "",
        handle: String? = null,
        level: Int = 1,
        xpLabel: String = "",
        showBadge: Boolean = false,
    ) {}

    @Composable
    fun QaEntitlementControls(
        onRefresh: () -> Unit,
        onPreviewOnboarding: () -> Unit = {},
    )

    fun plusFeatures(): List<PlusFeatureSummary>

    fun qaOverrideMode(context: Context): QaOverrideMode = QaOverrideMode.AUTO

    fun isQaOverrideEnabled(context: Context): Boolean = qaOverrideMode(context) == QaOverrideMode.FORCE_ON
}
