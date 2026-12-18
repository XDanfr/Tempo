import React from "react";
import { fireEvent, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable } from "../../core/model";
import { useTempoStore } from "../../state/store";
import { AppShell } from "../AppShell";

function seedStore(name = "My Week", profileName = "Dan") {
  const tt = createTimetable({ name, onboarded: true });
  useTempoStore.setState({
    ready: true,
    collection: createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: tt, updatedAt: 100 }],
      profileName,
    }),
  });
}

describe("components/AppShell", () => {
  it("renders navigation tabs, greeting heading, and handles tab navigation", async () => {
    seedStore("College", "Dan");
    const user = userEvent.setup();
    const navigate = vi.fn();

    render(
      <AppShell routeKind="now" navigate={navigate} updateAvailable={false} onApplyUpdate={vi.fn()}>
        <div>Now content</div>
      </AppShell>,
    );

    expect(screen.getByText("Now content")).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Dan/);

    const nav = screen.getByRole("navigation", { name: "Tempo sections" });
    await user.click(within(nav).getByRole("button", { name: "Timetable" }));
    expect(navigate).toHaveBeenCalledWith("/timetable");

    await user.click(within(nav).getByRole("button", { name: "Friends" }));
    expect(navigate).toHaveBeenCalledWith("/friends");

    await user.click(screen.getByRole("button", { name: "Open profile and settings" }));
    expect(navigate).toHaveBeenCalledWith("/you");
  });

  it("shows timetable selector chip and Add FAB on timetable day view", async () => {
    seedStore("Spring Term");
    const user = userEvent.setup();
    const onAddSession = vi.fn();

    render(
      <AppShell
        routeKind="timetable"
        navigate={vi.fn()}
        onAddSession={onAddSession}
        updateAvailable={false}
        onApplyUpdate={vi.fn()}
      >
        <div>Timetable body</div>
      </AppShell>,
    );

    await user.click(screen.getByRole("button", { name: /Timetable: Spring Term/i }));
    expect(useTempoStore.getState().showTimetables).toBe(true);

    await user.click(screen.getByRole("button", { name: /Add /i }));
    expect(onAddSession).toHaveBeenCalledTimes(1);
  });

  it("renders snackbar feedback with undo/dismiss and handles Cmd/Ctrl+Z shortcuts", async () => {
    seedStore();
    const undoSpy = vi.fn().mockResolvedValue(undefined);
    const redoSpy = vi.fn().mockResolvedValue(undefined);
    useTempoStore.setState({
      feedback: { kind: "changed", id: 1, label: "Added Maths", revision: 2 },
      undo: undoSpy,
      redo: redoSpy,
    });
    const user = userEvent.setup();

    render(
      <AppShell routeKind="now" navigate={vi.fn()} updateAvailable={false} onApplyUpdate={vi.fn()}>
        <div>Body</div>
      </AppShell>,
    );

    expect(screen.getByText("Added Maths")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Undo" }));
    expect(undoSpy).toHaveBeenCalledWith(2);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true });
    expect(undoSpy).toHaveBeenCalledTimes(2);

    fireEvent.keyDown(window, { key: "z", ctrlKey: true, shiftKey: true });
    expect(redoSpy).toHaveBeenCalledTimes(1);

    await user.click(screen.getByRole("button", { name: "Dismiss" }));
    expect(useTempoStore.getState().feedback).toBeNull();
  });

  it("shows update-available snackbar and hides chrome when hideChrome is true", async () => {
    seedStore();
    const onApplyUpdate = vi.fn();
    const user = userEvent.setup();

    render(
      <AppShell routeKind="now" navigate={vi.fn()} hideChrome updateAvailable onApplyUpdate={onApplyUpdate}>
        <div>Onboarding body</div>
      </AppShell>,
    );

    expect(screen.getByText("Onboarding body")).toBeInTheDocument();
    expect(screen.queryByRole("navigation", { name: "Tempo sections" })).not.toBeInTheDocument();

    expect(screen.getByText("A new version of Tempo is ready.")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Reload" }));
    expect(onApplyUpdate).toHaveBeenCalledTimes(1);
  });

  it("toggles has-fab on .tempo-shell whenever .tempo-fab-slot renders", () => {
    seedStore("Spring Term");
    useTempoStore.setState({ timetableIsWeek: false });

    const { container, rerender } = render(
      <AppShell routeKind="timetable" navigate={vi.fn()} updateAvailable={false} onApplyUpdate={vi.fn()}>
        <div>Timetable day</div>
      </AppShell>,
    );

    expect(container.querySelector(".tempo-fab-slot")).not.toBeNull();
    expect(container.querySelector(".tempo-shell")).toHaveClass("has-fab");

    // Switching to another tab removes the FAB and has-fab
    rerender(
      <AppShell routeKind="now" navigate={vi.fn()} updateAvailable={false} onApplyUpdate={vi.fn()}>
        <div>Now</div>
      </AppShell>,
    );
    expect(container.querySelector(".tempo-fab-slot")).toBeNull();
    expect(container.querySelector(".tempo-shell")).not.toHaveClass("has-fab");

    // Week view hides the FAB and removes has-fab
    useTempoStore.setState({ timetableIsWeek: true });
    rerender(
      <AppShell routeKind="timetable" navigate={vi.fn()} updateAvailable={false} onApplyUpdate={vi.fn()}>
        <div>Timetable week</div>
      </AppShell>,
    );
    expect(container.querySelector(".tempo-fab-slot")).toBeNull();
    expect(container.querySelector(".tempo-shell")).not.toHaveClass("has-fab");

    // Reset timetableIsWeek for subsequent tests
    useTempoStore.setState({ timetableIsWeek: false });
  });

  it("keeps the overlay mounted across routeKind tab switches", () => {
    seedStore("Spring Term");
    const onOverlayUnmount = vi.fn();

    function PersistentOverlay() {
      React.useEffect(() => () => onOverlayUnmount(), []);
      return <div data-testid="shell-overlay">Persistent overlay</div>;
    }

    const { rerender } = render(
      <AppShell
        routeKind="now"
        navigate={vi.fn()}
        updateAvailable={false}
        onApplyUpdate={vi.fn()}
        overlay={<PersistentOverlay />}
      >
        <div>Now</div>
      </AppShell>,
    );

    expect(screen.getByTestId("shell-overlay")).toBeInTheDocument();

    rerender(
      <AppShell
        routeKind="timetable"
        navigate={vi.fn()}
        updateAvailable={false}
        onApplyUpdate={vi.fn()}
        overlay={<PersistentOverlay />}
      >
        <div>Timetable</div>
      </AppShell>,
    );

    expect(screen.getByTestId("shell-overlay")).toBeInTheDocument();
    expect(onOverlayUnmount).not.toHaveBeenCalled();
  });
});
