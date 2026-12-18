import { decodeCollection, encodeCollection } from "../core/codec";
import { mergeCollections, open, seal, sha256Bytes } from "../core/crypto";
import { TimetableCollection } from "../core/model";
import { broadcastCrossTabEvent, withCrossTabLock } from "../storage/crossTab";
import { getMeta, getTempoDb, readCollection, setMeta, updateCollectionAtomic } from "../storage/db";
import { fetchVault, maybeRotateSession, putVault } from "./accounts";
import { ApiError } from "./api";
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
    if (typeof k !== "string") continue;
    const val = await db.get(store, k);
    if (typeof val === "string") out[k] = val;
  }
  return out;
}

async function importRawStore(store: "friends" | "groups", entries: Record<string, string>): Promise<void> {
  const db = await getTempoDb();
  for (const [k, v] of Object.entries(entries)) {
    if (typeof v !== "string") continue;
    const existing = await db.get(store, k);
    if (existing === undefined) {
      await db.put(store, v, k);
    }
  }
}

function sortedMapString(obj: Record<string, string>): string {
  const entries = Object.entries(obj).sort(([a], [b]) => a.localeCompare(b));
  return JSON.stringify(entries);
}

export function buildVaultEnvelope(
  collection: TimetableCollection,
  shares: Record<string, string>,
  friends: Record<string, string>,
  groups: Record<string, string>,
): VaultEnvelope {
  return {
    format: VAULT_FORMAT,
    formatVersion: 1,
    collection: encodeCollection(collection),
    shares,
    friends,
    groups,
  };
}

export function parseVaultEnvelope(bytes: Uint8Array): {
  collection: TimetableCollection;
  shares: Record<string, string>;
  friends: Record<string, string>;
  groups: Record<string, string>;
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
      const plainBytes = await open(remoteVault.body, vaultKey);
      const parsed = parseVaultEnvelope(plainBytes);
      const savedHash = await getMeta<string>(hashKey);
      const prePull = await readCollection();
      const prePullHash = await sha256Hex(encodeCollection(prePull));
      const localDirty = prePullHash !== savedHash;

      latestCollection = await updateCollectionAtomic((local) => {
        const nothingLocal = local.timetables.every((t) => !t.timetable.onboarded);
        if (nothingLocal && Object.keys(local.tombstones).length === 0) {
          return {
            ...parsed.collection,
            profileName: local.profileName.trim() ? local.profileName : parsed.collection.profileName,
          };
        }
        return mergeCollections(parsed.collection, local, localDirty);
      });

      await ShareStore.importRaw(parsed.shares);
      await importRawStore("friends", parsed.friends);
      await importRawStore("groups", parsed.groups);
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

      const encoded = encodeCollection(current);
      const currentHash = await sha256Hex(encoded);
      const sharesRaw = await ShareStore.exportRaw();
      const friendsRaw = await exportRawStore("friends");
      const groupsRaw = await exportRawStore("groups");
      const extrasHash = await sha256Hex(
        sortedMapString(sharesRaw) + sortedMapString(friendsRaw) + sortedMapString(groupsRaw),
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

      const envelope = buildVaultEnvelope(current, sharesRaw, friendsRaw, groupsRaw);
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
