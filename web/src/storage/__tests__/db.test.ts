import { beforeEach, describe, expect, it, vi } from "vitest";

const idbMock = vi.hoisted(() => ({
  openDB: vi.fn(),
}));

vi.mock("idb", () => ({
  openDB: idbMock.openDB,
}));

function makeFakeDb() {
  const stores = new Map<string, Map<string, unknown>>();
  const ensure = (name: string) => {
    let s = stores.get(name);
    if (!s) {
      s = new Map();
      stores.set(name, s);
    }
    return s;
  };
  return {
    get: vi.fn(async (store: string, key: string) => ensure(store).get(key)),
    put: vi.fn(async (store: string, value: unknown, key: string) => {
      ensure(store).set(key, value);
      return key;
    }),
    delete: vi.fn(async (store: string, key: string) => {
      ensure(store).delete(key);
    }),
    getAllKeys: vi.fn(async (store: string) => Array.from(ensure(store).keys())),
  };
}

describe("storage/db hardening", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
  });

  it("resets dbPromise when openDB rejects so subsequent getTempoDb() calls retry cleanly", async () => {
    const fakeDb = makeFakeDb();
    idbMock.openDB
      .mockRejectedValueOnce(new Error("Quota exceeded"))
      .mockResolvedValueOnce(fakeDb);

    const { getTempoDb } = await import("../db");

    await expect(getTempoDb()).rejects.toThrow("Quota exceeded");
    const recovered = await getTempoDb();
    expect(recovered).toBe(fakeDb);
    expect(idbMock.openDB).toHaveBeenCalledTimes(2);
  });

  it("resets dbPromise when the database connection terminates unexpectedly", async () => {
    const fakeDb1 = makeFakeDb();
    const fakeDb2 = makeFakeDb();
    let onTerminated: (() => void) | undefined;

    idbMock.openDB
      .mockImplementationOnce(async (_name: string, _ver: number, opts?: { terminated?: () => void }) => {
        onTerminated = opts?.terminated;
        return fakeDb1;
      })
      .mockResolvedValueOnce(fakeDb2);

    const { getTempoDb } = await import("../db");

    const first = await getTempoDb();
    expect(first).toBe(fakeDb1);
    expect(typeof onTerminated).toBe("function");

    onTerminated!();
    const second = await getTempoDb();
    expect(second).toBe(fakeDb2);
    expect(idbMock.openDB).toHaveBeenCalledTimes(2);
  });

  it("serializes concurrent readCollection() calls on an empty DB so seeding happens only once", async () => {
    const fakeDb = makeFakeDb();
    let putCalls = 0;
    const origPut = fakeDb.put;
    fakeDb.put = vi.fn(async (store: string, value: unknown, key: string) => {
      putCalls++;
      // Yield a tick to widen any race window
      await new Promise((r) => setTimeout(r, 10));
      return origPut(store, value, key);
    });
    idbMock.openDB.mockResolvedValue(fakeDb);

    const { readCollection } = await import("../db");

    const [c1, c2, c3] = await Promise.all([readCollection(), readCollection(), readCollection()]);

    expect(putCalls).toBe(1);
    expect(c1.activeId).toBe(c2.activeId);
    expect(c2.activeId).toBe(c3.activeId);
  });

  it("registers blocking and blocked handlers, closes the DB handle on blocking, and reopens cleanly", async () => {
    const fakeDb1 = { ...makeFakeDb(), close: vi.fn() };
    const fakeDb2 = { ...makeFakeDb(), close: vi.fn() };
    let onBlocking: (() => void) | undefined;
    let onBlocked: (() => void) | undefined;

    idbMock.openDB
      .mockImplementationOnce(
        async (_name: string, _ver: number, opts?: { blocking?: () => void; blocked?: () => void }) => {
          onBlocking = opts?.blocking;
          onBlocked = opts?.blocked;
          return fakeDb1;
        },
      )
      .mockResolvedValueOnce(fakeDb2);

    const { getTempoDb } = await import("../db");

    const first = await getTempoDb();
    expect(first).toBe(fakeDb1);
    expect(typeof onBlocking).toBe("function");
    expect(typeof onBlocked).toBe("function");

    // Calling blocked should not throw
    expect(() => onBlocked!()).not.toThrow();

    // Calling blocking closes the handle and resets dbPromise so the next call reopens
    onBlocking!();
    expect(fakeDb1.close).toHaveBeenCalledTimes(1);

    const second = await getTempoDb();
    expect(second).toBe(fakeDb2);
    expect(idbMock.openDB).toHaveBeenCalledTimes(2);
  });

  it("executes updateCollectionAtomic read and write inside a single readwrite transaction", async () => {
    let stored: unknown = undefined;
    const store = {
      get: vi.fn(async () => stored),
      put: vi.fn(async (val: unknown) => {
        stored = val;
        return "primary";
      }),
    };
    const abort = vi.fn();
    const tx = {
      objectStore: vi.fn(() => store),
      abort,
      done: Promise.resolve(),
    };
    const transaction = vi.fn(() => tx);
    const fakeDb = { ...makeFakeDb(), transaction };
    idbMock.openDB.mockResolvedValue(fakeDb);

    const { updateCollectionAtomic } = await import("../db");
    const updated = await updateCollectionAtomic((c) => ({ ...c, profileName: "Atomic" }));

    expect(updated.profileName).toBe("Atomic");
    expect(transaction).toHaveBeenCalledTimes(1);
    expect(transaction).toHaveBeenCalledWith("collection", "readwrite");
    expect(store.get).toHaveBeenCalledTimes(1);
    expect(store.put).toHaveBeenCalledTimes(1);
    expect(fakeDb.get).not.toHaveBeenCalled();
    expect(fakeDb.put).not.toHaveBeenCalled();
    expect(abort).not.toHaveBeenCalled();
  });
});
