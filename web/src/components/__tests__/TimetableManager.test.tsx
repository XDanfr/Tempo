import { render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { encryptShare, newKey } from "../../core/crypto";
import { createCollection, createTimetable } from "../../core/model";
import * as shareSync from "../../services/shareSync";
import { useTempoStore } from "../../state/store";
import { updateCollectionAtomic } from "../../storage/db";
import { TimetableManager } from "../TimetableManager";

describe("components/TimetableManager", () => {
  it("keeps activeId on the user's own timetable and follows the confirmed ID when adding from a share link", async () => {
    const ownTt = createTimetable({ name: "My Week", onboarded: true, person: null });
    const initial = await updateCollectionAtomic(() =>
      createCollection({
        activeId: "mine",
        timetables: [{ id: "mine", timetable: ownTt, updatedAt: 100 }],
        profileName: "Dan",
      }),
    );
    useTempoStore.setState({ ready: true, collection: initial });

    const shareId = "aaaaaaaaaaaaaaaaaaaaaa";
    const shareKey = newKey();
    const alexTt = createTimetable({ name: "Physics Term", onboarded: true });
    const ciphertext = await encryptShare("Alex", alexTt, { rooms: true, notes: false }, shareKey);

    vi.spyOn(shareSync, "fetchShareCiphertext").mockResolvedValueOnce(ciphertext);
    const followSpy = vi.spyOn(shareSync.ShareStore, "follow");

    const user = userEvent.setup();
    render(<TimetableManager open onClose={vi.fn()} navigate={vi.fn()} />);

    await user.click(screen.getByRole("button", { name: /Add from link/i }));
    const linkInput = screen.getByLabelText(/Share link/i);
    await user.type(linkInput, `https://tempo.xdan.cc/t/${shareId}#k=${shareKey}`);
    await user.click(screen.getByRole("button", { name: /Add timetable/i }));

    await waitFor(() => {
      const col = useTempoStore.getState().collection!;
      expect(col.timetables).toHaveLength(2);
      expect(col.activeId).toBe("mine");
      const savedAlex = col.timetables.find((entry) => entry.timetable.person === "Alex");
      expect(savedAlex).toBeTruthy();
      expect(followSpy).toHaveBeenCalledWith(
        savedAlex!.id,
        { id: shareId, key: shareKey },
        0,
      );
    });
  });
});
