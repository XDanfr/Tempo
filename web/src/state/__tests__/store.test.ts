import { describe, expect, it } from "vitest";
import { getUnlockedMap } from "../../core/achievements";
import { activeTimetable, createTimetable, defaultAppearance } from "../../core/model";
import { useTempoStore } from "../store";

describe("state/store (useTempoStore)", () => {
  it("initializes from IndexedDB, updates active timetable, and supports undo/redo with revision guards", async () => {
    await useTempoStore.getState().init();
    expect(useTempoStore.getState().ready).toBe(true);
    expect(useTempoStore.getState().collection).not.toBeNull();

    const initialName = activeTimetable(useTempoStore.getState().collection!).name;

    await useTempoStore.getState().update("Renamed active", (t) => ({ ...t, name: "Spring Term", onboarded: true }));
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Spring Term");
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().canRedo).toBe(false);
    expect(useTempoStore.getState().feedback).toMatchObject({ kind: "changed", label: "Renamed active" });

    // Mismatched revision is ignored
    await useTempoStore.getState().undo(999);
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Spring Term");

    // Valid undo restores initial name and records SECOND_THOUGHTS achievement
    await useTempoStore.getState().undo();
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe(initialName);
    expect(useTempoStore.getState().canUndo).toBe(false);
    expect(useTempoStore.getState().canRedo).toBe(true);
    expect(useTempoStore.getState().feedback).toMatchObject({ kind: "undone", label: "Renamed active" });
    expect(getUnlockedMap().SECOND_THOUGHTS).toBeTypeOf("number");

    // Redo reapplies change
    await useTempoStore.getState().redo();
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Spring Term");
    expect(useTempoStore.getState().canUndo).toBe(true);
    expect(useTempoStore.getState().canRedo).toBe(false);
  });

  it("creates, renames, duplicates with unique names, tags person, imports, and removes timetables", async () => {
    await useTempoStore.getState().init();
    const firstId = useTempoStore.getState().collection!.activeId;

    await useTempoStore.getState().create("Work");
    let col = useTempoStore.getState().collection!;
    expect(col.timetables).toHaveLength(2);
    const workId = col.activeId;
    expect(activeTimetable(col).name).toBe("Work");

    await useTempoStore.getState().rename(workId, "Work Shifts");
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Work Shifts");

    await useTempoStore.getState().duplicate(workId);
    expect(useTempoStore.getState().collection!.timetables).toHaveLength(3);
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Work Shifts copy");

    await useTempoStore.getState().duplicate(workId);
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Work Shifts copy (2)");

    await useTempoStore.getState().setTimetablePerson(workId, "Alex");
    const workEntry = useTempoStore.getState().collection!.timetables.find((t) => t.id === workId);
    expect(workEntry?.timetable.person).toBe("Alex");

    const imported = createTimetable({ name: "Imported Schedule", onboarded: false });
    await useTempoStore.getState().importTimetable(imported, null);
    expect(activeTimetable(useTempoStore.getState().collection!).name).toBe("Imported Schedule");
    expect(activeTimetable(useTempoStore.getState().collection!).onboarded).toBe(true);

    await useTempoStore.getState().select(firstId);
    expect(useTempoStore.getState().collection!.activeId).toBe(firstId);

    const beforeRemove = useTempoStore.getState().collection!.timetables.length;
    await useTempoStore.getState().remove(workId);
    expect(useTempoStore.getState().collection!.timetables.length).toBe(beforeRemove - 1);
  });

  it("updates collection preferences, feedback/errors, and UI state flags", async () => {
    await useTempoStore.getState().init();

    await useTempoStore.getState().setProgress("STREAKS");
    await useTempoStore.getState().setAchievements(false);
    await useTempoStore.getState().setProfileName("  Dan  ");
    await useTempoStore.getState().setOwnAppearance({
      ...defaultAppearance(),
      preset: "VIOLET",
      mode: "DARK",
      feel: "CALM",
      showIcons: false,
    });

    const col = useTempoStore.getState().collection!;
    expect(col.progress).toBe("STREAKS");
    expect(col.achievements).toBe(false);
    expect(col.profileName).toBe("Dan");
    expect(activeTimetable(col).appearance.preset).toBe("VIOLET");

    useTempoStore.getState().info("Saved!");
    const fb = useTempoStore.getState().feedback;
    expect(fb).toMatchObject({ kind: "info", text: "Saved!" });
    useTempoStore.getState().dismissFeedback(fb!.id);
    expect(useTempoStore.getState().feedback).toBeNull();

    useTempoStore.getState().showError("Oops");
    expect(useTempoStore.getState().error).toBe("Oops");
    useTempoStore.getState().dismissError();
    expect(useTempoStore.getState().error).toBeNull();

    useTempoStore.getState().setTimetableIsWeek(true);
    expect(useTempoStore.getState().timetableIsWeek).toBe(true);
    expect(getUnlockedMap().WEEK_AT_A_GLANCE).toBeTypeOf("number");
  });
});
