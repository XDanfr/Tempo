import { concatBytes, fromBase64Url, toBase64Url } from "../core/crypto";
import { getTempoDb } from "./db";

const DEVICE_WRAP_KEY_ID = "device-wrap-key-v1";
const WRAPPED_VAULT_META_KEY = "wrapped-vault-key-v1";
const ACCOUNT_ID_KEY = "account-id-v1";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

function toBuffer(bytes: Uint8Array): ArrayBuffer {
  const buf = new ArrayBuffer(bytes.byteLength);
  new Uint8Array(buf).set(bytes);
  return buf;
}

async function getOrCreateDeviceWrapKey(): Promise<CryptoKey> {
  const db = await getTempoDb();
  const stored = (await db.get("keystore", DEVICE_WRAP_KEY_ID)) as CryptoKey | undefined;
  if (stored) return stored;
  const created = await crypto.subtle.generateKey(
    { name: "AES-GCM", length: 256 },
    false, // non-extractable: key material never leaves WebCrypto
    ["encrypt", "decrypt"],
  );
  await db.put("keystore", created, DEVICE_WRAP_KEY_ID);
  return created;
}

export async function storeAccountSessionLocally(accountId: string, vaultKey: string | null): Promise<void> {
  const db = await getTempoDb();
  await db.put("meta", accountId, ACCOUNT_ID_KEY);
  if (vaultKey === null) {
    await db.delete("keystore", WRAPPED_VAULT_META_KEY);
    return;
  }
  const wrapKey = await getOrCreateDeviceWrapKey();
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const aad = utf8Encoder.encode(`tempo:${accountId}:vault`);
  const ciphertext = new Uint8Array(
    await crypto.subtle.encrypt(
      { name: "AES-GCM", iv: toBuffer(iv), additionalData: toBuffer(aad) },
      wrapKey,
      toBuffer(utf8Encoder.encode(vaultKey)),
    ),
  );
  await db.put("keystore", toBase64Url(concatBytes(iv, ciphertext)), WRAPPED_VAULT_META_KEY);
}

export async function loadAccountSessionLocally(): Promise<{ accountId: string; vaultKey: string | null } | null> {
  const db = await getTempoDb();
  const accountId = (await db.get("meta", ACCOUNT_ID_KEY)) as string | undefined;
  if (!accountId) return null;
  const wrappedB64 = (await db.get("keystore", WRAPPED_VAULT_META_KEY)) as string | undefined;
  if (!wrappedB64) return { accountId, vaultKey: null };
  try {
    const wrapKey = (await db.get("keystore", DEVICE_WRAP_KEY_ID)) as CryptoKey | undefined;
    if (!wrapKey) return { accountId, vaultKey: null };
    const data = fromBase64Url(wrappedB64);
    const iv = data.slice(0, 12);
    const ciphertext = data.slice(12);
    const aad = utf8Encoder.encode(`tempo:${accountId}:vault`);
    const plain = await crypto.subtle.decrypt(
      { name: "AES-GCM", iv: toBuffer(iv), additionalData: toBuffer(aad) },
      wrapKey,
      toBuffer(ciphertext),
    );
    return { accountId, vaultKey: utf8Decoder.decode(new Uint8Array(plain)) };
  } catch {
    return { accountId, vaultKey: null };
  }
}

const USER_SCOPED_STORES = [
  "collection",
  "shares",
  "friends",
  "groups",
  "socialCache",
  "chat",
] as const;

const ACCOUNT_META_EXACT_KEYS = new Set([
  ACCOUNT_ID_KEY,
  "session-rotated-at",
  "pending-recovery-vault",
  "identity-published",
  "saved-spots-v1",
]);

const ACCOUNT_META_PREFIXES = [
  "rev_",
  "hash_",
  "extras_",
  "syncedAt_",
  "rawMeta_",
  "key-exchange:",
];

const USER_SCOPED_LOCAL_STORAGE_KEYS = [
  "tempo-favourite-people",
  "tempo-achievements-v1",
  "tempo-achievement-events-v1",
  "tempo-achievements-seeded-v1",
];

function isAccountScopedMetaKey(key: unknown): key is string {
  if (typeof key !== "string") return false;
  if (ACCOUNT_META_EXACT_KEYS.has(key)) return true;
  return ACCOUNT_META_PREFIXES.some((prefix) => key.startsWith(prefix));
}

export async function clearAccountSessionLocally(): Promise<void> {
  const db = await getTempoDb();
  await db.delete("meta", ACCOUNT_ID_KEY);
  await db.delete("keystore", WRAPPED_VAULT_META_KEY);
}

/**
 * Clears all user-scoped local data (session keys, timetables, shares, friends,
 * groups, social cache, chat threads, account-scoped meta keys, and user-scoped
 * localStorage keys) while preserving device-wide preferences and the device
 * wrap key.
 */
export async function clearUserLocalData(): Promise<void> {
  await clearAccountSessionLocally();
  const db = await getTempoDb();

  if (typeof db.transaction === "function") {
    const tx = db.transaction([...USER_SCOPED_STORES, "meta"], "readwrite");
    for (const storeName of USER_SCOPED_STORES) {
      await tx.objectStore(storeName).clear();
    }
    const metaStore = tx.objectStore("meta");
    const metaKeys = await metaStore.getAllKeys();
    for (const key of metaKeys) {
      if (isAccountScopedMetaKey(key)) {
        await metaStore.delete(key);
      }
    }
    await tx.done;
  } else {
    for (const storeName of USER_SCOPED_STORES) {
      if (typeof db.clear === "function") {
        await db.clear(storeName);
      }
    }
    if (typeof db.getAllKeys === "function") {
      const metaKeys = await db.getAllKeys("meta");
      for (const key of metaKeys) {
        if (isAccountScopedMetaKey(key)) {
          await db.delete("meta", key);
        }
      }
    }
  }

  try {
    if (typeof localStorage !== "undefined") {
      for (const key of USER_SCOPED_LOCAL_STORAGE_KEYS) {
        localStorage.removeItem(key);
      }
    }
  } catch {
    // ignore storage access restrictions
  }
}
