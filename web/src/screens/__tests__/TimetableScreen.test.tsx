import { fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { addDaysIso, createCollection, createTimetable, Timetable, todayIsoLocal } from "../../core/model";
import { useTempoStore } from "../../state/store";
import { TimetableScreen } from "../TimetableScreen";

function makeTimetable(): Timetable {
  return createTimetable({
    name: "Term 1",
    onboarded: true,
    days: [
      { day: 1, time: { start: 540, end: 780 } },
      { day: 2, time: { start: 540, end: 780 } },
    ],
    subjects: [
      { id: "sub-1", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "Room 101" },
    ],
    sessions: [
      {
        id: "sess-1",
        subjectId: "sub-1",
        day: 1,
        time: { start: 540, end: 600 },
        location: "Room 101",
        notes: "",
        cycleWeek: null,
      },
    ],
    breaks: [
      {
        id: "brk-1",
        name: "Morning Break",
        kind: "BREAK",
        days: [1],
        time: { start: 600, end: 630 },
        cycleWeek: null,
      },
    ],
  });
}

describe("screens/TimetableScreen", () => {
  it("renders Day view blocks, handles edit/free callbacks, and navigates dates via keyboard & strip", async () => {
    const tt = makeTimetable();
    const mondayIso = "2026-02-02"; // Monday
    useTempoStore.setState({
      ready: true,
      selectedDate: mondayIso,
      timetableIsWeek: false,
      collection: createCollection({
        activeId: "mine",
        timetables: [{ id: "mine", timetable: tt, updatedAt: 100 }],
      }),
    });

    const onEditSession = vi.fn();
    const onEditBreak = vi.fn();
    const onTapFree = vi.fn();
    const navigate = vi.fn();
    const user = userEvent.setup();

    render(
      <TimetableScreen
        timetable={tt}
        readOnly={false}
        navigate={navigate}
        onEditSession={onEditSession}
        onEditBreak={onEditBreak}
        onTapFree={onTapFree}
      />,
    );

    expect(screen.getByText("Maths")).toBeInTheDocument();
    expect(screen.getByText("Morning Break")).toBeInTheDocument();

    // Tap lesson -> onEditSession
    await user.click(screen.getByRole("button", { name: /Maths/i }));
    expect(onEditSession).toHaveBeenCalledWith(tt.sessions[0], mondayIso);

    // Tap break -> onEditBreak
    await user.click(screen.getByRole("button", { name: /Morning Break/i }));
    expect(onEditBreak).toHaveBeenCalledWith(tt.breaks[0], mondayIso);

    // Tap free gap -> onTapFree
    const freeButtons = screen.getAllByRole("button", { name: /free/i });
    await user.click(freeButtons[0]);
    expect(onTapFree).toHaveBeenCalledWith(mondayIso, expect.objectContaining({ start: 630 }));

    // ArrowRight advances selectedDate by 1 day
    fireEvent.keyDown(window, { key: "ArrowRight" });
    expect(useTempoStore.getState().selectedDate).toBe(addDaysIso(mondayIso, 1));

    // Subjects library button navigates to /library
    await user.click(screen.getByRole("button", { name: "Subjects and library" }));
    expect(navigate).toHaveBeenCalledWith("/library");
  });

  it("switches to Week view and renders weekly stats and subject breakdown", async () => {
    const tt = makeTimetable();
    useTempoStore.setState({
      ready: true,
      selectedDate: "2026-02-02",
      timetableIsWeek: false,
      collection: createCollection({
        activeId: "mine",
        timetables: [{ id: "mine", timetable: tt, updatedAt: 100 }],
      }),
    });

    const user = userEvent.setup();
    render(
      <TimetableScreen
        timetable={tt}
        readOnly={false}
        navigate={vi.fn()}
        onEditSession={vi.fn()}
        onEditBreak={vi.fn()}
        onTapFree={vi.fn()}
      />,
    );

    await user.click(screen.getByRole("tab", { name: "Week" }));
    expect(useTempoStore.getState().timetableIsWeek).toBe(true);

    // Re-render happens via Zustand subscription; weekly stat labels should appear
    expect(screen.getByText("Scheduled")).toBeInTheDocument();
    expect(screen.getByText("Free time")).toBeInTheDocument();
    expect(screen.getByText("Breaks")).toBeInTheDocument();

    // Week view day headers and short events meet WCAG 2.2 AA 24px minimum target height
    const monHeader = screen.getByRole("button", { name: /Open Monday 2/i });
    expect(monHeader.style.minHeight).toBe("24px");
    const mathsWeekEvent = screen.getByRole("button", { name: /Maths, Monday/i });
    expect(parseFloat(mathsWeekEvent.style.height)).toBeGreaterThanOrEqual(24);
  });

  it("does not trigger parent session edit when pressing Enter or Space on the nested check-in button", async () => {
    const yesterdayIso = addDaysIso(todayIsoLocal(), -1);
    const yesterdayDow = new Date(`${yesterdayIso}T12:00:00Z`).getUTCDay() || 7;
    const tt = createTimetable({
      name: "Term 1",
      onboarded: true,
      progress: "STREAKS",
      days: [{ day: yesterdayDow, time: { start: 540, end: 780 } }],
      subjects: [{ id: "sub-1", name: "Maths", colour: 0xff4caf50, icon: "MATHS", location: "Room 101" }],
      sessions: [
        {
          id: "sess-1",
          subjectId: "sub-1",
          day: yesterdayDow,
          time: { start: 540, end: 600 },
          location: "Room 101",
          notes: "",
          cycleWeek: null,
        },
      ],
    });
    const updateSpy = vi.fn().mockResolvedValue(undefined);
    useTempoStore.setState({
      ready: true,
      selectedDate: yesterdayIso,
      timetableIsWeek: false,
      update: updateSpy,
      collection: createCollection({
        activeId: "mine",
        progress: "STREAKS",
        timetables: [{ id: "mine", timetable: tt, updatedAt: 100 }],
      }),
    });

    const onEditSession = vi.fn();
    const user = userEvent.setup();

    render(
      <TimetableScreen
        timetable={tt}
        readOnly={false}
        navigate={vi.fn()}
        onEditSession={onEditSession}
        onEditBreak={vi.fn()}
        onTapFree={vi.fn()}
      />,
    );

    const checkInBtn = screen.getByRole("button", { name: "Check in as attended" });
    checkInBtn.focus();
    await user.keyboard("{Enter}");
    expect(onEditSession).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledTimes(1);

    checkInBtn.focus();
    await user.keyboard(" ");
    expect(onEditSession).not.toHaveBeenCalled();
    expect(updateSpy).toHaveBeenCalledTimes(2);

    // Pressing Enter directly on the lesson row still opens the session editor
    const lessonRow = screen.getByRole("button", { name: /Maths/i });
    lessonRow.focus();
    await user.keyboard("{Enter}");
    expect(onEditSession).toHaveBeenCalledWith(tt.sessions[0], yesterdayIso);
  });
});
