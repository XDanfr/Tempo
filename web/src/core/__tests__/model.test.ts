import { describe, expect, it } from "vitest";
import {
  createCollection,
  createTimetable,
  isReadOnlyTimetable,
  ownTimetable,
} from "../model";

describe("read-only and own timetable helpers", () => {
  it("identifies read-only timetables by person !== null", () => {
    const mine = createTimetable({ name: "My Week", person: null });
    const friend = createTimetable({ name: "Alex's timetable", person: "Alex" });

    expect(isReadOnlyTimetable(mine)).toBe(false);
    expect(isReadOnlyTimetable(friend)).toBe(true);
  });

  it("ownTimetable returns active timetable when it belongs to the user", () => {
    const own1 = createTimetable({ name: "Own 1", person: null });
    const own2 = createTimetable({ name: "Own 2", person: null });
    const friend = createTimetable({ name: "Alex's timetable", person: "Alex" });

    const collection = createCollection({
      activeId: "own-2",
      timetables: [
        { id: "own-1", timetable: own1, updatedAt: 100 },
        { id: "own-2", timetable: own2, updatedAt: 100 },
        { id: "friend-1", timetable: friend, updatedAt: 100 },
      ],
    });

    expect(ownTimetable(collection).name).toBe("Own 2");
  });

  it("ownTimetable returns first own timetable when a friend timetable is active", () => {
    const own1 = createTimetable({ name: "Own 1", person: null });
    const friend = createTimetable({ name: "Alex's timetable", person: "Alex" });

    const collection = createCollection({
      activeId: "friend-1",
      timetables: [
        { id: "own-1", timetable: own1, updatedAt: 100 },
        { id: "friend-1", timetable: friend, updatedAt: 100 },
      ],
    });

    expect(ownTimetable(collection).name).toBe("Own 1");
  });

  it("ownTimetable falls back to active timetable if no own timetable exists", () => {
    const friend = createTimetable({ name: "Alex's timetable", person: "Alex" });
    const collection = createCollection({
      activeId: "friend-1",
      timetables: [{ id: "friend-1", timetable: friend, updatedAt: 100 }],
    });

    expect(ownTimetable(collection).name).toBe("Alex's timetable");
  });
});
