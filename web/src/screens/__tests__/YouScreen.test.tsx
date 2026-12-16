// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCollection } from "../../core/model";
import { useAccountStore } from "../../state/accountStore";
import { useTempoStore } from "../../state/store";
import { YouScreen } from "../YouScreen";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("../../services/shareSync", () => ({
  ShareStore: {
    allOwned: vi.fn().mockResolvedValue({}),
  },
}));

vi.mock("../../services/social", () => ({
  getMyHandle: vi.fn().mockResolvedValue({ handle: null }),
}));

describe("YouScreen", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
    useTempoStore.setState({ collection: null });
    useAccountStore.setState({
      accountId: null,
      vaultKey: null,
      syncing: false,
      lastSyncedAt: undefined,
      pendingRecoveryVault: null,
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("transitions from null collection to loaded collection without hook order errors", async () => {
    const consoleErrorSpy = vi.spyOn(console, "error");

    await act(async () => {
      root.render(<YouScreen navigate={() => undefined} />);
    });

    expect(container.innerHTML).toBe("");

    const loaded = createCollection({ profileName: "Alex" });
    await act(async () => {
      useTempoStore.setState({ collection: loaded });
    });

    expect(container.textContent).toContain("Alex");
    expect(container.textContent).toContain("Current streak");

    // Transition back to null should also keep hook order intact
    await act(async () => {
      useTempoStore.setState({ collection: null });
    });

    expect(container.innerHTML).toBe("");
    expect(consoleErrorSpy).not.toHaveBeenCalled();
  });
});
