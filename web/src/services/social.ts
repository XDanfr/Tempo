import {
  decryptShare,
  fromBase64Url,
  newKey,
  open,
  profileKey,
  seal,
  SHARE_HOST,
  ShareLink,
  toBase64Url,
} from "../core/crypto";
import {
  addTimetableToCollection,
  removeTimetableFromCollection,
  updateTimetableInCollection,
} from "../core/model";
import { getTempoDb, updateCollectionAtomic } from "../storage/db";
import { openEncryptedProfile, TempoProfile } from "./accounts";
import { apiRequest, throwApiError } from "./api";
import { fetchShareCiphertext, ShareStore } from "./shareSync";

const utf8Encoder = new TextEncoder();
const utf8Decoder = new TextDecoder("utf-8", { fatal: true });

export interface FriendPerson {
  accountId: string;
  profile: TempoProfile | null;
  handle: string | null;
  displayName: string | null;
}

export interface FriendRequestItem {
  id: string;
  accountId: string;
  profileKey: string | null;
  profile: TempoProfile | null;
  handle: string | null;
  displayName: string | null;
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
}

export interface GroupEntry {
  name: string;
  link: ShareLink | null;
}

export interface GroupMember {
  accountId: string;
  entry: GroupEntry | null;
}

export interface GroupSnapshot {
  id: string;
  name: string;
  ownerId: string;
  isOwner: boolean;
  rev: number;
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
    await db.put("friends", key, `key:${accountId}`);
  },

  async timetableFor(accountId: string): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("friends", `tt:${accountId}`);
    return typeof v === "string" ? v : null;
  },

  async setTimetableFor(accountId: string, timetableId: string): Promise<void> {
    const db = await getTempoDb();
    await db.put("friends", timetableId, `tt:${accountId}`);
  },

  async forget(accountId: string): Promise<void> {
    const db = await getTempoDb();
    await db.delete("friends", `key:${accountId}`);
    await db.delete("friends", `tt:${accountId}`);
  },

  async sharedTimetable(): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("friends", "mine");
    return typeof v === "string" ? v : null;
  },

  async setSharedTimetable(timetableId: string | null): Promise<void> {
    const db = await getTempoDb();
    if (timetableId) await db.put("friends", timetableId, "mine");
    else await db.delete("friends", "mine");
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
    await db.put("groups", key, `key:${groupId}`);
  },

  async nameFor(groupId: string): Promise<string | null> {
    const db = await getTempoDb();
    const v = await db.get("groups", `name:${groupId}`);
    return typeof v === "string" ? v : null;
  },

  async saveName(groupId: string, name: string): Promise<void> {
    const db = await getTempoDb();
    await db.put("groups", name, `name:${groupId}`);
  },

  async forget(groupId: string): Promise<void> {
    const db = await getTempoDb();
    await db.delete("groups", `key:${groupId}`);
    await db.delete("groups", `name:${groupId}`);
    for (const k of await db.getAllKeys("groups")) {
      if (typeof k === "string" && k.startsWith(`tt:${groupId}:`)) {
        await db.delete("groups", k);
      }
    }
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
  return res.json<HandleProfile>();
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
  return res.json<{ accountId: string }>().accountId;
}

export async function sendFriendRequestByHandle(handle: string): Promise<string> {
  const res = await apiRequest("/friends/request", {
    method: "POST",
    json: { handle: normalizeHandle(handle) },
  });
  if (res.status !== 200 && res.status !== 201) throwApiError(res.status, res.bytes);
  return res.json<{ accountId: string }>().accountId;
}

export async function fetchFriends(vaultKey: string | null): Promise<FriendsSnapshot> {
  const keys = await FriendStore.keys();
  const mine = vaultKey ? await profileKey(vaultKey) : null;
  const res = await apiRequest("/friends");
  if (res.status !== 200) throwApiError(res.status, res.bytes);

  const raw = res.json<{
    friends: Array<{ accountId: string; profile: string | null; handle: string | null; displayName: string | null }>;
    incoming: Array<{ id: string; accountId: string; payload: string; profile: string | null; handle: string | null; displayName: string | null }>;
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
      };
    }),
  );

  const incoming: FriendRequestItem[] = await Promise.all(
    (raw.incoming ?? []).map(async (r) => {
      let theirKey: string | null = null;
      if (mine && r.payload) {
        try {
          theirKey = utf8Decoder.decode(await open(fromBase64Url(r.payload), mine));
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
      };
    }),
  );

  return {
    friends,
    incoming,
    outgoing: (raw.outgoing ?? []).map((o) => o.accountId),
  };
}

export async function acceptFriendRequest(req: FriendRequestItem): Promise<void> {
  const res = await apiRequest(`/friends/accept/${encodeURIComponent(req.id)}`, {
    method: "POST",
    json: {},
  });
  if (res.status !== 200) throwApiError(res.status, res.bytes);
  if (req.profileKey) {
    await FriendStore.saveKey(req.accountId, req.profileKey);
  }
}

export async function removeFriend(accountId: string): Promise<void> {
  const res = await apiRequest(`/friends/remove/${encodeURIComponent(accountId)}`, {
    method: "POST",
    json: {},
  });
  if (res.status !== 204) throwApiError(res.status, res.bytes);
  await FriendStore.forget(accountId);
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

export function groupInviteLink(groupId: string, groupKey: string): string {
  return `https://${SHARE_HOST}/g/${groupId}#k=${groupKey}`;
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
      nameBlob: string;
      members: Array<{ accountId: string; entryBlob: string }>;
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
          return { accountId: m.accountId, entry };
        }),
      );
      return { id: g.id, name, ownerId: g.ownerId, isOwner: g.isOwner, rev: g.rev, members };
    }),
  );
}

export async function createGroup(
  name: string,
  entry: GroupEntry,
): Promise<{ id: string; key: string; inviteUrl: string }> {
  const groupKey = newKey();
  const cleanName = name.trim().slice(0, 40) || "Group";
  const nameBlob = toBase64Url(await seal(utf8Encoder.encode(cleanName), groupKey));
  const entryBlob = toBase64Url(await seal(encodeGroupEntry(entry), groupKey));
  const res = await apiRequest("/groups", {
    method: "POST",
    json: { nameBlob, entryBlob },
  });
  if (res.status !== 201) throwApiError(res.status, res.bytes);
  const { id } = res.json<{ id: string }>();
  await GroupStore.saveKey(id, groupKey);
  await GroupStore.saveName(id, cleanName);
  return { id, key: groupKey, inviteUrl: groupInviteLink(id, groupKey) };
}

export async function joinGroup(groupId: string, groupKey: string, entry: GroupEntry): Promise<void> {
  const entryBlob = toBase64Url(await seal(encodeGroupEntry(entry), groupKey));
  const res = await apiRequest(`/groups/${encodeURIComponent(groupId)}/join`, {
    method: "POST",
    json: { entryBlob },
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
  const followed = await ShareStore.followed();
  const activeFriendIds = new Set(friends.map((f) => f.accountId));
  const failures: SocialShareFailure[] = [];

  // Remove timetables for unfriended people
  for (const k of await db.getAllKeys("friends")) {
    if (typeof k !== "string" || !k.startsWith("tt:")) continue;
    const accId = k.slice(3);
    if (!activeFriendIds.has(accId)) {
      const ttId = await db.get("friends", k);
      if (typeof ttId === "string") {
        await updateCollectionAtomic((c) => (c.timetables.length > 1 ? removeTimetableFromCollection(c, ttId) : c));
        await ShareStore.unfollow(ttId);
      }
      await db.delete("friends", k);
    }
  }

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
    } catch (e) {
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
      const label = member.entry.name || "Member";
      await followLink("groups", `tt:${group.id}:${member.accountId}`, label, member.entry.link);
    }
  }
  void followed;
  return { failures };
}
