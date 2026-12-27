import { StrictMode, useState } from "react";
import { act, fireEvent, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { ModalSheet } from "../ModalSheet";
import {
  acquireScrollLock,
  registerEscapeHandler,
  releaseScrollLock,
  resetModalStackForTests,
  unregisterEscapeHandler,
} from "../modalStack";

describe("components/modalStack", () => {
  afterEach(() => {
    resetModalStackForTests();
    document.body.style.overflow = "";
  });

  it("dispatches Escape strictly LIFO and attaches/removes a single window keydown listener", () => {
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");

    const idA = Symbol("A");
    const idB = Symbol("B");
    const closeA = vi.fn();
    const closeB = vi.fn();

    registerEscapeHandler(idA, closeA);
    registerEscapeHandler(idB, closeB);

    const keydownAdds = addSpy.mock.calls.filter(([type]) => type === "keydown");
    expect(keydownAdds).toHaveLength(1);

    fireEvent.keyDown(window, { key: "Enter" });
    expect(closeA).not.toHaveBeenCalled();
    expect(closeB).not.toHaveBeenCalled();

    fireEvent.keyDown(window, { key: "Escape" });
    expect(closeB).toHaveBeenCalledTimes(1);
    expect(closeA).not.toHaveBeenCalled();

    unregisterEscapeHandler(idB);
    expect(removeSpy.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(0);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(closeA).toHaveBeenCalledTimes(1);

    unregisterEscapeHandler(idA);
    expect(removeSpy.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1);

    // Idempotent duplicate unregister does not throw or double-remove
    unregisterEscapeHandler(idA);
    expect(removeSpy.mock.calls.filter(([type]) => type === "keydown")).toHaveLength(1);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("reference-counts scroll locks and preserves custom pre-existing document.body.style.overflow", () => {
    document.body.style.overflow = "clip";
    const idA = Symbol("A");
    const idB = Symbol("B");

    acquireScrollLock(idA);
    expect(document.body.style.overflow).toBe("hidden");

    // Duplicate acquire for same id is idempotent
    acquireScrollLock(idA);
    acquireScrollLock(idB);
    expect(document.body.style.overflow).toBe("hidden");

    releaseScrollLock(idB);
    expect(document.body.style.overflow).toBe("hidden");

    // Releasing already-released id is a no-op
    releaseScrollLock(idB);
    expect(document.body.style.overflow).toBe("hidden");

    releaseScrollLock(idA);
    expect(document.body.style.overflow).toBe("clip");
  });
});

describe("components/ModalSheet", () => {
  afterEach(() => {
    resetModalStackForTests();
    document.body.style.overflow = "";
  });

  it("restores body overflow and dismisses topmost modal first when parent re-renders with inline callbacks", () => {
    vi.useFakeTimers();

    function StackedHarness() {
      const [outerOpen, setOuterOpen] = useState(true);
      const [innerOpen, setInnerOpen] = useState(true);
      const [text, setText] = useState("");

      return (
        <>
          <ModalSheet
            open={outerOpen}
            onClose={() => setOuterOpen(false)}
            title="Your timetables"
          >
            <div>Outer body</div>
          </ModalSheet>
          <ModalSheet
            open={innerOpen}
            onClose={() => setInnerOpen(false)}
            title="Add from link"
          >
            <input
              aria-label="Share link"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </ModalSheet>
        </>
      );
    }

    render(<StackedHarness />);
    expect(document.body.style.overflow).toBe("hidden");
    expect(screen.getByRole("dialog", { name: "Your timetables" })).toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Add from link" })).toBeInTheDocument();

    // Typing causes parent re-renders with fresh inline onClose arrow functions
    fireEvent.change(screen.getByLabelText("Share link"), {
      target: { value: "https://tempo.xdan.cc/t/abc#k=123" },
    });
    expect(document.body.style.overflow).toBe("hidden");

    // First Escape closes only the topmost dialog ("Add from link")
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Add from link" })).toHaveAttribute(
      "data-state",
      "closing",
    );
    expect(screen.getByRole("dialog", { name: "Your timetables" })).toHaveAttribute(
      "data-state",
      "open",
    );
    expect(document.body.style.overflow).toBe("hidden");

    // Finish exit animation for inner modal
    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(screen.queryByRole("dialog", { name: "Add from link" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "Your timetables" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    // Second Escape closes the outer dialog
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Your timetables" })).toHaveAttribute(
      "data-state",
      "closing",
    );
    // Still locked during 210ms exit transition
    expect(document.body.style.overflow).toBe("hidden");

    act(() => {
      vi.advanceTimersByTime(220);
    });
    expect(screen.queryByRole("dialog", { name: "Your timetables" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("lets a second Escape press during the 210ms exit animation dismiss the underlying modal while keeping scroll locked", () => {
    vi.useFakeTimers();

    function RapidCloseHarness() {
      const [firstOpen, setFirstOpen] = useState(true);
      const [secondOpen, setSecondOpen] = useState(true);

      return (
        <>
          <ModalSheet open={firstOpen} onClose={() => setFirstOpen(false)} title="All achievements">
            <div>List</div>
          </ModalSheet>
          <ModalSheet open={secondOpen} onClose={() => setSecondOpen(false)} title="Badge detail">
            <div>Detail</div>
          </ModalSheet>
        </>
      );
    }

    render(<RapidCloseHarness />);

    // First Escape closes Badge detail
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "Badge detail" })).toHaveAttribute(
      "data-state",
      "closing",
    );
    expect(screen.getByRole("dialog", { name: "All achievements" })).toHaveAttribute(
      "data-state",
      "open",
    );

    // Immediately press Escape again (50ms into the 210ms exit transition)
    act(() => {
      vi.advanceTimersByTime(50);
    });
    fireEvent.keyDown(window, { key: "Escape" });
    expect(screen.getByRole("dialog", { name: "All achievements" })).toHaveAttribute(
      "data-state",
      "closing",
    );
    // Scroll stays locked until the last rendered sheet finishes exiting
    expect(document.body.style.overflow).toBe("hidden");

    // After Badge detail finishes (160ms more), All achievements still has 50ms left
    act(() => {
      vi.advanceTimersByTime(165);
    });
    expect(screen.queryByRole("dialog", { name: "Badge detail" })).not.toBeInTheDocument();
    expect(screen.getByRole("dialog", { name: "All achievements" })).toBeInTheDocument();
    expect(document.body.style.overflow).toBe("hidden");

    // Once All achievements finishes exiting, body overflow is restored
    act(() => {
      vi.advanceTimersByTime(55);
    });
    expect(screen.queryByRole("dialog", { name: "All achievements" })).not.toBeInTheDocument();
    expect(document.body.style.overflow).toBe("");
  });

  it("invokes the latest onClose callback after parent re-renders without re-registering", () => {
    const firstClose = vi.fn();
    const secondClose = vi.fn();

    const { rerender } = render(
      <ModalSheet open onClose={firstClose} title="Dynamic callback">
        <div>Body</div>
      </ModalSheet>,
    );

    rerender(
      <ModalSheet open onClose={secondClose} title="Dynamic callback">
        <div>Body</div>
      </ModalSheet>,
    );

    fireEvent.keyDown(window, { key: "Escape" });
    expect(firstClose).not.toHaveBeenCalled();
    expect(secondClose).toHaveBeenCalledTimes(1);
  });

  it("cleans up scroll lock and Escape listener cleanly on abrupt unmount and under StrictMode", () => {
    document.body.style.overflow = "scroll";
    const addSpy = vi.spyOn(window, "addEventListener");
    const removeSpy = vi.spyOn(window, "removeEventListener");
    const onClose = vi.fn();

    const { unmount } = render(
      <StrictMode>
        <ModalSheet open onClose={onClose} title="Strict modal">
          <div>Content</div>
        </ModalSheet>
      </StrictMode>,
    );

    expect(document.body.style.overflow).toBe("hidden");

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    // Abruptly unmount while still open
    unmount();

    expect(document.body.style.overflow).toBe("scroll");
    const keydownAdds = addSpy.mock.calls.filter(([type]) => type === "keydown").length;
    const keydownRemoves = removeSpy.mock.calls.filter(([type]) => type === "keydown").length;
    expect(keydownAdds).toBe(keydownRemoves);

    fireEvent.keyDown(window, { key: "Escape" });
    expect(onClose).toHaveBeenCalledTimes(1);

    addSpy.mockRestore();
    removeSpy.mockRestore();
  });

  it("moves focus into the dialog on open, traps Tab/Shift+Tab, and restores focus on close", async () => {
    function FocusHarness() {
      const [open, setOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOpen(true)}>
            Open sheet
          </button>
          <ModalSheet
            open={open}
            onClose={() => setOpen(false)}
            title="Focus test"
            footer={
              <button type="button" onClick={() => setOpen(false)}>
                Confirm
              </button>
            }
          >
            <input aria-label="First field" />
          </ModalSheet>
        </>
      );
    }

    const user = userEvent.setup();
    render(<FocusHarness />);

    const trigger = screen.getByRole("button", { name: "Open sheet" });
    trigger.focus();
    expect(document.activeElement).toBe(trigger);

    await user.click(trigger);

    const dialog = screen.getByRole("dialog", { name: "Focus test" });
    const closeBtn = screen.getByRole("button", { name: "Close" });
    const input = screen.getByLabelText("First field");
    const confirmBtn = screen.getByRole("button", { name: "Confirm" });

    // Focus moved inside the dialog (first focusable descendant is Close)
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(document.activeElement).toBe(closeBtn);

    // Tab cycles forward through modal controls and wraps from last back to first
    await user.tab();
    expect(document.activeElement).toBe(input);
    await user.tab();
    expect(document.activeElement).toBe(confirmBtn);
    await user.tab();
    expect(document.activeElement).toBe(closeBtn);

    // Shift+Tab wraps from first back to last
    await user.tab({ shift: true });
    expect(document.activeElement).toBe(confirmBtn);

    // Closing via Escape restores focus to the original trigger
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(trigger);
  });

  it("traps Tab strictly inside the topmost nested modal and restores focus to the outer modal trigger", async () => {
    function NestedFocusHarness() {
      const [outerOpen, setOuterOpen] = useState(false);
      const [innerOpen, setInnerOpen] = useState(false);
      return (
        <>
          <button type="button" onClick={() => setOuterOpen(true)}>
            Open outer
          </button>
          <ModalSheet open={outerOpen} onClose={() => setOuterOpen(false)} title="Outer modal">
            <button type="button" onClick={() => setInnerOpen(true)}>
              Open inner
            </button>
          </ModalSheet>
          <ModalSheet open={innerOpen} onClose={() => setInnerOpen(false)} title="Inner modal">
            <button type="button">Inner action</button>
          </ModalSheet>
        </>
      );
    }

    const user = userEvent.setup();
    render(<NestedFocusHarness />);

    const outerTrigger = screen.getByRole("button", { name: "Open outer" });
    await user.click(outerTrigger);

    const innerTrigger = screen.getByRole("button", { name: "Open inner" });
    await user.click(innerTrigger);

    const innerDialog = screen.getByRole("dialog", { name: "Inner modal" });
    const innerAction = screen.getByRole("button", { name: "Inner action" });
    const innerClose = innerDialog.querySelector('button[aria-label="Close"]') as HTMLElement;

    expect(document.activeElement).toBe(innerClose);
    await user.tab();
    expect(document.activeElement).toBe(innerAction);
    // Wrapping stays inside inner modal, never escaping to outer modal
    await user.tab();
    expect(document.activeElement).toBe(innerClose);

    // Closing inner modal restores focus to innerTrigger inside outer modal
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(innerTrigger);

    // Closing outer modal restores focus to outerTrigger
    fireEvent.keyDown(window, { key: "Escape" });
    expect(document.activeElement).toBe(outerTrigger);
  });
});
