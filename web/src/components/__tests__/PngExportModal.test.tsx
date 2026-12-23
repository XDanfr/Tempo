// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { createTimetable } from "../../core/model";
import { useTempoStore } from "../../state/store";
import { PngExportModal } from "../PngExportModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

describe("PngExportModal", () => {
  let container: HTMLDivElement;
  let root: Root;
  let toBlobCallbacks: Array<(blob: Blob | null) => void>;
  let createObjectURLSpy: ReturnType<typeof vi.fn>;
  let revokeObjectURLSpy: ReturnType<typeof vi.fn>;
  let originalCreateObjectURL: typeof URL.createObjectURL;
  let originalRevokeObjectURL: typeof URL.revokeObjectURL;

  beforeEach(() => {
    toBlobCallbacks = [];
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);

    useTempoStore.setState({ error: null, feedback: null });

    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn().mockReturnValue({ matches: false }),
    });

    vi.spyOn(HTMLCanvasElement.prototype, "getContext").mockReturnValue({
      fillStyle: "",
      strokeStyle: "",
      lineWidth: 1,
      font: "",
      fillRect: vi.fn(),
      fillText: vi.fn(),
      beginPath: vi.fn(),
      roundRect: vi.fn(),
      fill: vi.fn(),
      stroke: vi.fn(),
      save: vi.fn(),
      restore: vi.fn(),
      translate: vi.fn(),
      scale: vi.fn(),
      measureText: vi.fn().mockReturnValue({ width: 50 }),
    } as unknown as CanvasRenderingContext2D);

    vi.spyOn(HTMLCanvasElement.prototype, "toBlob").mockImplementation((cb) => {
      toBlobCallbacks.push(cb);
    });

    let counter = 0;
    originalCreateObjectURL = URL.createObjectURL;
    originalRevokeObjectURL = URL.revokeObjectURL;
    createObjectURLSpy = vi.fn(() => `blob:mock-${++counter}`);
    revokeObjectURLSpy = vi.fn();
    URL.createObjectURL = createObjectURLSpy;
    URL.revokeObjectURL = revokeObjectURLSpy;
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    URL.createObjectURL = originalCreateObjectURL;
    URL.revokeObjectURL = originalRevokeObjectURL;
    vi.restoreAllMocks();
  });

  it("revokes late ObjectURLs created by canvas.toBlob after unmount", () => {
    const timetable = createTimetable({ name: "My Timetable" });

    act(() => {
      root.render(
        <PngExportModal
          open={true}
          timetable={timetable}
          dateIso="2026-05-04"
          onClose={() => undefined}
        />,
      );
    });

    expect(toBlobCallbacks.length).toBeGreaterThan(0);

    // Unmount before toBlob resolves
    act(() => {
      root.unmount();
    });

    // Late callback fires after cleanup
    act(() => {
      toBlobCallbacks[toBlobCallbacks.length - 1](new Blob(["png"], { type: "image/png" }));
    });

    expect(createObjectURLSpy).toHaveBeenCalledTimes(1);
    expect(revokeObjectURLSpy).toHaveBeenCalledWith("blob:mock-1");
  });

  it("ignores AbortError from navigator.share without fallback download or error banner", async () => {
    const timetable = createTimetable({ name: "My Timetable" });
    const onClose = vi.fn();
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    const abortErr = Object.assign(new Error("Share cancelled"), { name: "AbortError" });
    const shareMock = vi.fn().mockRejectedValue(abortErr);
    Object.defineProperty(navigator, "share", {
      configurable: true,
      writable: true,
      value: shareMock,
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue(true),
    });

    act(() => {
      root.render(
        <PngExportModal
          open={true}
          timetable={timetable}
          dateIso="2026-05-04"
          onClose={onClose}
        />,
      );
    });

    act(() => {
      toBlobCallbacks[toBlobCallbacks.length - 1](new Blob(["png"], { type: "image/png" }));
    });

    const shareBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Share",
    ) as HTMLButtonElement | undefined;
    expect(shareBtn).toBeDefined();

    await act(async () => {
      shareBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(onClose).not.toHaveBeenCalled();
    expect(anchorClickSpy).not.toHaveBeenCalled();
    expect(useTempoStore.getState().error).toBeNull();
  });

  it("falls back to downloadPng on non-AbortError share failures", async () => {
    const timetable = createTimetable({ name: "My Timetable" });
    const onClose = vi.fn();
    const anchorClickSpy = vi.spyOn(HTMLAnchorElement.prototype, "click").mockImplementation(() => undefined);

    const shareMock = vi.fn().mockRejectedValue(new Error("Share failed"));
    Object.defineProperty(navigator, "share", {
      configurable: true,
      writable: true,
      value: shareMock,
    });
    Object.defineProperty(navigator, "canShare", {
      configurable: true,
      writable: true,
      value: vi.fn().mockReturnValue(true),
    });

    act(() => {
      root.render(
        <PngExportModal
          open={true}
          timetable={timetable}
          dateIso="2026-05-04"
          onClose={onClose}
        />,
      );
    });

    act(() => {
      toBlobCallbacks[toBlobCallbacks.length - 1](new Blob(["png"], { type: "image/png" }));
    });

    const shareBtn = Array.from(document.querySelectorAll("button")).find(
      (b) => b.textContent?.trim() === "Share",
    ) as HTMLButtonElement | undefined;
    expect(shareBtn).toBeDefined();

    await act(async () => {
      shareBtn!.click();
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(shareMock).toHaveBeenCalledTimes(1);
    expect(anchorClickSpy).toHaveBeenCalledTimes(1);
    expect(onClose).toHaveBeenCalledTimes(1);
  });

  it("awaits document.fonts.ready and loads Outfit 500/600/700 before drawing, cancelling if unmounted early", async () => {
    const timetable = createTimetable({ name: "My Timetable" });
    let resolveReady!: () => void;
    const readyPromise = new Promise<void>((r) => {
      resolveReady = r;
    });
    const loadSpy = vi.fn().mockResolvedValue([]);
    const originalFonts = Object.getOwnPropertyDescriptor(document, "fonts");
    Object.defineProperty(document, "fonts", {
      configurable: true,
      value: { ready: readyPromise, load: loadSpy },
    });

    try {
      act(() => {
        root.render(
          <PngExportModal
            open={true}
            timetable={timetable}
            dateIso="2026-05-04"
            onClose={() => undefined}
          />,
        );
      });

      // Has not drawn yet while document.fonts.ready is pending
      expect(toBlobCallbacks.length).toBe(0);

      await act(async () => {
        resolveReady();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(loadSpy).toHaveBeenCalledWith('500 16px "Outfit"');
      expect(loadSpy).toHaveBeenCalledWith('600 16px "Outfit"');
      expect(loadSpy).toHaveBeenCalledWith('700 16px "Outfit"');
      expect(toBlobCallbacks.length).toBe(1);

      // Now test cancellation before ready resolves
      toBlobCallbacks = [];
      let resolveSecondReady!: () => void;
      const secondReady = new Promise<void>((r) => {
        resolveSecondReady = r;
      });
      Object.defineProperty(document, "fonts", {
        configurable: true,
        value: { ready: secondReady, load: loadSpy },
      });

      act(() => {
        root.render(
          <PngExportModal
            open={true}
            timetable={timetable}
            dateIso="2026-05-05"
            onClose={() => undefined}
          />,
        );
      });

      act(() => {
        root.unmount();
      });

      await act(async () => {
        resolveSecondReady();
        await Promise.resolve();
        await Promise.resolve();
      });

      expect(toBlobCallbacks.length).toBe(0);
    } finally {
      if (originalFonts) {
        Object.defineProperty(document, "fonts", originalFonts);
      } else {
        delete (document as { fonts?: unknown }).fonts;
      }
    }
  });

  it("switches aspect presets to exact social dimensions, hides custom width outside Auto, and preserves privacy defaults", () => {
    const timetable = createTimetable({ name: "My Timetable" });

    act(() => {
      root.render(
        <PngExportModal
          open={true}
          timetable={timetable}
          dateIso="2026-05-04"
          onClose={() => undefined}
        />,
      );
    });

    // Privacy defaults: Locations and Notes start disabled; custom width input is visible in Auto
    const widthInput = () => document.querySelector('input[type="number"]') as HTMLInputElement | null;
    expect(widthInput()).not.toBeNull();

    const switches = Array.from(document.querySelectorAll('[role="switch"]'));
    expect(switches.length).toBe(7);
    // Order: Timetable name (on), Subject and break names (on), Icons (on), Key/legend (off in Day), Locations (off), Notes (off), Tempo footer (off in Auto)
    expect(switches[0].getAttribute("aria-checked")).toBe("true");
    expect(switches[1].getAttribute("aria-checked")).toBe("true");
    expect(switches[2].getAttribute("aria-checked")).toBe("true");
    expect(switches[3].getAttribute("aria-checked")).toBe("false");
    expect(switches[4].getAttribute("aria-checked")).toBe("false");
    expect(switches[5].getAttribute("aria-checked")).toBe("false");
    expect(switches[6].getAttribute("aria-checked")).toBe("false");

    // Select Post 4:5 -> 1080 x 1350, custom width hidden, Tempo footer auto-enabled
    const clickPreset = (label: string) => {
      const btn = Array.from(document.querySelectorAll("button")).find(
        (b) => b.textContent?.trim() === label,
      );
      expect(btn, `preset button ${label}`).toBeDefined();
      act(() => {
        btn!.click();
      });
    };

    clickPreset("Post 4:5");
    expect(widthInput()).toBeNull();
    expect(document.body.textContent).toContain("1080 × 1350 px");
    expect(Array.from(document.querySelectorAll('[role="switch"]'))[6].getAttribute("aria-checked")).toBe("true");

    clickPreset("Square 1:1");
    expect(document.body.textContent).toContain("1080 × 1080 px");

    clickPreset("Story 9:16");
    expect(document.body.textContent).toContain("1080 × 1920 px");

    clickPreset("Auto");
    expect(widthInput()).not.toBeNull();
  });
});
