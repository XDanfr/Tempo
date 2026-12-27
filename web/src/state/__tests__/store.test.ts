import { beforeEach, describe, expect, it, vi } from "vitest";
import { ChangeHistory, createCollection, TimetableCollection } from "../../core/model";

const dbState = vi.hoisted(() => {
  let stored: TimetableCollection | null = null;
  let mutex: Promise<unknown> = Promise.resolve();
  let failNextUpdate: Error | null = null;
  const readCollection = vi.fn(async () => {
    if (!stored) stored = createCollection();
    return structuredClone(stored);
  });
  const updateCollectionAtomic = vi.fn((transform: (c: TimetableCollection) => TimetableCollection) => {
    const task = mutex.then(async () => {
      if (!stored) stored = createCollection();
      const next = transform(structuredClone(stored));
      if (failNextUpdate) {
        const err = failNextUpdate;
        failNextUpdate = null;
        throw err;
      }
      stored = structuredClone(next);
      return structuredClone(stored);
    });
    mutex = task.catch(() => undefined);
    return task;
  });
  return {
    get stored() {
      return stored;
    },
    set stored(val: TimetableCollection | null) {
      stored = val;
    },
    set failNextUpdate(err: Error | null) {
      failNextUpdate = err;
    },
    resetMutex() {
      mutex = Promise.resolve();
    },
    readCollection,
    updateCollectionAtomic,
    requestPersistentStorage: vi.fn(async () => true),
  };
});

vi.mock("../../storage/db", () => ({
  readCollection: dbState.readCollection,
  updateCollectionAtomic: dbState.updateCollectionAtomic,
  requestPersistentStorage: dbState.requestPersistentStorage,
}));

vi.mock("../../core/achievements", () => ({
  recordAchievementEvent: vi.fn(),
}));

import { useTempoStore } from "../store";

function deferred<T>() {
  let resolve!: (val: T) => void;
  const promise = new Promise<T>((res) => {
    resolve = res;
  });
  return { promise, resolve };
}

describe("ChangeHistory.clear()", () => {
  it("clears past, future, labels, and increments revision", () => {
    const history = new ChangeHistory<number>(10);
    history.record(1, 2, "step 1");
    history.record(2, 3, "step 2");
    history.didUndo(3);
    expect(history.canUndo).toBe(true);
    expect(history.canRedo).toBe(true);
    const revBefore = history.revision;

    history.clear();
    expect(history.canUndo).toBe(false);
    expect(history.canRedo).toBe(false);
    expect(history.undoLabel).toBeNull();
    expect(history.redoLabel).toBeNull();
    expect(history.undoTarget()).toBeNull();
    expect(history.redoTarget()).toBeNull();
    expect(history.revision).toBe(revBefore + 1);
  });
});

describe("useTempoStore hardening", () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    dbState.resetMutex();
    dbState.failNextUpdate = null;
    dbState.stored = createCollection();
    useTempoStore.setState({
      ready: false,
      collection: null,
      localEditRevision: 0,
      error: null,
      feedback: null,
      canUndo: false,
      canRedo: false,
      undoLabel: null,
      redoLabel: null,
    });
  });

  it("deduplicates concurrent init() calls so readCollection runs once", async () => {
    const gate = deferred<TimetableCollection>();
    const initial = createCollection();
    dbState.readCollection.mockReturnValueOnce(gate.promise);

    const p1 = useTempoStore.getState().init();
    const p2 = useTempoStore.getState().init();
    gate.resolve(initial);
    await Promise.all([p1, p2]);

    expect(dbState.readCollection).toHaveBeenCalledTimes(1);
    expect(useTempoStore.getState().ready).toBe(true);
    expect(useTempoStore.getState().collection).toEqual(initial);
  });

  it("clears undo/redo history in refreshFromDb when remote data differs, and preserves it when identical", async () => {
    await useTempoStore.getState().init();
    await useTempoStore.getState().update("Rename timetable", (t) => ({ ...t, name: "Local Edit" }));
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().undoLabel).toBe("Rename timetable");
    expect(useTempoStore.getState().localEditRevision).toBe(1);

    // No-op refresh: DB matches in-memory state -> history preserved, collection reference stable, revision unchanged
    const collectionRefBefore = useTempoStore.getState().collection;
    await useTempoStore.getState().refreshFromDb();
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().collection).toBe(collectionRefBefore);
    expect(useTempoStore.getState().localEditRevision).toBe(1);

    // Remote change written directly to DB -> history cleared, localEditRevision NOT incremented
    const remote = structuredClone(dbState.stored!);
    remote.timetables[0].timetable.name = "Remote Synced";
    dbState.stored = remote;

    await useTempoStore.getState().refreshFromDb();
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe("Remote Synced");
    expect(useTempoStore.getState().localEditRevision).toBe(1);
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().undoLabel).toBeNull();
    expect(useTempoStore.getState().redoLabel).toBeNull();

    // Subsequent undo() must be a no-op and not overwrite remote edits
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe("Remote Synced");
    expect(useTempoStore.getState().localEditRevision).toBe(1);
  });

  it("increments localEditRevision only on actual local mutations (including undo/redo), never on no-ops", async () => {
    await useTempoStore.getState().init();
    expect(useTempoStore.getState().localEditRevision).toBe(0);

    // True no-op (selecting already-active timetable) does not bump localEditRevision
    const activeId = useTempoStore.getState().collection!.activeId;
    await useTempoStore.getState().select(activeId);
    expect(useTempoStore.getState().localEditRevision).toBe(0);

    // Actual local edit bumps localEditRevision
    await useTempoStore.getState().update("Rename", (t) => ({ ...t, name: "Spring" }));
    expect(useTempoStore.getState().localEditRevision).toBe(1);

    // Undo and redo each bump localEditRevision
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().localEditRevision).toBe(2);
    await useTempoStore.getState().redo();
    expect(useTempoStore.getState().localEditRevision).toBe(3);

    // resetLocalState clears undo history and resets localEditRevision
    useTempoStore.getState().resetLocalState();
    expect(useTempoStore.getState().localEditRevision).toBe(0);
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).not.toBe("Spring");
  });

  it("serializes concurrent undo() and update() calls cleanly with consistent history", async () => {
    await useTempoStore.getState().init();
    const originalName = useTempoStore.getState().collection!.timetables[0].timetable.name;
    await useTempoStore.getState().update("Edit 1", (t) => ({ ...t, name: "First" }));
    expect(useTempoStore.getState().canUndo).toBe(true);

    // Fire undo and update concurrently
    await Promise.all([
      useTempoStore.getState().undo(),
      useTempoStore.getState().update("Edit 2", (t) => ({ ...t, name: `${t.name} + Second` })),
    ]);

    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe(`${originalName} + Second`);
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().canRedo).toBe(false);

    // Undo should cleanly restore the state before Edit 2 (which is originalName)
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe(originalName);
  });

  it("catches and surfaces save errors during undo() and redo()", async () => {
    await useTempoStore.getState().init();
    await useTempoStore.getState().update("Edit 1", (t) => ({ ...t, name: "Changed" }));

    dbState.failNextUpdate = new Error("Disk full on undo");
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().error).toBe("Disk full on undo");

    // Re-sync history via refreshFromDb and test redo error
    dbState.stored = createCollection();
    await useTempoStore.getState().refreshFromDb();
    await useTempoStore.getState().update("Edit 2", (t) => ({ ...t, name: "Changed 2" }));
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().canRedo).toBe(true);

    dbState.failNextUpdate = new Error("Disk full on redo");
    await useTempoStore.getState().redo();
    expect(useTempoStore.getState().error).toBe("Disk full on redo");
  });

  it("blocks update() as a no-op without mutating IndexedDB or undo history when active timetable is read-only", async () => {
    const own = createCollection().timetables[0].timetable;
    const friend = { ...own, name: "Alex's timetable", person: "Alex", onboarded: true };
    dbState.stored = createCollection({
      activeId: "friend",
      timetables: [
        { id: "mine", timetable: { ...own, name: "Mine", person: null, onboarded: true }, updatedAt: 100 },
        { id: "friend", timetable: friend, updatedAt: 100 },
      ],
    });
    await useTempoStore.getState().init();
    dbState.updateCollectionAtomic.mockClear();

    await useTempoStore.getState().update("Check in", (t) => ({
      ...t,
      checkIns: [...t.checkIns, { date: "2026-02-02", sessionId: "s1" }],
      frozenDays: [...t.frozenDays, "2026-02-02"],
    }));

    expect(dbState.updateCollectionAtomic).not.toHaveBeenCalled();
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().feedback).toBeNull();
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "friend")?.timetable.checkIns).toEqual([]);
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "friend")?.timetable.frozenDays).toEqual([]);
  });

  it("keeps metadata actions and app-wide settings working while viewing a read-only timetable", async () => {
    const own = createCollection().timetables[0].timetable;
    const friend = { ...own, name: "Alex's timetable", person: "Alex", onboarded: true };
    dbState.stored = createCollection({
      activeId: "friend",
      timetables: [
        { id: "mine", timetable: { ...own, name: "Mine", person: null, onboarded: true }, updatedAt: 100 },
        { id: "friend", timetable: friend, updatedAt: 100 },
      ],
    });
    await useTempoStore.getState().init();

    // App-wide settings still work
    await useTempoStore.getState().setProgress("STREAKS");
    expect(useTempoStore.getState().collection?.progress).toBe("STREAKS");

    await useTempoStore.getState().setAchievements(false);
    expect(useTempoStore.getState().collection?.achievements).toBe(false);

    await useTempoStore.getState().setOwnAppearance({ ...own.appearance, preset: "OCEAN" });
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "mine")?.timetable.appearance.preset).toBe("OCEAN");

    // Metadata actions still work
    await useTempoStore.getState().rename("friend", "Alex Spring");
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "friend")?.timetable.name).toBe("Alex Spring");

    await useTempoStore.getState().setTimetablePerson("friend", "Alexander");
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "friend")?.timetable.person).toBe("Alexander");

    await useTempoStore.getState().importTimetable({ ...own, name: "Sam's timetable", person: "Sam" }, null);
    expect(useTempoStore.getState().collection?.timetables).toHaveLength(3);

    await useTempoStore.getState().remove("friend");
    expect(useTempoStore.getState().collection?.timetables.find((t) => t.id === "friend")).toBeUndefined();
  });

  it("refreshes Zustand collection state when a peer tab broadcasts collection-updated", async () => {
    await useTempoStore.getState().init();
    const updated = structuredClone(dbState.stored!);
    updated.profileName = "Peer Tab Edit";
    dbState.stored = updated;

    const { CROSS_TAB_CHANNEL_NAME } = await import("../../storage/crossTab");
    const peer = new BroadcastChannel(CROSS_TAB_CHANNEL_NAME);
    try {
      peer.postMessage({ type: "collection-updated", senderId: "peer-tab-2" });
      await vi.waitFor(() => {
        expect(useTempoStore.getState().collection?.profileName).toBe("Peer Tab Edit");
      });
    } finally {
      peer.close();
    }
  });
});
