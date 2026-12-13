import { decodeTransfer, encodeTransfer } from "./codec";
import {
  createTimetable,
  Timetable,
  TimetableCollection,
  validateCollection,
} from "./model";

const SHARE_FORMAT = "cc.xdan.tempo.share";
export const SHARE_HOST = "tempo.xdan.cc";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export function toBase64Url(bytes: Uint8Array): string {
  let bin = "";
  for (let i = 0; i < bytes.length; i++) bin += String.fromCharCode(bytes[i]);
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function fromBase64Url(text: string): Uint8Array {
  const normalized = text.replace(/-/g, "+").replace(/_/g, "/");
  const pad = (4 - (normalized.length % 4)) % 4;
  const bin = atob(normalized + "=".repeat(pad));
  const out = new Uint8Array(bin.length);
  for (let i = 0; i < bin.length; i++) out[i] = bin.charCodeAt(i);
  return out;
}

export function concatBytes(...parts: Uint8Array[]): Uint8Array {
  const total = parts.reduce((acc, p) => acc + p.length, 0);
  const out = new Uint8Array(total);
  let offset = 0;
  for (const p of parts) {
    out.set(p, offset);
    offset += p.length;
  }
  return out;
}

export function newKey(): string {
  return toBase64Url(crypto.getRandomValues(new Uint8Array(32)));
}

async function importAesGcmKey(keyB64: string, usages: KeyUsage[]): Promise<CryptoKey> {
  const raw = fromBase64Url(keyB64);
  if (raw.byteLength !== 32) throw new Error("Invalid AES-256 key length");
  return crypto.subtle.importKey("raw", toArrayBuffer(raw), { name: "AES-GCM" }, false, usages);
}

function toArrayBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

export async function seal(plain: Uint8Array, keyB64: string): Promise<Uint8Array> {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const key = await importAesGcmKey(keyB64, ["encrypt"]);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt({ name: "AES-GCM", iv: toArrayBuffer(iv) }, key, toArrayBuffer(plain)),
  );
  return concatBytes(iv, cipher);
}

export async function open(data: Uint8Array, keyB64: string): Promise<Uint8Array> {
  if (data.byteLength <= 28) throw new Error("Damaged data");
  const iv = data.slice(0, 12);
  const ciphertext = data.slice(12);
  const key = await importAesGcmKey(keyB64, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    { name: "AES-GCM", iv: toArrayBuffer(iv) },
    key,
    toArrayBuffer(ciphertext),
  );
  return new Uint8Array(plain);
}

// ---- Share Links & Redaction ----

export interface ShareOptions {
  rooms: boolean;
  notes: boolean;
}

export interface SharedTimetable {
  sharer: string;
  timetable: Timetable;
}

export interface ShareLink {
  id: string;
  key: string;
}

const SHARE_ID_RE = /^[A-Za-z0-9_-]{22}$/;
const SHARE_KEY_RE = /^[A-Za-z0-9_-]{43}$/;
const SHARE_URL_RE = /^(?:https:\/\/tempo\.xdan\.cc\/t\/|tempo:\/\/t\/)([^#/?]+)#(?:.*&)?k=([^&]+).*$/;

export function parseShareLink(text: string): ShareLink | null {
  const m = SHARE_URL_RE.exec(text.trim());
  if (!m) return null;
  const [, id, key] = m;
  return SHARE_ID_RE.test(id) && SHARE_KEY_RE.test(key) ? { id, key } : null;
}

export function formatShareUrl(link: ShareLink): string {
  return `https://${SHARE_HOST}/t/${link.id}#k=${link.key}`;
}

export function redactTimetable(timetable: Timetable, options: ShareOptions): Timetable {
  return {
    ...timetable,
    subjects: timetable.subjects.map((s) => (options.rooms ? s : { ...s, location: "" })),
    sessions: timetable.sessions.map((s) => ({
      ...s,
      location: options.rooms ? s.location : "",
      notes: options.notes ? s.notes : "",
    })),
    exceptions: timetable.exceptions.map((ex) => ({
      ...ex,
      sessions: ex.sessions.map((s) => ({
        ...s,
        location: options.rooms ? s.location : "",
        notes: options.notes ? s.notes : "",
      })),
    })),
    periods: timetable.periods.map((p) => (options.rooms ? p : { ...p, location: "" })),
    checkIns: [],
    frozenDays: [],
    person: null,
    setupStep: null,
    progress: "CELEBRATIONS",
  };
}

export async function encryptShare(
  sharer: string,
  timetable: Timetable,
  options: ShareOptions,
  keyB64: string,
): Promise<Uint8Array> {
  const payload = JSON.stringify({
    format: SHARE_FORMAT,
    formatVersion: 1,
    sharer: sharer.slice(0, 40),
    timetable: JSON.parse(encodeTransfer(redactTimetable(timetable, options))),
  });
  return seal(utf8Encoder.encode(payload), keyB64);
}

export async function decryptShare(data: Uint8Array, keyB64: string): Promise<SharedTimetable> {
  if (data.byteLength <= 28) throw new Error("This shared timetable is damaged");
  let plainBytes: Uint8Array;
  try {
    plainBytes = await open(data, keyB64);
  } catch {
    throw new Error("This link's key doesn't match its timetable");
  }
  const root = JSON.parse(utf8Decoder.decode(plainBytes));
  if (!root || root.format !== SHARE_FORMAT) {
    throw new Error("This isn't a Tempo shared timetable");
  }
  if (root.formatVersion !== 1) {
    throw new Error("This shared timetable needs a newer version of Tempo");
  }
  const sharer = typeof root.sharer === "string" ? root.sharer.slice(0, 40) : "";
  return {
    sharer,
    timetable: decodeTransfer(JSON.stringify(root.timetable)),
  };
}

// ---- Account, PRF, Recovery Code, Profile & DM Key Derivation ----

export async function sha256Bytes(bytes: Uint8Array): Promise<Uint8Array> {
  return new Uint8Array(await crypto.subtle.digest("SHA-256", toArrayBuffer(bytes)));
}

export async function prfSaltBytes(): Promise<Uint8Array> {
  return sha256Bytes(utf8Encoder.encode("tempo-vault-v1"));
}

export async function wrapKeyFromPrf(prfOutput: Uint8Array): Promise<string> {
  const digest = await sha256Bytes(concatBytes(prfOutput, utf8Encoder.encode("tempo-wrap")));
  return toBase64Url(digest);
}

export async function recoveryKey(code: string, accountId: string): Promise<string> {
  const clean = code
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, "");
  const baseKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(utf8Encoder.encode(clean)),
    "PBKDF2",
    false,
    ["deriveBits"],
  );
  const bits = await crypto.subtle.deriveBits(
    {
      name: "PBKDF2",
      hash: "SHA-256",
      salt: toArrayBuffer(utf8Encoder.encode(accountId)),
      iterations: 210_000,
    },
    baseKey,
    256,
  );
  return toBase64Url(new Uint8Array(bits));
}

export function newRecoveryCode(): string {
  const alphabet = "ABCDEFGHJKMNPQRSTUVWXYZ23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(20));
  const chars: string[] = [];
  for (let i = 0; i < 20; i++) {
    chars.push(alphabet[bytes[i] % alphabet.length]);
  }
  return [0, 5, 10, 15].map((start) => chars.slice(start, start + 5).join("")).join("-");
}

export async function wrapVaultKey(vaultKey: string, wrappingKey: string): Promise<string> {
  return toBase64Url(await seal(utf8Encoder.encode(vaultKey), wrappingKey));
}

export async function unwrapVaultKey(wrappedB64: string, wrappingKey: string): Promise<string> {
  const bytes = await open(fromBase64Url(wrappedB64), wrappingKey);
  return utf8Decoder.decode(bytes);
}

export async function profileKey(vaultKey: string): Promise<string> {
  const digest = await sha256Bytes(utf8Encoder.encode(vaultKey + "tempo-profile"));
  return toBase64Url(digest);
}

export async function dmKey(myProfileKey: string, friendProfileKey: string): Promise<string> {
  const sorted = [myProfileKey, friendProfileKey].sort();
  const material = `tempo-dm-v1:${sorted[0]}:${sorted[1]}`;
  const digest = await sha256Bytes(utf8Encoder.encode(material));
  return toBase64Url(digest);
}

// ---- CloudSync Collection Merge ----

export function mergeCollections(
  remote: TimetableCollection,
  local: TimetableCollection,
  preferLocal: boolean,
): TimetableCollection {
  const tombstones: Record<string, number> = { ...remote.tombstones };
  for (const [id, ts] of Object.entries(local.tombstones)) {
    tombstones[id] = Math.max(tombstones[id] ?? 0, ts);
  }

  const remoteById = new Map(remote.timetables.map((t) => [t.id, t]));
  const localById = new Map(local.timetables.map((t) => [t.id, t]));
  const allIds = Array.from(new Set([...remoteById.keys(), ...localById.keys()]));

  const mergedList = [];
  for (const id of allIds) {
    const r = remoteById.get(id);
    const l = localById.get(id);
    let chosen;
    if (r && l) {
      if (r.updatedAt !== l.updatedAt && (r.updatedAt > 0 || l.updatedAt > 0)) {
        chosen = l.updatedAt > r.updatedAt ? l : r;
      } else {
        chosen = preferLocal ? l : r;
      }
    } else {
      chosen = l ?? r!;
    }
    const deletedAt = tombstones[id];
    if (deletedAt !== undefined && deletedAt >= chosen.updatedAt) {
      continue;
    }
    if (deletedAt !== undefined && chosen.updatedAt > deletedAt) {
      delete tombstones[id];
    }
    mergedList.push(chosen);
  }

  const all =
    mergedList.length > 0
      ? mergedList
      : [{ id: crypto.randomUUID(), timetable: createTimetable(), updatedAt: 0 }];

  const localActiveOk =
    all.some((t) => t.id === local.activeId) &&
    (() => {
      const found = local.timetables.find((t) => t.id === local.activeId)?.timetable;
      return found ? found.onboarded && found.person === null : false;
    })();

  const remoteActiveOk =
    all.some((t) => t.id === remote.activeId) &&
    remote.timetables.find((t) => t.id === remote.activeId)?.timetable.person === null;

  const activeId = localActiveOk
    ? local.activeId
    : remoteActiveOk
      ? remote.activeId
      : all.find((t) => t.timetable.person === null)?.id ?? all[0].id;

  const merged: TimetableCollection = {
    ...remote,
    timetables: all,
    activeId,
    profileName: local.profileName.trim().length > 0 ? local.profileName : remote.profileName,
    tombstones,
  };
  validateCollection(merged);
  return merged;
}
