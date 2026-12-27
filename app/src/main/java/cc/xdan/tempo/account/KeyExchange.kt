package cc.xdan.tempo.account

import android.content.Context
import android.util.Log
import cc.xdan.tempo.data.IdentityCrypto
import cc.xdan.tempo.data.ShareCrypto

/**
 * Proactive key-exchange reconciler (identity-key plan §5.4), mirroring web
 * `keyExchange.ts`. Collects sealed key wraps addressed to me, applies them
 * only where a key is missing (never overwriting an existing key), acks the
 * applied/already-held and structurally invalid ones (well-formed but
 * undecryptable wraps are left in the mailbox, not destroyed), then
 * distributes my profile key to friends and group keys to group
 * members who have published an identity key. This is the repair mechanism
 * for handle-added friends, group members who joined on another device,
 * lost local stores, and the web inviter-key asymmetry: friend-request
 * payloads are only a fast path, the reconciler deposits profile-key wraps
 * in BOTH directions after acceptance regardless of whether a payload
 * decrypted.
 *
 * Sent-markers and identity-key pins are device-local in the dedicated
 * `key-exchange` prefs file — deliberately NOT in the `friends`/`groups`
 * prefs, whose raw export/import would sync them to other devices and could
 * suppress a needed resend. Everything here is best-effort and tolerant of
 * an old server (404 / absent fields = identity exchange unavailable, retry
 * on a later run). Key material and sealed blobs are never logged.
 */
object KeyExchange {
    data class Result(
        /** Old server / identity endpoints missing: today's behaviour, retry later. */
        val unavailable: Boolean = false,
        /** Throttled (a run just happened), already in flight, or vault locked. */
        val skipped: Boolean = false,
        val appliedProfileKeys: Int = 0,
        val appliedGroupKeys: Int = 0,
        val deposited: Int = 0,
        /** Account ids whose published identity key changed vs the pinned one.
         *  Auto-wrapping to them is refused until a future key-change flow. */
        val pinningWarnings: List<String> = emptyList(),
    ) {
        val applied: Int get() = appliedProfileKeys + appliedGroupKeys
    }

    private const val SENT_MARKER_TTL_MS = 30L * 86_400_000L
    internal const val BACKGROUND_MIN_RUN_INTERVAL_MS = 15L * 60_000L
    private const val MAX_BATCH = 50
    private const val LAST_RUN_PREFIX = "lastRunAt:"

    private val lastRunAt = mutableMapOf<String, Long>()
    private val inFlight = mutableSetOf<String>()

    private fun prefs(context: Context) = context.getSharedPreferences("key-exchange", Context.MODE_PRIVATE)

    internal fun resetThrottleForTests() {
        synchronized(inFlight) {
            lastRunAt.clear()
            inFlight.clear()
        }
    }

    fun clearThrottle(context: Context, accountId: String? = null) {
        synchronized(inFlight) {
            if (accountId == null) lastRunAt.clear() else lastRunAt.remove(accountId)
        }
        val p = prefs(context)
        if (accountId == null) {
            p.edit().apply {
                p.all.keys.filter { it.startsWith(LAST_RUN_PREFIX) }.forEach { remove(it) }
            }.apply()
        } else {
            p.edit().remove("$LAST_RUN_PREFIX$accountId").apply()
        }
    }

    /** Generic warning only — never key material or sealed blobs. Guarded so
     *  plain JVM unit tests (no Android Log) don't fail on a warning. */
    private fun warnLog(message: String) {
        runCatching { Log.w("Tempo", message) }
    }

    /**
     * Dependencies of the reconciler core, split out so unit tests can drive
     * it with in-memory stores and a fake mailbox (mirrors web
     * `KeyExchangeDeps`). Marker/pin maps are loaded whole and saved whole.
     */
    internal class Deps(
        val friendKeys: () -> Map<String, String>,
        val saveFriendKey: (String, String) -> Unit,
        val groupKeys: () -> Map<String, String>,
        val saveGroupKey: (String, String) -> Unit,
        val loadMarkers: () -> MutableMap<String, Long>,
        val saveMarkers: (Map<String, Long>) -> Unit,
        val loadPins: () -> MutableMap<String, String>,
        val savePins: (Map<String, String>) -> Unit,
        val getWraps: suspend () -> Accounts.GetWrapsResult,
        val postWraps: suspend (List<Accounts.OutgoingWrap>) -> Accounts.PostWrapsResult,
        val ackWrap: suspend (String) -> Boolean,
        val now: () -> Long = { System.currentTimeMillis() },
    )

    private fun markerKey(kind: String, toAccount: String, contextId: String, peerPub: String): String =
        "$kind|$toAccount|$contextId|$peerPub"

    private fun deps(context: Context, account: SignedIn): Deps {
        val prefs = prefs(context)
        val sentPrefix = "sent:${account.accountId}|"
        val pinPrefix = "pin:${account.accountId}|"
        return Deps(
            friendKeys = { FriendStore.keys(context) },
            saveFriendKey = { id, key -> FriendStore.saveKey(context, id, key) },
            groupKeys = { GroupStore.keys(context) },
            saveGroupKey = { id, key -> GroupStore.saveKey(context, id, key) },
            loadMarkers = {
                val cutoff = System.currentTimeMillis() - SENT_MARKER_TTL_MS
                prefs.all.entries
                    .filter { it.key.startsWith(sentPrefix) && it.value is Long && (it.value as Long) > cutoff }
                    .associate { it.key.removePrefix(sentPrefix) to (it.value as Long) }
                    .toMutableMap()
            },
            saveMarkers = { markers ->
                prefs.edit().apply {
                    prefs.all.keys.filter { it.startsWith(sentPrefix) }.forEach { remove(it) }
                    markers.forEach { (k, ts) -> putLong(sentPrefix + k, ts) }
                }.apply()
            },
            loadPins = {
                prefs.all.entries
                    .filter { it.key.startsWith(pinPrefix) && it.value is String }
                    .associate { it.key.removePrefix(pinPrefix) to (it.value as String) }
                    .toMutableMap()
            },
            savePins = { pins ->
                prefs.edit().apply {
                    prefs.all.keys.filter { it.startsWith(pinPrefix) }.forEach { remove(it) }
                    pins.forEach { (k, pub) -> putString(pinPrefix + k, pub) }
                }.apply()
            },
            getWraps = { Accounts.getKeyWraps(account) },
            postWraps = { Accounts.postKeyWraps(account, it) },
            ackWrap = { Accounts.ackKeyWrap(account, it) },
        )
    }

    /**
     * Deposit one profile-key wrap to a friend (accept fast path). Applies
     * the same pinning and 30-day sent-marker rules as the reconciler, so
     * the two paths never double-send and a failed deposit is retried by the
     * reconciler. Accepting a friend request passes [force] to deposit past
     * the sent-marker: markers survive unfriend/re-add, but the recipient's
     * stored key does not (unfriending deletes it), so a marker must not
     * suppress the re-deposit. Never throws; never runs with a locked vault.
     */
    suspend fun depositProfileKeyWrap(
        context: Context,
        account: SignedIn,
        toAccount: String,
        toIdentityPub: String?,
        force: Boolean = false,
    ): Boolean {
        val vaultKey = account.vaultKey ?: return false
        if (!IdentityCrypto.isValidKeyB64(toIdentityPub) || toAccount == account.accountId) return false
        return runCatching {
            depositProfileKeyWrap(
                account.accountId, vaultKey, toAccount, toIdentityPub!!, deps(context, account), force,
            )
        }.getOrDefault(false)
    }

    internal suspend fun depositProfileKeyWrap(
        accountId: String,
        vaultKey: String,
        toAccount: String,
        toIdentityPub: String,
        deps: Deps,
        force: Boolean = false,
    ): Boolean {
        if (!IdentityCrypto.isValidKeyB64(toIdentityPub) || toAccount == accountId) return false
        val pins = deps.loadPins()
        if (pins[toAccount] != null && pins[toAccount] != toIdentityPub) {
            warnLog("A friend's identity key changed; not auto-wrapping keys to them.")
            return false
        }
        val markers = pruneMarkers(deps.loadMarkers(), deps.now())
        val mk = markerKey(IdentityCrypto.KIND_PROFILE_KEY, toAccount, "", toIdentityPub)
        if (markers.containsKey(mk) && !force) return true // already deposited within the marker window
        val blob = runCatching {
            IdentityCrypto.sealKey(
                toIdentityPub, IdentityCrypto.KIND_PROFILE_KEY, accountId, toAccount, "",
                ShareCrypto.profileKey(vaultKey),
            )
        }.getOrNull() ?: return false
        val posted = deps.postWraps(
            listOf(Accounts.OutgoingWrap(toAccount, IdentityCrypto.KIND_PROFILE_KEY, "", blob)),
        )
        if (posted.unavailable || posted.accepted?.firstOrNull() != true) return false
        markers[mk] = deps.now()
        pins[toAccount] = toIdentityPub
        runCatching { deps.saveMarkers(markers) }
        runCatching { deps.savePins(pins) }
        return true
    }

    /**
     * Forget sent-markers and the identity pin for a peer (unfriend/decline).
     * Without this, re-adding the same person within 30 days never re-deposits
     * keys the recipient deleted when the friendship ended. Best-effort; the
     * reconciler's marker pruning is the backstop if this is skipped.
     */
    fun clearKeyExchangeStateForPeer(context: Context, account: SignedIn, peerAccountId: String) {
        runCatching { clearKeyExchangeStateForPeer(peerAccountId, deps(context, account)) }
    }

    internal fun clearKeyExchangeStateForPeer(peerAccountId: String, deps: Deps) {
        runCatching {
            val markers = deps.loadMarkers()
            val before = markers.size
            // Marker keys are "kind|toAccount|contextId|peerPub".
            markers.keys.removeAll { it.split("|").getOrNull(1) == peerAccountId }
            if (markers.size != before) runCatching { deps.saveMarkers(markers) }
            val pins = deps.loadPins()
            if (pins.remove(peerAccountId) != null) runCatching { deps.savePins(pins) }
        }
    }

    private fun pruneMarkers(markers: MutableMap<String, Long>, now: Long): MutableMap<String, Long> {
        val cutoff = now - SENT_MARKER_TTL_MS
        markers.entries.removeAll { it.value <= cutoff }
        return markers
    }

    /**
     * Run the reconciler after fetching friends/groups. Best-effort: never
     * throws, never blocks UI. Throttled per account (in-flight dedupe + a
     * persisted minimum interval across cold starts); pass [force] for
     * foreground user-initiated refreshes or after events like accepting a
     * friend request or joining a group. Never runs with a locked vault:
     * without the vault key there is no identity seed to collect with and
     * nothing correct to distribute.
     */
    suspend fun run(
        context: Context,
        account: SignedIn,
        friends: List<Accounts.Person>,
        groups: List<Accounts.Group>,
        force: Boolean = false,
        nowMs: () -> Long = { System.currentTimeMillis() },
    ): Result {
        val vaultKey = account.vaultKey ?: return Result(skipped = true)
        val p = prefs(context)
        val runKey = "$LAST_RUN_PREFIX${account.accountId}"
        val now = nowMs()
        synchronized(inFlight) {
            if (account.accountId in inFlight) return Result(skipped = true)
            if (!force) {
                val memLast = lastRunAt[account.accountId] ?: 0L
                val persistedLast = p.getLong(runKey, 0L)
                val last = maxOf(memLast, persistedLast)
                val elapsed = now - last
                if (last > 0L && elapsed in 0 until BACKGROUND_MIN_RUN_INTERVAL_MS) {
                    lastRunAt[account.accountId] = last
                    return Result(skipped = true)
                }
            }
            inFlight.add(account.accountId)
            lastRunAt[account.accountId] = now
        }
        p.edit().putLong(runKey, now).apply()
        try {
            return runCatching {
                runInner(account.accountId, vaultKey, friends, groups, deps(context, account))
            }.getOrDefault(Result())
        } finally {
            synchronized(inFlight) { inFlight.remove(account.accountId) }
        }
    }

    internal suspend fun runInner(
        accountId: String,
        vaultKey: String,
        friends: List<Accounts.Person>,
        groups: List<Accounts.Group>,
        deps: Deps,
    ): Result {
        var appliedProfileKeys = 0
        var appliedGroupKeys = 0
        var deposited = 0
        val pinningWarnings = mutableListOf<String>()

        val seed = IdentityCrypto.identitySeed(vaultKey)
        val friendKeys = deps.friendKeys().toMutableMap()
        val groupKeys = deps.groupKeys().toMutableMap()

        // ---- Collect: apply only if missing. Ack applied/already-held and
        // structurally invalid wraps; leave well-formed-but-undecryptable
        // wraps in the mailbox (acking would destroy the only copy while
        // the sender's marker suppresses re-deposit). The server only
        // accepts wraps between friends / co-members, so no extra
        // relationship check against a possibly stale local snapshot here.
        val collected = runCatching { deps.getWraps() }.getOrNull()
        if (collected != null) {
            if (collected.unavailable) return Result(unavailable = true)
            if (collected.rateLimited) return Result()
            for (wrap in collected.wraps) {
                // Structural garbage can never become valid: ack it away.
                val structurallyValid =
                    (wrap.kind == IdentityCrypto.KIND_PROFILE_KEY && wrap.contextId.isEmpty()) ||
                        (wrap.kind == IdentityCrypto.KIND_GROUP_KEY && wrap.contextId.isNotEmpty())
                var ack = !structurallyValid
                if (structurallyValid) {
                    try {
                        val key = IdentityCrypto.openSealed(
                            seed, wrap.blob, wrap.kind, wrap.fromAccount, accountId, wrap.contextId,
                            groupId = wrap.contextId.takeIf { wrap.kind == IdentityCrypto.KIND_GROUP_KEY },
                        )
                        if (wrap.kind == IdentityCrypto.KIND_PROFILE_KEY) {
                            if (!friendKeys.containsKey(wrap.fromAccount)) {
                                deps.saveFriendKey(wrap.fromAccount, key)
                                friendKeys[wrap.fromAccount] = key
                                appliedProfileKeys++
                            }
                        } else if (!groupKeys.containsKey(wrap.contextId)) {
                            deps.saveGroupKey(wrap.contextId, key)
                            groupKeys[wrap.contextId] = key
                            appliedGroupKeys++
                        }
                        ack = true // applied, or already held
                    } catch (e: Exception) {
                        // A well-formed wrap that fails to open is left in
                        // the mailbox — acking it would destroy the only
                        // copy while the sender's 30-day marker suppresses
                        // any re-deposit. It expires server-side.
                        warnLog("Could not open a key wrap; leaving it for a later retry.")
                    }
                }
                if (ack) runCatching { deps.ackWrap(wrap.id) }
            }
        }

        // ---- Distribute: profile key to every friend with an identity key,
        // group keys to every co-member, at most once per (peer, key,
        // context) per 30 days. Proactive on purpose: the sender can't know
        // who is missing a key, and this is what guarantees both directions
        // after a friendship is accepted even if a request payload never
        // decrypted.
        val pins = deps.loadPins()
        val markers = pruneMarkers(deps.loadMarkers(), deps.now())
        // Prune markers for people/groups no longer in the snapshot:
        // unfriending deletes the recipient's stored key, so if they are
        // re-added the wrap must be deposited again rather than suppressed
        // for 30 days. (A stale/incomplete snapshot can only cause an extra
        // deposit, which is harmless: recipients apply only if missing.)
        val friendIds = friends.map { it.accountId }.toSet()
        val groupMemberPairs = groups.flatMap { g -> g.members.map { "${g.id}|${it.accountId}" } }.toSet()
        val markersBeforePrune = markers.size
        markers.keys.removeAll { key ->
            // Marker keys are "kind|toAccount|contextId|peerPub".
            val parts = key.split("|")
            val kind = parts.getOrNull(0)
            val toAccount = parts.getOrNull(1)
            val contextId = parts.getOrNull(2)
            when (kind) {
                IdentityCrypto.KIND_PROFILE_KEY -> toAccount !in friendIds
                IdentityCrypto.KIND_GROUP_KEY -> "$contextId|$toAccount" !in groupMemberPairs
                else -> true
            }
        }
        if (markers.size != markersBeforePrune) runCatching { deps.saveMarkers(markers) }

        data class Candidate(
            val toAccount: String,
            val peerPub: String,
            val kind: String,
            val contextId: String,
            val key: String,
        )

        val candidates = mutableListOf<Candidate>()
        val warned = mutableSetOf<String>()
        fun consider(candidate: Candidate) {
            if (candidate.toAccount == accountId || !IdentityCrypto.isValidKeyB64(candidate.peerPub)) return
            val pinned = pins[candidate.toAccount]
            if (pinned != null && pinned != candidate.peerPub) {
                if (warned.add(candidate.toAccount)) {
                    pinningWarnings += candidate.toAccount
                    warnLog("A contact's identity key changed; not auto-wrapping keys to them.")
                }
                return
            }
            if (markers.containsKey(markerKey(candidate.kind, candidate.toAccount, candidate.contextId, candidate.peerPub))) return
            if (candidates.any {
                    it.toAccount == candidate.toAccount && it.kind == candidate.kind &&
                        it.contextId == candidate.contextId
                }
            ) return
            candidates += candidate
        }

        val myProfileKey = ShareCrypto.profileKey(vaultKey)
        for (friend in friends) {
            friend.identityPub?.let { pub ->
                consider(Candidate(friend.accountId, pub, IdentityCrypto.KIND_PROFILE_KEY, "", myProfileKey))
            }
        }
        for (group in groups) {
            val groupKey = groupKeys[group.id] ?: continue
            for (member in group.members) {
                member.identityPub?.let { pub ->
                    consider(Candidate(member.accountId, pub, IdentityCrypto.KIND_GROUP_KEY, group.id, groupKey))
                }
            }
        }

        data class Outgoing(val wrap: Accounts.OutgoingWrap, val marker: String, val peerPub: String)

        val outgoing = mutableListOf<Outgoing>()
        for (candidate in candidates) {
            val blob = runCatching {
                IdentityCrypto.sealKey(
                    candidate.peerPub, candidate.kind, accountId, candidate.toAccount,
                    candidate.contextId, candidate.key,
                    groupId = candidate.contextId.takeIf { candidate.kind == IdentityCrypto.KIND_GROUP_KEY },
                )
            }.getOrNull()
            if (blob == null) {
                // e.g. small-order published key: skip without pinning or
                // marking, so a corrected key can still receive wraps later.
                warnLog("Could not seal a key wrap to a contact's identity key.")
                continue
            }
            outgoing += Outgoing(
                Accounts.OutgoingWrap(candidate.toAccount, candidate.kind, candidate.contextId, blob),
                markerKey(candidate.kind, candidate.toAccount, candidate.contextId, candidate.peerPub),
                candidate.peerPub,
            )
        }

        var unavailable = false
        var pinsDirty = false
        var markersDirty = false
        for (chunk in outgoing.chunked(MAX_BATCH)) {
            val posted = runCatching { deps.postWraps(chunk.map { it.wrap }) }.getOrNull()
                ?: break // transient: retry next run
            if (posted.unavailable) {
                unavailable = true
                break
            }
            val accepted = posted.accepted ?: break // transient / rate-limited
            chunk.forEachIndexed { index, outgoingWrap ->
                if (accepted.getOrNull(index) != true) return@forEachIndexed
                markers[outgoingWrap.marker] = deps.now()
                markersDirty = true
                if (!pins.containsKey(outgoingWrap.wrap.toAccount)) {
                    pins[outgoingWrap.wrap.toAccount] = outgoingWrap.peerPub
                    pinsDirty = true
                }
                deposited++
            }
        }
        if (markersDirty) runCatching { deps.saveMarkers(markers) }
        if (pinsDirty) runCatching { deps.savePins(pins) }

        return Result(
            unavailable = unavailable,
            appliedProfileKeys = appliedProfileKeys,
            appliedGroupKeys = appliedGroupKeys,
            deposited = deposited,
            pinningWarnings = pinningWarnings,
        )
    }
}
