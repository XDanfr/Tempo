import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable } from "../../core/model";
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
});
