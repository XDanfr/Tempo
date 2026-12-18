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

  it("preserves concurrent Monday session and Tuesday break edits and broadcasts collection-updated", async () => {
    await readCollection();
    const peer = new BroadcastChannel("tempo-sync");
    const events: Array<{ type: string }> = [];
    peer.onmessage = (ev) => events.push(ev.data as { type: string });

    try {
      await Promise.all([
        updateCollectionAtomic((c) => ({
          ...c,
          timetables: c.timetables.map((entry) =>
            entry.id === c.activeId
              ? {
                  ...entry,
                  timetable: {
                    ...entry.timetable,
                    subjects: [
                      ...entry.timetable.subjects,
                      { id: "sub-math", name: "Math", colour: 0, icon: "BOOK", location: "101" },
                    ],
                    sessions: [
                      ...entry.timetable.sessions,
                      {
                        id: "mon-math",
                        subjectId: "sub-math",
                        day: 1,
                        time: { start: 540, end: 600 },
                        location: "101",
                        notes: "",
                        cycleWeek: null,
                      },
                    ],
                  },
                }
              : entry,
          ),
        })),
        updateCollectionAtomic((c) => ({
          ...c,
          timetables: c.timetables.map((entry) =>
            entry.id === c.activeId
              ? {
                  ...entry,
                  timetable: {
                    ...entry.timetable,
                    breaks: [
                      ...entry.timetable.breaks,
                      {
                        id: "tue-lunch",
                        name: "Lunch",
                        days: [2],
                        time: { start: 720, end: 780 },
                        kind: "LUNCH",
                        cycleWeek: null,
                      },
                    ],
                  },
                }
              : entry,
          ),
        })),
      ]);

      const final = await readCollection();
      const active = final.timetables.find((t) => t.id === final.activeId)!.timetable;
      expect(active.sessions.map((s) => s.id)).toContain("mon-math");
      expect(active.breaks.map((b) => b.id)).toContain("tue-lunch");

      await vi.waitFor(() => {
        expect(events.filter((e) => e.type === "collection-updated").length).toBeGreaterThanOrEqual(2);
      });
    } finally {
      peer.close();
    }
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
