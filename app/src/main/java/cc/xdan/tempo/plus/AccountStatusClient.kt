package cc.xdan.tempo.plus

import cc.xdan.tempo.account.AccountException
import cc.xdan.tempo.account.Accounts
import cc.xdan.tempo.account.SignedIn
import org.json.JSONArray
import org.json.JSONObject

/**
 * Talks to `tempo.xdan.cc/api/me/status`, `/api/me/entitlement/play`, and `/api/me/entitlement/badge`
 * using the exact same `Accounts.callJson` transport & `X-Tempo-Session` auth header.
 */
object AccountStatusClient {
    suspend fun fetchStatus(account: SignedIn): AccountStatus {
        val (code, body) = Accounts.callJson("GET", "/me/status", session = account.session)
        if (code == 401) throw AccountException("Signed out")
        if (code != 200) Accounts.fail(code, body)
        return parseStatus(body, fallbackAccountId = account.accountId)
    }

    suspend fun verifyPlayPurchase(account: SignedIn, purchaseToken: String, productId: String): AccountStatus {
        val payload = JSONObject()
            .put("purchaseToken", purchaseToken)
            .put("productId", productId)
        val (code, body) = Accounts.callJson("POST", "/me/entitlement/play", payload, session = account.session)
        if (code == 401) throw AccountException("Signed out")
        if (code != 200 && code != 201) Accounts.fail(code, body)
        return fetchStatus(account)
    }

    suspend fun setShowBadge(account: SignedIn, show: Boolean): AccountStatus {
        val payload = JSONObject().put("showBadge", show)
        val (code, body) = Accounts.callJson("PATCH", "/me/entitlement/badge", payload, session = account.session)
        if (code == 401) throw AccountException("Signed out")
        if (code != 200 && code != 204) Accounts.fail(code, body)
        return fetchStatus(account)
    }

    suspend fun claimSponsor(account: SignedIn, githubUsername: String): AccountStatus {
        val clean = githubUsername.trim().removePrefix("@")
        val payload = JSONObject().put("githubUsername", clean)
        val (code, body) = Accounts.callJson("POST", "/me/entitlement/sponsor", payload, session = account.session)
        if (code == 401) throw AccountException("Signed out")
        if (code != 200 && code != 201) Accounts.fail(code, body)
        return fetchStatus(account)
    }

    internal fun parseStatus(rawJson: String, fallbackAccountId: String = ""): AccountStatus {
        val j = JSONObject(rawJson)
        val accountId = j.optString("accountId").takeIf { it.isNotBlank() && it != "null" } ?: fallbackAccountId
        val handle = j.optString("handle").takeIf { it.isNotBlank() && it != "null" }
        val isAdmin = j.optBoolean("isAdmin", false)

        val plusObj = j.optJSONObject("plus")
        val plus = if (plusObj != null) {
            PlusEntitlement(
                active = plusObj.optBoolean("active", false),
                source = plusObj.optString("source").takeIf { it.isNotBlank() && it != "null" },
                grantedAt = plusObj.optLong("grantedAt").takeIf { it > 0L },
                showBadge = plusObj.optBoolean("showBadge", true),
                seq = if (plusObj.has("seq") && !plusObj.isNull("seq")) plusObj.optInt("seq") else null,
                verified = plusObj.optBoolean("active", false),
                isQaOverride = false,
            )
        } else {
            PlusEntitlement()
        }

        val badges = parseStringArray(j.optJSONArray("badges"))

        val banObj = j.optJSONObject("ban")
        val ban = if (banObj != null && banObj.optBoolean("active", false)) {
            BanStatus(
                active = true,
                scope = banObj.optString("scope").takeIf { it.isNotBlank() && it != "null" } ?: "social",
                reason = banObj.optString("reason").takeIf { it != "null" }.orEmpty(),
                expiresAt = if (banObj.has("expiresAt") && !banObj.isNull("expiresAt")) banObj.optLong("expiresAt").takeIf { it > 0L } else null,
            )
        } else {
            null
        }

        return AccountStatus(
            accountId = accountId,
            handle = handle,
            isAdmin = isAdmin,
            plus = plus,
            badges = badges,
            ban = ban,
        )
    }

    internal fun parseStringArray(arr: JSONArray?): List<String> {
        if (arr == null) return emptyList()
        return buildList {
            for (i in 0 until arr.length()) {
                val item = arr.optString(i).trim()
                if (item.isNotEmpty() && item != "null") add(item)
            }
        }
    }
}
