// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ErrorBoundary } from "../ErrorBoundary";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

function ThrowingChild({ shouldThrow }: { shouldThrow: boolean }) {
  if (shouldThrow) {
    throw new Error("Boom during render");
  }
  return <div data-testid="healthy">Recovered content</div>;
}

describe("ErrorBoundary", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("catches render errors, shows a tempo-bento-card fallback, and recovers on reset", () => {
    const consoleSpy = vi.spyOn(console, "error").mockImplementation(() => undefined);
    let shouldThrow = true;

    act(() => {
      root.render(
        <ErrorBoundary
          title="Section failed"
          onReset={() => {
            shouldThrow = false;
          }}
        >
          <ThrowingChild shouldThrow={shouldThrow} />
        </ErrorBoundary>,
      );
    });

    const card = container.querySelector(".tempo-bento-card");
    expect(card).not.toBeNull();
    expect(card?.textContent).toContain("Section failed");
    expect(card?.textContent).toContain("Boom during render");
    expect(consoleSpy).toHaveBeenCalled();

    // Re-render parent with shouldThrow = false before clicking reset,
    // or have reset button trigger state reset and re-render children.
    shouldThrow = false;
    act(() => {
      root.render(
        <ErrorBoundary title="Section failed">
          <ThrowingChild shouldThrow={shouldThrow} />
        </ErrorBoundary>,
      );
    });

    const resetBtn = container.querySelector("button") as HTMLButtonElement | null;
    expect(resetBtn).not.toBeNull();

    act(() => {
      resetBtn?.click();
    });

    expect(container.querySelector(".tempo-bento-card")).toBeNull();
    expect(container.querySelector("[data-testid='healthy']")?.textContent).toBe("Recovered content");
  });

  it("resets automatically when resetKeys change", () => {
    vi.spyOn(console, "error").mockImplementation(() => undefined);

    act(() => {
      root.render(
        <ErrorBoundary resetKeys={["/broken"]}>
          <ThrowingChild shouldThrow={true} />
        </ErrorBoundary>,
      );
    });

    expect(container.querySelector(".tempo-bento-card")).not.toBeNull();

    act(() => {
      root.render(
        <ErrorBoundary resetKeys={["/healthy"]}>
          <ThrowingChild shouldThrow={false} />
        </ErrorBoundary>,
      );
    });

    expect(container.querySelector(".tempo-bento-card")).toBeNull();
    expect(container.querySelector("[data-testid='healthy']")?.textContent).toBe("Recovered content");
  });
});
