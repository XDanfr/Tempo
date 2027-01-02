import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable, todayIsoLocal } from "../../core/model";
import * as accountsSvc from "../../services/accounts";
import * as shareSvc from "../../services/shareSync";
import * as socialSvc from "../../services/social";
import { useAccountStore } from "../../state/accountStore";
import { useTempoStore } from "../../state/store";
import { FriendsScreen } from "../FriendsScreen";

function seedCollection() {
  const tt = createTimetable({ name: "My Week", onboarded: true });
  useTempoStore.setState({
    ready: true,
    collection: createCollection({
      activeId: "mine",
      timetables: [{ id: "mine", timetable: tt, updatedAt: 100 }],
      profileName: "Dan",
    }),
  });
}

describe("screens/FriendsScreen", () => {
  it("renders signed-out gate card and vault-locked gate card appropriately", async () => {
    seedCollection();
    const navigate = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(<FriendsScreen navigate={navigate} onOpenThread={vi.fn()} />);
    expect(screen.getByText("Meet-ups & friends need an account")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /Set up account/i })).toBeInTheDocument();

    // Vault-locked state (accountId present, vaultKey null)
    useAccountStore.setState({ accountId: "acc-1", vaultKey: null, accountReady: true });
    rerender(<FriendsScreen navigate={navigate} onOpenThread={vi.fn()} />);
    expect(screen.getByText("Unlock your account")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Open profile/i }));
    expect(navigate).toHaveBeenCalledWith("/you");
  });

  it("loads friends, incoming requests, and groups when signed in, and supports accept, star, ping, and create group", async () => {
    seedCollection();
    const syncNowSpy = vi.fn().mockResolvedValue(undefined);
    useAccountStore.setState({
      accountId: "acc-me",
      vaultKey: "vk-me",
      accountReady: true,
      syncNow: syncNowSpy,
    });

    const fetchFriendsSpy = vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({
      friends: [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 2, achievements: 3 },
          handle: "alex",
          displayName: "Alex",
          identityPub: null,
        },
      ],
      incoming: [
        {
          id: "req-1",
          accountId: "acc-sam",
          profileKey: "pk-sam",
          profile: { name: "Sam", level: 1, achievements: 0 },
          handle: "sam",
          displayName: "Sam",
          identityPub: null,
        },
      ],
      outgoing: [],
    });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);
    vi.spyOn(socialSvc, "getMyHandle").mockResolvedValue({ handle: "dan", displayName: "Dan" });
    vi.spyOn(socialSvc, "syncFriendAndGroupTimetables").mockResolvedValue({ failures: [] });
    const acceptSpy = vi.spyOn(socialSvc, "acceptFriendRequest").mockResolvedValue(undefined);
    const createGroupSpy = vi.spyOn(socialSvc, "createGroup").mockResolvedValue({
      id: "grp-new",
      key: "gk-new",
      inviteUrl: "https://tempo.xdan.cc/g/grp-new#k=gk-new",
    });

    const onOpenThread = vi.fn();
    const user = userEvent.setup();

    render(<FriendsScreen navigate={vi.fn()} onOpenThread={onOpenThread} />);

    await waitFor(() => {
      expect(screen.getByText("Alex")).toBeInTheDocument();
      expect(screen.getByText("Sam")).toBeInTheDocument();
    });
    expect(fetchFriendsSpy).toHaveBeenCalledWith("vk-me", "acc-me");

    // Star Alex -> persists favourite in localStorage
    await user.click(screen.getByRole("button", { name: "Star Alex" }));
    expect(screen.getByRole("button", { name: "Unstar Alex" })).toBeInTheDocument();
    expect(localStorage.getItem("tempo-favourite-people")).toContain("Alex");

    // Ping Alex -> opens DM thread
    await user.click(screen.getByRole("button", { name: "Ping Alex" }));
    expect(onOpenThread).toHaveBeenCalledWith("dm:acc-alex:acc-me");

    // Accept incoming request from Sam
    await user.click(screen.getByRole("button", { name: "Accept request" }));
    await waitFor(() => {
      expect(acceptSpy).toHaveBeenCalledTimes(1);
    });

    // Open New group modal and create a group
    const newGroupBtns = screen.getAllByRole("button", { name: /New group/i });
    await user.click(newGroupBtns[0]);
    const nameInput = screen.getByPlaceholderText(/Study group|name/i);
    await user.type(nameInput, "Lab Partners");
    await user.click(screen.getByRole("button", { name: /Create & copy invite/i }));
    await waitFor(() => {
      expect(createGroupSpy).toHaveBeenCalledWith("Lab Partners", expect.any(Object));
      expect(syncNowSpy).toHaveBeenCalledTimes(2);
    });
  });

  it("navigates to URL-encoded /meetups/:threadId when onOpenThread is not provided", async () => {
    seedCollection();
    useAccountStore.setState({
      accountId: "acc-me",
      vaultKey: "vk-me",
      accountReady: true,
    });

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({
      friends: [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 2, achievements: 3 },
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

    const navigate = vi.fn();
    const user = userEvent.setup();

    render(<FriendsScreen navigate={navigate} />);

    await waitFor(() => {
      expect(screen.getByText("Alex")).toBeInTheDocument();
    });

    await user.click(screen.getByRole("button", { name: "Ping Alex" }));
    expect(navigate).toHaveBeenCalledWith("/meetups/dm%3Aacc-alex%3Aacc-me");
  });

  it("computes shared profile level and achievements from ownTimetable even when a friend's timetable is active", async () => {
    const today = todayIsoLocal();
    const mine = createTimetable({ name: "My Week", person: null, onboarded: true, checkIns: [] });
    const friend = createTimetable({
      name: "Alex's timetable",
      person: "Alex",
      onboarded: true,
      subjects: [{ id: "cs", name: "CS", colour: 0xffb7f397, icon: "CODE", location: "" }],
      sessions: Array.from({ length: 30 }, (_, i) => ({
        id: `s-${i}`,
        subjectId: "cs",
        day: 1,
        time: { start: 540 + i * 10, end: 550 + i * 10 },
        location: "",
        notes: "",
        cycleWeek: null,
      })),
      checkIns: Array.from({ length: 30 }, (_, i) => ({ date: today, sessionId: `s-${i}` })),
    });
    useTempoStore.setState({
      ready: true,
      collection: createCollection({
        activeId: "friend",
        timetables: [
          { id: "mine", timetable: mine, updatedAt: 100 },
          { id: "friend", timetable: friend, updatedAt: 100 },
        ],
        profileName: "Dan",
      }),
    });
    useAccountStore.setState({
      accountId: "acc-me",
      vaultKey: "vk-me",
      accountReady: true,
      syncNow: vi.fn().mockResolvedValue(undefined),
    });

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);
    vi.spyOn(socialSvc, "getMyHandle").mockResolvedValue({ handle: "dan", displayName: "Dan" });
    vi.spyOn(socialSvc.FriendStore, "sharedTimetable").mockResolvedValue(null);
    vi.spyOn(socialSvc.FriendStore, "setSharedTimetable").mockResolvedValue(undefined);
    vi.spyOn(shareSvc.ShareStore, "followed").mockResolvedValue({});
    vi.spyOn(shareSvc.ShareStore, "getOwned").mockResolvedValue({
      id: "share-1",
      key: "key-1",
      token: "tok-1",
      rooms: true,
      notes: false,
    });
    const saveProfileSpy = vi.spyOn(accountsSvc, "saveEncryptedProfile").mockResolvedValue(undefined);

    const user = userEvent.setup();
    render(<FriendsScreen navigate={vi.fn()} onOpenThread={vi.fn()} />);

    const shareSwitch = await screen.findByRole("switch");
    await user.click(shareSwitch);

    // Own timetable earns 4 achievements (FIRST_TIMETABLE, SHARE_THE_LOVE, FRIEND_ADDED, FREE_TOGETHER) = 100 XP -> level 2.
    await waitFor(() => {
      expect(saveProfileSpy).toHaveBeenCalledWith(
        "vk-me",
        expect.objectContaining({
          name: "Dan",
          level: 2,
          achievements: 4,
        }),
      );
    });
  });

  it("activates Star and Ping buttons with Enter/Space without opening the friend detail modal", async () => {
    seedCollection();
    useAccountStore.setState({
      accountId: "acc-me",
      vaultKey: "vk-me",
      accountReady: true,
    });
    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({
      friends: [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 2, achievements: 3 },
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

    const onOpenThread = vi.fn();
    const user = userEvent.setup();

    render(<FriendsScreen navigate={vi.fn()} onOpenThread={onOpenThread} />);

    const starBtn = await screen.findByRole("button", { name: "Star Alex" });
    starBtn.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: "Unstar Alex" })).toBeInTheDocument();
    expect(screen.queryByRole("dialog", { name: "Alex" })).not.toBeInTheDocument();

    const pingBtn = screen.getByRole("button", { name: "Ping Alex" });
    pingBtn.focus();
    await user.keyboard(" ");
    expect(onOpenThread).toHaveBeenCalledWith("dm:acc-alex:acc-me");
    expect(screen.queryByRole("dialog", { name: "Alex" })).not.toBeInTheDocument();

    // Activating the main row button still opens the friend detail modal
    const friendRowBtn = screen.getByText("Alex").closest("button") as HTMLButtonElement;
    expect(friendRowBtn).toBeTruthy();
    friendRowBtn.focus();
    await user.keyboard("{Enter}");
    expect(screen.getByRole("dialog", { name: "Alex" })).toBeInTheDocument();
  });

  it("shows ONLY the + badge next to names in list rows and full badges inside the friend profile modal", async () => {
    seedCollection();
    useAccountStore.setState({
      accountId: "acc-me",
      vaultKey: "vk-me",
      accountReady: true,
    });
    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({
      friends: [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 2, achievements: 3 },
          handle: "alex",
          displayName: "Alex",
          badges: ["plus", "verified", "founder"],
          identityPub: null,
        },
      ],
      incoming: [],
      outgoing: [],
    });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);
    vi.spyOn(socialSvc, "getMyHandle").mockResolvedValue({ handle: "dan", displayName: "Dan" });
    vi.spyOn(socialSvc, "syncFriendAndGroupTimetables").mockResolvedValue({ failures: [] });

    const user = userEvent.setup();
    render(<FriendsScreen navigate={vi.fn()} onOpenThread={vi.fn()} />);

    const friendRowBtn = (await screen.findByText("Alex")).closest("button") as HTMLButtonElement;
    // List row shows + badge, NOT full TempoBadges strip
    expect(friendRowBtn.querySelector(".tempo-plus-name-badge")).not.toBeNull();
    expect(friendRowBtn.querySelector(".tempo-badge-strip")).toBeNull();

    // Friend profile modal shows full TempoBadges strip + Plus badge
    await user.click(friendRowBtn);
    const dialog = screen.getByRole("dialog", { name: "Alex" });
    expect(dialog.querySelector(".tempo-plus-name-badge")).not.toBeNull();
    expect(dialog.querySelector(".tempo-badge-strip")).not.toBeNull();
  });
});
