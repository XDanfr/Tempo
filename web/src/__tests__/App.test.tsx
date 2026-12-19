import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { App } from "../App";
import { ACHIEVEMENT_UNLOCKED_EVENT } from "../core/achievements";
import { LATEST_VERSION, WHATS_NEW_STORAGE_KEY } from "../core/releases";
import * as chatSvc from "../services/chat";
import * as keyExchangeSvc from "../services/keyExchange";
import * as socialSvc from "../services/social";
import { useAccountStore } from "../state/accountStore";
import { updateCollectionAtomic } from "../storage/db";
import { useTempoStore } from "../state/store";

describe("App routing and shell integration", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("shows OnboardingScreen when active timetable is not yet onboarded", async () => {
    render(<App />);

    await waitFor(() => {
      expect(screen.queryByText("Loading Tempo…")).not.toBeInTheDocument();
    });

    // Onboarding hides bottom navigation chrome
    expect(screen.queryByRole("navigation", { name: "Tempo sections" })).not.toBeInTheDocument();
  });

  it("routes between Now, Timetable, Meet-ups, Friends, and dismisses global errors", async () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, LATEST_VERSION);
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

  it("opens encoded DM thread from Friends via URL, returns to /meetups hub on Back, and does not reopen stale thread later", async () => {
    window.history.replaceState(null, "", "/friends");
    await updateCollectionAtomic((c) => ({
      ...c,
      profileName: "Dan",
      timetables: c.timetables.map((t) => ({
        ...t,
        timetable: { ...t.timetable, onboarded: true, name: "College" },
      })),
    }));
    vi.spyOn(useAccountStore.getState(), "restore").mockImplementation(async () => {
      useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });
    });
    vi.spyOn(useAccountStore.getState(), "syncNow").mockResolvedValue(undefined);
    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({
      friends: [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 2, achievements: 1 },
          handle: "alex",
          displayName: "Alex",
          identityPub: null,
        },
      ],
      incoming: [],
      outgoing: [],
    });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);
    vi.spyOn(socialSvc, "getMyHandle").mockResolvedValue({ handle: "dan", displayName: "Dan" });
    vi.spyOn(socialSvc, "syncFriendAndGroupTimetables").mockResolvedValue({ failures: [] });
    vi.spyOn(socialSvc, "refreshOwnGroupEntries").mockResolvedValue(undefined);
    vi.spyOn(keyExchangeSvc, "runKeyExchange").mockResolvedValue({
      unavailable: false,
      skipped: false,
      appliedProfileKeys: 0,
      appliedGroupKeys: 0,
      deposited: 0,
      pinningWarnings: [],
    });
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("dm-key-1");
    vi.spyOn(chatSvc, "fetchThreadMessages").mockResolvedValue([
      {
        id: "m-1",
        threadId: "dm:acc-alex:acc-me",
        senderId: "acc-alex",
        createdAt: Date.now() - 5_000,
        payload: { v: 1, type: "text", text: "Coffee after class?" },
      },
    ]);

    const user = userEvent.setup();
    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByRole("button", { name: "Ping Alex" })).toBeInTheDocument();
      },
      { timeout: 4000 },
    );

    await user.click(screen.getByRole("button", { name: "Ping Alex" }));

    await waitFor(() => {
      expect(window.location.pathname).toBe("/meetups/dm%3Aacc-alex%3Aacc-me");
      expect(screen.getByPlaceholderText("Message Alex...")).toBeInTheDocument();
      expect(screen.getByText("Coffee after class?")).toBeInTheDocument();
    });
    // Mobile viewport (jsdom default matchMedia returns false for desktop) hides global nav during resolved thread
    expect(screen.queryByRole("navigation", { name: "Tempo sections" })).not.toBeInTheDocument();

    // Press Back -> returns to /meetups hub with global navigation visible
    await user.click(screen.getByRole("button", { name: "Back to Meet-ups" }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/meetups");
      expect(screen.getByRole("navigation", { name: "Tempo sections" })).toBeInTheDocument();
    });

    // Leave Meet-ups for Timetable, then revisit Meet-ups -> stays on hub (never reopens Alex's thread)
    const nav = screen.getByRole("navigation", { name: "Tempo sections" });
    await user.click(within(nav).getByRole("button", { name: "Timetable" }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/timetable");
    });

    await user.click(within(screen.getByRole("navigation", { name: "Tempo sections" })).getByRole("button", { name: "Meet-ups" }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/meetups");
      expect(screen.getByRole("heading", { level: 1, name: "Meet-ups" })).toBeInTheDocument();
    });
    expect(screen.queryByPlaceholderText("Message Alex...")).not.toBeInTheDocument();
    expect(screen.getByRole("navigation", { name: "Tempo sections" })).toBeInTheDocument();
  });

  it("keeps global navigation visible on /meetups/nonexistent-id and recovers back to /meetups", async () => {
    window.history.replaceState(null, "", "/meetups/nonexistent-id");
    await updateCollectionAtomic((c) => ({
      ...c,
      profileName: "Dan",
      timetables: c.timetables.map((t) => ({
        ...t,
        timetable: { ...t.timetable, onboarded: true, name: "College" },
      })),
    }));
    vi.spyOn(useAccountStore.getState(), "restore").mockImplementation(async () => {
      useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });
    });
    vi.spyOn(useAccountStore.getState(), "syncNow").mockResolvedValue(undefined);
    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);
    vi.spyOn(socialSvc, "refreshOwnGroupEntries").mockResolvedValue(undefined);
    vi.spyOn(keyExchangeSvc, "runKeyExchange").mockResolvedValue({
      unavailable: false,
      skipped: false,
      appliedProfileKeys: 0,
      appliedGroupKeys: 0,
      deposited: 0,
      pinningWarnings: [],
    });

    const user = userEvent.setup();
    render(<App />);

    await waitFor(
      () => {
        expect(screen.getByText("Thread unavailable")).toBeInTheDocument();
      },
      { timeout: 4000 },
    );
    expect(screen.getByRole("navigation", { name: "Tempo sections" })).toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1, name: "Meet-ups" })).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Back to Meet-ups/i }));
    await waitFor(() => {
      expect(window.location.pathname).toBe("/meetups");
      expect(screen.queryByText("Thread unavailable")).not.toBeInTheDocument();
    });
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

  it("auto-shows What's new once for returning onboarded users and reopens from Settings", async () => {
    window.history.replaceState(null, "", "/");
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "0.8.1");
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
      expect(screen.getByRole("dialog", { name: "What's new in Tempo 0.8.2" })).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Got it" }));
    expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe(LATEST_VERSION);
    await waitFor(() => {
      expect(screen.queryByRole("dialog", { name: "What's new in Tempo 0.8.2" })).not.toBeInTheDocument();
    });

    // Navigate to Settings and reopen What's new manually
    window.history.pushState(null, "", "/settings");
    window.dispatchEvent(new PopStateEvent("popstate"));
    await waitFor(() => {
      expect(screen.getByText("Version 0.8.2")).toBeInTheDocument();
    });
    await user.click(screen.getAllByRole("button", { name: /What's new/i })[0]);
    await waitFor(() => {
      expect(screen.getByRole("dialog", { name: "What's new in Tempo 0.8.2" })).toBeInTheDocument();
    });
  });
});
