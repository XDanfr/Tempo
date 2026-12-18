import { decodeCollection, encodeCollection } from "../core/codec";
import { mergeCollections, open, seal, sha256Bytes } from "../core/crypto";
import { TimetableCollection } from "../core/model";
import { broadcastCrossTabEvent, withCrossTabLock } from "../storage/crossTab";
import { getMeta, getTempoDb, readCollection, setMeta, updateCollectionAtomic } from "../storage/db";
import { fetchVault, maybeRotateSession, putVault } from "./accounts";
import { ApiError } from "./api";
import {
  getRawStoreMeta,
  isSyncedRawKey,
  mergeRawStore,
  parseRawStoreMeta,
  RawStoreMeta,
  setRawStoreMeta,
  sortedMetaString,
} from "./rawStoreMeta";
import { ShareStore } from "./shareSync";

export const VAULT_FORMAT = "cc.xdan.tempo.vault";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface VaultEnvelope {
  format: string;
  formatVersion: number;
  collection: string;
  shares?: Record<string, string>;
  friends?: Record<string, string>;
  groups?: Record<string, string>;
  sharesMeta?: RawStoreMeta;
  friendsMeta?: RawStoreMeta;
  groupsMeta?: RawStoreMeta;
}

async function sha256Hex(text: string): Promise<string> {
  const digest = await sha256Bytes(utf8Encoder.encode(text));
  return Array.from(digest)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

async function exportRawStore(store: "friends" | "groups"): Promise<Record<string, string>> {
  const db = await getTempoDb();
  const keys = await db.getAllKeys(store);
  const out: Record<string, string> = {};
  for (const k of keys) {
    if (typeof k !== "string" || !isSyncedRawKey(store, k)) continue;
    const val = await db.get(store, k);
    if (typeof val === "string") out[k] = val;
  }
  return out;
}

async function mergeRawStoreDb(
  store: "friends" | "groups",
  remoteEntries: Record<string, string>,
  remoteMeta: RawStoreMeta | null,
  preferLocal: boolean,
  now = Date.now(),
): Promise<void> {
  const db = await getTempoDb();
  const localEntries = await exportRawStore(store);
  const localMeta = await getRawStoreMeta(store, now);
  const merged = mergeRawStore(store, remoteEntries, remoteMeta, localEntries, localMeta, preferLocal, now);
  for (const k of merged.removedKeys) {
    await db.delete(store, k);
  }
  for (const k of merged.updatedKeys) {
    await db.put(store, merged.entries[k], k);
  }
  await setRawStoreMeta(store, merged.meta, now);
}

function sortedMapString(obj: Record<string, string>): string {
  const entries = Object.entries(obj).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

async function computeLegacyExtrasHash(
  sharesRaw: Record<string, string>,
  friendsRaw: Record<string, string>,
  groupsRaw: Record<string, string>,
): Promise<string> {
  return sha256Hex(
    sortedMapString(sharesRaw) + sortedMapString(friendsRaw) + sortedMapString(groupsRaw),
  );
}

async function computeExtrasHash(
  sharesRaw: Record<string, string>,
  sharesMeta: RawStoreMeta,
  friendsRaw: Record<string, string>,
  friendsMeta: RawStoreMeta,
  groupsRaw: Record<string, string>,
  groupsMeta: RawStoreMeta,
): Promise<string> {
  return sha256Hex(
    sortedMapString(sharesRaw) +
      sortedMetaString(sharesMeta) +
      sortedMapString(friendsRaw) +
      sortedMetaString(friendsMeta) +
      sortedMapString(groupsRaw) +
      sortedMetaString(groupsMeta),
  );
}

export function buildVaultEnvelope(
  collection: TimetableCollection,
  shares: Record<string, string>,
  friends: Record<string, string>,
  groups: Record<string, string>,
  sharesMeta?: RawStoreMeta,
  friendsMeta?: RawStoreMeta,
  groupsMeta?: RawStoreMeta,
): VaultEnvelope {
  const envelope: VaultEnvelope = {
    format: VAULT_FORMAT,
    formatVersion: 1,
    collection: encodeCollection(collection),
    shares,
    friends,
    groups,
  };
  if (sharesMeta) envelope.sharesMeta = sharesMeta;
  if (friendsMeta) envelope.friendsMeta = friendsMeta;
  if (groupsMeta) envelope.groupsMeta = groupsMeta;
  return envelope;
}

export function parseVaultEnvelope(bytes: Uint8Array, now = Date.now()): {
  collection: TimetableCollection;
  shares: Record<string, string>;
  friends: Record<string, string>;
  groups: Record<string, string>;
  sharesMeta: RawStoreMeta | null;
  friendsMeta: RawStoreMeta | null;
  groupsMeta: RawStoreMeta | null;
} {
  const root = JSON.parse(utf8Decoder.decode(bytes)) as VaultEnvelope;
  if (root.format !== VAULT_FORMAT) {
    throw new Error("Unknown cloud format");
  }
  return {
    collection: decodeCollection(root.collection),
    shares: root.shares ?? {},
    friends: root.friends ?? {},
    groups: root.groups ?? {},
    sharesMeta: parseRawStoreMeta("shares", root.sharesMeta, now),
    friendsMeta: parseRawStoreMeta("friends", root.friendsMeta, now),
    groupsMeta: parseRawStoreMeta("groups", root.groupsMeta, now),
  };
}

export async function getLastSyncedAt(accountId: string): Promise<number> {
  return (await getMeta<number>(`syncedAt_${accountId}`)) ?? 0;
}

export function syncCloudVault(accountId: string, vaultKey: string): Promise<{
  changed: boolean;
  collection: TimetableCollection;
  lastSyncedAt: number;
}> {
  return withCrossTabLock("tempo-cloud-sync", async () => {
    const revKey = `rev_${accountId}`;
    const hashKey = `hash_${accountId}`;
    const extrasKey = `extras_${accountId}`;
    const syncedKey = `syncedAt_${accountId}`;

    let rev = (await getMeta<number>(revKey)) ?? 0;
    let changed = false;
    let latestCollection = await readCollection();

    const pull = async (): Promise<boolean> => {
      const remoteVault = await fetchVault();
      if (!remoteVault || remoteVault.rev <= rev) return false;
      const now = Date.now();
      const plainBytes = await open(remoteVault.body, vaultKey);
      const parsed = parseVaultEnvelope(plainBytes, now);
      const savedHash = await getMeta<string>(hashKey);
      const savedExtrasHash = await getMeta<string>(extrasKey);
      const prePull = await readCollection();
      const prePullHash = await sha256Hex(encodeCollection(prePull));
      const localDirty = prePullHash !== savedHash;
      const nothingLocal = prePull.timetables.every((t) => !t.timetable.onboarded);

      const preSharesRaw = await ShareStore.exportRaw();
      const preSharesMeta = await ShareStore.exportMeta(now);
      const preFriendsRaw = await exportRawStore("friends");
      const preFriendsMeta = await getRawStoreMeta("friends", now);
      const preGroupsRaw = await exportRawStore("groups");
      const preGroupsMeta = await getRawStoreMeta("groups", now);
      const preExtrasHash = await computeExtrasHash(
        preSharesRaw,
        preSharesMeta,
        preFriendsRaw,
        preFriendsMeta,
        preGroupsRaw,
        preGroupsMeta,
      );
      const preLegacyExtrasHash = await computeLegacyExtrasHash(preSharesRaw, preFriendsRaw, preGroupsRaw);
      const extrasDirty =
        savedExtrasHash !== undefined
          ? preExtrasHash !== savedExtrasHash && preLegacyExtrasHash !== savedExtrasHash
          : !nothingLocal && localDirty;

      latestCollection = await updateCollectionAtomic((local) => {
        const emptyLocal = local.timetables.every((t) => !t.timetable.onboarded);
        if (emptyLocal && Object.keys(local.tombstones).length === 0) {
          return {
            ...parsed.collection,
            profileName: local.profileName.trim() ? local.profileName : parsed.collection.profileName,
          };
        }
        return mergeCollections(parsed.collection, local, localDirty);
      });

      await ShareStore.mergeRaw(parsed.shares, parsed.sharesMeta, extrasDirty, now);
      await mergeRawStoreDb("friends", parsed.friends, parsed.friendsMeta, extrasDirty, now);
      await mergeRawStoreDb("groups", parsed.groups, parsed.groupsMeta, extrasDirty, now);
      rev = remoteVault.rev;
      await setMeta(revKey, rev);
      changed = true;
      return true;
    };

    await pull();
    await maybeRotateSession();

    for (let attempt = 0; attempt < 3; attempt++) {
      const current = await readCollection();
      latestCollection = current;
      const hasContent =
        current.timetables.some((t) => t.timetable.onboarded) ||
        Object.keys(current.tombstones).length > 0;
      if (!hasContent) {
        const lastSyncedAt = (await getMeta<number>(syncedKey)) ?? 0;
        if (changed) {
          broadcastCrossTabEvent({ type: "sync-completed", accountId, lastSyncedAt });
        }
        return {
          changed,
          collection: latestCollection,
          lastSyncedAt,
        };
      }

      const now = Date.now();
      const encoded = encodeCollection(current);
      const currentHash = await sha256Hex(encoded);
      const sharesRaw = await ShareStore.exportRaw();
      const sharesMeta = await ShareStore.exportMeta(now);
      const friendsRaw = await exportRawStore("friends");
      const friendsMeta = await getRawStoreMeta("friends", now);
      const groupsRaw = await exportRawStore("groups");
      const groupsMeta = await getRawStoreMeta("groups", now);
      const extrasHash = await computeExtrasHash(
        sharesRaw,
        sharesMeta,
        friendsRaw,
        friendsMeta,
        groupsRaw,
        groupsMeta,
      );

      if (
        currentHash === (await getMeta<string>(hashKey)) &&
        extrasHash === (await getMeta<string>(extrasKey))
      ) {
        const ts = Date.now();
        await setMeta(syncedKey, ts);
        broadcastCrossTabEvent({ type: "sync-completed", accountId, lastSyncedAt: ts });
        return { changed, collection: latestCollection, lastSyncedAt: ts };
      }

      const envelope = buildVaultEnvelope(
        current,
        sharesRaw,
        friendsRaw,
        groupsRaw,
        sharesMeta,
        friendsMeta,
        groupsMeta,
      );
      const ciphertext = await seal(utf8Encoder.encode(JSON.stringify(envelope)), vaultKey);
      const newRev = await putVault(rev, ciphertext);
      if (newRev !== null) {
        const ts = Date.now();
        await setMeta(revKey, newRev);
        await setMeta(hashKey, currentHash);
        await setMeta(extrasKey, extrasHash);
        await setMeta(syncedKey, ts);
        broadcastCrossTabEvent({ type: "sync-completed", accountId, lastSyncedAt: ts });
        return { changed, collection: latestCollection, lastSyncedAt: ts };
      }
      await pull();
    }

    throw new ApiError(
      "Could not save changes because your timetable was updated on another device. Try again.",
      412,
    );
  });
}
