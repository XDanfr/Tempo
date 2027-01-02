package cc.xdan.tempo.plus

import android.app.Activity
import android.content.Context
import cc.xdan.tempo.BuildConfig
import cc.xdan.tempo.account.AccountStore
import cc.xdan.tempo.account.SignedIn
import kotlinx.coroutines.flow.MutableStateFlow
import kotlinx.coroutines.flow.StateFlow
import kotlinx.coroutines.flow.asStateFlow
import org.json.JSONArray
import org.json.JSONObject

/**
 * Holds the latest verified server-side [AccountStatus] (Plus entitlement, badges, ban state)
 * and fail-closed [isPlusEntitled] flag.
 *
 * Fail-closed guarantee: cached preferences restore badges/ban cleanly offline, while `plus.active`
 * is only treated as true when previously verified from Tempo's server/Play Billing or when a
 * debuggable QA build enables its local QA override.
 */
object AccountStatusStore {
    private const val PREFS = "account_status"
    private const val KEY_JSON = "cached_status_json"
    private const val KEY_PLUS_ONBOARDING_SEEN = "plus_onboarding_seen"
    private const val PLUS_PRODUCT_ID = "tempo_plus_lifetime"

    private val _status = MutableStateFlow(AccountStatus())
    val status: StateFlow<AccountStatus> = _status.asStateFlow()

    private val _isPlusEntitled = MutableStateFlow(false)
    val isPlusEntitled: StateFlow<Boolean> = _isPlusEntitled.asStateFlow()

    private val _effectiveBadges = MutableStateFlow<List<String>>(emptyList())
    val effectiveBadges: StateFlow<List<String>> = _effectiveBadges.asStateFlow()

    private val _showPlusOnboarding = MutableStateFlow(false)
    val showPlusOnboarding: StateFlow<Boolean> = _showPlusOnboarding.asStateFlow()

    private val _busy = MutableStateFlow(false)
    val busy: StateFlow<Boolean> = _busy.asStateFlow()

    private val _message = MutableStateFlow<String?>(null)
    val message: StateFlow<String?> = _message.asStateFlow()

    @Volatile
    private var lastVerifiedServerActive: Boolean = false

    private fun prefs(context: Context) =
        context.applicationContext.getSharedPreferences(PREFS, Context.MODE_PRIVATE)

    fun clearMessage() {
        _message.value = null
    }

    fun openPlusOnboarding() {
        _showPlusOnboarding.value = true
    }

    fun dismissPlusOnboarding(context: Context) {
        prefs(context).edit().putBoolean(KEY_PLUS_ONBOARDING_SEEN, true).apply()
        _showPlusOnboarding.value = false
    }

    private fun hasSeenOnboarding(context: Context): Boolean =
        prefs(context).getBoolean(KEY_PLUS_ONBOARDING_SEEN, false)

    private fun updateServerStatus(context: Context, fetched: AccountStatus) {
        val prevServerActive = lastVerifiedServerActive
        val nextServerActive = fetched.plus.active && fetched.plus.verified
        _status.value = fetched
        lastVerifiedServerActive = nextServerActive
        persist(context, fetched)
        recomputeEntitled(context)
        if (!prevServerActive && nextServerActive && !hasSeenOnboarding(context)) {
            _showPlusOnboarding.value = true
        }
    }

    /** Loads cached status from disk on startup and recalculates [isPlusEntitled] and [effectiveBadges]. */
    fun restore(context: Context) {
        val account = AccountStore.current(context)
        if (account != null) {
            val raw = prefs(context).getString(KEY_JSON, null)
            val parsed = raw?.let { runCatching { AccountStatusClient.parseStatus(it, account.accountId) }.getOrNull() }
            if (parsed != null && parsed.accountId == account.accountId) {
                // Only treat cached Plus as active if it was explicitly verified.
                val verified = runCatching { JSONObject(raw).optJSONObject("plus")?.optBoolean("verified", false) == true }.getOrDefault(false)
                _status.value = parsed.copy(plus = parsed.plus.copy(active = parsed.plus.active && verified, verified = verified))
            } else {
                _status.value = AccountStatus(accountId = account.accountId)
            }
        } else {
            _status.value = AccountStatus()
        }
        lastVerifiedServerActive = _status.value.plus.active && _status.value.plus.verified
        recomputeEntitled(context)
    }

    fun recomputeEntitled(context: Context) {
        val qaMode = PlusRegistry.plugin.qaOverrideMode(context)
        val serverActive = _status.value.plus.active && _status.value.plus.verified
        val entitled = when (qaMode) {
            QaOverrideMode.FORCE_ON -> true
            QaOverrideMode.FORCE_OFF -> false
            QaOverrideMode.AUTO -> serverActive
        }
        _isPlusEntitled.value = entitled
        val nonPlus = _status.value.badges.filterNot { it == "plus" }
        val includePlus = entitled && (_status.value.plus.showBadge || qaMode == QaOverrideMode.FORCE_ON)
        _effectiveBadges.value = if (includePlus) nonPlus + "plus" else nonPlus
    }

    private fun persist(context: Context, status: AccountStatus) {
        val obj = JSONObject()
            .put("accountId", status.accountId)
            .put("handle", status.handle ?: JSONObject.NULL)
            .put("isAdmin", status.isAdmin)
            .put(
                "plus",
                JSONObject()
                    .put("active", status.plus.active)
                    .put("source", status.plus.source ?: JSONObject.NULL)
                    .put("grantedAt", status.plus.grantedAt ?: JSONObject.NULL)
                    .put("showBadge", status.plus.showBadge)
                    .put("seq", status.plus.seq ?: JSONObject.NULL)
                    .put("verified", status.plus.verified),
            )
            .put("badges", JSONArray(status.badges))
            .apply {
                status.ban?.let { ban ->
                    put(
                        "ban",
                        JSONObject()
                            .put("active", ban.active)
                            .put("scope", ban.scope)
                            .put("reason", ban.reason)
                            .put("expiresAt", ban.expiresAt ?: JSONObject.NULL),
                    )
                }
            }
        prefs(context).edit().putString(KEY_JSON, obj.toString()).apply()
    }

    fun clear(context: Context) {
        prefs(context).edit().remove(KEY_JSON).apply()
        _status.value = AccountStatus()
        lastVerifiedServerActive = false
        _message.value = null
        recomputeEntitled(context)
    }

    suspend fun refresh(context: Context, signedIn: SignedIn? = AccountStore.current(context)): AccountStatus {
        val account = signedIn ?: run {
            recomputeEntitled(context)
            return _status.value
        }
        return runCatching {
            val fetched = AccountStatusClient.fetchStatus(account)
            updateServerStatus(context, fetched)
            fetched
        }.getOrElse { err ->
            if (err.message == "Signed out") {
                AccountStore.clear(context)
            } else {
                recomputeEntitled(context)
            }
            _status.value
        }
    }

    suspend fun purchasePlus(activity: Activity): Result<AccountStatus> {
        val appContext = activity.applicationContext
        val account = AccountStore.current(appContext)
            ?: return Result.failure(IllegalStateException("Sign in to your Tempo account first so your purchase syncs everywhere."))
        if (!BuildConfig.PLAY_BILLING_ENABLED || !PlusRegistry.plugin.supportsPlayBilling) {
            return Result.failure(IllegalStateException("Google Play Billing isn't available in this build."))
        }
        _busy.value = true
        _message.value = null
        return try {
            val tokenResult = PlusRegistry.plugin.purchasePlus(activity)
            val token = tokenResult.getOrElse { err ->
                _message.value = err.message ?: "Purchase couldn't be completed."
                return Result.failure(err)
            }
            val updated = AccountStatusClient.verifyPlayPurchase(account, token, PLUS_PRODUCT_ID)
            updateServerStatus(appContext, updated)
            _message.value = if (updated.plus.active) "Tempo Plus is active. Thank you for supporting Tempo." else "Purchase received — refreshing status."
            Result.success(updated)
        } catch (e: Exception) {
            _message.value = e.message ?: "Couldn't verify your purchase right now. Try Restore purchases."
            Result.failure(e)
        } finally {
            _busy.value = false
        }
    }

    suspend fun claimSponsor(context: Context, githubUsername: String): Result<AccountStatus> {
        val appContext = context.applicationContext
        val account = AccountStore.current(appContext)
            ?: return Result.failure(IllegalStateException("Sign in to your Tempo account first so Tempo Plus syncs everywhere."))
        val clean = githubUsername.trim().removePrefix("@")
        if (clean.isEmpty()) {
            _message.value = "Enter your GitHub username first."
            return Result.failure(IllegalArgumentException("Enter your GitHub username first."))
        }
        _busy.value = true
        _message.value = null
        return try {
            val updated = AccountStatusClient.claimSponsor(account, clean)
            updateServerStatus(appContext, updated)
            _message.value = if (updated.plus.active) {
                "Tempo Plus unlocked via GitHub Sponsors. Thank you!"
            } else {
                "We couldn't confirm a sponsor entitlement for @$clean yet."
            }
            Result.success(updated)
        } catch (e: Exception) {
            _message.value = e.message ?: "Couldn't verify your GitHub Sponsor status right now."
            Result.failure(e)
        } finally {
            _busy.value = false
        }
    }

    suspend fun restorePurchases(context: Context): Result<AccountStatus> {
        val appContext = context.applicationContext
        val account = AccountStore.current(appContext)
            ?: return Result.failure(IllegalStateException("Sign in to your Tempo account to restore purchases."))
        _busy.value = true
        _message.value = null
        return try {
            val tokens = if (BuildConfig.PLAY_BILLING_ENABLED && PlusRegistry.plugin.supportsPlayBilling) {
                PlusRegistry.plugin.queryExistingPlayPurchases(appContext).getOrDefault(emptyList())
            } else {
                emptyList()
            }
            for (token in tokens) {
                runCatching { AccountStatusClient.verifyPlayPurchase(account, token, PLUS_PRODUCT_ID) }
            }
            val updated = AccountStatusClient.fetchStatus(account)
            updateServerStatus(appContext, updated)
            _message.value = if (updated.plus.active) {
                "Tempo Plus restored."
            } else if (tokens.isNotEmpty()) {
                "We found a Play purchase, but it couldn't be verified yet. Please try again shortly."
            } else {
                "No Tempo Plus purchase found for this account."
            }
            Result.success(updated)
        } catch (e: Exception) {
            _message.value = e.message ?: "Couldn't reach Tempo to restore purchases."
            Result.failure(e)
        } finally {
            _busy.value = false
        }
    }

    suspend fun setShowPlusBadge(context: Context, show: Boolean): Result<AccountStatus> {
        val appContext = context.applicationContext
        val account = AccountStore.current(appContext)
            ?: run {
                // Allow toggling cleanly locally when simulating in QA without a signed-in account.
                if (PlusRegistry.plugin.qaOverrideMode(appContext) == QaOverrideMode.FORCE_ON) {
                    _status.value = _status.value.copy(plus = _status.value.plus.copy(showBadge = show))
                    recomputeEntitled(appContext)
                    return Result.success(_status.value)
                }
                return Result.failure(IllegalStateException("Sign in to update your badge preference."))
            }
        _busy.value = true
        return try {
            val updated = AccountStatusClient.setShowBadge(account, show)
            _status.value = updated
            persist(appContext, updated)
            recomputeEntitled(appContext)
            Result.success(updated)
        } catch (e: Exception) {
            _message.value = e.message ?: "Couldn't update supporter badge setting."
            Result.failure(e)
        } finally {
            _busy.value = false
        }
    }
}
