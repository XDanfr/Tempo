// @vitest-environment jsdom
import { act } from "react";
import { createRoot, Root } from "react-dom/client";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { MapPickerModal } from "../MapPickerModal";

(globalThis as { IS_REACT_ACT_ENVIRONMENT?: boolean }).IS_REACT_ACT_ENVIRONMENT = true;

type Handler = (...args: unknown[]) => void;

const mapHandlers: Record<string, Handler[]> = {};
const setStyleMock = vi.fn();
const removeMock = vi.fn();
const flyToMock = vi.fn();
const markerSetLngLatMock = vi.fn();

vi.mock("maplibre-gl", () => {
  class MockMap {
    on(event: string, cb: Handler) {
      mapHandlers[event] = mapHandlers[event] ?? [];
      mapHandlers[event].push(cb);
      return this;
    }
    setStyle = setStyleMock;
    remove = removeMock;
    flyTo = flyToMock;
  }

  class MockMarker {
    setLngLat(ll: [number, number]) {
      markerSetLngLatMock(ll);
      return this;
    }
    addTo() {
      return this;
    }
  }

  return {
    Map: MockMap,
    Marker: MockMarker,
  };
});

vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));

vi.mock("../../services/chat", () => ({
  SavedSpotsStore: {
    list: vi.fn().mockResolvedValue([]),
    save: vi.fn().mockResolvedValue([]),
    remove: vi.fn().mockResolvedValue([]),
  },
  searchPlaces: vi.fn().mockResolvedValue([]),
}));

function setNativeInputValue(input: HTMLInputElement, value: string) {
  const descriptor = Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, "value");
  descriptor?.set?.call(input, value);
  input.dispatchEvent(new Event("input", { bubbles: true }));
}

describe("MapPickerModal", () => {
  let container: HTMLDivElement;
  let root: Root;

  beforeEach(() => {
    for (const key of Object.keys(mapHandlers)) {
      delete mapHandlers[key];
    }
    setStyleMock.mockReset();
    removeMock.mockReset();
    flyToMock.mockReset();
    markerSetLngLatMock.mockReset();
    container = document.createElement("div");
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    vi.clearAllMocks();
  });

  it("calls map.setStyle at most once when map errors repeatedly in dark mode", async () => {
    await act(async () => {
      root.render(
        <MapPickerModal
          open={true}
          isDark={true}
          onClose={() => undefined}
          onSubmitPin={() => undefined}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    expect(mapHandlers.error?.length).toBeGreaterThan(0);

    act(() => {
      mapHandlers.error.forEach((fn) => fn(new Error("style failed 1")));
      mapHandlers.error.forEach((fn) => fn(new Error("style failed 2")));
      mapHandlers.error.forEach((fn) => fn(new Error("style failed 3")));
    });

    expect(setStyleMock).toHaveBeenCalledTimes(1);
    expect(setStyleMock).toHaveBeenCalledWith("https://tiles.openfreemap.org/styles/dark");
  });

  it("preserves user-typed spot name on map click and sets default when empty", async () => {
    await act(async () => {
      root.render(
        <MapPickerModal
          open={true}
          isDark={false}
          onClose={() => undefined}
          onSubmitPin={() => undefined}
        />,
      );
      await Promise.resolve();
      await Promise.resolve();
    });

    const nameInput = document.getElementById("pin-name") as HTMLInputElement | null;
    expect(nameInput).not.toBeNull();

    // Type a custom name first
    act(() => {
      setNativeInputValue(nameInput!, "Library Café");
    });
    expect(nameInput!.value).toBe("Library Café");

    // Click on the map — typed name must NOT be overwritten
    act(() => {
      mapHandlers.click?.forEach((fn) => fn({ lngLat: { lat: 51.512, lng: -0.129 } }));
    });
    expect(nameInput!.value).toBe("Library Café");

    // Clear the name and click again — should populate default
    act(() => {
      setNativeInputValue(nameInput!, "   ");
    });
    act(() => {
      mapHandlers.click?.forEach((fn) => fn({ lngLat: { lat: 51.515, lng: -0.131 } }));
    });
    expect(nameInput!.value).toBe("Meet-up spot");
  });
});
