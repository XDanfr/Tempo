import { getMeta, setMeta } from "../storage/db";

export type RawStoreName = "shares" | "friends" | "groups";

export interface RawStoreMeta {
  updatedAt: Record<string, number>;
  tombstones: Record<string, number>;
}

export interface RawStoreMergeResult {
  entries: Record<string, string>;
  meta: RawStoreMeta;
  removedKeys: string[];
  updatedKeys: string[];
}

export const RAW_TOMBSTONE_TTL_MS = 90 * 24 * 60 * 60 * 1000; // 90 days
export const RAW_MAX_TOMBSTONES = 500;

const META_KEY_PREFIX = "rawMeta_";
const RESERVED_PREFIXES = ["__ts:", "__del:"];

const storeQueues: Record<RawStoreName, Promise<unknown>> = {
  shares: Promise.resolve(),
  friends: Promise.resolve(),
  groups: Promise.resolve(),
};

function isValidTimestamp(ts: unknown): ts is number {
  return typeof ts === "number" && Number.isFinite(ts) && ts > 0;
}

export function isSyncedRawKey(store: RawStoreName, key: string): boolean {
  if (typeof key !== "string" || key.length === 0) return false;
  if (RESERVED_PREFIXES.some((p) => key.startsWith(p))) return false;
  if (store === "shares") {
    return key.startsWith("own:") || key.startsWith("follow:");
  }
  if (store === "friends") {
    return key !== "mineExplicit";
  }
  return true;
}

export function pruneTombstones(
  tombstones: Record<string, number>,
  now = Date.now(),
): Record<string, number> {
  const valid: Array<[string, number]> = [];
  for (const [k, ts] of Object.entries(tombstones)) {
    if (!isValidTimestamp(ts)) continue;
    if (now - ts > RAW_TOMBSTONE_TTL_MS) continue;
    valid.push([k, ts]);
  }
  if (valid.length > RAW_MAX_TOMBSTONES) {
    valid.sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]));
    valid.length = RAW_MAX_TOMBSTONES;
  }
  const out: Record<string, number> = {};
  for (const [k, ts] of valid) {
    out[k] = ts;
  }
  return out;
}

function sanitizeMeta(store: RawStoreName, raw: unknown, now = Date.now()): RawStoreMeta {
  if (!raw || typeof raw !== "object") {
    return { updatedAt: {}, tombstones: {} };
  }
  const obj = raw as { updatedAt?: unknown; tombstones?: unknown };
  const updatedAt: Record<string, number> = {};
  if (obj.updatedAt && typeof obj.updatedAt === "object") {
    for (const [k, ts] of Object.entries(obj.updatedAt as Record<string, unknown>)) {
      if (isSyncedRawKey(store, k) && isValidTimestamp(ts)) {
        updatedAt[k] = ts;
      }
    }
  }
  const rawTombstones: Record<string, number> = {};
  if (obj.tombstones && typeof obj.tombstones === "object") {
    for (const [k, ts] of Object.entries(obj.tombstones as Record<string, unknown>)) {
      if (isSyncedRawKey(store, k) && isValidTimestamp(ts)) {
        rawTombstones[k] = ts;
      }
    }
  }
  return {
    updatedAt,
    tombstones: pruneTombstones(rawTombstones, now),
  };
}

/**
 * Parses optional vault metadata for a raw store.
 * Returns null when the vault lacks metadata (legacy vault).
 */
export function parseRawStoreMeta(store: RawStoreName, raw: unknown, now = Date.now()): RawStoreMeta | null {
  if (!raw || typeof raw !== "object") return null;
  const obj = raw as { updatedAt?: unknown; tombstones?: unknown };
  if (
    (obj.updatedAt !== undefined && (typeof obj.updatedAt !== "object" || obj.updatedAt === null)) ||
    (obj.tombstones !== undefined && (typeof obj.tombstones !== "object" || obj.tombstones === null))
  ) {
    return null;
  }
  return sanitizeMeta(store, obj, now);
}

function withStoreMetaLock<T>(store: RawStoreName, fn: () => Promise<T>): Promise<T> {
  const next = storeQueues[store].then(fn);
  storeQueues[store] = next.catch(() => undefined);
  return next;
}

export async function getRawStoreMeta(store: RawStoreName, now = Date.now()): Promise<RawStoreMeta> {
  const stored = await getMeta<RawStoreMeta>(`${META_KEY_PREFIX}${store}`);
  return sanitizeMeta(store, stored, now);
}

export async function setRawStoreMeta(
  store: RawStoreName,
  meta: RawStoreMeta,
  now = Date.now(),
): Promise<void> {
  await withStoreMetaLock(store, async () => {
    const clean = sanitizeMeta(store, meta, now);
    await setMeta(`${META_KEY_PREFIX}${store}`, clean);
  });
}

export async function recordRawWrite(
  store: RawStoreName,
  key: string,
  now = Date.now(),
): Promise<void> {
  if (!isSyncedRawKey(store, key)) return;
  await withStoreMetaLock(store, async () => {
    const meta = await getRawStoreMeta(store, now);
    const prevUpdated = meta.updatedAt[key] ?? 0;
    const prevDeleted = meta.tombstones[key] ?? 0;
    const ts = Math.max(now, prevUpdated, prevDeleted > 0 ? prevDeleted + 1 : 0);
    meta.updatedAt[key] = ts;
    delete meta.tombstones[key];
    await setMeta(`${META_KEY_PREFIX}${store}`, meta);
  });
}

export async function recordRawDeletes(
  store: RawStoreName,
  keys: string[],
  now = Date.now(),
): Promise<void> {
  const syncedKeys = keys.filter((k) => isSyncedRawKey(store, k));
  if (syncedKeys.length === 0) return;
  await withStoreMetaLock(store, async () => {
    const meta = await getRawStoreMeta(store, now);
    for (const key of syncedKeys) {
      const prevUpdated = meta.updatedAt[key] ?? 0;
      const prevDeleted = meta.tombstones[key] ?? 0;
      meta.tombstones[key] = Math.max(now, prevUpdated, prevDeleted);
      delete meta.updatedAt[key];
    }
    meta.tombstones = pruneTombstones(meta.tombstones, now);
    await setMeta(`${META_KEY_PREFIX}${store}`, meta);
  });
}

export async function recordRawDelete(
  store: RawStoreName,
  key: string,
  now = Date.now(),
): Promise<void> {
  return recordRawDeletes(store, [key], now);
}

/**
 * Deterministic Last-Write-Wins merge for a raw key-value store, mirroring
 * mergeCollections (crypto.ts) and CloudSync.merge (CloudSync.kt).
 */
export function mergeRawStore(
  store: RawStoreName,
  remoteEntries: Record<string, string>,
  remoteMeta: RawStoreMeta | null,
  localEntries: Record<string, string>,
  localMeta: RawStoreMeta,
  preferLocal: boolean,
  now = Date.now(),
): RawStoreMergeResult {
  const tombstones: Record<string, number> = {};
  if (remoteMeta) {
    for (const [k, ts] of Object.entries(remoteMeta.tombstones)) {
      if (isSyncedRawKey(store, k) && isValidTimestamp(ts)) {
        tombstones[k] = ts;
      }
    }
  }
  for (const [k, ts] of Object.entries(localMeta.tombstones)) {
    if (isSyncedRawKey(store, k) && isValidTimestamp(ts)) {
      tombstones[k] = Math.max(tombstones[k] ?? 0, ts);
    }
  }

  const allKeys = new Set<string>();
  for (const k of Object.keys(remoteEntries)) {
    if (isSyncedRawKey(store, k) && typeof remoteEntries[k] === "string") {
      allKeys.add(k);
    }
  }
  for (const k of Object.keys(localEntries)) {
    if (isSyncedRawKey(store, k) && typeof localEntries[k] === "string") {
      allKeys.add(k);
    }
  }

  const mergedEntries: Record<string, string> = {};
  const mergedUpdatedAt: Record<string, number> = {};

  for (const k of allKeys) {
    const hasR = Object.prototype.hasOwnProperty.call(remoteEntries, k) && typeof remoteEntries[k] === "string";
    const hasL = Object.prototype.hasOwnProperty.call(localEntries, k) && typeof localEntries[k] === "string";
    const rVal = hasR ? remoteEntries[k] : undefined;
    const lVal = hasL ? localEntries[k] : undefined;
    const rTs = remoteMeta && isValidTimestamp(remoteMeta.updatedAt[k]) ? remoteMeta.updatedAt[k] : 0;
    const lTs = isValidTimestamp(localMeta.updatedAt[k]) ? localMeta.updatedAt[k] : 0;

    let chosenVal: string;
    let chosenTs: number;
    if (hasR && hasL) {
      if (remoteMeta === null) {
        // Legacy vault lacking metadata: clean pull takes remote; locally modified keeps local.
        if (preferLocal) {
          chosenVal = lVal!;
          chosenTs = lTs;
        } else {
          chosenVal = rVal!;
          chosenTs = rTs;
        }
      } else if (rTs !== lTs && (rTs > 0 || lTs > 0)) {
        if (lTs > rTs) {
          chosenVal = lVal!;
          chosenTs = lTs;
        } else {
          chosenVal = rVal!;
          chosenTs = rTs;
        }
      } else if (preferLocal) {
        chosenVal = lVal!;
        chosenTs = lTs;
      } else {
        chosenVal = rVal!;
        chosenTs = rTs;
      }
    } else if (hasL) {
      chosenVal = lVal!;
      chosenTs = lTs;
    } else {
      chosenVal = rVal!;
      chosenTs = rTs;
    }

    const deletedAt = tombstones[k];
    if (deletedAt !== undefined && deletedAt >= chosenTs) {
      continue;
    }
    if (deletedAt !== undefined && chosenTs > deletedAt) {
      delete tombstones[k];
    }

    mergedEntries[k] = chosenVal;
    if (chosenTs > 0) {
      mergedUpdatedAt[k] = chosenTs;
    }
  }

  const prunedTombstones = pruneTombstones(tombstones, now);

  const removedKeys: string[] = [];
  for (const k of Object.keys(localEntries)) {
    if (isSyncedRawKey(store, k) && !Object.prototype.hasOwnProperty.call(mergedEntries, k)) {
      removedKeys.push(k);
    }
  }

  const updatedKeys: string[] = [];
  for (const [k, v] of Object.entries(mergedEntries)) {
    if (localEntries[k] !== v) {
      updatedKeys.push(k);
    }
  }

  return {
    entries: mergedEntries,
    meta: {
      updatedAt: mergedUpdatedAt,
      tombstones: prunedTombstones,
    },
    removedKeys,
    updatedKeys,
  };
}

export function sortedMetaString(meta: RawStoreMeta): string {
  const updated = Object.entries(meta.updatedAt).sort(([a], [b]) => a.localeCompare(b));
  const tombstones = Object.entries(meta.tombstones).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify({ updatedAt: updated, tombstones });
}
