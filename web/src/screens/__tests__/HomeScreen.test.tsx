import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable, isoDayOfWeek, Timetable, todayIsoLocal } from "../../core/model";
import { useTempoStore } from "../../state/store";
import { HomeScreen } from "../HomeScreen";

function seedHomeStore(timetable: Timetable, extraTimetables: Array<{ id: string; timetable: Timetable }> = []) {
  useTempoStore.setState({
    ready: true,
    collection: createCollection({
      activeId: "mine",
      timetables: [
        { id: "mine", timetable, updatedAt: 100 },
        ...extraTimetables.map((e) => ({ id: e.id, timetable: e.timetable, updatedAt: 100 })),
      ],
      profileName: "Dan",
      progress: timetable.progress,
    }),
  });
}

describe("screens/HomeScreen", () => {
  afterEach(() => {
    vi.useRealTimers();
  });

  it("shows empty timetable CTA and triggers onAddSession when clicked", async () => {
    const emptyTt = createTimetable({ name: "My Week", onboarded: true, sessions: [] });
    seedHomeStore(emptyTt);
    const onAddSession = vi.fn();
    const user = userEvent.setup();

    render(
      <HomeScreen
        timetable={emptyTt}
        navigate={vi.fn()}
        onEditBlock={vi.fn()}
        onAddSession={onAddSession}
      />,
    );

    expect(screen.getByText("Build your timetable")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Build your timetable/i }));
    expect(onAddSession).toHaveBeenCalledTimes(1);
  });

  it("renders active lesson hero card with check-in button and Today's rhythm", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 1, 2, 9, 30, 0)); // Monday 2026-02-02 09:30 local
    const todayIso = todayIsoLocal();
    const dow = isoDayOfWeek(todayIso);

    const tt = createTimetable({
      name: "College",
      onboarded: true,
      progress: "STREAKS",
      days: [{ day: dow, time: { start: 540, end: 780 } }],
      subjects: [
        { id: "sub-1", name: "Chemistry", colour: 0xff4caf50, icon: "SCIENCE", location: "Lab A" },
        { id: "sub-2", name: "History", colour: 0xff2196f3, icon: "BOOK", location: "R4" },
      ],
      sessions: [
        {
          id: "sess-1",
          subjectId: "sub-1",
          day: dow,
          time: { start: 540, end: 600 },
          location: "Lab A",
          notes: "",
          cycleWeek: null,
        },
        {
          id: "sess-2",
          subjectId: "sub-2",
          day: dow,
          time: { start: 660, end: 720 },
          location: "R4",
          notes: "",
          cycleWeek: null,
        },
      ],
    });
    seedHomeStore(tt);
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    useTempoStore.setState({ update: updateSpy });

    const navigate = vi.fn();
    const onEditBlock = vi.fn();
    const user = userEvent.setup();

    render(
      <HomeScreen
        timetable={tt}
        navigate={navigate}
        onEditBlock={onEditBlock}
        onAddSession={vi.fn()}
      />,
    );

    expect(screen.getAllByText("Chemistry").length).toBeGreaterThan(0);
    expect(screen.getByText("30 min left")).toBeInTheDocument();

    // Check in button triggers store update
    await user.click(screen.getByRole("button", { name: "Check in" }));
    expect(updateSpy).toHaveBeenCalledWith("Checked in", expect.any(Function));

    // Clicking an upcoming lesson in Today's rhythm opens block editor
    await user.click(screen.getByRole("button", { name: /History/i }));
    expect(onEditBlock).toHaveBeenCalledWith(expect.objectContaining({ kind: "lesson" }));

    // Full timetable button navigates to /timetable
    await user.click(screen.getByRole("button", { name: /Full timetable/i }));
    expect(navigate).toHaveBeenCalledWith("/timetable");
  });

  it("shows Done for today state after all scheduled lessons finish", () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 1, 2, 18, 0, 0)); // Monday 2026-02-02 18:00 local
    const todayIso = todayIsoLocal();
    const dow = isoDayOfWeek(todayIso);

    const tt = createTimetable({
      name: "College",
      onboarded: true,
      days: [{ day: dow, time: { start: 540, end: 600 } }],
      subjects: [{ id: "sub-1", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "" }],
      sessions: [
        {
          id: "sess-1",
          subjectId: "sub-1",
          day: dow,
          time: { start: 540, end: 600 },
          location: "",
          notes: "",
          cycleWeek: null,
        },
      ],
    });
    seedHomeStore(tt);

    render(
      <HomeScreen
        timetable={tt}
        navigate={vi.fn()}
        onEditBlock={vi.fn()}
        onAddSession={vi.fn()}
      />,
    );

    expect(screen.getByText("Done for today")).toBeInTheDocument();
  });
});
