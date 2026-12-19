import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable } from "../../core/model";
import { useTempoStore } from "../../state/store";
import { SettingsScreen } from "../SettingsScreen";

function seedSettingsStore(activeId: "mine" | "friend") {
  const mine = createTimetable({ name: "My Week", person: null, onboarded: true });
  const friend = createTimetable({ name: "Alex's timetable", person: "Alex", onboarded: true });
  useTempoStore.setState({
    ready: true,
    collection: createCollection({
      activeId,
      timetables: [
        { id: "mine", timetable: mine, updatedAt: 100 },
        { id: "friend", timetable: friend, updatedAt: 100 },
      ],
      profileName: "Dan",
    }),
  });
  return { mine, friend };
}

describe("screens/SettingsScreen read-only guards", () => {
  afterEach(() => {
    sessionStorage.clear();
  });

  it.each(["dates", "hours", "periods"] as const)(
    "redirects %s deep link to root and shows view-only notice with Switch to mine",
    async (section) => {
      const { friend } = seedSettingsStore("friend");
      const selectSpy = vi.fn().mockResolvedValue(undefined);
      useTempoStore.setState({ select: selectSpy });
      sessionStorage.setItem("tempo-settings-section", section);

      const user = userEvent.setup();
      render(<SettingsScreen timetable={friend} readOnly={true} />);

      expect(sessionStorage.getItem("tempo-settings-section")).toBeNull();
      expect(screen.getByText("Viewing Alex's timetable")).toBeInTheDocument();
      expect(screen.getByText("Schedule settings are disabled while viewing a friend's timetable.")).toBeInTheDocument();
      expect(screen.queryByText("Week cycle")).not.toBeInTheDocument();
      expect(screen.queryByRole("button", { name: "Generate" })).not.toBeInTheDocument();

      await user.click(screen.getByRole("button", { name: "Switch to mine" }));
      expect(selectSpy).toHaveBeenCalledWith("mine");
    },
  );

  it("redirects away from dates subpage when switching to a read-only timetable while Settings is open", async () => {
    const { mine, friend } = seedSettingsStore("mine");
    const user = userEvent.setup();

    const { rerender } = render(<SettingsScreen timetable={mine} readOnly={false} />);
    await user.click(screen.getByRole("button", { name: /Dates and weeks/i }));
    expect(screen.getByText("Week cycle")).toBeInTheDocument();

    rerender(<SettingsScreen timetable={friend} readOnly={true} />);
    expect(screen.queryByText("Week cycle")).not.toBeInTheDocument();
    expect(screen.getByText("Viewing Alex's timetable")).toBeInTheDocument();
  });

  it("keeps app-wide settings (Appearance, Progress) editable when readOnly is true", async () => {
    const { friend } = seedSettingsStore("friend");
    const setProgressSpy = vi.fn().mockResolvedValue(undefined);
    useTempoStore.setState({ setProgress: setProgressSpy });
    const user = userEvent.setup();

    render(<SettingsScreen timetable={friend} readOnly={true} />);
    await user.click(screen.getByRole("button", { name: /Progress/i }));
    await user.click(screen.getByRole("button", { name: /Streaks/i }));

    expect(setProgressSpy).toHaveBeenCalledWith("STREAKS");
  });

  it("displays current version and triggers What's new from App section and About card", async () => {
    const { mine } = seedSettingsStore("mine");
    const openWhatsNew = vi.fn();
    const user = userEvent.setup();

    render(<SettingsScreen timetable={mine} readOnly={false} onOpenWhatsNew={openWhatsNew} />);

    expect(screen.getByText("Version 0.8.2")).toBeInTheDocument();
    expect(screen.getByText(/Tempo Web 0\.8\.2/)).toBeInTheDocument();

    const buttons = screen.getAllByRole("button", { name: /What's new/i });
    expect(buttons.length).toBe(2);

    await user.click(buttons[0]);
    await user.click(buttons[1]);
    expect(openWhatsNew).toHaveBeenCalledTimes(2);
  });
});
