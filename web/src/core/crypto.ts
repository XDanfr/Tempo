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

export async function seal(
  plain: Uint8Array,
  keyB64: string,
  aad?: Uint8Array,
  // Test-vector hook only (deterministic sealed boxes); production callers
  // must leave this undefined so the IV is random.
  ivOverride?: Uint8Array,
): Promise<Uint8Array> {
  const iv = ivOverride ? ivOverride.slice() : crypto.getRandomValues(new Uint8Array(12));
  if (iv.byteLength !== 12) throw new Error("Invalid AES-GCM IV length");
  const key = await importAesGcmKey(keyB64, ["encrypt"]);
  const cipher = new Uint8Array(
    await crypto.subtle.encrypt(
      {
        name: "AES-GCM",
        iv: toArrayBuffer(iv),
        ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
      },
      key,
      toArrayBuffer(plain),
    ),
  );
  return concatBytes(iv, cipher);
}

export async function open(data: Uint8Array, keyB64: string, aad?: Uint8Array): Promise<Uint8Array> {
  if (data.byteLength <= 28) throw new Error("Damaged data");
  const iv = data.slice(0, 12);
  const ciphertext = data.slice(12);
  const key = await importAesGcmKey(keyB64, ["decrypt"]);
  const plain = await crypto.subtle.decrypt(
    {
      name: "AES-GCM",
      iv: toArrayBuffer(iv),
      ...(aad ? { additionalData: toArrayBuffer(aad) } : {}),
    },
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

// ---- X25519 identity keys & sealed-box key wraps ----
//
// One per-account identity keypair, derived deterministically from the vault
// key, public half published to the server. Sealed boxes (ephemeral X25519 +
// HKDF-SHA-256 + AES-256-GCM) distribute existing profile/group keys to
// friends and group members. Byte-exact construction is pinned by
// docs/crypto-vectors.json, shared with Android. The identity seed is never
// stored or transmitted; only the public key leaves the device.

export type SealedKeyKind = "profile-key" | "group-key";

export interface SealedKeyPayload {
  v: 1;
  kind: SealedKeyKind;
  /** base64url 32-byte profile or group key. */
  key: string;
  /** Present (and required) for group-key payloads only. */
  groupId?: string;
}

export interface SealContext {
  kind: SealedKeyKind;
  fromAccountId: string;
  toAccountId: string;
  /** "" for profile keys, the groupId for group keys. */
  contextId: string;
}

export const SEALED_WIRE_PREFIX = "x1.";
const SEALED_BLOB_VERSION = 0x01;
const KEY_B64_RE = /^[A-Za-z0-9_-]{43}$/;

export function isSealedWire(text: string | null | undefined): boolean {
  return typeof text === "string" && text.startsWith(SEALED_WIRE_PREFIX);
}

export function isValidKeyB64(text: unknown): text is string {
  if (typeof text !== "string" || !KEY_B64_RE.test(text)) return false;
  try {
    return fromBase64Url(text).byteLength === 32;
  } catch {
    return false;
  }
}

/**
 * The ONE place the identity seed derivation lives.
 *
 * identitySeed = SHA-256(UTF8("tempo-identity-v1:") || vaultKeyBytes)
 *
 * NOTE (flagged for Dan, 13 Dec 2026): the implementation plan §5.1 specifies
 * this SHA-256 construction and the shared test vectors were generated with
 * it, while Dan's approval note said "HKDF-SHA-256 from vaultKey" without
 * parameters. Implemented per plan so web/Android/vectors agree; switching
 * before anything ships is this function plus a vector regeneration.
 */
export async function identitySeed(vaultKey: string): Promise<Uint8Array> {
  const vaultKeyBytes = fromBase64Url(vaultKey);
  if (vaultKeyBytes.byteLength !== 32) throw new Error("Invalid vault key length");
  return sha256Bytes(concatBytes(utf8Encoder.encode("tempo-identity-v1:"), vaultKeyBytes));
}

export async function identityPublicKey(vaultKey: string): Promise<string> {
  return toBase64Url(await x25519Public(await identitySeed(vaultKey)));
}

// -- X25519 raw-seed API: WebCrypto where available, @noble/curves fallback --

export type X25519Backend = "webcrypto" | "noble";

let forcedBackend: X25519Backend | null = null;
let webCryptoProbe: Promise<boolean> | null = null;

/** Test hook: force a backend so both paths are exercised against vectors. */
export function __setX25519BackendForTests(backend: X25519Backend | null): void {
  forcedBackend = backend;
}

const X25519_PKCS8_PREFIX = new Uint8Array([
  0x30, 0x2e, 0x02, 0x01, 0x00, 0x30, 0x05, 0x06, 0x03, 0x2b, 0x65, 0x6e, 0x04, 0x22, 0x04, 0x20,
]);
const X25519_BASEPOINT = (() => {
  const u = new Uint8Array(32);
  u[0] = 9;
  return u;
})();

async function webCryptoX25519(seed: Uint8Array, peerPub: Uint8Array): Promise<Uint8Array> {
  // WebCrypto X25519 private keys import as PKCS#8 only (no raw); the peer
  // public key imports raw. deriveBits against the basepoint (u=9) yields
  // the public key, avoiding JWK export differences between browsers.
  const privateKey = await crypto.subtle.importKey(
    "pkcs8",
    toArrayBuffer(concatBytes(X25519_PKCS8_PREFIX, seed)),
    { name: "X25519" } as AlgorithmIdentifier,
    false,
    ["deriveBits"],
  );
  const publicKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(peerPub),
    { name: "X25519" } as AlgorithmIdentifier,
    false,
    [],
  );
  const bits = await crypto.subtle.deriveBits(
    { name: "X25519", public: publicKey } as unknown as EcdhKeyDeriveParams,
    privateKey,
    256,
  );
  return new Uint8Array(bits);
}

function probeWebCryptoX25519(): Promise<boolean> {
  if (!webCryptoProbe) {
    webCryptoProbe = (async () => {
      try {
        if (!crypto?.subtle?.importKey || !crypto.subtle.deriveBits) return false;
        const out = await webCryptoX25519(new Uint8Array(32).fill(1), X25519_BASEPOINT);
        return out.byteLength === 32;
      } catch {
        return false;
      }
    })();
  }
  return webCryptoProbe;
}

async function nobleX25519(seed: Uint8Array, peerPub: Uint8Array): Promise<Uint8Array> {
  // Dynamically imported so browsers with native X25519 never download it.
  const { x25519 } = await import("@noble/curves/ed25519.js");
  // noble throws on small-order peer public keys; callers treat any throw
  // from x25519Shared as rejection, same as the all-zero check below.
  return x25519.getSharedSecret(seed, peerPub);
}

async function x25519Raw(seed: Uint8Array, peerPub: Uint8Array): Promise<Uint8Array> {
  if (seed.byteLength !== 32 || peerPub.byteLength !== 32) {
    throw new Error("Invalid X25519 key length");
  }
  const backend = forcedBackend ?? ((await probeWebCryptoX25519()) ? "webcrypto" : "noble");
  return backend === "webcrypto" ? webCryptoX25519(seed, peerPub) : nobleX25519(seed, peerPub);
}

export async function x25519Public(seed: Uint8Array): Promise<Uint8Array> {
  return x25519Raw(seed, X25519_BASEPOINT);
}

export async function x25519Shared(seed: Uint8Array, peerPub: Uint8Array): Promise<Uint8Array> {
  const shared = await x25519Raw(seed, peerPub);
  if (shared.every((b) => b === 0)) {
    // Small-order peer public key: never derive a key from this.
    throw new Error("Invalid X25519 peer public key");
  }
  return shared;
}

// -- HKDF-SHA-256 (RFC 5869), manual over HMAC so web/Android share one spec --

async function hmacSha256(key: Uint8Array, data: Uint8Array): Promise<Uint8Array> {
  const cryptoKey = await crypto.subtle.importKey(
    "raw",
    toArrayBuffer(key),
    { name: "HMAC", hash: "SHA-256" },
    false,
    ["sign"],
  );
  return new Uint8Array(await crypto.subtle.sign("HMAC", cryptoKey, toArrayBuffer(data)));
}

export async function hkdfSha256(
  ikm: Uint8Array,
  salt: Uint8Array,
  info: Uint8Array,
  length: number,
): Promise<Uint8Array> {
  const effectiveSalt = salt.byteLength > 0 ? salt : new Uint8Array(32);
  const prk = await hmacSha256(effectiveSalt, ikm);
  const blocks: Uint8Array[] = [];
  let previous: Uint8Array = new Uint8Array(0);
  let produced = 0;
  for (let counter = 1; produced < length; counter++) {
    previous = await hmacSha256(prk, concatBytes(previous, info, new Uint8Array([counter])));
    blocks.push(previous);
    produced += previous.byteLength;
  }
  return concatBytes(...blocks).slice(0, length);
}

// -- Sealed box: ephemeral X25519 + HKDF + AES-256-GCM, wire "x1."+base64url --

export function sealAad(ctx: SealContext): Uint8Array {
  return utf8Encoder.encode(
    `tempo-seal-v1|${ctx.kind}|${ctx.fromAccountId}|${ctx.toAccountId}|${ctx.contextId}`,
  );
}

function encodeSealedPlaintext(payload: SealedKeyPayload): Uint8Array {
  // Key order is part of the shared vectors: v, kind, key, groupId.
  const obj: Record<string, unknown> = { v: 1, kind: payload.kind, key: payload.key };
  if (payload.kind === "group-key") obj.groupId = payload.groupId;
  return utf8Encoder.encode(JSON.stringify(obj));
}

function validateSealedPayload(raw: unknown, ctx: SealContext): SealedKeyPayload {
  if (!raw || typeof raw !== "object") throw new Error("Invalid sealed key payload");
  const p = raw as Record<string, unknown>;
  if (p.v !== 1) throw new Error("Invalid sealed key payload version");
  if (p.kind !== ctx.kind) throw new Error("Sealed key kind mismatch");
  if (!isValidKeyB64(p.key)) throw new Error("Invalid sealed key material");
  if (ctx.kind === "group-key") {
    if (p.groupId !== ctx.contextId || !ctx.contextId) {
      throw new Error("Sealed group key context mismatch");
    }
    return { v: 1, kind: "group-key", key: p.key, groupId: ctx.contextId };
  }
  if (ctx.contextId !== "" || p.groupId !== undefined) {
    throw new Error("Sealed profile key context mismatch");
  }
  return { v: 1, kind: "profile-key", key: p.key };
}

async function sealToInternal(
  recipientPubB64: string,
  payload: SealedKeyPayload,
  ctx: SealContext,
  ephemeralSeed: Uint8Array,
  iv: Uint8Array,
): Promise<string> {
  if (payload.kind !== ctx.kind) throw new Error("Sealed key kind mismatch");
  if (!isValidKeyB64(payload.key)) throw new Error("Invalid sealed key material");
  if (ctx.kind === "group-key" && payload.groupId !== ctx.contextId) {
    throw new Error("Sealed group key context mismatch");
  }
  const recipientPub = fromBase64Url(recipientPubB64);
  if (recipientPub.byteLength !== 32) throw new Error("Invalid identity public key");
  const ephemeralPub = await x25519Public(ephemeralSeed);
  const shared = await x25519Shared(ephemeralSeed, recipientPub);
  const derived = await hkdfSha256(
    shared,
    concatBytes(ephemeralPub, recipientPub),
    utf8Encoder.encode("tempo-seal-v1"),
    32,
  );
  const body = await seal(encodeSealedPlaintext(payload), toBase64Url(derived), sealAad(ctx), iv);
  const blob = concatBytes(new Uint8Array([SEALED_BLOB_VERSION]), ephemeralPub, body);
  return SEALED_WIRE_PREFIX + toBase64Url(blob);
}

export async function sealTo(
  recipientPubB64: string,
  payload: SealedKeyPayload,
  ctx: SealContext,
): Promise<string> {
  return sealToInternal(
    recipientPubB64,
    payload,
    ctx,
    crypto.getRandomValues(new Uint8Array(32)),
    crypto.getRandomValues(new Uint8Array(12)),
  );
}

/**
 * Deterministic seal for shared test vectors ONLY. Production code must use
 * sealTo (random ephemeral seed + IV); reusing an ephemeral seed would
 * destroy the box's confidentiality.
 */
export async function __sealToDeterministicForTests(
  recipientPubB64: string,
  payload: SealedKeyPayload,
  ctx: SealContext,
  ephemeralSeed: Uint8Array,
  iv: Uint8Array,
): Promise<string> {
  return sealToInternal(recipientPubB64, payload, ctx, ephemeralSeed, iv);
}

export async function openSealed(
  identitySeedBytes: Uint8Array,
  wire: string,
  ctx: SealContext,
): Promise<SealedKeyPayload> {
  if (!isSealedWire(wire)) throw new Error("Not a sealed key payload");
  const blob = fromBase64Url(wire.slice(SEALED_WIRE_PREFIX.length));
  // version(1) || ephemeralPub(32) || iv(12) || ciphertext || tag(16)
  if (blob.byteLength <= 1 + 32 + 12 + 16) throw new Error("Damaged sealed key payload");
  if (blob[0] !== SEALED_BLOB_VERSION) throw new Error("Unsupported sealed key version");
  const ephemeralPub = blob.slice(1, 33);
  const body = blob.slice(33);
  const myPub = await x25519Public(identitySeedBytes);
  const shared = await x25519Shared(identitySeedBytes, ephemeralPub);
  const derived = await hkdfSha256(
    shared,
    concatBytes(ephemeralPub, myPub),
    utf8Encoder.encode("tempo-seal-v1"),
    32,
  );
  const plain = await open(body, toBase64Url(derived), sealAad(ctx));
  return validateSealedPayload(JSON.parse(utf8Decoder.decode(plain)), ctx);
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
