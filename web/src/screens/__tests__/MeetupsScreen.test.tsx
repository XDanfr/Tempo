import { render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable, isoDayOfWeek, todayIsoLocal } from "../../core/model";
import * as chatSvc from "../../services/chat";
import * as socialSvc from "../../services/social";
import { useAccountStore } from "../../state/accountStore";
import { useTempoStore } from "../../state/store";
import { MeetupsScreen } from "../MeetupsScreen";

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

describe("screens/MeetupsScreen", () => {
  afterEach(() => {
    vi.useRealTimers();
  });
  it("shows signed-out and locked gate cards when account is unavailable", async () => {
    seedCollection();
    const navigate = vi.fn();
    const user = userEvent.setup();

    const { rerender } = render(<MeetupsScreen navigate={navigate} />);
    expect(screen.getByText("Meet-ups & friends need an account")).toBeInTheDocument();

    useAccountStore.setState({ accountId: "acc-1", vaultKey: null, accountReady: true });
    rerender(<MeetupsScreen navigate={navigate} />);
    expect(screen.getByText("Unlock your account")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Open profile/i }));
    expect(navigate).toHaveBeenCalledWith("/you");
  });

  it("opens a group thread, displays active pin with RSVP, sends a message, and opens MapPickerModal", async () => {
    seedCollection();
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

    const now = Date.now();
    const pinMsg: chatSvc.ChatMessage = {
      id: "m-pin",
      threadId: "grp-1",
      senderId: "acc-alex",
      createdAt: now - 10_000,
      payload: {
        v: 1,
        type: "pin",
        text: "Meet at Library Cafe?",
        pin: {
          id: "pin-1",
          name: "Library Cafe",
          latitude: 51.51,
          longitude: -0.12,
          untilEpochMs: now + 3_600_000,
          kind: "meetup",
        },
      },
    };

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([
      {
        id: "grp-1",
        name: "Study Crew",
        ownerId: "acc-me",
        isOwner: true,
        rev: 1,
        members: [
          { accountId: "acc-me", entry: { name: "Dan", link: null }, identityPub: null, handle: null, displayName: null },
          { accountId: "acc-alex", entry: { name: "Alex", link: null }, identityPub: null, handle: null, displayName: null },
        ],
      },
    ]);
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("thread-key-1");
    vi.spyOn(chatSvc, "fetchThreadMessages").mockResolvedValue([pinMsg]);
    const sendSpy = vi.spyOn(chatSvc, "sendThreadMessage").mockImplementation(async (threadId, _k, payload) => ({
      id: `sent-${Math.random()}`,
      threadId,
      senderId: "acc-me",
      createdAt: Date.now(),
      payload,
    }));

    const user = userEvent.setup();
    render(<MeetupsScreen threadId="grp-1" navigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText("Study Crew").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Library Cafe").length).toBeGreaterThan(0);
    });
    expect(useTempoStore.getState().immersiveThread).toBe(true);

    // Click Going RSVP
    await user.click(screen.getByRole("button", { name: "Going" }));
    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(
        "grp-1",
        "thread-key-1",
        expect.objectContaining({ type: "rsvp", replyToPinId: "pin-1", rsvp: "going" }),
      );
    });

    // Send a text message
    const input = screen.getByPlaceholderText("Message Study Crew...");
    await user.type(input, "See you in 5!");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => {
      expect(sendSpy).toHaveBeenCalledWith(
        "grp-1",
        "thread-key-1",
        expect.objectContaining({ type: "text", text: "See you in 5!" }),
      );
      expect(screen.getByText("See you in 5!")).toBeInTheDocument();
    });

    // Open lazy MapPickerModal (verifies mocked maplibre-gl works cleanly)
    const dropPinButtons = screen.getAllByRole("button", { name: "Drop pin" });
    await user.click(dropPinButtons[dropPinButtons.length - 1]);
    await waitFor(() => {
      expect(screen.getByText("Drop a pin")).toBeInTheDocument();
    });
  });

  it("decodes URL-encoded colon DM thread IDs, navigates back to /meetups, and encodes thread URLs from the hub", async () => {
    seedCollection();
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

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
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("dm-key-1");
    vi.spyOn(chatSvc, "fetchThreadMessages").mockResolvedValue([
      {
        id: "m-1",
        threadId: "dm:acc-alex:acc-me",
        senderId: "acc-alex",
        createdAt: Date.now() - 5_000,
        payload: { v: 1, type: "text", text: "Hey there!" },
      },
    ]);

    const navigate = vi.fn();
    const user = userEvent.setup();
    const { rerender } = render(
      <MeetupsScreen threadId={encodeURIComponent("dm:acc-alex:acc-me")} navigate={navigate} />,
    );

    await waitFor(() => {
      expect(screen.getByPlaceholderText("Message Alex...")).toBeInTheDocument();
      expect(screen.getByText("Hey there!")).toBeInTheDocument();
    });
    expect(useTempoStore.getState().immersiveThread).toBe(true);

    await user.click(screen.getByRole("button", { name: "Back to Meet-ups" }));
    expect(navigate).toHaveBeenCalledWith("/meetups");

    // Simulate navigating back to /meetups hub
    rerender(<MeetupsScreen threadId={null} navigate={navigate} />);
    await waitFor(() => {
      expect(useTempoStore.getState().immersiveThread).toBe(false);
    });

    await user.click(screen.getByRole("button", { name: /Open thread/i }));
    expect(navigate).toHaveBeenCalledWith("/meetups/dm%3Aacc-alex%3Aacc-me");
  });

  it("shows loading state then recoverable Thread unavailable view without hiding global chrome", async () => {
    seedCollection();
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

    let resolveFriends!: (value: socialSvc.FriendsSnapshot) => void;
    const friendsPromise = new Promise<socialSvc.FriendsSnapshot>((resolve) => {
      resolveFriends = resolve;
    });
    vi.spyOn(socialSvc, "fetchFriends").mockReturnValue(friendsPromise);
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([]);

    const navigate = vi.fn();
    const user = userEvent.setup();
    render(<MeetupsScreen threadId="nonexistent-id" navigate={navigate} />);

    // While threads are loading, show loading indicator and keep immersiveThread false
    expect(screen.getByText("Loading thread…")).toBeInTheDocument();
    expect(useTempoStore.getState().immersiveThread).toBe(false);

    // Finish loading with no matching thread
    resolveFriends({ friends: [], incoming: [], outgoing: [] });

    await waitFor(() => {
      expect(screen.getByText("Thread unavailable")).toBeInTheDocument();
    });
    expect(useTempoStore.getState().immersiveThread).toBe(false);

    await user.click(screen.getByRole("button", { name: /Back to Meet-ups/i }));
    expect(navigate).toHaveBeenCalledWith("/meetups");
  });

  it("auto-scrolls on load and send, respects reduced motion, and shows Jump to latest when scrolled up", async () => {
    seedCollection();
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

    const scrollToSpy = vi.fn();
    Object.defineProperty(HTMLElement.prototype, "scrollTo", {
      configurable: true,
      writable: true,
      value: scrollToSpy,
    });

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([
      {
        id: "grp-1",
        name: "Lunch crew",
        ownerId: "acc-me",
        isOwner: true,
        rev: 1,
        members: [
          { accountId: "acc-me", entry: { name: "Dan", link: null }, identityPub: null, handle: null, displayName: null },
          { accountId: "acc-nadia", entry: { name: "Nadia", link: null }, identityPub: null, handle: null, displayName: null },
        ],
      },
    ]);
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("thread-key-1");

    const initialMsgs: chatSvc.ChatMessage[] = [
      {
        id: "m-1",
        threadId: "grp-1",
        senderId: "acc-nadia",
        createdAt: Date.now() - 20_000,
        payload: { v: 1, type: "text", text: "Grabbed a table!" },
      },
    ];
    let pollMsgs = [...initialMsgs];
    vi.spyOn(chatSvc, "fetchThreadMessages").mockImplementation(async () => pollMsgs);
    vi.spyOn(chatSvc, "sendThreadMessage").mockImplementation(async (threadId, _k, payload) => ({
      id: "m-sent",
      threadId,
      senderId: "acc-me",
      createdAt: Date.now(),
      payload,
    }));

    const user = userEvent.setup();
    const { container } = render(<MeetupsScreen threadId="grp-1" navigate={vi.fn()} />);

    const messagesEl = container.querySelector(".tempo-chat-messages") as HTMLDivElement;

    await waitFor(() => {
      expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
    });
    scrollToSpy.mockClear();

    // Simulate user scrolling up to read earlier messages
    const activeMessagesEl = container.querySelector(".tempo-chat-messages") as HTMLDivElement ?? messagesEl;
    Object.defineProperty(activeMessagesEl, "scrollHeight", { configurable: true, value: 1200 });
    Object.defineProperty(activeMessagesEl, "clientHeight", { configurable: true, value: 400 });
    Object.defineProperty(activeMessagesEl, "scrollTop", { configurable: true, writable: true, value: 100 });
    activeMessagesEl.dispatchEvent(new Event("scroll"));

    await waitFor(() => {
      expect(screen.getByRole("button", { name: /Jump to latest/i })).toBeInTheDocument();
    });

    // Incoming poll while scrolled up must NOT yank the user back to bottom
    pollMsgs = [
      ...initialMsgs,
      {
        id: "m-2",
        threadId: "grp-1",
        senderId: "acc-nadia",
        createdAt: Date.now() - 5_000,
        payload: { v: 1, type: "text", text: "New incoming message" },
      },
    ];
    window.dispatchEvent(new Event("focus"));
    await waitFor(() => {
      expect(screen.getByText("New incoming message")).toBeInTheDocument();
    });
    expect(scrollToSpy).not.toHaveBeenCalled();
    expect(screen.getByRole("button", { name: /Jump to latest/i })).toBeInTheDocument();

    // Clicking "Jump to latest" scrolls to bottom and hides the button
    await user.click(screen.getByRole("button", { name: /Jump to latest/i }));
    expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ top: 1200, behavior: "smooth" }));
    expect(screen.queryByRole("button", { name: /Jump to latest/i })).not.toBeInTheDocument();

    // Sending a message with prefers-reduced-motion: reduce uses behavior: "auto"
    scrollToSpy.mockClear();
    const origMatchMedia = window.matchMedia;
    window.matchMedia = vi.fn((query: string) => ({
      matches: query.includes("prefers-reduced-motion"),
      media: query,
      onchange: null,
      addListener: () => {},
      removeListener: () => {},
      addEventListener: () => {},
      removeEventListener: () => {},
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;

    try {
      const input = screen.getByPlaceholderText("Message Lunch crew...");
      await user.type(input, "On my way!");
      await user.click(screen.getByRole("button", { name: "Send message" }));
      await waitFor(() => {
        expect(screen.getByText("On my way!")).toBeInTheDocument();
      });
      expect(scrollToSpy).toHaveBeenCalledWith(expect.objectContaining({ behavior: "auto" }));
    } finally {
      window.matchMedia = origMatchMedia;
    }
  });

  it("computes ownFreeBlock from ownTimetable even when a busy friend timetable is active", async () => {
    vi.useFakeTimers({ toFake: ["Date"] });
    vi.setSystemTime(new Date(2026, 1, 2, 9, 30, 0)); // Monday 2026-02-02 09:30 local
    const todayIso = todayIsoLocal();
    const dow = isoDayOfWeek(todayIso);

    // Own timetable is free from 09:00 (540) to 11:00 (660) -> 90m free at 09:30
    const mine = createTimetable({
      name: "My Week",
      person: null,
      onboarded: true,
      days: [{ day: dow, time: { start: 540, end: 660 } }],
      subjects: [],
      sessions: [],
      breaks: [],
      periods: [],
    });
    // Friend timetable is busy in a lesson from 09:00 to 11:00
    const friend = createTimetable({
      name: "Alex's timetable",
      person: "Alex",
      onboarded: true,
      days: [{ day: dow, time: { start: 540, end: 660 } }],
      subjects: [{ id: "sub-1", name: "Physics", colour: 0xff4caf50, icon: "SCIENCE", location: "" }],
      sessions: [
        {
          id: "sess-1",
          subjectId: "sub-1",
          day: dow,
          time: { start: 540, end: 660 },
          location: "",
          notes: "",
          cycleWeek: null,
        },
      ],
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
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([
      {
        id: "grp-1",
        name: "Study Crew",
        ownerId: "acc-me",
        isOwner: true,
        rev: 1,
        members: [{ accountId: "acc-me", identityPub: null, handle: "dan", displayName: "Dan", entry: { name: "Dan", link: null } }],
      },
    ]);
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("thread-key-1");
    vi.spyOn(chatSvc, "fetchThreadMessages").mockResolvedValue([]);

    render(<MeetupsScreen navigate={vi.fn()} />);

    expect(await screen.findByText("Free 90m")).toBeInTheDocument();
  });

  it("deduplicates sent messages and drops in-flight sends when switching threads", async () => {
    seedCollection();
    useAccountStore.setState({ accountId: "acc-me", vaultKey: "vk-me", accountReady: true });

    vi.spyOn(socialSvc, "fetchFriends").mockResolvedValue({ friends: [], incoming: [], outgoing: [] });
    vi.spyOn(socialSvc, "fetchGroups").mockResolvedValue([
      {
        id: "grp-1",
        name: "Group One",
        ownerId: "acc-me",
        isOwner: true,
        rev: 1,
        members: [{ accountId: "acc-me", entry: { name: "Dan", link: null }, identityPub: null, handle: null, displayName: null }],
      },
      {
        id: "grp-2",
        name: "Group Two",
        ownerId: "acc-me",
        isOwner: true,
        rev: 1,
        members: [{ accountId: "acc-me", entry: { name: "Dan", link: null }, identityPub: null, handle: null, displayName: null }],
      },
    ]);
    vi.spyOn(chatSvc, "resolveThreadKey").mockResolvedValue("thread-key");

    const dupMsg: chatSvc.ChatMessage = {
      id: "msg-dup",
      threadId: "grp-1",
      senderId: "acc-me",
      createdAt: Date.now(),
      payload: { v: 1, type: "text", text: "No duplicates" },
    };
    vi.spyOn(chatSvc, "fetchThreadMessages").mockImplementation(async (tid) =>
      tid === "grp-1" ? [dupMsg] : [],
    );

    let resolveSend!: (msg: chatSvc.ChatMessage) => void;
    const sendSpy = vi.spyOn(chatSvc, "sendThreadMessage")
      .mockResolvedValueOnce(dupMsg)
      .mockImplementationOnce(
        () =>
          new Promise<chatSvc.ChatMessage>((resolve) => {
            resolveSend = resolve;
          }),
      );

    const user = userEvent.setup();
    const { container, rerender } = render(<MeetupsScreen threadId="grp-1" navigate={vi.fn()} />);

    const input = await screen.findByPlaceholderText("Message Group One...");
    // 1. Sending a message whose ID is already in messages merges without duplicating
    await user.type(input, "No duplicates");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(1));
    const messagesList = container.querySelector(".tempo-chat-messages") as HTMLElement;
    expect(within(messagesList).getAllByText("No duplicates")).toHaveLength(1);

    // 2. Switching threads while a send is in-flight must not append it into the new thread
    await user.type(input, "Stale thread message");
    await user.click(screen.getByRole("button", { name: "Send message" }));
    await waitFor(() => expect(sendSpy).toHaveBeenCalledTimes(2));

    rerender(<MeetupsScreen threadId="grp-2" navigate={vi.fn()} />);
    await screen.findByPlaceholderText("Message Group Two...");

    resolveSend({
      id: "msg-stale",
      threadId: "grp-1",
      senderId: "acc-me",
      createdAt: Date.now(),
      payload: { v: 1, type: "text", text: "Stale thread message" },
    });

    await waitFor(() => {
      expect(screen.queryByText("Stale thread message")).not.toBeInTheDocument();
    });
  });
});
