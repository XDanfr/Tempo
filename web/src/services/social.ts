import {
  decryptShare,
  fromBase64Url,
  identitySeed,
  isSealedWire,
  isValidKeyB64,
  newKey,
  open,
  openSealed,
  profileKey,
  seal,
  sealTo,
  SHARE_HOST,
  ShareLink,
  toBase64Url,
} from "../core/crypto";
import {
  addTimetableToCollection,
  removeTimetableFromCollection,
  updateTimetableInCollection,
} from "../core/model";
import { getMeta, getTempoDb, setMeta, updateCollectionAtomic } from "../storage/db";
import { openEncryptedProfile, TempoProfile } from "./accounts";
import { ApiError, apiRequest, throwApiError } from "./api";
import { recordRawDelete, recordRawDeletes, recordRawWrite } from "./rawStoreMeta";
import { fetchShareCiphertext, ShareStore } from "./shareSync";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface FriendPerson {
  accountId: string;
  profile: TempoProfile | null;
  handle: string | null;
  displayName: string | null;
  /** Published X25519 identity public key; null on old clients/servers. */
  identityPub: string | null;
  badges?: string[];
}

export interface FriendRequestItem {
  id: string;
  accountId: string;
  profileKey: string | null;
  profile: TempoProfile | null;
  handle: string | null;
  displayName: string | null;
  identityPub: string | null;
  badges?: string[];
}

export interface FriendsSnapshot {
  friends: FriendPerson[];
  incoming: FriendRequestItem[];
  outgoing: string[];
}

export interface HandleProfile {
  accountId: string;
  handle: string;
  displayName: string;
  isFriend: boolean;
  isSelf: boolean;
  outgoingRequest: boolean;
  identityPub: string | null;
  badges?: string[];
}

export interface GroupEntry {
  name: string;
  link: ShareLink | null;
}

export interface GroupMember {
  accountId: string;
  entry: GroupEntry | null;
  identityPub: string | null;
  handle: string | null;
  displayName: string | null;
}

/** Member label fallback: entry name -> displayName -> @handle -> "Member".
 *  A baked-in entry name of literally "Member" (empty profile name at join)
 *  counts as missing when a better label exists. */
export function memberDisplayName(member: GroupMember): string {
  const entryName = member.entry?.name?.trim();
  if (entryName && entryName !== "Member") return entryName;
  if (member.displayName?.trim()) return member.displayName.trim();
  if (member.handle?.trim()) return `@${member.handle.trim()}`;
  return entryName || "Member";
}

export interface GroupSnapshot {
  id: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  rev: number;
  inviteToken?: string | null;
  members: GroupMember[];
}

export const FriendStore = {
  async keys(): Promise<Record<string, string>> {
    const db = await getTempoDb();
    const out: Record<string, string> = {};
    for (const k of await db.getAllKeys("friends")) {
      if (typeof k === "string" && k.startsWith("key:")) {
        const v = await db.get("friends", k);
        if (typeof v === "string") out[k.slice(4)] = v;
      }
    }
    return out;
  },

  async saveKey(accountId: string, key: string): Promise<void> {
    const db = await getTempoDb();
    const k = `key:${accountId}`;
    await db.put("friends", key, k);
    await recordRawWrite("friends", k);
  },

  async timetableFor(accountId: string): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("friends", `tt:${accountId}`);
    return typeof v === "string" ? v : null;
  },

  async setTimetableFor(accountId: string, timetableId: string): Promise<void> {
    const db = await getTempoDb();
    const k = `tt:${accountId}`;
    await db.put("friends", timetableId, k);
    await recordRawWrite("friends", k);
  },

  async forget(accountId: string): Promise<void> {
    const db = await getTempoDb();
    const keyKey = `key:${accountId}`;
    const ttKey = `tt:${accountId}`;
    await db.delete("friends", keyKey);
    await db.delete("friends", ttKey);
    await recordRawDeletes("friends", [keyKey, ttKey]);
  },

  async sharedTimetable(): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("friends", "mine");
    return typeof v === "string" ? v : null;
  },

  async setSharedTimetable(timetableId: string | null): Promise<void> {
    const db = await getTempoDb();
    if (timetableId) {
      await db.put("friends", timetableId, "mine");
      await recordRawWrite("friends", "mine");
    } else {
      await db.delete("friends", "mine");
      await recordRawDelete("friends", "mine");
    }
  },
};

export const GroupStore = {
  async keys(): Promise<Record<string, string>> {
    const db = await getTempoDb();
    const out: Record<string, string> = {};
    for (const k of await db.getAllKeys("groups")) {
      if (typeof k === "string" && k.startsWith("key:")) {
        const v = await db.get("groups", k);
        if (typeof v === "string") out[k.slice(4)] = v;
      }
    }
    return out;
  },

  async keyFor(groupId: string): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("groups", `key:${groupId}`);
    return typeof v === "string" ? v : null;
  },

  async saveKey(groupId: string, key: string): Promise<void> {
    const db = await getTempoDb();
    const k = `key:${groupId}`;
    await db.put("groups", key, k);
    await recordRawWrite("groups", k);
  },

  async nameFor(groupId: string): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("groups", `name:${groupId}`);
    return typeof v === "string" ? v : null;
  },

  async saveName(groupId: string, name: string): Promise<void> {
    const db = await getTempoDb();
    const k = `name:${groupId}`;
    await db.put("groups", name, k);
    await recordRawWrite("groups", k);
  },

  async forget(groupId: string): Promise<void> {
    const db = await getTempoDb();
    const deletedKeys = [`key:${groupId}`, `name:${groupId}`];
    await db.delete("groups", `key:${groupId}`);
    await db.delete("groups", `name:${groupId}`);
    for (const k of await db.getAllKeys("groups")) {
      if (typeof k === "string" && k.startsWith(`tt:${groupId}:`)) {
        await db.delete("groups", k);
        deletedKeys.push(k);
      }
    }
    await recordRawDeletes("groups", deletedKeys);
  },
};

export function normalizeHandle(raw: string): string {
  return raw.trim().replace(/^@+/, "").toLowerCase();
}

export async function getMyHandle(): Promise<{ handle: string | null; displayName: string | null }> {
  const res = await apiRequest("/handles/me");
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ handle: string | null; displayName: string | null }>();
}

export async function setMyHandle(handle: string, displayName: string): Promise<{ handle: string; displayName: string }> {
  const clean = normalizeHandle(handle);
  const res = await apiRequest("/handles/me", {
    method: "PUT",
    json: {
      handle: clean,
      displayName: displayName.trim().slice(0, 40) || "Tempo user",
    },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  return res.json<{ handle: string; displayName: string }>();
}

export async function lookupHandle(handle: string): Promise<HandleProfile | null> {
  const clean = normalizeHandle(handle);
  if (!clean) return null;
  const res = await apiRequest(`/handles/${encodeURIComponent(clean)}`);
  if (res.status === 404) return null;
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const body = res.json<HandleProfile>();
  // Absent on an old server: identity exchange simply unavailable.
  return { ...body, identityPub: body.identityPub ?? null };
}

export async function createFriendInvite(vaultKey: string): Promise<string> {
  const key = await profileKey(vaultKey);
  const res = await apiRequest("/friends/invite", { method: "POST", json: {} });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const { inviteId } = res.json<{ inviteId: string }>();
  return `https://${SHARE_HOST}/f/${inviteId}#k=${key}`;
}

export async function sendFriendRequestByInvite(
  inviteId: string,
  theirKey: string,
  vaultKey: string,
): Promise<string> {
  const mine = await profileKey(vaultKey);
  const payload = toBase64Url(await seal(utf8Encoder.encode(mine), theirKey));
  const res = await apiRequest("/friends/request", {
    method: "POST",
    json: { inviteId, payload },
  });
  if (res.status !== 200 && res.status !== 201) throwApiError(res.status, res.bytes);
  const accountId = res.json<{ accountId: string }>().accountId;
  // Save the inviter's profile key from the link fragment (mirrors Android):
  // without this the inviter can DM after accepting but the web requester
  // never can. Callers trigger a vault sync so it reaches other devices.
  if (isValidKeyB64(theirKey)) {
    const existing = await FriendStore.keys();
    if (!existing[accountId]) await FriendStore.saveKey(accountId, theirKey);
  }
  return accountId;
}

export async function sendFriendRequestByHandle(
  handle: string,
  accountId?: string | null,
  vaultKey?: string | null,
): Promise<string> {
  const clean = normalizeHandle(handle);
  // Seal my profile key to the recipient's identity key when they have
  // published one. No identity key (old client/server) -> send with no
  // payload exactly as before; the reconciler heals it after they update.
  let payload: string | undefined;
  if (accountId && vaultKey) {
    try {
      const recipient = await lookupHandle(clean);
      if (recipient?.identityPub && isValidKeyB64(recipient.identityPub)) {
        payload = await sealTo(
          recipient.identityPub,
          { v: 1, kind: "profile-key", key: await profileKey(vaultKey) },
          {
            kind: "profile-key",
            fromAccountId: accountId,
            toAccountId: recipient.accountId,
            contextId: "",
          },
        );
      }
    } catch {
      // Lookup/seal failure must not block the request itself.
      payload = undefined;
    }
  }
  const res = await apiRequest("/friends/request", {
    method: "POST",
    json: payload ? { handle: clean, payload } : { handle: clean },
  });
  if (res.status !== 200 && res.status !== 201) throwApiError(res.status, res.bytes);
  return res.json<{ accountId: string }>().accountId;
}

export async function fetchFriends(
  vaultKey: string | null,
  accountId?: string | null,
): Promise<FriendsSnapshot> {
  const keys = await FriendStore.keys();
  const mine = vaultKey ? await profileKey(vaultKey) : null;
  const seed = vaultKey ? await identitySeed(vaultKey) : null;
  const res = await apiRequest("/friends");
  if (res.status !== 200) throwApiError(res.status, res.bytes);

  const raw = res.json<{
    friends: Array<{ accountId: string; profile: string | null; handle: string | null; displayName: string | null; identityPub?: string | null; badges?: string[] }>;
    incoming: Array<{ id: string; accountId: string; payload: string; profile: string | null; handle: string | null; displayName: string | null; identityPub?: string | null; badges?: string[] }>;
    outgoing: Array<{ id: string; accountId: string }>;
  }>();

  const friends: FriendPerson[] = await Promise.all(
    (raw.friends ?? []).map(async (f) => {
      const prof =
        (await openEncryptedProfile(f.profile, keys[f.accountId] ?? null)) ??
        (f.displayName ? { name: f.displayName, level: 1, achievements: 0 } : null);
      return {
        accountId: f.accountId,
        profile: prof,
        handle: f.handle ?? null,
        displayName: f.displayName ?? null,
        identityPub: f.identityPub ?? null,
        ...(Array.isArray(f.badges) ? { badges: f.badges } : {}),
      };
    }),
  );

  const incoming: FriendRequestItem[] = await Promise.all(
    (raw.incoming ?? []).map(async (r) => {
      let theirKey: string | null = null;
      if (r.payload && isSealedWire(r.payload)) {
        // Handle request: profile key sealed to my identity key. A failed
        // open is not fatal — after accept, both reconcilers deposit
        // profile-key wraps in both directions (payload is a fast path).
        if (seed && accountId) {
          try {
            const payload = await openSealed(seed, r.payload, {
              kind: "profile-key",
              fromAccountId: r.accountId,
              toAccountId: accountId,
              contextId: "",
            });
            theirKey = payload.key;
          } catch {
            theirKey = null;
          }
        }
      } else if (mine && r.payload) {
        // Legacy invite request: profile key sealed under my profile key.
        try {
          const decoded = utf8Decoder.decode(await open(fromBase64Url(r.payload), mine));
          theirKey = isValidKeyB64(decoded) ? decoded : null;
        } catch {
          theirKey = null;
        }
      }
      const prof =
        (await openEncryptedProfile(r.profile, theirKey)) ??
        (r.displayName ? { name: r.displayName, level: 1, achievements: 0 } : null);
      return {
        id: r.id,
        accountId: r.accountId,
        profileKey: theirKey,
        profile: prof,
        handle: r.handle ?? null,
        displayName: r.displayName ?? null,
        identityPub: r.identityPub ?? null,
        ...(Array.isArray(r.badges) ? { badges: r.badges } : {}),
      };
    }),
  );

  return {
    friends,
    incoming,
    outgoing: (raw.outgoing ?? []).map((o) => o.accountId),
  };
}

export async function acceptFriendRequest(
  req: FriendRequestItem,
  accountId?: string | null,
  vaultKey?: string | null,
): Promise<void> {
  const res = await apiRequest(`/friends/accept/${encodeURIComponent(req.id)}`, {
    method: "POST",
    json: {},
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  if (req.profileKey && isValidKeyB64(req.profileKey)) {
    // Fill gaps only: never overwrite an existing key with a different one.
    const existing = await FriendStore.keys();
    if (!existing[req.accountId]) {
      await FriendStore.saveKey(req.accountId, req.profileKey);
    }
  }
  // Deposit my profile key sealed to the requester's identity key so they
  // can DM/profile-decrypt without waiting for the next reconciler run.
  // Best-effort: if this fails (or the request payload never decrypted),
  // both sides' reconcilers still deposit wraps in both directions.
  if (accountId && vaultKey && req.identityPub) {
    try {
      const { depositProfileKeyWrap } = await import("./keyExchange");
      // Force past the sent-marker: after an unfriend/re-add the requester
      // no longer holds our key, but a marker from the previous friendship
      // would otherwise suppress this deposit for 30 days.
      await depositProfileKeyWrap(accountId, vaultKey, req.accountId, req.identityPub, undefined, {
        force: true,
      });
    } catch {
      // reconciler retries
    }
  }
}

export async function removeFriend(accountId: string, selfAccountId?: string | null): Promise<void> {
  const res = await apiRequest(`/friends/remove/${encodeURIComponent(accountId)}`, {
    method: "POST",
    json: {},
  });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
  await FriendStore.forget(accountId);
  // Clear key-exchange markers/pin for this peer so re-adding them later
  // re-deposits keys instead of being suppressed by the 30-day marker.
  if (selfAccountId) {
    try {
      const { clearKeyExchangeStateForPeer } = await import("./keyExchange");
      await clearKeyExchangeStateForPeer(selfAccountId, accountId);
    } catch {
      // reconciler marker pruning is the backstop
    }
  }
}

// ---- Groups ----

function encodeGroupEntry(entry: GroupEntry): Uint8Array {
  const obj: Record<string, unknown> = { name: entry.name.slice(0, 40) };
  if (entry.link) obj.link = { id: entry.link.id, key: entry.link.key };
  return utf8Encoder.encode(JSON.stringify(obj));
}

function decodeGroupEntry(bytes: Uint8Array): GroupEntry {
  const j = JSON.parse(utf8Decoder.decode(bytes)) as {
    name?: string;
    link?: { id: string; key: string };
  };
  return {
    name: j.name ?? "",
    link: j.link ? { id: j.link.id, key: j.link.key } : null,
  };
}

export function groupInviteLink(groupId: string, groupKey: string, inviteToken?: string | null): string {
  const params = new URLSearchParams({ k: groupKey });
  if (inviteToken) params.set("t", inviteToken);
  return `https://${SHARE_HOST}/g/${groupId}#${params.toString()}`;
}

export async function fetchGroups(): Promise<GroupSnapshot[]> {
  const keys = await GroupStore.keys();
  const res = await apiRequest("/groups");
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  const raw = res.json<{
    groups: Array<{
      id: string;
      ownerId: string;
      isOwner: boolean;
      rev: number;
      inviteToken?: string | null;
      nameBlob: string;
      members: Array<{ accountId: string; entryBlob: string; identityPub?: string | null; handle?: string | null; displayName?: string | null }>;
    }>;
  }>();

  return Promise.all(
    (raw.groups ?? []).map(async (g) => {
      const key = keys[g.id] ?? null;
      let decryptedName: string | null = null;
      if (key && g.nameBlob) {
        try {
          decryptedName = utf8Decoder.decode(await open(fromBase64Url(g.nameBlob), key)).trim() || null;
        } catch {
          decryptedName = null;
        }
      }
      let name: string;
      if (decryptedName) {
        name = decryptedName;
        await GroupStore.saveName(g.id, name);
      } else {
        name = (await GroupStore.nameFor(g.id)) ?? "Group";
      }
      const members: GroupMember[] = await Promise.all(
        (g.members ?? []).map(async (m) => {
          let entry: GroupEntry | null = null;
          if (key && m.entryBlob) {
            try {
              entry = decodeGroupEntry(await open(fromBase64Url(m.entryBlob), key));
            } catch {
              entry = null;
            }
          }
          return {
            accountId: m.accountId,
            entry,
            identityPub: m.identityPub ?? null,
            handle: m.handle ?? null,
            displayName: m.displayName ?? null,
          };
        }),
      );
      return {
        id: g.id,
        name,
        ownerId: g.ownerId,
        isOwner: g.isOwner,
        rev: g.rev,
        inviteToken: g.inviteToken ?? null,
        members,
      };
    }),
  );
}

export async function createGroup(
  name: string,
  entry: GroupEntry,
): Promise<{ id: string; key: string; inviteToken?: string | null; inviteUrl: string }> {
  const groupKey = newKey();
  const cleanName = name.trim().slice(0, 40) || "Group";
  const nameBlob = toBase64Url(await seal(utf8Encoder.encode(cleanName), groupKey));
  const entryBlob = toBase64Url(await seal(encodeGroupEntry(entry), groupKey));
  const res = await apiRequest("/groups", {
    method: "POST",
    json: { nameBlob, entryBlob },
  });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const { id, inviteToken } = res.json<{ id: string; inviteToken?: string | null }>();
  await GroupStore.saveKey(id, groupKey);
  await GroupStore.saveName(id, cleanName);
  return {
    id,
    key: groupKey,
    inviteToken: inviteToken ?? null,
    inviteUrl: groupInviteLink(id, groupKey, inviteToken),
  };
}

export async function joinGroup(
  groupId: string,
  groupKey: string,
  entry: GroupEntry,
  inviteToken?: string | null,
): Promise<void> {
  const entryBlob = toBase64Url(await seal(encodeGroupEntry(entry), groupKey));
  const payload = inviteToken ? { entryBlob, inviteToken } : { entryBlob };
  const res = await apiRequest(`/groups/${encodeURIComponent(groupId)}/join`, {
    method: "POST",
    json: payload,
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  await GroupStore.saveKey(groupId, groupKey);
}

export async function updateGroupEntry(groupId: string, groupKey: string, entry: GroupEntry): Promise<void> {
  const entryBlob = toBase64Url(await seal(encodeGroupEntry(entry), groupKey));
  const res = await apiRequest(`/groups/${encodeURIComponent(groupId)}/entry`, {
    method: "PUT",
    json: { entryBlob },
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
}

/**
 * Refresh my own encrypted entry in each group when my name or shared link
 * has changed since create/join (entry names were previously baked in
 * forever, including the placeholder "Member"). Only groups whose key I
 * hold can be updated. `desiredLink === undefined` preserves the existing
 * entry link; pass null to clear it. Best-effort per group; mutates the
 * passed snapshots' own entries so callers render fresh values.
 */
export async function refreshOwnGroupEntries(
  groups: GroupSnapshot[],
  accountId: string,
  desiredName: string | null | undefined,
  desiredLink?: ShareLink | null,
): Promise<void> {
  const name = desiredName?.trim();
  if (!name || name === "Member") return;
  const keys = await GroupStore.keys();
  for (const group of groups) {
    const groupKey = keys[group.id];
    const own = group.members.find((m) => m.accountId === accountId);
    if (!groupKey || !own) continue;
    const link = desiredLink === undefined ? (own.entry?.link ?? null) : desiredLink;
    const linkChanged =
      (own.entry?.link?.id ?? null) !== (link?.id ?? null) ||
      (own.entry?.link?.key ?? null) !== (link?.key ?? null);
    if (own.entry && own.entry.name === name && !linkChanged) continue;
    try {
      await updateGroupEntry(group.id, groupKey, { name, link });
      own.entry = { name, link };
    } catch {
      // Entry refresh is cosmetic; retry on next load.
    }
  }
}

export async function leaveGroup(groupId: string): Promise<void> {
  const res = await apiRequest(`/groups/${encodeURIComponent(groupId)}/leave`, {
    method: "POST",
    json: {},
  });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
  await GroupStore.forget(groupId);
}

export async function removeGroupMember(groupId: string, memberId: string): Promise<void> {
  const res = await apiRequest(
    `/groups/${encodeURIComponent(groupId)}/members/${encodeURIComponent(memberId)}`,
    { method: "DELETE" },
  );
  if (res.status !== 204) throwApiError(res.status, res.bytes);
}

export async function deleteGroup(groupId: string): Promise<void> {
  const res = await apiRequest(`/groups/${encodeURIComponent(groupId)}`, { method: "DELETE" });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
  await GroupStore.forget(groupId);
}

// ---- Sync Friend & Group Timetables Locally ----

export interface SocialShareFailure {
  personName: string;
  shareId: string;
  message: string;
}

export interface SyncSocialTimetablesResult {
  failures: SocialShareFailure[];
}

export async function syncFriendAndGroupTimetables(
  friends: FriendPerson[],
  groups: GroupSnapshot[],
  myAccountId: string,
): Promise<SyncSocialTimetablesResult> {
  const db = await getTempoDb();
  const activeFriendIds = new Set(friends.map((f) => f.accountId));
  const activeGroupMemberKeys = new Set(
    groups.flatMap((g) =>
      g.members
        .filter((m) => m.accountId !== myAccountId)
        .map((m) => `tt:${g.id}:${m.accountId}`),
    ),
  );
  const failures: SocialShareFailure[] = [];

  const followLink = async (
    storageStore: "friends" | "groups",
    prefKey: string,
    personName: string,
    link: ShareLink,
  ) => {
    const existingTtId = await db.get(storageStore, prefKey);
    const currentFollowed = await ShareStore.followed();
    if (typeof existingTtId === "string" && currentFollowed[existingTtId]?.link.id === link.id) return;

    const alreadyFollowed = Object.entries(currentFollowed).find(([, f]) => f.link.id === link.id)?.[0];
    if (alreadyFollowed) {
      await db.put(storageStore, alreadyFollowed, prefKey);
      await recordRawWrite(storageStore, prefKey);
      return;
    }

    try {
      const ciphertext = await fetchShareCiphertext(link.id);
      const shared = await decryptShare(ciphertext, link.key);
      const name = personName.trim() || shared.sharer.trim() || "Friend";
      const targetId = typeof existingTtId === "string" ? existingTtId : crypto.randomUUID();
      await updateCollectionAtomic((c) => {
        const copy = {
          ...shared.timetable,
          onboarded: true,
          onboardingStep: 3,
          person: name,
          name: `${name} · ${shared.timetable.name}`,
        };
        return c.timetables.some((t) => t.id === targetId)
          ? updateTimetableInCollection(c, targetId, () => copy)
          : { ...addTimetableToCollection(c, targetId, copy), activeId: c.activeId };
      });
      await ShareStore.follow(targetId, link, 0);
      await db.put(storageStore, targetId, prefKey);
      await recordRawWrite(storageStore, prefKey);
    } catch (e) {
      if (e instanceof ApiError && e.gone) {
        return;
      }
      failures.push({
        personName: personName.trim() || "Friend",
        shareId: link.id,
        message: e instanceof Error ? e.message : "Could not load shared timetable.",
      });
    }
  };

  for (const friend of friends) {
    if (!friend.profile?.link) continue;
    const label = friend.profile.name || friend.displayName || "Friend";
    await followLink("friends", `tt:${friend.accountId}`, label, friend.profile.link);
  }

  for (const group of groups) {
    for (const member of group.members) {
      if (member.accountId === myAccountId || !member.entry?.link) continue;
      const label = memberDisplayName(member);
      await followLink("groups", `tt:${group.id}:${member.accountId}`, label, member.entry.link);
    }
  }

  // Clean up timetables for unfriended people and left/deleted groups (or
  // removed members), only removing/unfollowing a local timetable when no
  // active friend or remaining group still references it.
  const referencedTtIds = new Set<string>();
  const candidateRemoveTtIds = new Set<string>();

  for (const k of await db.getAllKeys("friends")) {
    if (typeof k !== "string" || !k.startsWith("tt:")) continue;
    const accId = k.slice(3);
    const ttId = await db.get("friends", k);
    if (activeFriendIds.has(accId)) {
      if (typeof ttId === "string") referencedTtIds.add(ttId);
    } else {
      if (typeof ttId === "string") candidateRemoveTtIds.add(ttId);
      await db.delete("friends", k);
      await recordRawDelete("friends", k);
    }
  }

  for (const k of await db.getAllKeys("groups")) {
    if (typeof k !== "string" || !k.startsWith("tt:")) continue;
    const ttId = await db.get("groups", k);
    if (activeGroupMemberKeys.has(k)) {
      if (typeof ttId === "string") referencedTtIds.add(ttId);
    } else {
      if (typeof ttId === "string") candidateRemoveTtIds.add(ttId);
      await db.delete("groups", k);
      await recordRawDelete("groups", k);
    }
  }

  for (const ttId of candidateRemoveTtIds) {
    if (referencedTtIds.has(ttId)) continue;
    await updateCollectionAtomic((c) =>
      c.timetables.length > 1 && c.timetables.some((t) => t.id === ttId)
        ? removeTimetableFromCollection(c, ttId)
        : c,
    );
    await ShareStore.unfollow(ttId);
  }

  return { failures };
}

// ---- Local Block / Mute Safety Store ----

const SAFETY_META_KEY = "social-safety-v1";

export interface SafetyLists {
  blocked: string[];
  muted: string[];
}

let safetyFallback: SafetyLists = { blocked: [], muted: [] };

export const BlockedStore = {
  async list(): Promise<SafetyLists> {
    try {
      const stored = await getMeta<SafetyLists>(SAFETY_META_KEY);
      if (stored && Array.isArray(stored.blocked) && Array.isArray(stored.muted)) {
        safetyFallback = { blocked: [...stored.blocked], muted: [...stored.muted] };
        return safetyFallback;
      }
    } catch {
      // fall through to memory fallback
    }
    return { blocked: [...safetyFallback.blocked], muted: [...safetyFallback.muted] };
  },

  async save(next: SafetyLists): Promise<SafetyLists> {
    safetyFallback = {
      blocked: Array.from(new Set(next.blocked)),
      muted: Array.from(new Set(next.muted)),
    };
    try {
      await setMeta(SAFETY_META_KEY, safetyFallback);
    } catch {
      // keep memory fallback in demo / restricted storage
    }
    return safetyFallback;
  },

  async block(accountId: string): Promise<SafetyLists> {
    const cur = await BlockedStore.list();
    return BlockedStore.save({
      blocked: [...cur.blocked, accountId],
      muted: cur.muted.filter((id) => id !== accountId),
    });
  },

  async unblock(accountId: string): Promise<SafetyLists> {
    const cur = await BlockedStore.list();
    return BlockedStore.save({
      blocked: cur.blocked.filter((id) => id !== accountId),
      muted: cur.muted,
    });
  },

  async toggleMute(accountId: string): Promise<SafetyLists> {
    const cur = await BlockedStore.list();
    const isMuted = cur.muted.includes(accountId);
    return BlockedStore.save({
      blocked: cur.blocked,
      muted: isMuted ? cur.muted.filter((id) => id !== accountId) : [...cur.muted, accountId],
    });
  },
};
