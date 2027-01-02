import { apiRequest, throwApiError } from "./api";

export type BadgeId =
  | "admin"
  | "og"
  | "early_supporter"
  | "plus"
  | "contributor"
  | "bug_hunter"
  | "translator"
  | "verified"
  | "beta_tester";

export interface PlusStatus {
  active: boolean;
  source: string | null;
  grantedAt: number | null;
  showBadge: boolean;
  seq: number | null;
}

export interface BanStatus {
  active: boolean;
  scope: "social" | "full";
  reason: string;
  expiresAt: number | null;
}

export interface AccountStatus {
  accountId: string;
  handle: string | null;
  isAdmin: boolean;
  plus: PlusStatus;
  badges: BadgeId[];
  ban: BanStatus | null;
}

export interface AdminStats {
  totalAccounts: number;
  totalHandles: number;
  activeSessions24h: number;
  activeSessions7d: number;
  totalShares: number;
  totalGroups: number;
  plusTotal: number;
  plusBySource: { play: number; sponsor: number; admin: number };
  activeBans: number;
  badgeCounts: Record<string, number>;
  signupsLast7d: number;
}

export interface AdminAccountRow {
  accountId: string;
  handle: string | null;
  displayName: string | null;
  createdAt: number;
  plusActive: boolean;
  plusSource: string | null;
  plusSeq: number | null;
  showPlusBadge: boolean;
  grantedBadges: BadgeId[];
  badges: BadgeId[];
  ban: BanStatus | null;
}

export interface AdminAccountsResponse {
  accounts: AdminAccountRow[];
  total: number;
  limit: number;
  offset: number;
}

export type BadgeShape = "scallop" | "clover" | "pill" | "shield" | "hex";
export type BadgeIconKey =
  | "shield"
  | "sparkle"
  | "heart"
  | "star"
  | "code"
  | "bug"
  | "globe"
  | "check"
  | "flask";

export interface BadgeMeta {
  id: BadgeId;
  label: string;
  shortLabel: string;
  description: string;
  bgDark: string;
  fgDark: string;
  bgLight: string;
  fgLight: string;
  shape: BadgeShape;
  icon: BadgeIconKey;
  grantable: boolean;
}

export const BADGE_CATALOG: Record<BadgeId, BadgeMeta> = {
  admin: {
    id: "admin",
    label: "Admin",
    shortLabel: "Admin",
    description: "Official Tempo maintainer and administrator.",
    bgDark: "#b7f397",
    fgDark: "#14270d",
    bgLight: "#2e5f1e",
    fgLight: "#f4ffed",
    shape: "shield",
    icon: "shield",
    grantable: true,
  },
  og: {
    id: "og",
    label: "OG",
    shortLabel: "OG",
    description: "Here from the very beginning of Tempo.",
    bgDark: "#ffd59b",
    fgDark: "#382400",
    bgLight: "#7c5200",
    fgLight: "#fff8ec",
    shape: "scallop",
    icon: "sparkle",
    grantable: true,
  },
  early_supporter: {
    id: "early_supporter",
    label: "Early Supporter",
    shortLabel: "Early #1–50",
    description: "One of the first 50 Tempo Plus supporters.",
    bgDark: "#ffb6c6",
    fgDark: "#43101d",
    bgLight: "#8e354d",
    fgLight: "#fff5f7",
    shape: "clover",
    icon: "heart",
    grantable: true,
  },
  plus: {
    id: "plus",
    label: "Tempo Plus",
    shortLabel: "Plus",
    description: "Supports Tempo development with Tempo Plus.",
    bgDark: "#d3bcff",
    fgDark: "#2d1a52",
    bgLight: "#5d4388",
    fgLight: "#faf6ff",
    shape: "pill",
    icon: "star",
    grantable: false,
  },
  contributor: {
    id: "contributor",
    label: "Contributor",
    shortLabel: "Contributor",
    description: "Contributed code, design, or documentation to Tempo.",
    bgDark: "#a2dfff",
    fgDark: "#042b3c",
    bgLight: "#006184",
    fgLight: "#f2fbff",
    shape: "hex",
    icon: "code",
    grantable: true,
  },
  bug_hunter: {
    id: "bug_hunter",
    label: "Bug Hunter",
    shortLabel: "Bug Hunter",
    description: "Helped track down and report an important bug.",
    bgDark: "#ffb870",
    fgDark: "#3b1f00",
    bgLight: "#8d4d00",
    fgLight: "#fff7ee",
    shape: "scallop",
    icon: "bug",
    grantable: true,
  },
  translator: {
    id: "translator",
    label: "Translator",
    shortLabel: "Translator",
    description: "Helped bring Tempo to more languages.",
    bgDark: "#ace0d3",
    fgDark: "#0d2f28",
    bgLight: "#1f6659",
    fgLight: "#f1fcf9",
    shape: "clover",
    icon: "globe",
    grantable: true,
  },
  verified: {
    id: "verified",
    label: "Verified",
    shortLabel: "Verified",
    description: "Confirmed official identity on Tempo.",
    bgDark: "#91b8f8",
    fgDark: "#0c2348",
    bgLight: "#2858a5",
    fgLight: "#f3f7ff",
    shape: "shield",
    icon: "check",
    grantable: true,
  },
  beta_tester: {
    id: "beta_tester",
    label: "Beta Tester",
    shortLabel: "Beta",
    description: "Tests early releases and shares thoughtful feedback.",
    bgDark: "#f0a5df",
    fgDark: "#3d1233",
    bgLight: "#833472",
    fgLight: "#fff4fc",
    shape: "hex",
    icon: "flask",
    grantable: true,
  },
};

export const ALL_BADGE_IDS: BadgeId[] = [
  "admin",
  "og",
  "early_supporter",
  "plus",
  "contributor",
  "bug_hunter",
  "translator",
  "verified",
  "beta_tester",
];

export const GRANTABLE_BADGE_IDS: BadgeId[] = ALL_BADGE_IDS.filter(
  (id) => BADGE_CATALOG[id].grantable,
);

export function isKnownBadgeId(value: string): value is BadgeId {
  return Object.prototype.hasOwnProperty.call(BADGE_CATALOG, value);
}

export function normalizeBadges(raw: unknown): BadgeId[] {
  if (!Array.isArray(raw)) return [];
  const seen = new Set<BadgeId>();
  for (const item of raw) {
    if (typeof item === "string" && isKnownBadgeId(item)) {
      seen.add(item);
    }
  }
  return Array.from(seen);
}

export async function fetchAccountStatus(): Promise<AccountStatus> {
  const res = await apiRequest("/me/status", { method: "GET" });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<AccountStatus>();
}

export async function claimSponsorPlus(
  githubUsername: string,
): Promise<{ ok: boolean; plus: PlusStatus; badges: BadgeId[] }> {
  const res = await apiRequest("/me/entitlement/sponsor", {
    method: "POST",
    json: { githubUsername: githubUsername.trim().replace(/^@+/, "") },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ ok: boolean; plus: PlusStatus; badges: BadgeId[] }>();
}

export async function setShowPlusBadge(
  showBadge: boolean,
): Promise<{ ok: boolean; showBadge: boolean; badges: BadgeId[] }> {
  const res = await apiRequest("/me/entitlement/badge", {
    method: "PATCH",
    json: { showBadge },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ ok: boolean; showBadge: boolean; badges: BadgeId[] }>();
}

export async function fetchAdminStats(): Promise<AdminStats> {
  const res = await apiRequest("/admin/stats", { method: "GET" });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<AdminStats>();
}

export async function fetchAdminAccounts(
  q?: string,
  limit = 50,
  offset = 0,
): Promise<AdminAccountsResponse> {
  const params = new URLSearchParams();
  if (q && q.trim()) params.set("q", q.trim());
  params.set("limit", String(limit));
  params.set("offset", String(offset));
  const res = await apiRequest(`/admin/accounts?${params.toString()}`, { method: "GET" });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<AdminAccountsResponse>();
}

export async function grantAdminBadge(accountId: string, badgeId: BadgeId): Promise<void> {
  const res = await apiRequest("/admin/badges", {
    method: "POST",
    json: { accountId, badgeId },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}

export async function revokeAdminBadge(accountId: string, badgeId: BadgeId): Promise<void> {
  const res = await apiRequest("/admin/badges", {
    method: "DELETE",
    json: { accountId, badgeId },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}

export async function setAdminPlus(accountId: string, active: boolean): Promise<void> {
  const res = await apiRequest("/admin/plus", {
    method: "POST",
    json: { accountId, active },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}

export async function banAdminAccount(
  accountId: string,
  scope: "social" | "full",
  reason: string,
  durationHours: number | null,
): Promise<void> {
  const res = await apiRequest("/admin/bans", {
    method: "POST",
    json: { accountId, scope, reason: reason.trim(), durationHours },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}

export async function unbanAdminAccount(accountId: string): Promise<void> {
  const res = await apiRequest(`/admin/bans/${encodeURIComponent(accountId)}`, {
    method: "DELETE",
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}
