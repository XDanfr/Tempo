import rawManifest from "../../../releases.json";

export type ReleasePlatform = "android" | "web" | "all";

export interface ReleaseHighlight {
  icon: string;
  title: string;
  detail: string;
  platforms: ReleasePlatform;
}

export interface ReleaseEntry {
  versionName: string;
  androidVersionCode: number;
  date: string;
  headline: string;
  compatibility: string;
  highlights: ReleaseHighlight[];
}

export interface ReleasesManifest {
  releases: ReleaseEntry[];
}

export const WHATS_NEW_STORAGE_KEY = "tempo_whats_new_seen";

function normalizePlatform(value: unknown): ReleasePlatform {
  if (value === "android" || value === "web" || value === "all") return value;
  return "all";
}

export function parseReleasesManifest(input: unknown): ReleasesManifest {
  if (!input || typeof input !== "object") return { releases: [] };
  const rawReleases = (input as { releases?: unknown }).releases;
  if (!Array.isArray(rawReleases)) return { releases: [] };

  const releases: ReleaseEntry[] = [];
  for (const item of rawReleases) {
    if (!item || typeof item !== "object") continue;
    const rec = item as Record<string, unknown>;
    if (typeof rec.versionName !== "string" || !rec.versionName.trim()) continue;
    const rawHighlights = Array.isArray(rec.highlights) ? rec.highlights : [];
    const highlights: ReleaseHighlight[] = rawHighlights
      .filter((h): h is Record<string, unknown> => Boolean(h && typeof h === "object"))
      .filter((h) => typeof h.title === "string" && typeof h.detail === "string")
      .map((h) => ({
        icon: typeof h.icon === "string" ? h.icon : "new_releases",
        title: h.title as string,
        detail: h.detail as string,
        platforms: normalizePlatform(h.platforms),
      }));

    releases.push({
      versionName: rec.versionName,
      androidVersionCode: typeof rec.androidVersionCode === "number" ? rec.androidVersionCode : 0,
      date: typeof rec.date === "string" ? rec.date : "",
      headline: typeof rec.headline === "string" ? rec.headline : "",
      compatibility: typeof rec.compatibility === "string" ? rec.compatibility : "",
      highlights,
    });
  }
  return { releases };
}

export const RELEASES: ReleaseEntry[] = parseReleasesManifest(rawManifest).releases;
export const LATEST_RELEASE: ReleaseEntry | null = RELEASES[0] ?? null;
export const LATEST_VERSION: string = LATEST_RELEASE?.versionName ?? "0.8.2";

export function getHighlightsForPlatform(
  release: ReleaseEntry,
  platform: "android" | "web",
): ReleaseHighlight[] {
  return release.highlights.filter((h) => h.platforms === "all" || h.platforms === platform);
}

const MONTH_NAMES = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

export function formatReleaseMonthYear(isoDate: string): string {
  const match = /^(\d{4})-(\d{2})(?:-\d{2})?$/.exec(isoDate.trim());
  if (!match) return isoDate;
  const year = match[1];
  const monthIndex = Number(match[2]) - 1;
  if (monthIndex < 0 || monthIndex >= MONTH_NAMES.length) return isoDate;
  return `${MONTH_NAMES[monthIndex]} ${year}`;
}

function getSafeStorage(storage?: Pick<Storage, "getItem" | "setItem">): Pick<Storage, "getItem" | "setItem"> | null {
  if (storage) return storage;
  try {
    return typeof window !== "undefined" ? window.localStorage : null;
  } catch {
    return null;
  }
}

export function getSeenWhatsNewVersion(storage?: Pick<Storage, "getItem" | "setItem">): string | null {
  const store = getSafeStorage(storage);
  if (!store) return null;
  try {
    return store.getItem(WHATS_NEW_STORAGE_KEY);
  } catch {
    return null;
  }
}

export function markWhatsNewSeen(
  version: string = LATEST_VERSION,
  storage?: Pick<Storage, "getItem" | "setItem">,
): void {
  if (!version) return;
  const store = getSafeStorage(storage);
  if (!store) return;
  try {
    store.setItem(WHATS_NEW_STORAGE_KEY, version);
  } catch {
    // Ignore storage quota or private-mode errors
  }
}

/**
 * Determines whether the "What's new" modal should auto-open on launch.
 * New installs (not yet onboarded) never see the automatic popup and have the
 * current version recorded as seen so finishing onboarding stays uncluttered.
 */
export function shouldAutoShowWhatsNew(
  onboarded: boolean,
  latestVersion: string = LATEST_VERSION,
  storage?: Pick<Storage, "getItem" | "setItem">,
): boolean {
  if (!latestVersion) return false;
  const seen = getSeenWhatsNewVersion(storage);
  if (seen === latestVersion) return false;
  if (!onboarded) {
    markWhatsNewSeen(latestVersion, storage);
    return false;
  }
  return true;
}
