import { describe, expect, it, vi } from "vitest";
import {
  deleteMeta,
  getMeta,
  getTempoDb,
  readCollection,
  requestPersistentStorage,
  setMeta,
  updateCollectionAtomic,
} from "../db";

describe("storage/db", () => {
  it("opens all 8 Tempo object stores and initializes a default collection", async () => {
    const db = await getTempoDb();
    expect(Array.from(db.objectStoreNames).sort()).toEqual([
      "chat",
      "collection",
      "friends",
      "groups",
      "keystore",
      "meta",
      "shares",
      "socialCache",
    ]);

    const col = await readCollection();
    expect(col.timetables.length).toBeGreaterThanOrEqual(1);
    expect(col.activeId).toBe(col.timetables[0].id);
  });

  it("serializes concurrent updateCollectionAtomic calls without losing updates", async () => {
    await readCollection();

    await Promise.all([
      updateCollectionAtomic((c) => ({ ...c, profileName: `${c.profileName}A` })),
      updateCollectionAtomic((c) => ({ ...c, profileName: `${c.profileName}B` })),
      updateCollectionAtomic((c) => ({ ...c, profileName: `${c.profileName}C` })),
    ]);

    const final = await readCollection();
    expect(final.profileName).toBe("ABC");
  });

  it("recovers the atomic mutex when a transform throws or fails validation", async () => {
    await readCollection();

    await expect(
      updateCollectionAtomic(() => {
        throw new Error("boom");
      }),
    ).rejects.toThrow("boom");

    const after = await updateCollectionAtomic((c) => ({ ...c, profileName: "Recovered" }));
    expect(after.profileName).toBe("Recovered");
  });

  it("reads, writes, and deletes metadata entries", async () => {
    expect(await getMeta("missing")).toBeUndefined();
    await setMeta("rev_acc1", 42);
    expect(await getMeta<number>("rev_acc1")).toBe(42);
    await deleteMeta("rev_acc1");
    expect(await getMeta("rev_acc1")).toBeUndefined();
  });

  it("handles requestPersistentStorage when storage API is absent or present", async () => {
    const originalStorage = navigator.storage;

    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: undefined,
    });
    expect(await requestPersistentStorage()).toBe(false);

    const persisted = vi.fn().mockResolvedValue(false);
    const persist = vi.fn().mockResolvedValue(true);
    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: { persisted, persist },
    });
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);

    persisted.mockResolvedValueOnce(true);
    expect(await requestPersistentStorage()).toBe(true);
    expect(persist).toHaveBeenCalledTimes(1);

    Object.defineProperty(navigator, "storage", {
      configurable: true,
      value: originalStorage,
    });
  });
});
