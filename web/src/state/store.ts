import { create } from "zustand";
import {
  activeTimetable,
  addTimetableToCollection,
  Appearance,
  ChangeHistory,
  createCollection,
  deepEqual,
  isReadOnlyTimetable,
  newTimetableForCollection,
  ProgressMode,
  removeTimetableFromCollection,
  selectTimetableInCollection,
  setFixedNow,
  Timetable,
  TimetableCollection,
  todayIsoLocal,
  updateTimetableInCollection,
  validateCollection,
} from "../core/model";
import { recordAchievementEvent, resetDemoAchievements } from "../core/achievements";
import { buildDemoCollection, DemoVariant, parseDemoQuery, setDemoModeActive } from "../demo/demoMode";
import { ensureCrossTabChannel, onCrossTabEvent } from "../storage/crossTab";
import { readCollection, requestPersistentStorage, updateCollectionAtomic } from "../storage/db";

export type Feedback =
  | { kind: "changed"; id: number; label: string; revision: number }
  | { kind: "undone"; id: number; label: string; revision: number }
  | { kind: "info"; id: number; text: string };

interface TempoStoreState {
  ready: boolean;
  demoMode: boolean;
  demoVariant: DemoVariant | null;
  collection: TimetableCollection | null;
  localEditRevision: number;
  error: string | null;
  feedback: Feedback | null;
  canUndo: boolean;
  canRedo: boolean;
  undoLabel: string | null;
  redoLabel: string | null;
  selectedDate: string;
  timetableIsWeek: boolean;
  showTimetables: boolean;
  showProgress: boolean;
  showImageExport: boolean;
  immersiveThread: boolean;
  previewAppearance: Appearance | null;

  init: () => Promise<void>;
  refreshFromDb: () => Promise<void>;
  resetLocalState: () => void;
  update: (label: string | null, transform: (t: Timetable) => Timetable) => Promise<void>;
  select: (id: string) => Promise<void>;
  create: (name: string) => Promise<void>;
  rename: (id: string, name: string) => Promise<void>;
  setTimetablePerson: (id: string, person: string | null) => Promise<void>;
  duplicate: (id: string) => Promise<void>;
  remove: (id: string) => Promise<void>;
  importTimetable: (timetable: Timetable, replaceId: string | null) => Promise<void>;
  setProgress: (mode: ProgressMode) => Promise<void>;
  setOwnAppearance: (appearance: Appearance) => Promise<void>;
  setAchievements: (on: boolean) => Promise<void>;
  setProfileName: (name: string) => Promise<void>;
  undo: (expectedRevision?: number) => Promise<void>;
  redo: (expectedRevision?: number) => Promise<void>;
  dismissFeedback: (id: number) => void;
  info: (text: string) => void;
  showError: (message: string) => void;
  dismissError: () => void;
  setSelectedDate: (iso: string) => void;
  setTimetableIsWeek: (isWeek: boolean) => void;
  setShowTimetables: (open: boolean) => void;
  setShowProgress: (open: boolean) => void;
  setShowImageExport: (open: boolean) => void;
  setImmersiveThread: (immersive: boolean) => void;
  setPreviewAppearance: (appearance: Appearance | null) => void;
  clearPreviewAppearance: () => void;
}

let history = new ChangeHistory<TimetableCollection>(50);
let feedbackCounter = 0;
let initPromise: Promise<void> | null = null;

function uniqueName(name: string, collection: TimetableCollection): string {
  const existing = new Set(collection.timetables.map((t) => t.timetable.name));
  if (!existing.has(name)) return name;
  let suffix = 2;
  while (existing.has(`${name} (${suffix})`)) suffix++;
  return `${name} (${suffix})`;
}

export const useTempoStore = create<TempoStoreState>((set, get) => {
  async function commitCollection(
    label: string | null,
    transform: (current: TimetableCollection) => TimetableCollection,
  ): Promise<void> {
    try {
      if (get().demoMode) {
        const beforeSnap = get().collection;
        if (!beforeSnap) return;
        const afterSnap = transform(beforeSnap);
        validateCollection(afterSnap);
        const changed = history.record(beforeSnap, afterSnap, label);
        set((state) => ({
          collection: afterSnap,
          localEditRevision: changed ? state.localEditRevision + 1 : state.localEditRevision,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          undoLabel: history.undoLabel,
          redoLabel: history.redoLabel,
          feedback:
            changed && label !== null
              ? { kind: "changed", id: ++feedbackCounter, label, revision: history.revision }
              : state.feedback,
        }));
        return;
      }
      let beforeSnap: TimetableCollection | null = null;
      const afterSnap = await updateCollectionAtomic((prev) => {
        beforeSnap = prev;
        return transform(prev);
      });
      const changed = beforeSnap ? history.record(beforeSnap, afterSnap, label) : false;
      set((state) => ({
        collection: afterSnap,
        localEditRevision: changed ? state.localEditRevision + 1 : state.localEditRevision,
        canUndo: history.canUndo,
        canRedo: history.canRedo,
        undoLabel: history.undoLabel,
        redoLabel: history.redoLabel,
        feedback:
          changed && label !== null
            ? { kind: "changed", id: ++feedbackCounter, label, revision: history.revision }
            : state.feedback,
      }));
    } catch (e) {
      set({ error: e instanceof Error ? e.message : "Could not save this change. Try again." });
    }
  }

  return {
    ready: false,
    demoMode: false,
    demoVariant: null,
    collection: null,
    localEditRevision: 0,
    error: null,
    feedback: null,
    canUndo: false,
    canRedo: false,
    undoLabel: null,
    redoLabel: null,
    selectedDate: todayIsoLocal(),
    timetableIsWeek: false,
    showTimetables: false,
    showProgress: false,
    showImageExport: false,
    immersiveThread: false,
    previewAppearance: null,

    async init() {
      if (get().ready) return;
      if (initPromise) return initPromise;
      const run = (async () => {
        try {
          const search = typeof window !== "undefined" ? window.location.search : "";
          const demoConfig = parseDemoQuery(search);
          if (demoConfig) {
            setDemoModeActive(true);
            setFixedNow(demoConfig.fixedTime ?? null);
            resetDemoAchievements();
            const col = buildDemoCollection(demoConfig);
            set({
              ready: true,
              demoMode: true,
              demoVariant: demoConfig.variant,
              collection: col,
              selectedDate: todayIsoLocal(),
            });
            return;
          }
          ensureCrossTabChannel();
          setDemoModeActive(false);
          setFixedNow(null);
          const col = await readCollection();
          set({ ready: true, demoMode: false, demoVariant: null, collection: col });
          void requestPersistentStorage();
        } catch (e) {
          set({
            ready: true,
            error: e instanceof Error ? e.message : "Could not read your saved timetables.",
          });
        } finally {
          initPromise = null;
        }
      })();
      initPromise = run;
      return run;
    },

    async refreshFromDb() {
      if (get().demoMode) return;
      const col = await readCollection();
      const current = get().collection;
      if (!deepEqual(current, col)) {
        history.clear();
        set({
          collection: col,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          undoLabel: history.undoLabel,
          redoLabel: history.redoLabel,
        });
      }
    },

    resetLocalState() {
      history.clear();
      set((state) => ({
        collection: state.ready ? createCollection() : null,
        localEditRevision: 0,
        error: null,
        feedback: null,
        canUndo: false,
        canRedo: false,
        undoLabel: null,
        redoLabel: null,
        showTimetables: false,
        showProgress: false,
        showImageExport: false,
        immersiveThread: false,
        previewAppearance: null,
      }));
    },

    async update(label, transform) {
      const collection = get().collection;
      if (!collection) return;
      if (isReadOnlyTimetable(activeTimetable(collection))) return;
      await commitCollection(label, (c) => {
        if (isReadOnlyTimetable(activeTimetable(c))) return c;
        return updateTimetableInCollection(c, c.activeId, transform);
      });
    },

    async select(id) {
      await commitCollection(null, (c) => selectTimetableInCollection(c, id));
    },

    async create(name) {
      const clean = name.trim();
      if (!clean) return;
      await commitCollection(`Created ${clean}`, (c) =>
        addTimetableToCollection(c, crypto.randomUUID(), newTimetableForCollection(c, clean)),
      );
    },

    async rename(id, name) {
      const clean = name.trim();
      if (!clean) return;
      await commitCollection(`Renamed to ${clean}`, (c) =>
        updateTimetableInCollection(c, id, (t) => ({ ...t, name: clean })),
      );
    },

    async setTimetablePerson(id, person) {
      const clean = person?.trim() || null;
      await commitCollection(clean ? `Marked as ${clean}'s` : "Marked as mine", (c) =>
        updateTimetableInCollection(c, id, (t) => ({ ...t, person: clean })),
      );
    },

    async duplicate(id) {
      const source = get().collection?.timetables.find((t) => t.id === id)?.timetable;
      if (!source) return;
      await commitCollection(`Duplicated ${source.name}`, (c) =>
        addTimetableToCollection(c, crypto.randomUUID(), {
          ...source,
          name: uniqueName(`${source.name} copy`, c),
        }),
      );
    },

    async remove(id) {
      const name = get().collection?.timetables.find((t) => t.id === id)?.timetable.name ?? "timetable";
      await commitCollection(`Deleted ${name}`, (c) => removeTimetableFromCollection(c, id));
    },

    async importTimetable(timetable, replaceId) {
      const readyTable: Timetable = { ...timetable, onboarded: true, onboardingStep: 3 };
      const label = replaceId ? `Replaced with ${readyTable.name}` : `Imported ${readyTable.name}`;
      await commitCollection(label, (c) =>
        replaceId
          ? selectTimetableInCollection(
              updateTimetableInCollection(c, replaceId, () => readyTable),
              replaceId,
            )
          : addTimetableToCollection(c, crypto.randomUUID(), {
              ...readyTable,
              name: uniqueName(readyTable.name, c),
            }),
      );
    },

    async setProgress(mode) {
      await commitCollection(null, (c) => ({ ...c, progress: mode }));
    },

    async setOwnAppearance(appearance) {
      await commitCollection(null, (c) => {
        const active = activeTimetable(c);
        const target =
          active.person === null
            ? c.activeId
            : c.timetables.find((t) => t.timetable.person === null)?.id ?? c.activeId;
        return updateTimetableInCollection(c, target, (t) => ({ ...t, appearance }));
      });
    },

    async setAchievements(on) {
      await commitCollection(null, (c) => ({ ...c, achievements: on }));
    },

    async setProfileName(name) {
      const clean = name.trim().slice(0, 40);
      await commitCollection(null, (c) => ({ ...c, profileName: clean }));
    },

    async undo(expectedRevision) {
      try {
        let applied = false;
        let label: string | null = null;
        const applyUndo = (prev: TimetableCollection): TimetableCollection => {
          if (expectedRevision !== undefined && expectedRevision !== history.revision) {
            return prev;
          }
          const target = history.undoTarget();
          if (!target) return prev;
          label = history.didUndo(prev);
          applied = true;
          return target;
        };
        let afterSnap: TimetableCollection;
        if (get().demoMode) {
          const current = get().collection;
          if (!current) return;
          afterSnap = applyUndo(current);
        } else {
          afterSnap = await updateCollectionAtomic(applyUndo);
        }
        if (!applied) return;
        recordAchievementEvent("SECOND_THOUGHTS");
        set((state) => ({
          collection: afterSnap,
          localEditRevision: state.localEditRevision + 1,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          undoLabel: history.undoLabel,
          redoLabel: history.redoLabel,
          feedback: {
            kind: "undone",
            id: ++feedbackCounter,
            label: label ?? "last change",
            revision: history.revision,
          },
        }));
      } catch (e) {
        set({ error: e instanceof Error ? e.message : "Could not undo this change. Try again." });
      }
    },

    async redo(expectedRevision) {
      try {
        let applied = false;
        let label: string | null = null;
        const applyRedo = (prev: TimetableCollection): TimetableCollection => {
          if (expectedRevision !== undefined && expectedRevision !== history.revision) {
            return prev;
          }
          const target = history.redoTarget();
          if (!target) return prev;
          label = history.didRedo(prev);
          applied = true;
          return target;
        };
        let afterSnap: TimetableCollection;
        if (get().demoMode) {
          const current = get().collection;
          if (!current) return;
          afterSnap = applyRedo(current);
        } else {
          afterSnap = await updateCollectionAtomic(applyRedo);
        }
        if (!applied) return;
        set((state) => ({
          collection: afterSnap,
          localEditRevision: state.localEditRevision + 1,
          canUndo: history.canUndo,
          canRedo: history.canRedo,
          undoLabel: history.undoLabel,
          redoLabel: history.redoLabel,
          feedback: {
            kind: "changed",
            id: ++feedbackCounter,
            label: label ?? "Redid last change",
            revision: history.revision,
          },
        }));
      } catch (e) {
        set({ error: e instanceof Error ? e.message : "Could not redo this change. Try again." });
      }
    },

    dismissFeedback(id) {
      if (get().feedback?.id === id) set({ feedback: null });
    },

    info(text) {
      set({ feedback: { kind: "info", id: ++feedbackCounter, text } });
    },

    showError(message) {
      set({ error: message });
    },

    dismissError() {
      set({ error: null });
    },

    setSelectedDate(iso) {
      set({ selectedDate: iso });
    },

    setTimetableIsWeek(isWeek) {
      if (isWeek) recordAchievementEvent("WEEK_AT_A_GLANCE");
      set({ timetableIsWeek: isWeek });
    },

    setShowTimetables(open) {
      set({ showTimetables: open });
    },

    setShowProgress(open) {
      set({ showProgress: open });
    },

    setShowImageExport(open) {
      set({ showImageExport: open });
    },

    setImmersiveThread(immersive) {
      set({ immersiveThread: immersive });
    },

    setPreviewAppearance(appearance) {
      set({ previewAppearance: appearance });
    },

    clearPreviewAppearance() {
      if (get().previewAppearance !== null) {
        set({ previewAppearance: null });
      }
    },
  };
});

export function resetTempoStoreForTests(): void {
  history = new ChangeHistory<TimetableCollection>(50);
  feedbackCounter = 0;
  initPromise = null;
  setDemoModeActive(false);
  setFixedNow(null);
  resetDemoAchievements();
  useTempoStore.setState(
    {
      ...useTempoStore.getInitialState(),
      selectedDate: todayIsoLocal(),
    },
    true,
  );
}

onCrossTabEvent((event) => {
  if (event.type === "collection-updated" || event.type === "sync-completed") {
    const state = useTempoStore.getState();
    if (state.ready && !state.demoMode) {
      void state.refreshFromDb().catch(() => undefined);
    }
  }
});
