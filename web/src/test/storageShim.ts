export type WebStorageName = "localStorage" | "sessionStorage";

export function isValidStorage(candidate: unknown): candidate is Storage {
  return (
    typeof candidate === "object" &&
    candidate !== null &&
    typeof (candidate as Storage).getItem === "function" &&
    typeof (candidate as Storage).setItem === "function" &&
    typeof (candidate as Storage).removeItem === "function" &&
    typeof (candidate as Storage).clear === "function" &&
    typeof (candidate as Storage).key === "function"
  );
}

export function createMemoryStorage(): Storage {
  const data = new Map<string, string>();
  return {
    get length() {
      return data.size;
    },
    clear() {
      data.clear();
    },
    getItem(key: string) {
      const normalized = String(key);
      return data.has(normalized) ? data.get(normalized)! : null;
    },
    key(index: number) {
      return Array.from(data.keys())[index] ?? null;
    },
    removeItem(key: string) {
      data.delete(String(key));
    },
    setItem(key: string, value: string) {
      data.set(String(key), String(value));
    },
  };
}

interface StorageHost {
  localStorage?: unknown;
  sessionStorage?: unknown;
  Storage?: unknown;
}

/**
 * Ensures `targetGlobal[name]` and `targetWindow[name]` both point to jsdom's
 * in-memory Storage (or a spec-compliant in-memory fallback).
 *
 * On Node 25/26+, Node's built-in experimental `localStorage` global shadows
 * jsdom's: without `--localstorage-file` it lacks Storage methods (breaking
 * `localStorage.clear()`), and with `--localstorage-file` it causes split-brain
 * between `window.localStorage` (jsdom) and `globalThis.localStorage` (Node
 * SQLite) plus database lock errors across parallel Vitest workers.
 */
export function bindJsdomStorage(
  targetGlobal: StorageHost,
  targetWindow: StorageHost,
  name: WebStorageName,
): Storage {
  let windowStorage: unknown;
  try {
    windowStorage = targetWindow[name];
  } catch {
    windowStorage = undefined;
  }

  const windowStorageCtor = targetWindow.Storage;
  const storage: Storage =
    isValidStorage(windowStorage) &&
    (typeof windowStorageCtor !== "function" || windowStorage instanceof windowStorageCtor)
      ? windowStorage
      : createMemoryStorage();

  if (storage !== windowStorage) {
    Object.defineProperty(targetWindow, name, {
      value: storage,
      writable: true,
      configurable: true,
    });
  }

  Object.defineProperty(targetGlobal, name, {
    value: storage,
    writable: true,
    configurable: true,
  });

  return storage;
}

export function ensureJsdomWebStorage(
  targetGlobal: StorageHost = globalThis as unknown as StorageHost,
  targetWindow: StorageHost = window as unknown as StorageHost,
): void {
  bindJsdomStorage(targetGlobal, targetWindow, "localStorage");
  bindJsdomStorage(targetGlobal, targetWindow, "sessionStorage");
}
