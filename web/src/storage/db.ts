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
    const pending = openDB<TempoDbSchema>(DB_NAME, DB_VERSION, {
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
      terminated() {
        if (dbPromise === pending) {
          dbPromise = null;
        }
      },
    }).catch((err) => {
      if (dbPromise === pending) {
        dbPromise = null;
      }
      throw err;
    });
    dbPromise = pending;
  }
  return dbPromise;
}

function decodeStoredCollection(existing: TimetableCollection): TimetableCollection {
  try {
    return decodeCollection(JSON.stringify(existing));
  } catch {
    validateCollection(existing);
    return existing;
  }
}

async function readOrSeedCollectionLocked(
  db: IDBPDatabase<TempoDbSchema>,
): Promise<TimetableCollection> {
  const existing = await db.get("collection", "primary");
  if (!existing) {
    const fresh = createCollection();
    await db.put("collection", fresh, "primary");
    return fresh;
  }
  return decodeStoredCollection(existing);
}

export async function readCollection(): Promise<TimetableCollection> {
  const db = await getTempoDb();
  const existing = await db.get("collection", "primary");
  if (existing) {
    return decodeStoredCollection(existing);
  }
  const task = collectionMutex.then(async () => {
    const lockedDb = await getTempoDb();
    return readOrSeedCollectionLocked(lockedDb);
  });
  collectionMutex = task.catch(() => undefined);
  return task;
}

export function updateCollectionAtomic(
  transform: (current: TimetableCollection) => TimetableCollection,
): Promise<TimetableCollection> {
  const task = collectionMutex.then(async () => {
    const db = await getTempoDb();
    const current = await readOrSeedCollectionLocked(db);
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
  const pending = collectionMutex;
  collectionMutex = Promise.resolve();
  await pending.catch(() => undefined);
  const existing = dbPromise;
  dbPromise = null;
  if (existing) {
    try {
      const db = await existing;
      db?.close?.();
    } catch {
      // ignore failed open during teardown
    }
  }
  try {
    await deleteDB(DB_NAME);
  } catch {
    // ignore if idb is partially mocked in unit tests
  }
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
