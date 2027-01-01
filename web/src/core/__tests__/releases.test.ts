import { afterEach, describe, expect, it } from "vitest";
import {
  formatReleaseMonthYear,
  getHighlightsForPlatform,
  getSeenWhatsNewVersion,
  LATEST_RELEASE,
  LATEST_VERSION,
  markWhatsNewSeen,
  parseReleasesManifest,
  RELEASES,
  ReleaseEntry,
  shouldAutoShowWhatsNew,
  WHATS_NEW_STORAGE_KEY,
} from "../releases";

describe("core/releases", () => {
  afterEach(() => {
    window.localStorage.clear();
  });

  it("loads verified releases from the shared releases.json manifest", () => {
    expect(RELEASES.map((r) => r.versionName)).toEqual(["0.9.3", "0.9.2", "0.9.1", "0.9.0", "0.8.2", "0.8.1", "0.8.0"]);
    expect(LATEST_VERSION).toBe("0.9.3");
    expect(LATEST_RELEASE?.androidVersionCode).toBe(20);
    expect(LATEST_RELEASE?.highlights.length).toBeGreaterThanOrEqual(1);
  });

  it("filters highlights accurately for web, android, and all platforms", () => {
    const sample: ReleaseEntry = {
      versionName: "0.9.0",
      androidVersionCode: 16,
      date: "2027-01-10",
      headline: "Sample",
      compatibility: "Android 8+",
      highlights: [
        { icon: "key", title: "Shared", detail: "Both", platforms: "all" },
        { icon: "devices", title: "Web only", detail: "PWA", platforms: "web" },
        { icon: "home", title: "Android only", detail: "Widget", platforms: "android" },
      ],
    };

    expect(getHighlightsForPlatform(sample, "web").map((h) => h.title)).toEqual([
      "Shared",
      "Web only",
    ]);
    expect(getHighlightsForPlatform(sample, "android").map((h) => h.title)).toEqual([
      "Shared",
      "Android only",
    ]);
  });

  it("parses malformed or unknown platform fields safely", () => {
    const parsed = parseReleasesManifest({
      releases: [
        {
          versionName: "0.9.9",
          highlights: [
            { title: "Fallback", detail: "Works", platforms: "unknown" },
            { invalid: true },
          ],
        },
        { missingVersion: true },
      ],
    });
    expect(parsed.releases).toHaveLength(1);
    expect(parsed.releases[0].highlights).toEqual([
      { icon: "new_releases", title: "Fallback", detail: "Works", platforms: "all" },
    ]);
    expect(parseReleasesManifest(null)).toEqual({ releases: [] });
  });

  it("formats ISO release dates into readable Month Year labels", () => {
    expect(formatReleaseMonthYear("2026-12-18")).toBe("December 2026");
    expect(formatReleaseMonthYear("2026-01-05")).toBe("January 2026");
    expect(formatReleaseMonthYear("custom")).toBe("custom");
  });

  it("suppresses automatic popup on new installs and persists seen version", () => {
    expect(getSeenWhatsNewVersion()).toBeNull();
    expect(shouldAutoShowWhatsNew(false, "0.9.3")).toBe(false);
    expect(window.localStorage.getItem(WHATS_NEW_STORAGE_KEY)).toBe("0.9.3");
    // Once onboarded on the same version, it stays quiet
    expect(shouldAutoShowWhatsNew(true, "0.9.3")).toBe(false);
  });

  it("shows automatically once for returning onboarded users on an upgraded release", () => {
    window.localStorage.setItem(WHATS_NEW_STORAGE_KEY, "0.9.1");
    expect(shouldAutoShowWhatsNew(true, "0.9.3")).toBe(true);

    markWhatsNewSeen("0.9.3");
    expect(getSeenWhatsNewVersion()).toBe("0.9.3");
    expect(shouldAutoShowWhatsNew(true, "0.9.3")).toBe(false);
  });
});
