import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it } from "vitest";
import { App } from "../App";
import { ACHIEVEMENT_UNLOCKED_EVENT } from "../core/achievements";
import { updateCollectionAtomic } from "../storage/db";
import { useTempoStore } from "../state/store";

describe("App routing and shell integration", () => {
  it("shows OnboardingScreen when active timetable is not yet onboarded", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.queryByText("Loading Tempo…")).not.toBeInTheDocument();
    });

    // Onboarding hides bottom navigation chrome
    expect(screen.queryByRole("navigation", { name: "Tempo sections" })).not.toBeInTheDocument();
  });

  it("routes between Now, Timetable, Meet-ups, Friends, and dismisses global errors", async () => {
    await updateCollectionAtomic((c) => ({
      ...c,
      profileName: "Dan",
      timetables: c.timetables.map((t) => ({
        ...t,
        timetable: { ...t.timetable, onboarded: true, name: "College" },
      })),
    }));

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "Tempo sections" })).toBeInTheDocument();
    });

    // Home route "/"
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/Dan/);

    // Navigate to Timetable
    const nav = screen.getByRole("navigation", { name: "Tempo sections" });
    await user.click(within(nav).getByRole("button", { name: "Timetable" }));
    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Day" })).toBeInTheDocument();
    });

    // Navigate to Friends (signed-out gate)
    await user.click(within(nav).getByRole("button", { name: "Friends" }));
    await waitFor(() => {
      expect(screen.getByText("Meet-ups & friends need an account")).toBeInTheDocument();
    });

    // Navigate to Meet-ups (signed-out gate)
    await user.click(within(nav).getByRole("button", { name: "Meet-ups" }));
    await waitFor(() => {
      expect(screen.getByRole("heading", { level: 1, name: "Meet-ups" })).toBeInTheDocument();
    });

    // Global error banner can be dismissed
    useTempoStore.getState().showError("Sync temporarily unavailable");
    await waitFor(() => {
      expect(screen.getByText("Sync temporarily unavailable")).toBeInTheDocument();
    });
    await user.click(screen.getByRole("button", { name: "Close" }));
    expect(screen.queryByText("Sync temporarily unavailable")).not.toBeInTheDocument();
  });

  it("renders deep link routes even before onboarding is completed", async () => {
    window.history.replaceState(null, "", "/@alex_tempo");
    render(<App />);

    await waitFor(() => {
      expect(screen.queryByText("Loading Tempo…")).not.toBeInTheDocument();
    });
    expect(screen.getAllByText(/@alex_tempo/i).length).toBeGreaterThan(0);
  });

  it("keeps an active celebration toast mounted when switching tabs from Now to Timetable", async () => {
    window.history.replaceState(null, "", "/");
    await updateCollectionAtomic((c) => ({
      ...c,
      profileName: "Dan",
      timetables: c.timetables.map((t) => ({
        ...t,
        timetable: { ...t.timetable, onboarded: true, name: "College" },
      })),
    }));

    const user = userEvent.setup();
    render(<App />);

    await waitFor(() => {
      expect(screen.getByRole("navigation", { name: "Tempo sections" })).toBeInTheDocument();
    });

    window.dispatchEvent(new CustomEvent(ACHIEVEMENT_UNLOCKED_EVENT, { detail: ["first_session"] }));

    await waitFor(() => {
      expect(screen.getByText(/Achievement unlocked/i)).toBeInTheDocument();
    });

    const nav = screen.getByRole("navigation", { name: "Tempo sections" });
    await user.click(within(nav).getByRole("button", { name: "Timetable" }));

    await waitFor(() => {
      expect(screen.getByRole("tab", { name: "Day" })).toBeInTheDocument();
    });

    // Celebration toast remains mounted and visible after switching tabs
    expect(screen.getByText(/Achievement unlocked/i)).toBeInTheDocument();
  });

  it("hides the topbar streak chip and blocks the streak-freeze modal on a read-only timetable", async () => {
    window.history.replaceState(null, "", "/");
    await updateCollectionAtomic((c) => {
      const own = { ...c.timetables[0].timetable, onboarded: true, name: "Mine", person: null, progress: "STREAKS" as const };
      const friend = { ...own, name: "Alex's timetable", person: "Alex" };
      return {
        ...c,
        activeId: "friend",
        profileName: "Dan",
        progress: "STREAKS",
        timetables: [
          { id: c.timetables[0].id, timetable: own, updatedAt: 100 },
          { id: "friend", timetable: friend, updatedAt: 100 },
        ],
      };
    });

    render(<App />);

    await waitFor(() => {
      expect(screen.getByText("Viewing Alex's timetable")).toBeInTheDocument();
    });

    // Topbar streak chip is hidden
    expect(screen.queryByRole("button", { name: /day streak/i })).not.toBeInTheDocument();

    // Even if showProgress is forced true in the store, the modal stays closed and does not mutate frozenDays
    useTempoStore.getState().setShowProgress(true);
    await waitFor(() => {
      expect(useTempoStore.getState().showProgress).toBe(false);
    });
    expect(screen.queryByRole("button", { name: /Freeze today/i })).not.toBeInTheDocument();
  });
});
