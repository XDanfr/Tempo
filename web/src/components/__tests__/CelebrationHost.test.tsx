// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { CelebrationHost } from "../CelebrationHost";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("CelebrationHost", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    vi.useFakeTimers();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it("clears its 450ms hide timer on unmount", () => {
    const setTimeoutSpy = vi.spyOn(window, "setTimeout");
    const clearTimeoutSpy = vi.spyOn(window, "clearTimeout");

    act(() => {
      root.render(
        <CelebrationHost celebrate={true} checkInXp={10} level={1} scope="t1" />,
      );
    });

    // Increase checkInXp to enqueue an XP celebration
    act(() => {
      root.render(
        <CelebrationHost celebrate={true} checkInXp={20} level={1} scope="t1" />,
      );
    });

    const slot = container.querySelector(".tempo-celebration-slot") as HTMLElement | null;
    expect(slot).not.toBeNull();

    setTimeoutSpy.mockClear();

    // Clicking the slot triggers hide(), which clears initial timers and schedules the 450ms timer
    act(() => {
      slot!.click();
    });

    const hideCallIndex = setTimeoutSpy.mock.calls.findIndex(([, delay]) => delay === 450);
    expect(hideCallIndex).toBeGreaterThanOrEqual(0);
    const hideTimerId = setTimeoutSpy.mock.results[hideCallIndex]?.value;
    expect(hideTimerId).toBeDefined();

    clearTimeoutSpy.mockClear();

    // Unmount before 450ms elapses — the 450ms timer must be cleared
    act(() => {
      root.unmount();
    });

    expect(clearTimeoutSpy).toHaveBeenCalledWith(hideTimerId);
    expect(vi.getTimerCount()).toBe(0);
  });
});
