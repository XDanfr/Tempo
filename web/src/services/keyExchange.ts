import {
  identitySeed,
  isValidKeyB64,
  openSealed,
  profileKey,
  sealTo,
  SealedKeyKind,
} from "../core/crypto";
import { getMeta, setMeta } from "../storage/db";
import { apiRequest } from "./api";
import type { FriendPerson, GroupSnapshot } from "./social";
import { FriendStore, GroupStore } from "./social";

// Proactive key-exchange reconciler (plan §5.4). Collects sealed key wraps
// addressed to me, applies them only where a key is missing (never
// overwriting an existing key), acks them, then distributes my profile key
// to friends and group keys to group members who have published an identity
// key. This is the repair mechanism for handle-added friends, group members
// who joined on another device, lost local stores, and the web inviter-key
// asymmetry: friend-request payloads are only a fast path, the reconciler
// deposits profile-key wraps in BOTH directions after acceptance regardless
// of whether a payload decrypted.
//
// Sent-markers and identity-key pins are device-local in the `meta` store —
// deliberately NOT in the friends/groups stores, whose raw export/import
// would sync them to other devices and could suppress a needed resend.
// Everything here is best-effort and tolerant of an old server (404 / absent
// fields = identity exchange unavailable, retry on a later run). Key
// material and sealed blobs are never logged.

const SENT_MARKER_TTL_MS = 30 * 86_400_000;
const MIN_RUN_INTERVAL_MS = 5_000;
const MAX_BATCH = 50;

export interface KeyExchangeResult {
  /** Old server / identity endpoints missing: today's behaviour, retry later. */
  unavailable: boolean;
  /** Throttled (a run just happened) or already in flight. */
  skipped: boolean;
  appliedProfileKeys: number;
  appliedGroupKeys: number;
  deposited: number;
  /** Account ids whose published identity key changed vs the pinned one.
   *  Auto-wrapping to them is refused until a future key-change flow. */
  pinningWarnings: string[];
}

export interface KeyExchangeDeps {
  getMeta: <T>(key: string) => Promise<T | undefined>;
  setMeta: (key: string, value: unknown) => Promise<void>;
  friendKeys: () => Promise<Record<string, string>>;
  saveFriendKey: (accountId: string, key: string) => Promise<void>;
  groupKeys: () => Promise<Record<string, string>>;
  saveGroupKey: (groupId: string, key: string) => Promise<void>;
  now: () => number;
}

const defaultDeps: KeyExchangeDeps = {
  getMeta,
  setMeta,
  friendKeys: () => FriendStore.keys(),
  saveFriendKey: (accountId, key) => FriendStore.saveKey(accountId, key),
  groupKeys: () => GroupStore.keys(),
  saveGroupKey: (groupId, key) => GroupStore.saveKey(groupId, key),
  now: () => Date.now(),
};

interface OutgoingWrap {
  toAccount: string;
  kind: SealedKeyKind;
  contextId: string;
  blob: string;
  markerKey: string;
  peerPub: string;
}

const lastRunAt = new Map<string, number>();
const inFlight = new Map<string, Promise<KeyExchangeResult>>();

/** Test hook: clear run throttling between cases. */
export function __resetKeyExchangeThrottleForTests(): void {
  lastRunAt.clear();
  inFlight.clear();
}

function sentMarkersKey(accountId: string): string {
  return `key-exchange:sent:${accountId}`;
}

function pinsKey(accountId: string): string {
  return `key-exchange:pins:${accountId}`;
}

function markerKey(kind: SealedKeyKind, toAccount: string, contextId: string, peerPub: string): string {
  return `${kind}|${toAccount}|${contextId}|${peerPub}`;
}

async function loadRecord(
  deps: KeyExchangeDeps,
  key: string,
): Promise<Record<string, string>> {
  const value = await deps.getMeta<Record<string, string>>(key).catch(() => undefined);
  return value && typeof value === "object" ? { ...value } : {};
}

async function loadMarkers(
  deps: KeyExchangeDeps,
  accountId: string,
): Promise<Record<string, number>> {
  const value = await deps
    .getMeta<Record<string, number>>(sentMarkersKey(accountId))
    .catch(() => undefined);
  const markers: Record<string, number> = {};
  if (value && typeof value === "object") {
    const cutoff = deps.now() - SENT_MARKER_TTL_MS;
    for (const [k, ts] of Object.entries(value)) {
      if (typeof ts === "number" && ts > cutoff) markers[k] = ts;
    }
  }
  return markers;
}

/**
 * POST a batch of wraps. Returns per-wrap acceptance, "unavailable" for an
 * old server (404), or null for a transient failure (no markers recorded,
 * so a later run retries).
 */
async function postKeyWraps(
  wraps: OutgoingWrap[],
): Promise<boolean[] | "unavailable" | null> {
  let res;
  try {
    res = await apiRequest("/key-wraps", {
      method: "POST",
      json: {
        wraps: wraps.map((w) => ({
          toAccount: w.toAccount,
          kind: w.kind,
          ...(w.contextId ? { contextId: w.contextId } : {}),
          blob: w.blob,
        })),
      },
    });
  } catch {
    return null;
  }
  if (res.status === 404) return "unavailable";
  if (res.status !== 200 && res.status !== 201 && res.status !== 204) return null;
  if (res.status === 204) return wraps.map(() => true);
  try {
    const body = res.json<{ results?: unknown }>();
    if (!Array.isArray(body.results)) return wraps.map(() => true);
    const results = body.results as unknown[];
    return wraps.map((_, i) => {
      const r = results[i] as Record<string, unknown> | boolean | undefined;
      if (typeof r === "boolean") return r;
      if (!r || typeof r !== "object") return false;
      if (typeof r.ok === "boolean") return r.ok;
      if (typeof r.accepted === "boolean") return r.accepted;
      if (r.status !== undefined) {
        return r.status === "ok" || r.status === "accepted" || r.status === "stored" ||
          r.status === 200 || r.status === 201 || r.status === 204;
      }
      return !r.error;
    });
  } catch {
    return wraps.map(() => true);
  }
}

interface PinCheck {
  /** Refuse to wrap: published key differs from the first-seen pinned key. */
  changed: boolean;
}

/**
 * Deposit one profile-key wrap to a friend (accept fast path). Applies the
 * same pinning and 30-day sent-marker rules as the reconciler, so the two
 * paths never double-send and a failed deposit is retried by the reconciler.
 * Never throws.
 */
export async function depositProfileKeyWrap(
  accountId: string,
  vaultKey: string,
  toAccount: string,
  toIdentityPub: string | null | undefined,
  deps: KeyExchangeDeps = defaultDeps,
  opts: { force?: boolean } = {},
): Promise<boolean> {
  if (!toIdentityPub || !isValidKeyB64(toIdentityPub) || toAccount === accountId) return false;
  try {
    const pins = await loadRecord(deps, pinsKey(accountId));
    if (pins[toAccount] && pins[toAccount] !== toIdentityPub) {
      console.warn("Tempo: a friend's identity key changed; not auto-wrapping keys to them.");
      return false;
    }
    const markers = await loadMarkers(deps, accountId);
    const mk = markerKey("profile-key", toAccount, "", toIdentityPub);
    // Accepting a friend request forces a fresh deposit: markers survive
    // unfriend/re-add, but the recipient's stored key does not (unfriending
    // deletes it), so a marker must not suppress the re-deposit.
    if (markers[mk] && !opts.force) return true; // already deposited within the marker window
    const blob = await sealTo(
      toIdentityPub,
      { v: 1, kind: "profile-key", key: await profileKey(vaultKey) },
      { kind: "profile-key", fromAccountId: accountId, toAccountId: toAccount, contextId: "" },
    );
    const accepted = await postKeyWraps([
      { toAccount, kind: "profile-key", contextId: "", blob, markerKey: mk, peerPub: toIdentityPub },
    ]);
    if (accepted === "unavailable" || accepted === null || !accepted[0]) return false;
    markers[mk] = deps.now();
    pins[toAccount] = toIdentityPub;
    await deps.setMeta(sentMarkersKey(accountId), markers).catch(() => undefined);
    await deps.setMeta(pinsKey(accountId), pins).catch(() => undefined);
    return true;
  } catch {
    return false;
  }
}

/**
 * Forget sent-markers and the identity pin for a peer (unfriend/decline).
 * Without this, re-adding the same person within 30 days never re-deposits
 * keys the recipient deleted when the friendship ended. Best-effort.
 */
export async function clearKeyExchangeStateForPeer(
  accountId: string,
  peerAccountId: string,
  deps: KeyExchangeDeps = defaultDeps,
): Promise<void> {
  try {
    const markers = await loadMarkers(deps, accountId);
    let markersDirty = false;
    for (const key of Object.keys(markers)) {
      if (key.split("|")[1] === peerAccountId) {
        delete markers[key];
        markersDirty = true;
      }
    }
    if (markersDirty) {
      await deps.setMeta(sentMarkersKey(accountId), markers).catch(() => undefined);
    }
    const pins = await loadRecord(deps, pinsKey(accountId));
    if (pins[peerAccountId]) {
      delete pins[peerAccountId];
      await deps.setMeta(pinsKey(accountId), pins).catch(() => undefined);
    }
  } catch {
    // best-effort cleanup
  }
}

async function runKeyExchangeInner(
  accountId: string,
  vaultKey: string,
  friends: FriendPerson[],
  groups: GroupSnapshot[],
  deps: KeyExchangeDeps,
): Promise<KeyExchangeResult> {
  const result: KeyExchangeResult = {
    unavailable: false,
    skipped: false,
    appliedProfileKeys: 0,
    appliedGroupKeys: 0,
    deposited: 0,
    pinningWarnings: [],
  };

  const seed = await identitySeed(vaultKey);
  const friendKeys: Record<string, string> = await deps.friendKeys().catch(() => ({}));
  const groupKeys: Record<string, string> = await deps.groupKeys().catch(() => ({}));

  // ---- Collect: apply only if missing. Ack applied/already-held and
  // structurally invalid wraps; leave well-formed-but-undecryptable wraps
  // in the mailbox (acking would destroy the only copy while the sender's
  // marker suppresses re-deposit). The server only accepts wraps between
  // friends / co-members, so no extra relationship check against a
  // possibly-stale local snapshot here.
  let collectRateLimited = false;
  try {
    const res = await apiRequest("/key-wraps");
    if (res.status === 404) {
      result.unavailable = true;
      return result;
    }
    if (res.status === 429) {
      collectRateLimited = true;
    } else if (res.status === 200) {
      const body = res.json<{
        wraps?: Array<{
          id: string;
          fromAccount: string;
          kind: string;
          contextId?: string | null;
          blob: string;
        }>;
      }>();
      for (const wrap of body.wraps ?? []) {
        let ack = false;
        try {
          if (wrap.kind !== "profile-key" && wrap.kind !== "group-key") throw new Error("kind");
          const kind = wrap.kind as SealedKeyKind;
          const contextId = wrap.contextId ?? "";
          if (kind === "profile-key" && contextId !== "") throw new Error("context");
          if (kind === "group-key" && !contextId) throw new Error("context");
          const payload = await openSealed(seed, wrap.blob, {
            kind,
            fromAccountId: wrap.fromAccount,
            toAccountId: accountId,
            contextId,
          });
          if (kind === "profile-key") {
            if (!friendKeys[wrap.fromAccount]) {
              await deps.saveFriendKey(wrap.fromAccount, payload.key);
              friendKeys[wrap.fromAccount] = payload.key;
              result.appliedProfileKeys++;
            }
          } else if (!groupKeys[contextId]) {
            await deps.saveGroupKey(contextId, payload.key);
            groupKeys[contextId] = payload.key;
            result.appliedGroupKeys++;
          }
          ack = true; // applied, or already held
        } catch (e) {
          // Structural garbage can never become valid: ack it away. A
          // well-formed wrap that fails to open is left in the mailbox —
          // acking it would destroy the only copy while the sender's
          // 30-day marker suppresses any re-deposit. It expires server-side.
          ack = e instanceof Error && (e.message === "kind" || e.message === "context");
          console.warn("Tempo: could not open a key wrap; leaving it for a later retry.");
        }
        if (ack) {
          await apiRequest(`/key-wraps/${encodeURIComponent(wrap.id)}`, {
            method: "DELETE",
          }).catch(() => undefined);
        }
      }
    }
  } catch {
    // Transient collect failure: distribution below is independent.
  }
  if (collectRateLimited) return result;

  // ---- Distribute: profile key to every friend with an identity key,
  // group keys to every co-member, at most once per (peer, key, context)
  // per 30 days. Proactive on purpose: the sender can't know who is
  // missing a key, and this is what guarantees both directions after a
  // friendship is accepted even if a request payload never decrypted.
  const pins = await loadRecord(deps, pinsKey(accountId));
  const markers = await loadMarkers(deps, accountId);
  // Prune markers for people/groups no longer in the snapshot: unfriending
  // deletes the recipient's stored key, so if they are re-added the wrap
  // must be deposited again rather than suppressed for 30 days.
  const friendIds = new Set(friends.map((f) => f.accountId));
  const groupMemberPairs = new Set(
    groups.flatMap((g) => g.members.map((m) => `${g.id}|${m.accountId}`)),
  );
  let prunedMarkers = false;
  for (const key of Object.keys(markers)) {
    const [kind, toAccount, contextId] = key.split("|");
    const stale =
      kind === "profile-key"
        ? !friendIds.has(toAccount)
        : kind === "group-key"
          ? !groupMemberPairs.has(`${contextId}|${toAccount}`)
          : true;
    if (stale) {
      delete markers[key];
      prunedMarkers = true;
    }
  }
  if (prunedMarkers) {
    await deps.setMeta(sentMarkersKey(accountId), markers).catch(() => undefined);
  }
  const pinCheck = (peerId: string, peerPub: string): PinCheck => {
    const pinned = pins[peerId];
    return { changed: !!pinned && pinned !== peerPub };
  };

  interface Candidate {
    toAccount: string;
    peerPub: string;
    kind: SealedKeyKind;
    contextId: string;
    key: string;
  }
  const candidates: Candidate[] = [];
  const warned = new Set<string>();
  const consider = (c: Candidate) => {
    if (c.toAccount === accountId || !isValidKeyB64(c.peerPub)) return;
    if (pinCheck(c.toAccount, c.peerPub).changed) {
      if (!warned.has(c.toAccount)) {
        warned.add(c.toAccount);
        result.pinningWarnings.push(c.toAccount);
        console.warn("Tempo: a contact's identity key changed; not auto-wrapping keys to them.");
      }
      return;
    }
    if (markers[markerKey(c.kind, c.toAccount, c.contextId, c.peerPub)]) return;
    if (
      candidates.some(
        (x) => x.toAccount === c.toAccount && x.kind === c.kind && x.contextId === c.contextId,
      )
    ) {
      return;
    }
    candidates.push(c);
  };

  const myProfileKey = await profileKey(vaultKey);
  for (const friend of friends) {
    if (friend.identityPub) {
      consider({
        toAccount: friend.accountId,
        peerPub: friend.identityPub,
        kind: "profile-key",
        contextId: "",
        key: myProfileKey,
      });
    }
  }
  for (const group of groups) {
    const groupKey = groupKeys[group.id];
    if (!groupKey) continue;
    for (const member of group.members) {
      if (member.identityPub) {
        consider({
          toAccount: member.accountId,
          peerPub: member.identityPub,
          kind: "group-key",
          contextId: group.id,
          key: groupKey,
        });
      }
    }
  }

  const outgoing: OutgoingWrap[] = [];
  for (const c of candidates) {
    try {
      const blob = await sealTo(
        c.peerPub,
        c.kind === "group-key"
          ? { v: 1, kind: "group-key", key: c.key, groupId: c.contextId }
          : { v: 1, kind: "profile-key", key: c.key },
        {
          kind: c.kind,
          fromAccountId: accountId,
          toAccountId: c.toAccount,
          contextId: c.contextId,
        },
      );
      outgoing.push({
        toAccount: c.toAccount,
        kind: c.kind,
        contextId: c.contextId,
        blob,
        markerKey: markerKey(c.kind, c.toAccount, c.contextId, c.peerPub),
        peerPub: c.peerPub,
      });
    } catch {
      // e.g. small-order published key: skip without pinning or marking, so
      // a corrected key can still receive wraps later.
      console.warn("Tempo: could not seal a key wrap to a contact's identity key.");
    }
  }

  let pinsDirty = false;
  let markersDirty = false;
  for (let i = 0; i < outgoing.length; i += MAX_BATCH) {
    const chunk = outgoing.slice(i, i + MAX_BATCH);
    const accepted = await postKeyWraps(chunk);
    if (accepted === "unavailable") {
      result.unavailable = true;
      break;
    }
    if (accepted === null) break; // transient / rate-limited: retry next run
    chunk.forEach((wrap, j) => {
      if (!accepted[j]) return;
      markers[wrap.markerKey] = deps.now();
      markersDirty = true;
      if (!pins[wrap.toAccount]) {
        pins[wrap.toAccount] = wrap.peerPub;
        pinsDirty = true;
      }
      result.deposited++;
    });
  }
  if (markersDirty) {
    await deps.setMeta(sentMarkersKey(accountId), markers).catch(() => undefined);
  }
  if (pinsDirty) {
    await deps.setMeta(pinsKey(accountId), pins).catch(() => undefined);
  }
  return result;
}

/**
 * Run the reconciler. Best-effort: never throws, never blocks UI. Throttled
 * per account (in-flight dedupe + a short minimum interval); pass
 * `{ force: true }` after events like accepting a friend request.
 */
export async function runKeyExchange(
  accountId: string,
  vaultKey: string,
  friends: FriendPerson[],
  groups: GroupSnapshot[],
  opts: { force?: boolean; deps?: KeyExchangeDeps } = {},
): Promise<KeyExchangeResult> {
  const deps = opts.deps ?? defaultDeps;
  const existing = inFlight.get(accountId);
  if (existing) return existing;
  if (!opts.force && deps.now() - (lastRunAt.get(accountId) ?? 0) < MIN_RUN_INTERVAL_MS) {
    return {
      unavailable: false,
      skipped: true,
      appliedProfileKeys: 0,
      appliedGroupKeys: 0,
      deposited: 0,
      pinningWarnings: [],
    };
  }
  lastRunAt.set(accountId, deps.now());
  const run = runKeyExchangeInner(accountId, vaultKey, friends, groups, deps).catch(() => ({
    unavailable: false,
    skipped: false,
    appliedProfileKeys: 0,
    appliedGroupKeys: 0,
    deposited: 0,
    pinningWarnings: [],
  }));
  inFlight.set(accountId, run);
  try {
    return await run;
  } finally {
    inFlight.delete(accountId);
  }
}
