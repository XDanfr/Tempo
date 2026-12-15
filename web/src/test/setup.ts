import "@testing-library/jest-dom/vitest";
import "fake-indexeddb/auto";
import { cleanup } from "@testing-library/react";
import { afterEach, vi } from "vitest";
import { resetChatStateForTests } from "../services/chat";
import { resetAccountStoreForTests } from "../state/accountStore";
import { resetTempoStoreForTests } from "../state/store";
import { resetTempoDbForTests } from "../storage/db";

// Shim window.matchMedia (required by AppShell, HomeScreen, TimetableScreen, etc.)
function defaultMatchMedia(query: string): MediaQueryList {
  return {
    matches: false,
    media: query,
    onchange: null,
    addListener: () => {},
    removeListener: () => {},
    addEventListener: () => {},
    removeEventListener: () => {},
    dispatchEvent: () => false,
  } as unknown as MediaQueryList;
}

Object.defineProperty(window, "matchMedia", {
  writable: true,
  configurable: true,
  value: defaultMatchMedia,
});

// Shim ResizeObserver for components that observe layout changes
if (typeof globalThis.ResizeObserver === "undefined") {
  globalThis.ResizeObserver = class ResizeObserver {
    observe() {}
    unobserve() {}
    disconnect() {}
  };
}

// Avoid jsdom "Not implemented: HTMLCanvasElement.prototype.getContext" stderr noise
Object.defineProperty(HTMLCanvasElement.prototype, "getContext", {
  writable: true,
  configurable: true,
  value: () => null,
});

// Shim ElementInternals.states (CustomStateSet) required by @m3e/web custom elements in jsdom
const origAttachInternals = HTMLElement.prototype.attachInternals;
HTMLElement.prototype.attachInternals = function attachInternalsShim(this: HTMLElement) {
  const internals = origAttachInternals
    ? origAttachInternals.call(this)
    : ({ shadowRoot: this.shadowRoot } as unknown as ElementInternals);
  if (!internals.states) {
    Object.defineProperty(internals, "states", {
      value: new Set<string>(),
      configurable: true,
    });
  }
  return internals;
};

// Mock virtual:pwa-register imported in App.tsx
vi.mock("virtual:pwa-register", () => ({
  registerSW: vi.fn(() => vi.fn().mockResolvedValue(undefined)),
}));

// Mock maplibre-gl dynamically imported in MapPickerModal.tsx
vi.mock("maplibre-gl/dist/maplibre-gl.css", () => ({}));
vi.mock("maplibre-gl", () => {
  class MockMap {
    on = vi.fn();
    remove = vi.fn();
    flyTo = vi.fn();
    setStyle = vi.fn();
  }
  class MockMarker {
    setLngLat = vi.fn(() => this);
    addTo = vi.fn(() => this);
  }
  return {
    Map: MockMap,
    Marker: MockMarker,
    default: { Map: MockMap, Marker: MockMarker },
  };
});

afterEach(async () => {
  vi.useRealTimers();
  cleanup();
  localStorage.clear();
  sessionStorage.clear();
  window.history.replaceState(null, "", "/");
  resetTempoStoreForTests();
  resetAccountStoreForTests();
  resetChatStateForTests();
  await resetTempoDbForTests();
});
