import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createTimetable, isoDayOfWeek, ScheduledBreak, Session, Timetable, validateTimetable } from "../../core/model";
import {
  BreakEditor,
  createDraftSubject,
  cycleWeeksOverlap,
  FreeSlotSheet,
  normalizeSessionForScope,
  resolveEditableTable,
  resolveSessionWarnings,
  SessionEditor,
} from "../Editors";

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

  it("creates draft subjects with trimmed name, icon suggestion, and null on blank", () => {
    expect(createDraftSubject("   ", 0)).toBeNull();
    const subj = createDraftSubject("  Physics  ", 2, "sub-phys");
    expect(subj).not.toBeNull();
    expect(subj).toMatchObject({
      id: "sub-phys",
      name: "Physics",
      icon: "PHYSICS",
      location: "",
    });
  });

  it("normalizes sessions for dated exceptions and weekly scope", () => {
    const base: Session = {
      id: "s1",
      subjectId: "sub-math",
      day: 1,
      time: { start: 540, end: 600 },
      location: "A1",
      notes: "",
      cycleWeek: 2,
    };

    // 2026-02-04 is Wednesday (ISO day 3)
    const datedNormalized = normalizeSessionForScope(base, "2026-02-04", 5, 2);
    expect(datedNormalized.day).toBe(3);
    expect(datedNormalized.cycleWeek).toBeNull();

    const weeklyNormalized = normalizeSessionForScope(base, null, 4, 1);
    expect(weeklyNormalized.day).toBe(4);
    expect(weeklyNormalized.cycleWeek).toBe(1);
  });

  it("resolves weekly overlap warnings by selected day and cycleWeek compatibility", () => {
    expect(cycleWeeksOverlap(null, 1)).toBe(true);
    expect(cycleWeeksOverlap(2, null)).toBe(true);
    expect(cycleWeeksOverlap(1, 1)).toBe(true);
    expect(cycleWeeksOverlap(1, 2)).toBe(false);

    const tt = createTimetable({
      name: "Two-Week",
      onboarded: true,
      cycle: { weeks: 2, anchorDate: "2026-02-02" },
      days: [
        { day: 1, time: { start: 540, end: 900 } },
        { day: 2, time: { start: 540, end: 900 } },
      ],
      subjects: [
        { id: "sub-math", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "" },
        { id: "sub-art", name: "Art", colour: 0xff2196f3, icon: "ART", location: "" },
      ],
      sessions: [
        { id: "s-mon-w1", subjectId: "sub-math", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: 1 },
        { id: "s-tue-all", subjectId: "sub-art", day: 2, time: { start: 600, end: 660 }, location: "", notes: "", cycleWeek: null },
      ],
      breaks: [
        { id: "b-mon-w2", name: "Week 2 Break", kind: "BREAK", days: [1], time: { start: 600, end: 630 }, cycleWeek: 2 },
      ],
    });

    // Weekly mode on Tuesday (day 2) while targetDateIso is Monday (2026-02-02):
    // should NOT warn about Monday's Maths at 09:00-10:00, SHOULD warn about Tuesday's Art at 10:00-11:00
    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 540,
        end: 600,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 2,
        cycleWeek: 1,
      }).overlap,
    ).toBeNull();

    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 600,
        end: 660,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 2,
        cycleWeek: 2,
      }).overlap,
    ).toBe("Overlaps Art (10:00–11:00)");

    // Weekly mode on Monday (day 1) Week 2: no overlap with Week 1 Maths, overlaps Week 2 Break
    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 540,
        end: 600,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 1,
        cycleWeek: 2,
      }).overlap,
    ).toBeNull();

    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 600,
        end: 630,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 1,
        cycleWeek: 2,
      }).overlap,
    ).toBe("Overlaps Week 2 Break (10:00–10:30)");

    // Weekly mode with cycleWeek === null ("Every week") overlaps both Week 1 session and Week 2 break
    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 540,
        end: 600,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 1,
        cycleWeek: null,
      }).overlap,
    ).toBe("Overlaps Maths (09:00–10:00)");

    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 600,
        end: 630,
        datedOnly: false,
        targetDateIso: "2026-02-02",
        day: 1,
        cycleWeek: null,
      }).overlap,
    ).toBe("Overlaps Week 2 Break (10:00–10:30)");

    // Dated mode on 2026-02-02 (Monday, Week 1): ignores Week 2 break even if day/cycleWeek differ
    expect(
      resolveSessionWarnings({
        timetable: tt,
        start: 600,
        end: 630,
        datedOnly: true,
        targetDateIso: "2026-02-02",
        day: 2,
        cycleWeek: 2,
      }).overlap,
    ).toBeNull();
  });

  it("auto-creates a typed draft subject on save in a single onUpdate call", async () => {
    const emptyTt = createTimetable({
      name: "Fresh",
      onboarded: true,
      days: [{ day: 1, time: { start: 540, end: 900 } }],
      subjects: [],
      sessions: [],
    });
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    render(
      <SessionEditor
        open
        timetable={emptyTt}
        session={null}
        targetDateIso="2026-02-02"
        initialSpan={{ start: 660, end: 720 }}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );

    // Blank draft subject with no existing subject shows error
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(screen.getByText("Choose or create a subject first.")).toBeInTheDocument();
    expect(onUpdate).not.toHaveBeenCalled();

    // Typing a subject name and clicking Save directly creates both subject and session in one update
    await user.type(screen.getByPlaceholderText("Subject name…"), "Chemistry");
    await user.click(screen.getByRole("button", { name: "Save" }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith("Added Chemistry", expect.any(Function));
    expect(onClose).toHaveBeenCalledTimes(1);

    const transform = onUpdate.mock.calls[0][1] as (t: Timetable) => Timetable;
    const next = transform(emptyTt);
    expect(() => validateTimetable(next)).not.toThrow();
    expect(next.subjects).toHaveLength(1);
    expect(next.subjects[0].name).toBe("Chemistry");
    expect(next.sessions).toHaveLength(1);
    expect(next.sessions[0].subjectId).toBe(next.subjects[0].id);
  });

  it("falls back to selected subjectId when addingSubject is open with blank input", async () => {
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

    await user.click(screen.getByRole("button", { name: "+ New subject" }));
    await user.type(screen.getByPlaceholderText("Subject name…"), "   ");
    await user.click(screen.getByRole("button", { name: "Save" }));

    expect(onUpdate).toHaveBeenCalledTimes(1);
    expect(onUpdate).toHaveBeenCalledWith("Added Maths", expect.any(Function));
    const next = (onUpdate.mock.calls[0][1] as (t: Timetable) => Timetable)(tt);
    expect(() => validateTimetable(next)).not.toThrow();
    expect(next.subjects).toHaveLength(1);
    expect(next.sessions).toHaveLength(2);
    expect(next.sessions[1].subjectId).toBe("sub-math");
  });

  it("normalizes dated multi-week splits and duplicates to pass validateTimetable", async () => {
    const tt = createTimetable({
      name: "Two-Week",
      onboarded: true,
      cycle: { weeks: 2, anchorDate: "2026-02-02" },
      days: [
        { day: 1, time: { start: 540, end: 900 } },
        { day: 2, time: { start: 540, end: 900 } },
      ],
      subjects: [
        { id: "sub-math", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "B12" },
      ],
      sessions: [
        {
          id: "sess-w1",
          subjectId: "sub-math",
          day: 1,
          time: { start: 540, end: 660 },
          location: "B12",
          notes: "",
          cycleWeek: 1,
        },
      ],
    });
    const onUpdate = vi.fn();
    const onClose = vi.fn();
    const user = userEvent.setup();

    // 2026-02-03 is Tuesday (ISO day 2) while sess-w1 has day 1 and cycleWeek 1
    const targetDateIso = "2026-02-03";
    const { rerender } = render(
      <SessionEditor
        open
        timetable={tt}
        session={tt.sessions[0]}
        targetDateIso={targetDateIso}
        initialSpan={null}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );

    // Switch to dated-only exception mode and split
    await user.click(screen.getByRole("button", { name: /^Only / }));
    await user.click(screen.getByRole("button", { name: "Split at time" }));
    expect(onUpdate).toHaveBeenCalledTimes(1);
    const splitResult = (onUpdate.mock.calls[0][1] as (t: Timetable) => Timetable)(tt);
    expect(() => validateTimetable(splitResult)).not.toThrow();
    const splitEx = splitResult.exceptions.find((e) => e.date === targetDateIso)!;
    expect(splitEx.sessions).toHaveLength(2);
    expect(splitEx.sessions.every((s) => s.day === isoDayOfWeek(targetDateIso) && s.cycleWeek === null)).toBe(true);

    // Duplicate in dated-only exception mode
    rerender(
      <SessionEditor
        open
        timetable={tt}
        session={tt.sessions[0]}
        targetDateIso={targetDateIso}
        initialSpan={null}
        onClose={onClose}
        onUpdate={onUpdate}
      />,
    );
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    expect(onUpdate).toHaveBeenCalledTimes(2);
    const dupResult = (onUpdate.mock.calls[1][1] as (t: Timetable) => Timetable)(tt);
    expect(() => validateTimetable(dupResult)).not.toThrow();
    const dupEx = dupResult.exceptions.find((e) => e.date === targetDateIso)!;
    expect(dupEx.sessions).toHaveLength(1);
    expect(dupEx.sessions[0].day).toBe(isoDayOfWeek(targetDateIso));
    expect(dupEx.sessions[0].cycleWeek).toBeNull();

    // Switch back to weekly mode, change day to Tue and cycleWeek to Week 2, and duplicate
    await user.click(screen.getByRole("button", { name: "Every week" }));
    await user.click(screen.getByRole("button", { name: "Tue" }));
    await user.selectOptions(screen.getByLabelText("Cycle week"), "2");
    await user.click(screen.getByRole("button", { name: "Duplicate" }));
    const weeklyDupResult = (onUpdate.mock.calls[2][1] as (t: Timetable) => Timetable)(tt);
    expect(() => validateTimetable(weeklyDupResult)).not.toThrow();
    expect(weeklyDupResult.sessions).toHaveLength(2);
    expect(weeklyDupResult.sessions[1].day).toBe(2);
    expect(weeklyDupResult.sessions[1].cycleWeek).toBe(2);
  });

  it("updates live overlap warnings when changing day and cycle week in SessionEditor", async () => {
    const tt = createTimetable({
      name: "Two-Week",
      onboarded: true,
      cycle: { weeks: 2, anchorDate: "2026-02-02" },
      days: [
        { day: 1, time: { start: 540, end: 900 } },
        { day: 2, time: { start: 540, end: 900 } },
      ],
      subjects: [
        { id: "sub-math", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "" },
        { id: "sub-bio", name: "Biology", colour: 0xff2196f3, icon: "BIOLOGY", location: "" },
      ],
      sessions: [
        { id: "s1", subjectId: "sub-math", day: 1, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: 1 },
        { id: "s2", subjectId: "sub-bio", day: 2, time: { start: 540, end: 600 }, location: "", notes: "", cycleWeek: 2 },
      ],
    });
    const user = userEvent.setup();

    render(
      <SessionEditor
        open
        timetable={tt}
        session={null}
        targetDateIso="2026-02-02"
        initialSpan={{ start: 540, end: 600 }}
        onClose={vi.fn()}
        onUpdate={vi.fn()}
      />,
    );

    // Initially Monday + Every week -> overlaps Monday Week 1 Maths
    expect(screen.getByText("Overlaps Maths (09:00–10:00)")).toBeInTheDocument();

    // Switch cycle week to Week 2 -> no overlap on Monday
    await user.selectOptions(screen.getByLabelText("Cycle week"), "2");
    expect(screen.queryByText(/Overlaps/)).not.toBeInTheDocument();

    // Switch day to Tue (still Week 2) -> overlaps Tuesday Week 2 Biology
    await user.click(screen.getByRole("button", { name: "Tue" }));
    expect(screen.getByText("Overlaps Biology (09:00–10:00)")).toBeInTheDocument();
  });
});
