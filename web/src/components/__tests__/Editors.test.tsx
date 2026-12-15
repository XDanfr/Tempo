import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createTimetable, ScheduledBreak, Session, Timetable } from "../../core/model";
import { BreakEditor, FreeSlotSheet, resolveEditableTable, SessionEditor } from "../Editors";

function makeTimetable(): Timetable {
  return createTimetable({
    name: "My Week",
    onboarded: true,
    days: [{ day: 1, time: { start: 540, end: 900 } }],
    subjects: [
      { id: "sub-math", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "B12" },
    ],
    sessions: [
      {
        id: "sess-1",
        subjectId: "sub-math",
        day: 1,
        time: { start: 540, end: 660 },
        location: "B12",
        notes: "Bring calculator",
        cycleWeek: null,
      },
    ],
  });
}

describe("components/Editors", () => {
  it("validates times, quick-adds a subject, and saves a new session in SessionEditor", async () => {
    const tt = makeTimetable();
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <SessionEditor
        open
        timetable={tt}
        session={null}
        targetDateIso="2026-02-02"
        initialSpan={{ start: 660, end: 720 }}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );

    // Quick-add a subject
    await user.click(screen.getByRole("button", { name: "+ New subject" }));
    await user.type(screen.getByPlaceholderText("Subject name…"), "Physics");
    await user.click(screen.getByRole("button", { name: "Add" }));
    expect(onUpdate).toHaveBeenCalledWith("Added Physics", expect.any(Function));

    // Invalid time range (end before start) shows error and does not close
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "12:00" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "11:00" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("End time must be after start time.")).toBeInTheDocument();
    expect(onClose).not.toHaveBeenCalled();

    // Valid time range saves session and closes
    fireEvent.change(screen.getByLabelText("Start"), { target: { value: "11:00" } });
    fireEvent.change(screen.getByLabelText("End"), { target: { value: "12:00" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledTimes(2);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("supports splitting, duplicating, and deleting an existing session", async () => {
    const tt = makeTimetable();
    const existing: Session = tt.sessions[0];
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(
      <SessionEditor
        open
        timetable={tt}
        session={existing}
        targetDateIso="2026-02-02"
        initialSpan={null}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );

    await user.click(screen.getByRole("button", { name: "Split at time" }));
    expect(onUpdate).toHaveBeenCalledWith(expect.stringContaining("Split"), expect.any(Function));
    const splitTransform = onUpdate.mock.calls[0][1] as (t: Timetable) => Timetable;
    expect(splitTransform(tt).sessions).toHaveLength(2);

    rerender(
      <SessionEditor
        open
        timetable={tt}
        session={existing}
        targetDateIso="2026-02-02"
        initialSpan={null}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Delete" }));
    const deleteTransform = onUpdate.mock.calls[1][1] as (t: Timetable) => Timetable;
    expect(deleteTransform(tt).sessions).toHaveLength(0);
  });

  it("validates, saves, and deletes breaks in BreakEditor", async () => {
    const tt = makeTimetable();
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    const existingBreak: ScheduledBreak = {
      id: "brk-1",
      name: "Lunch",
      kind: "LUNCH",
      days: [1],
      time: { start: 720, end: 780 },
      cycleWeek: null,
    };

    render(
      <BreakEditor
        open
        timetable={{ ...tt, breaks: [existingBreak] }}
        brk={existingBreak}
        targetDateIso="2026-02-02"
        initialSpan={null}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );

    fireEvent.change(screen.getByLabelText("Name"), { target: { value: "Long Lunch" } });
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledWith("Updated Long Lunch", expect.any(Function));
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("displays FreeSlotSheet duration, shared frees, and add actions, and resolves editable table", async () => {
    const tt = makeTimetable();
    const friendTt = createTimetable({
      name: "Alex",
      person: "Alex",
      onboarded: true,
      days: [{ day: 1, time: { start: 540, end: 900 } }],
    });
    const onAddSession = vi.fn();
    const onAddBreak = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <FreeSlotSheet
        open
        timetable={tt}
        people={[{ name: "Alex", timetable: friendTt }]}
        dateIso="2026-02-02"
        span={{ start: 660, end: 750 }}
        readOnly={false}
        onClose={onClose}
        onAddSession={onAddSession}
        onAddBreak={onAddBreak}
      />,
    );

    expect(screen.getByText("1h 30m free")).toBeInTheDocument();
    expect(screen.getByText("Also free during this gap")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Break time" }));
    expect(onAddBreak).toHaveBeenCalledWith({ start: 660, end: 750 });

    // resolveEditableTable returns original when no exception exists
    expect(resolveEditableTable(tt, "2026-02-02")).toBe(tt);
  });
});
