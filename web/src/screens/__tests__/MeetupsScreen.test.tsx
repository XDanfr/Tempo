import { render, screen, waitFor } from "@testing-library/react";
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
    render(<MeetupsScreen initialThreadId="grp-1" navigate={vi.fn()} />);

    await waitFor(() => {
      expect(screen.getAllByText("Study Crew").length).toBeGreaterThan(0);
      expect(screen.getAllByText("Library Cafe").length).toBeGreaterThan(0);
    });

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
});
