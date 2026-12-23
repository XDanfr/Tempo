// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { getUnlockedMap } from "../../core/achievements";
import {
  BeforeInstallPromptEvent,
  dismissInstallBanner,
  getInstallPromptSnapshot,
  INSTALL_BANNER_DISMISSED_KEY,
  isInstallBannerDismissed,
  promptInstall,
  resetInstallPromptForTests,
  subscribeInstallPrompt,
} from "../installPrompt";

function createBeforeInstallPromptEvent(
  outcome: "accepted" | "dismissed" = "accepted",
): BeforeInstallPromptEvent & { prompt: ReturnType<typeof vi.fn>; preventDefault: ReturnType<typeof vi.fn> } {
  const event = new Event("beforeinstallprompt", { cancelable: true }) as BeforeInstallPromptEvent & {
    prompt: ReturnType<typeof vi.fn>;
    preventDefault: ReturnType<typeof vi.fn>;
  };
  event.preventDefault = vi.fn();
  event.prompt = vi.fn().mockResolvedValue(undefined);
  Object.defineProperty(event, "userChoice", {
    value: Promise.resolve({ outcome, platform: "web" }),
    configurable: true,
  });
  return event;
}

describe("installPrompt store", () => {
  beforeEach(() => {
    resetInstallPromptForTests();
  });

  afterEach(() => {
    resetInstallPromptForTests();
  });

  it("stays unavailable on browsers that never fire beforeinstallprompt", async () => {
    expect(getInstallPromptSnapshot()).toEqual({ canInstall: false, isInstalled: false });
    await expect(promptInstall()).resolves.toBe("unavailable");
  });

  it("captures beforeinstallprompt, prevents default, and clears the deferred event after userChoice", async () => {
    const listener = vi.fn();
    const unsub = subscribeInstallPrompt(listener);
    const event = createBeforeInstallPromptEvent("accepted");

    window.dispatchEvent(event);

    expect(event.preventDefault).toHaveBeenCalledTimes(1);
    expect(getInstallPromptSnapshot()).toEqual({ canInstall: true, isInstalled: false });
    expect(listener).toHaveBeenCalledTimes(1);

    const outcome = await promptInstall();
    expect(outcome).toBe("accepted");
    expect(event.prompt).toHaveBeenCalledTimes(1);
    expect(getInstallPromptSnapshot().canInstall).toBe(false);

    // A deferred prompt event can only be invoked once
    await expect(promptInstall()).resolves.toBe("unavailable");
    expect(event.prompt).toHaveBeenCalledTimes(1);
    unsub();
  });

  it("returns dismissed outcome and clears deferred prompt when user declines", async () => {
    const event = createBeforeInstallPromptEvent("dismissed");
    window.dispatchEvent(event);

    expect(getInstallPromptSnapshot().canInstall).toBe(true);
    await expect(promptInstall()).resolves.toBe("dismissed");
    expect(getInstallPromptSnapshot().canInstall).toBe(false);
  });

  it("marks installed, clears deferred prompt, and unlocks ON_THE_HOME_SCREEN when appinstalled fires", () => {
    const event = createBeforeInstallPromptEvent("accepted");
    window.dispatchEvent(event);
    expect(getInstallPromptSnapshot()).toEqual({ canInstall: true, isInstalled: false });

    window.dispatchEvent(new Event("appinstalled"));

    expect(getInstallPromptSnapshot()).toEqual({ canInstall: false, isInstalled: true });
    expect(getUnlockedMap().ON_THE_HOME_SCREEN).toBeTypeOf("number");
  });

  it("reports isInstalled in standalone display mode and hides install prompt", () => {
    const origMatchMedia = window.matchMedia;
    Object.defineProperty(window, "matchMedia", {
      writable: true,
      configurable: true,
      value: vi.fn((query: string) => ({
        matches: query === "(display-mode: standalone)",
        media: query,
        onchange: null,
        addEventListener: vi.fn(),
        removeEventListener: vi.fn(),
        addListener: vi.fn(),
        removeListener: vi.fn(),
        dispatchEvent: vi.fn(),
      })),
    });

    try {
      resetInstallPromptForTests();
      const event = createBeforeInstallPromptEvent("accepted");
      window.dispatchEvent(event);
      expect(getInstallPromptSnapshot()).toEqual({ canInstall: false, isInstalled: true });
    } finally {
      Object.defineProperty(window, "matchMedia", {
        writable: true,
        configurable: true,
        value: origMatchMedia,
      });
    }
  });

  it("persists banner dismissal and guards restricted localStorage access", () => {
    expect(isInstallBannerDismissed()).toBe(false);
    dismissInstallBanner();
    expect(localStorage.getItem(INSTALL_BANNER_DISMISSED_KEY)).toBe("1");
    expect(isInstallBannerDismissed()).toBe(true);

    const getSpy = vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    const setSpy = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new Error("storage blocked");
    });
    try {
      expect(isInstallBannerDismissed()).toBe(false);
      expect(() => dismissInstallBanner()).not.toThrow();
    } finally {
      getSpy.mockRestore();
      setSpy.mockRestore();
    }
  });
});
