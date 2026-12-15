import { DBSchema, deleteDB, IDBPDatabase, openDB } from "idb";
import { createCollection, TimetableCollection, validateCollection } from "../core/model";
import { decodeCollection } from "../core/codec";

export interface TempoDbSchema extends DBSchema {
  collection: {
    key: "primary";
    value: TimetableCollection;
  };
  shares: {
    key: string;
    value: string;
  };
  friends: {
    key: string;
    value: unknown;
  };
  groups: {
    key: string;
    value: unknown;
  };
  socialCache: {
    key: string;
    value: unknown;
  };
  chat: {
    key: string;
    value: unknown;
  };
  meta: {
    key: string;
    value: unknown;
  };
  keystore: {
    key: string;
    value: unknown;
  };
}

const DB_NAME = "tempo-db";
const DB_VERSION = 1;

let dbPromise: Promise<IDBPDatabase<TempoDbSchema>> | null = null;
let collectionMutex: Promise<unknown> = Promise.resolve();

export function getTempoDb(): Promise<IDBPDatabase<TempoDbSchema>> {
  if (!dbPromise) {
    dbPromise = openDB<TempoDbSchema>(DB_NAME, DB_VERSION, {
      upgrade(db) {
        const stores = [
          "collection",
          "shares",
          "friends",
          "groups",
          "socialCache",
          "chat",
          "meta",
          "keystore",
        ] as const;
        for (const name of stores) {
          if (!db.objectStoreNames.contains(name)) {
            db.createObjectStore(name);
          }
        }
      },
    });
  }
  return dbPromise;
}

export async function readCollection(): Promise<TimetableCollection> {
  const db = await getTempoDb();
  const existing = await db.get("collection", "primary");
  if (!existing) {
    const fresh = createCollection();
    await db.put("collection", fresh, "primary");
    return fresh;
  }
  try {
    return decodeCollection(JSON.stringify(existing));
  } catch {
    validateCollection(existing);
    return existing;
  }
}

export function updateCollectionAtomic(
  transform: (current: TimetableCollection) => TimetableCollection,
): Promise<TimetableCollection> {
  const task = collectionMutex.then(async () => {
    const db = await getTempoDb();
    const current = await readCollection();
    const next = transform(current);
    validateCollection(next);
    await db.put("collection", next, "primary");
    return next;
  });
  collectionMutex = task.catch(() => undefined);
  return task;
}

export async function getMeta<T>(key: string): Promise<T | undefined> {
  const db = await getTempoDb();
  return (await db.get("meta", key)) as T | undefined;
}

export async function setMeta(key: string, value: unknown): Promise<void> {
  const db = await getTempoDb();
  await db.put("meta", value, key);
}

export async function deleteMeta(key: string): Promise<void> {
  const db = await getTempoDb();
  await db.delete("meta", key);
}

export async function resetTempoDbForTests(): Promise<void> {
  const existing = dbPromise;
  dbPromise = null;
  collectionMutex = Promise.resolve();
  if (existing) {
    try {
      const db = await existing;
      db.close();
    } catch {
      // ignore failed open during teardown
    }
  }
  await deleteDB(DB_NAME);
}

export async function requestPersistentStorage(): Promise<boolean> {
  if (typeof navigator === "undefined" || !navigator.storage?.persist) return false;
  try {
    const already = await navigator.storage.persisted();
    if (already) return true;
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
