import { encodeTransfer } from "../core/codec";
import {
  decryptShare,
  encryptShare,
  newKey,
  redactTimetable,
  ShareLink,
  ShareOptions,
  sha256Bytes,
} from "../core/crypto";
import { removeTimetableFromCollection, Timetable, TimetableCollection, updateTimetableInCollection } from "../core/model";
import { getTempoDb, updateCollectionAtomic } from "../storage/db";
import { isDemoModeActive } from "../demo/demoMode";
import { ApiError, apiRequest, throwApiError } from "./api";
import {
  getRawStoreMeta,
  mergeRawStore,
  RawStoreMeta,
  recordRawDelete,
  recordRawWrite,
  setRawStoreMeta,
} from "./rawStoreMeta";

export interface OwnedShare {
  id: string;
  key: string;
  token: string;
  rooms: boolean;
  notes: boolean;
}

export interface FollowedShare {
  link: ShareLink;
  rev: number;
}

const utf8Encoder = new TextEncoder();

export function encodeOwnedShare(share: OwnedShare): string {
  return `${share.id}|${share.key}|${share.token}|${share.rooms ? "1" : "0"}|${share.notes ? "1" : "0"}`;
}

export function parseOwnedShare(raw: string | undefined | null): OwnedShare | null {
  if (!raw) return null;
  const parts = raw.split("|");
  if (parts.length !== 5) return null;
  return {
    id: parts[0],
    key: parts[1],
    token: parts[2],
    rooms: parts[3] === "1",
    notes: parts[4] === "1",
  };
}

export function encodeFollowedShare(link: ShareLink, rev = 0): string {
  return `${link.id}|${link.key}|${rev}`;
}

export function parseFollowedShare(raw: string | undefined | null): FollowedShare | null {
  if (!raw) return null;
  const parts = raw.split("|");
  if (parts.length !== 3) return null;
  const rev = Number(parts[2]);
  return {
    link: { id: parts[0], key: parts[1] },
    rev: Number.isFinite(rev) ? rev : 0,
  };
}

export const ShareStore = {
  async getOwned(timetableId: string): Promise<OwnedShare | null> {
    if (isDemoModeActive()) return null;
    const db = await getTempoDb();
    return parseOwnedShare(await db.get("shares", `own:${timetableId}`));
  },

  async saveOwned(timetableId: string, share: OwnedShare): Promise<void> {
    if (isDemoModeActive()) return;
    const db = await getTempoDb();
    const key = `own:${timetableId}`;
    await db.put("shares", encodeOwnedShare(share), key);
    await recordRawWrite("shares", key);
  },

  async forgetOwned(timetableId: string): Promise<void> {
    if (isDemoModeActive()) return;
    const db = await getTempoDb();
    const key = `own:${timetableId}`;
    await db.delete("shares", key);
    await db.delete("shares", `hash:${timetableId}`);
    await recordRawDelete("shares", key);
  },

  async allOwned(): Promise<Record<string, OwnedShare>> {
    if (isDemoModeActive()) return {};
    const db = await getTempoDb();
    const keys = await db.getAllKeys("shares");
    const out: Record<string, OwnedShare> = {};
    for (const k of keys) {
      if (!k.startsWith("own:")) continue;
      const val = parseOwnedShare(await db.get("shares", k));
      if (val) out[k.slice(4)] = val;
    }
    return out;
  },

  async getUploadedHash(timetableId: string): Promise<string | undefined> {
    if (isDemoModeActive()) return undefined;
    const db = await getTempoDb();
    return db.get("shares", `hash:${timetableId}`);
  },

  async setUploadedHash(timetableId: string, hash: string): Promise<void> {
    if (isDemoModeActive()) return;
    const db = await getTempoDb();
    await db.put("shares", hash, `hash:${timetableId}`);
  },

  async follow(timetableId: string, link: ShareLink, rev = 0): Promise<void> {
    if (isDemoModeActive()) return;
    const db = await getTempoDb();
    const key = `follow:${timetableId}`;
    await db.put("shares", encodeFollowedShare(link, rev), key);
    await recordRawWrite("shares", key);
  },

  async unfollow(timetableId: string): Promise<void> {
    if (isDemoModeActive()) return;
    const db = await getTempoDb();
    const key = `follow:${timetableId}`;
    await db.delete("shares", key);
    await recordRawDelete("shares", key);
  },

  async followed(): Promise<Record<string, FollowedShare>> {
    if (isDemoModeActive()) return {};
    const db = await getTempoDb();
    const keys = await db.getAllKeys("shares");
    const out: Record<string, FollowedShare> = {};
    for (const k of keys) {
      if (!k.startsWith("follow:")) continue;
      const val = parseFollowedShare(await db.get("shares", k));
      if (val) out[k.slice(7)] = val;
    }
    return out;
  },

  async exportRaw(): Promise<Record<string, string>> {
    if (isDemoModeActive()) return {};
    const db = await getTempoDb();
    const keys = await db.getAllKeys("shares");
    const out: Record<string, string> = {};
    for (const k of keys) {
      if (!k.startsWith("own:") && !k.startsWith("follow:")) continue;
      const val = await db.get("shares", k);
      if (typeof val === "string") out[k] = val;
    }
    return out;
  },

  async exportMeta(now = Date.now()): Promise<RawStoreMeta> {
    return getRawStoreMeta("shares", now);
  },

  async mergeRaw(
    entries: Record<string, string>,
    remoteMeta: RawStoreMeta | null,
    preferLocal: boolean,
    now = Date.now(),
  ): Promise<void> {
    const db = await getTempoDb();
    const localEntries = await ShareStore.exportRaw();
    const localMeta = await ShareStore.exportMeta(now);
    const merged = mergeRawStore("shares", entries, remoteMeta, localEntries, localMeta, preferLocal, now);

    for (const k of merged.removedKeys) {
      await db.delete("shares", k);
      if (k.startsWith("own:")) {
        await db.delete("shares", `hash:${k.slice(4)}`);
      }
    }

    for (const k of merged.updatedKeys) {
      const prevVal = localEntries[k];
      const nextVal = merged.entries[k];
      await db.put("shares", nextVal, k);
      if (k.startsWith("own:")) {
        const prevOwned = parseOwnedShare(prevVal);
        const nextOwned = parseOwnedShare(nextVal);
        if (
          !prevOwned ||
          !nextOwned ||
          prevOwned.rooms !== nextOwned.rooms ||
          prevOwned.notes !== nextOwned.notes ||
          prevOwned.id !== nextOwned.id ||
          prevOwned.key !== nextOwned.key
        ) {
          await db.delete("shares", `hash:${k.slice(4)}`);
        }
      }
    }

    await setRawStoreMeta("shares", merged.meta, now);
  },
};

async function sha256Hex(text: string): Promise<string> {
  const digest = await sha256Bytes(utf8Encoder.encode(text));
  return Array.from(digest)
    .map((b) => b.toString(16).padStart(2, "0"))
    .join("");
}

export async function shareContentHash(
  sharer: string,
  timetable: Timetable,
  options: ShareOptions,
): Promise<string> {
  return sha256Hex(`${sharer}\n${encodeTransfer(redactTimetable(timetable, options))}`);
}

export async function fetchShareCiphertext(id: string): Promise<Uint8Array> {
  const res = await apiRequest(`/t/${encodeURIComponent(id)}`);
  if (res.status !== 200) {
    throwApiError(
      res.status,
      res.bytes,
      res.status === 410 ? "The owner stopped sharing this timetable." : "This link has expired or never existed.",
    );
  }
  return res.bytes;
}

export async function fetchShareIfChanged(
  id: string,
  rev: number,
): Promise<{ rev: number; bytes: Uint8Array } | null> {
  const res = await apiRequest(`/t/${encodeURIComponent(id)}`, {
    headers: rev > 0 ? { "If-None-Match": `"${rev}"` } : undefined,
  });
  if (res.status === 304) return null;
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const nextRev = Number(res.headers.get("x-tempo-rev") ?? "0") || 0;
  return { rev: nextRev, bytes: res.bytes };
}

export async function createShareForTimetable(
  timetableId: string,
  sharer: string,
  timetable: Timetable,
  options: ShareOptions,
): Promise<OwnedShare> {
  const key = newKey();
  const ciphertext = await encryptShare(sharer, timetable, options, key);
  const res = await apiRequest("/t", { method: "POST", bytes: ciphertext });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const body = res.json<{ id: string; ownerToken: string }>();
  const share: OwnedShare = {
    id: body.id,
    key,
    token: body.ownerToken,
    rooms: options.rooms,
    notes: options.notes,
  };
  await ShareStore.saveOwned(timetableId, share);
  await ShareStore.setUploadedHash(timetableId, await shareContentHash(sharer, timetable, options));
  return share;
}

export async function updateShareOptions(
  timetableId: string,
  sharer: string,
  timetable: Timetable,
  share: OwnedShare,
  options: ShareOptions,
): Promise<OwnedShare> {
  const updated: OwnedShare = { ...share, rooms: options.rooms, notes: options.notes };
  const ciphertext = await encryptShare(sharer, timetable, options, updated.key);
  const res = await apiRequest(`/t/${encodeURIComponent(updated.id)}`, {
    method: "PUT",
    bytes: ciphertext,
    headers: { Authorization: `Bearer ${updated.token}` },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  await ShareStore.saveOwned(timetableId, updated);
  await ShareStore.setUploadedHash(timetableId, await shareContentHash(sharer, timetable, options));
  return updated;
}

export async function stopSharingTimetable(timetableId: string, share: OwnedShare): Promise<void> {
  const res = await apiRequest(`/t/${encodeURIComponent(share.id)}`, {
    method: "DELETE",
    headers: { Authorization: `Bearer ${share.token}` },
  });
  if (res.status !== 204 && res.status !== 410) throwApiError(res.status, res.bytes);
  await ShareStore.forgetOwned(timetableId);
}

export interface ShareSyncFailure {
  timetableId: string;
  shareId: string;
  message: string;
  status?: number;
}

export interface PushOwnedSharesResult {
  failures: ShareSyncFailure[];
}

export interface PullFollowedSharesResult {
  removedNames: string[];
  updatedCollection: TimetableCollection | null;
  failures: ShareSyncFailure[];
}

export async function pushOwnedShares(collection: TimetableCollection): Promise<PushOwnedSharesResult> {
  const owned = await ShareStore.allOwned();
  const failures: ShareSyncFailure[] = [];
  for (const [timetableId, share] of Object.entries(owned)) {
    const saved = collection.timetables.find((t) => t.id === timetableId);
    try {
      if (!saved) {
        await stopSharingTimetable(timetableId, share);
        continue;
      }
      const hash = await shareContentHash(collection.profileName, saved.timetable, {
        rooms: share.rooms,
        notes: share.notes,
      });
      if (hash === (await ShareStore.getUploadedHash(timetableId))) continue;
      const ciphertext = await encryptShare(
        collection.profileName,
        saved.timetable,
        { rooms: share.rooms, notes: share.notes },
        share.key,
      );
      const res = await apiRequest(`/t/${encodeURIComponent(share.id)}`, {
        method: "PUT",
        bytes: ciphertext,
        headers: { Authorization: `Bearer ${share.token}` },
      });
      if (res.status !== 200) throwApiError(res.status, res.bytes);
      await ShareStore.setUploadedHash(timetableId, hash);
    } catch (e) {
      if (e instanceof ApiError && e.gone) {
        await ShareStore.forgetOwned(timetableId);
      } else {
        failures.push({
          timetableId,
          shareId: share.id,
          message: e instanceof Error ? e.message : "Could not update shared timetable.",
          status: e instanceof ApiError ? e.status : undefined,
        });
      }
    }
  }
  return { failures };
}

export async function pullFollowedShares(collection: TimetableCollection): Promise<PullFollowedSharesResult> {
  const followed = await ShareStore.followed();
  const removedNames: string[] = [];
  const failures: ShareSyncFailure[] = [];
  let updated: TimetableCollection | null = null;

  for (const [timetableId, info] of Object.entries(followed)) {
    const currentCol = updated ?? collection;
    const local = currentCol.timetables.find((t) => t.id === timetableId);
    if (!local) {
      await ShareStore.unfollow(timetableId);
      continue;
    }
    try {
      const changed = await fetchShareIfChanged(info.link.id, info.rev);
      if (!changed) continue;
      const shared = await decryptShare(changed.bytes, info.link.key);
      updated = await updateCollectionAtomic((c) =>
        updateTimetableInCollection(c, timetableId, (old) => ({
          ...shared.timetable,
          onboarded: true,
          person: old.person ?? (shared.sharer.trim() || null),
          name: old.name,
        })),
      );
      await ShareStore.follow(timetableId, info.link, changed.rev);
    } catch (e) {
      if (e instanceof ApiError && e.gone) {
        removedNames.push(local.timetable.person ?? local.timetable.name);
        updated = await updateCollectionAtomic((c) =>
          c.timetables.length > 1 && c.timetables.some((t) => t.id === timetableId)
            ? removeTimetableFromCollection(c, timetableId)
            : c,
        );
        await ShareStore.unfollow(timetableId);
      } else {
        failures.push({
          timetableId,
          shareId: info.link.id,
          message: e instanceof Error ? e.message : "Could not refresh followed timetable.",
          status: e instanceof ApiError ? e.status : undefined,
        });
      }
    }
  }

  return { removedNames, updatedCollection: updated, failures };
}
