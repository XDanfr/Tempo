// @vitest-environment jsdom
import React, { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createCollection } from "../../core/model";
import { useAccountStore } from "../../state/accountStore";
import { useTempoStore } from "../../state/store";
import { AppShell } from "../AppShell";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

vi.mock("@m3e/react/theme", () => ({
  M3eTheme: React.forwardRef<HTMLDivElement, React.HTMLAttributes<HTMLDivElement>>(
    ({ children, className }, ref) => (
      <div ref={ref} className={className}>
        {children}
      </div>
    ),
  ),
}));

vi.mock("@m3e/react/nav-rail", () => ({
  M3eNavRail: ({ children, className, id }: React.HTMLAttributes<HTMLElement>) => (
    <nav className={className} id={id}>
      {children}
    </nav>
  ),
  M3eNavRailToggle: () => null,
}));

vi.mock("@m3e/react/nav-bar", () => ({
  M3eNavItem: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("@m3e/react/icon-button", () => ({
  M3eIconButton: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
}));

vi.mock("@m3e/react/menu", () => ({
  M3eMenu: ({ children }: { children?: React.ReactNode }) => <div>{children}</div>,
  M3eMenuItem: ({ children, onClick }: { children?: React.ReactNode; onClick?: () => void }) => (
    <button type="button" onClick={onClick}>
      {children}
    </button>
  ),
  M3eMenuTrigger: () => null,
}));

vi.mock("@m3e/react/divider", () => ({
  M3eDivider: () => <hr />,
}));

vi.mock("../../design/theme", () => ({
  applyTempoTheme: vi.fn(),
  resolveDarkMode: vi.fn().mockReturnValue(true),
}));

function evalMediaQuery(query: string, viewport: { width: number; height: number }): boolean {
  const parts = query.split(/\s+and\s+/i);
  return parts.every((part) => {
    const minW = /\(\s*min-width:\s*(\d+)px\s*\)/i.exec(part);
    if (minW) return viewport.width >= Number(minW[1]);
    const minH = /\(\s*min-height:\s*(\d+)px\s*\)/i.exec(part);
    if (minH) return viewport.height >= Number(minH[1]);
    return false;
  });
}

function installViewportMatchMedia(initial: { width: number; height: number }) {
  let viewport = { ...initial };
  const listeners = new Map<string, Set<(e: MediaQueryListEvent) => void>>();

  const mock = vi.fn((query: string) => {
    if (!listeners.has(query)) listeners.set(query, new Set());
    const mql = {
      media: query,
      get matches() {
        return evalMediaQuery(query, viewport);
      },
      onchange: null,
      addEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.add(cb);
      },
      removeEventListener: (_type: string, cb: (e: MediaQueryListEvent) => void) => {
        listeners.get(query)!.delete(cb);
      },
      addListener: vi.fn(),
      removeListener: vi.fn(),
      dispatchEvent: vi.fn(),
    };
    return mql as unknown as MediaQueryList;
  });

  Object.defineProperty(window, "matchMedia", {
    writable: true,
    configurable: true,
    value: mock,
  });

  return {
    mock,
    setViewport(next: { width: number; height: number }) {
      viewport = { ...next };
      for (const [query, cbs] of listeners.entries()) {
        const matches = evalMediaQuery(query, viewport);
        for (const cb of cbs) {
          cb({ matches, media: query } as MediaQueryListEvent);
        }
      }
    },
  };
}

describe("AppShell desktop viewport gating", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    useTempoStore.setState({
      collection: createCollection({ profileName: "Alex" }),
      immersiveThread: true,
      feedback: null,
    });
    useAccountStore.setState({
      accountId: null,
      vaultKey: null,
    });
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.restoreAllMocks();
  });

  it("keeps desktop chrome visible during immersive Meet-ups thread on desktop (1280x800)", () => {
    installViewportMatchMedia({ width: 1280, height: 800 });

    act(() => {
      root.render(
        <AppShell
          routeKind="meetups"
          navigate={() => undefined}
          updateAvailable={false}
          onApplyUpdate={() => undefined}
        >
          <div>Thread</div>
        </AppShell>,
      );
    });

    expect(container.querySelector(".tempo-rail")).not.toBeNull();
    expect(container.querySelector(".tempo-topbar")).not.toBeNull();
    expect(container.querySelector(".tempo-content")?.classList.contains("is-immersive-meetups")).toBe(false);
  });

  it("does not treat landscape phone dimensions (844x390) as desktop and hides immersive Meet-ups chrome", () => {
    installViewportMatchMedia({ width: 844, height: 390 });

    act(() => {
      root.render(
        <AppShell
          routeKind="meetups"
          navigate={() => undefined}
          updateAvailable={false}
          onApplyUpdate={() => undefined}
        >
          <div>Thread</div>
        </AppShell>,
      );
    });

    expect(container.querySelector(".tempo-rail")).toBeNull();
    expect(container.querySelector(".tempo-topbar")).toBeNull();
    expect(container.querySelector(".tempo-floating-nav-wrap")).toBeNull();
  });

  it("hides immersive Meet-ups chrome when resizing from desktop (1280x800) to landscape phone (844x390)", () => {
    const mm = installViewportMatchMedia({ width: 1280, height: 800 });

    act(() => {
      root.render(
        <AppShell
          routeKind="meetups"
          navigate={() => undefined}
          updateAvailable={false}
          onApplyUpdate={() => undefined}
        >
          <div>Thread</div>
        </AppShell>,
      );
    });

    expect(container.querySelector(".tempo-rail")).not.toBeNull();

    act(() => {
      mm.setViewport({ width: 844, height: 390 });
    });

    expect(container.querySelector(".tempo-rail")).toBeNull();
    expect(container.querySelector(".tempo-topbar")).toBeNull();
  });

  it("hides immersive Meet-ups chrome on portrait phone dimensions (390x844)", () => {
    installViewportMatchMedia({ width: 390, height: 844 });

    act(() => {
      root.render(
        <AppShell
          routeKind="meetups"
          navigate={() => undefined}
          updateAvailable={false}
          onApplyUpdate={() => undefined}
        >
          <div>Thread</div>
        </AppShell>,
      );
    });

    expect(container.querySelector(".tempo-rail")).toBeNull();
    expect(container.querySelector(".tempo-topbar")).toBeNull();
    expect(container.querySelector(".tempo-floating-nav-wrap")).toBeNull();
    expect(container.querySelector(".tempo-content")?.classList.contains("is-immersive-meetups")).toBe(true);
  });

  it("hides topbar streak chip when viewing a friend's read-only timetable", () => {
    installViewportMatchMedia({ width: 1280, height: 800 });
    const base = createCollection({ progress: "STREAKS" });
    const mine = { ...base.timetables[0].timetable, name: "Mine", person: null, onboarded: true, progress: "STREAKS" as const };
    const friend = { ...mine, name: "Alex's timetable", person: "Alex" };

    useTempoStore.setState({
      collection: createCollection({
        activeId: "mine",
        progress: "STREAKS",
        timetables: [
          { id: "mine", timetable: mine, updatedAt: 100 },
          { id: "friend", timetable: friend, updatedAt: 100 },
        ],
      }),
      immersiveThread: false,
    });

    act(() => {
      root.render(
        <AppShell
          routeKind="now"
          navigate={() => undefined}
          updateAvailable={false}
          onApplyUpdate={() => undefined}
        >
          <div>Now</div>
        </AppShell>,
      );
    });
    expect(container.querySelector(".tempo-streak-chip")).not.toBeNull();

    act(() => {
      useTempoStore.setState({
        collection: createCollection({
          activeId: "friend",
          progress: "STREAKS",
          timetables: [
            { id: "mine", timetable: mine, updatedAt: 100 },
            { id: "friend", timetable: friend, updatedAt: 100 },
          ],
        }),
      });
    });
    expect(container.querySelector(".tempo-streak-chip")).toBeNull();
  });
});
