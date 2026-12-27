import { render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { describe, expect, it, vi } from "vitest";
import { createCollection, createTimetable } from "../../core/model";
import { useAccountStore } from "../../state/accountStore";
import { useTempoStore } from "../../state/store";
import { AccountFlowModal } from "../AccountFlowModal";

function seedStore() {
  useTempoStore.setState({
    ready: true,
    collection: createCollection({
      activeId: "mine",
      timetables: [{ id: "mine", timetable: createTimetable({ name: "My Week", onboarded: true }), updatedAt: 100 }],
      profileName: "Dan",
    }),
  });
}

describe("components/AccountFlowModal", () => {
  it("dismisses newRecoveryCodeToShow and closes the modal when dismissing the recovery code sheet", async () => {
    seedStore();
    useAccountStore.setState({
      accountReady: true,
      accountId: "acc-1",
      vaultKey: "vk-1",
      newRecoveryCodeToShow: "AAAAA-BBBBB-CCCCC-DDDDD",
    });

    const onClose = vi.fn();
    const user = userEvent.setup();
    render(<AccountFlowModal open onClose={onClose} />);

    expect(screen.getByText("AAAAA-BBBBB-CCCCC-DDDDD")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Close/i }));

    expect(useAccountStore.getState().newRecoveryCodeToShow).toBeNull();
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("renders accountError in the needsRecoverySetup state", () => {
    seedStore();
    useAccountStore.setState({
      accountReady: true,
      accountId: "acc-1",
      vaultKey: null,
      pendingRecoveryVault: null,
      needsRecoverySetup: true,
      accountError: "Your timetable is locked with your passkey.",
    });

    render(<AccountFlowModal open onClose={vi.fn()} />);
    expect(screen.getByText("Your timetable is locked with your passkey.")).toBeInTheDocument();
  });
});
