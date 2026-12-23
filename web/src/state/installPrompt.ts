import { useSyncExternalStore } from "react";
import { recordAchievementEvent } from "../core/achievements";

export interface BeforeInstallPromptEvent extends Event {
  readonly platforms?: string[];
  readonly userChoice: Promise<{ outcome: "accepted" | "dismissed"; platform: string }>;
  prompt(): Promise<void>;
}

export type InstallPromptOutcome = "accepted" | "dismissed" | "unavailable";

export interface InstallPromptSnapshot {
  canInstall: boolean;
  isInstalled: boolean;
}

export const INSTALL_BANNER_DISMISSED_KEY = "tempo-install-banner-dismissed";

export function isStandaloneDisplayMode(): boolean {
  if (typeof window === "undefined") return false;
  const nav = navigator as Navigator & { standalone?: boolean };
  if (nav.standalone === true) return true;
  if (typeof window.matchMedia === "function") {
    return window.matchMedia("(display-mode: standalone)").matches;
  }
  return false;
}

export function isInstallBannerDismissed(): boolean {
  if (typeof window === "undefined") return false;
  try {
    return localStorage.getItem(INSTALL_BANNER_DISMISSED_KEY) === "1";
  } catch {
    return false;
  }
}

export function dismissInstallBanner(): void {
  if (typeof window === "undefined") return;
  try {
    localStorage.setItem(INSTALL_BANNER_DISMISSED_KEY, "1");
  } catch {
    // ignore storage restriction
  }
}

let deferredPrompt: BeforeInstallPromptEvent | null = null;
let installedOverride = false;
let initialized = false;

const listeners = new Set<() => void>();

function computeSnapshot(): InstallPromptSnapshot {
  const isInstalled = installedOverride || isStandaloneDisplayMode();
  return {
    canInstall: !isInstalled && deferredPrompt !== null,
    isInstalled,
  };
}

let cachedSnapshot: InstallPromptSnapshot = computeSnapshot();

function notify(): void {
  const next = computeSnapshot();
  if (
    next.canInstall !== cachedSnapshot.canInstall ||
    next.isInstalled !== cachedSnapshot.isInstalled
  ) {
    cachedSnapshot = next;
    for (const listener of listeners) {
      listener();
    }
  }
}

function handleBeforeInstallPrompt(event: Event): void {
  const promptEvent = event as BeforeInstallPromptEvent;
  if (typeof promptEvent.prompt !== "function") return;
  promptEvent.preventDefault();
  deferredPrompt = promptEvent;
  notify();
}

function handleAppInstalled(): void {
  deferredPrompt = null;
  installedOverride = true;
  recordAchievementEvent("ON_THE_HOME_SCREEN");
  notify();
}

export function initInstallPromptListeners(): void {
  if (initialized || typeof window === "undefined") return;
  initialized = true;
  window.addEventListener("beforeinstallprompt", handleBeforeInstallPrompt);
  window.addEventListener("appinstalled", handleAppInstalled);
  cachedSnapshot = computeSnapshot();
}

export function getInstallPromptSnapshot(): InstallPromptSnapshot {
  initInstallPromptListeners();
  const next = computeSnapshot();
  if (
    next.canInstall !== cachedSnapshot.canInstall ||
    next.isInstalled !== cachedSnapshot.isInstalled
  ) {
    cachedSnapshot = next;
  }
  return cachedSnapshot;
}

export function subscribeInstallPrompt(listener: () => void): () => void {
  initInstallPromptListeners();
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

export async function promptInstall(): Promise<InstallPromptOutcome> {
  initInstallPromptListeners();
  const ev = deferredPrompt;
  if (!ev || cachedSnapshot.isInstalled) {
    return "unavailable";
  }

  try {
    await ev.prompt();
    const choice = await ev.userChoice;
    return choice.outcome;
  } finally {
    if (deferredPrompt === ev) {
      deferredPrompt = null;
    }
    notify();
  }
}

export function useInstallPrompt(): InstallPromptSnapshot & {
  promptInstall: () => Promise<InstallPromptOutcome>;
} {
  const snapshot = useSyncExternalStore(
    subscribeInstallPrompt,
    getInstallPromptSnapshot,
    getInstallPromptSnapshot,
  );
  return {
    ...snapshot,
    promptInstall,
  };
}

export function resetInstallPromptForTests(): void {
  deferredPrompt = null;
  installedOverride = false;
  cachedSnapshot = computeSnapshot();
  for (const listener of listeners) {
    listener();
  }
}

// Attach listeners immediately in browser environments so early
// beforeinstallprompt events fired before React mounts are captured.
initInstallPromptListeners();
