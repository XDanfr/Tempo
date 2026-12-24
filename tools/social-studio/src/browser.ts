import fs from "node:fs";
import type { LaunchOptions } from "playwright";

const CHROME_CANDIDATES = [
  process.env.PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH,
  process.env.CHROME_EXECUTABLE_PATH,
  "/usr/bin/google-chrome",
  "/usr/bin/google-chrome-stable",
  "/usr/bin/chromium",
  "/usr/bin/chromium-browser",
].filter((p): p is string => Boolean(p));

/**
 * Resolves a local Chromium/Chrome binary if present; otherwise returns undefined
 * so Playwright/Remotion can fall back to its managed Chromium installation.
 */
export function resolveChromiumExecutablePath(): string | undefined {
  for (const candidate of CHROME_CANDIDATES) {
    if (fs.existsSync(candidate)) {
      return candidate;
    }
  }
  return undefined;
}

export function buildPlaywrightLaunchOptions(): LaunchOptions {
  const executablePath = resolveChromiumExecutablePath();
  return {
    headless: true,
    ...(executablePath ? { executablePath } : {}),
    args: ["--no-sandbox", "--disable-setuid-sandbox", "--disable-dev-shm-usage", "--font-render-hinting=none"],
  };
}
