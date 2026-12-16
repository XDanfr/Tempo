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

    // No-op refresh: DB matches in-memory state -> history preserved
    await useTempoStore.getState().refreshFromDb();
    expect(useTempoStore.getState().canUndo).toBe(true);

    // Remote change written directly to DB -> history cleared
    const remote = structuredClone(dbState.stored!);
    remote.timetables[0].timetable.name = "Remote Synced";
    dbState.stored = remote;

    await useTempoStore.getState().refreshFromDb();
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe("Remote Synced");
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().undoLabel).toBeNull();
    expect(useTempoStore.getState().redoLabel).toBeNull();

    // Subsequent undo() must be a no-op and not overwrite remote edits
    await useTempoStore.getState().undo();
    expect(useTempoStore.getState().collection?.timetables[0].timetable.name).toBe("Remote Synced");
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
});
