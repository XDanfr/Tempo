import { describe, expect, it, vi } from "vitest";
import { encryptShare, newKey, profileKey, seal, toBase64Url } from "../../core/crypto";
import { createTimetable } from "../../core/model";
import { getTempoDb, readCollection } from "../../storage/db";
import { ShareStore } from "../shareSync";
import {
  acceptFriendRequest,
  createFriendInvite,
  createGroup,
  deleteGroup,
  fetchFriends,
  fetchGroups,
  FriendStore,
  getMyHandle,
  groupInviteLink,
  GroupStore,
  joinGroup,
  leaveGroup,
  lookupHandle,
  normalizeHandle,
  removeFriend,
  removeGroupMember,
  sendFriendRequestByHandle,
  sendFriendRequestByInvite,
  setMyHandle,
  syncFriendAndGroupTimetables,
  updateGroupEntry,
} from "../social";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/social", () => {
  it("normalizes handles and manages handle API calls", async () => {
    expect(normalizeHandle("  @@Alex_99  ")).toBe("alex_99");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ handle: "dan", displayName: "Dan" }))
      .mockResolvedValueOnce(jsonResponse({ handle: "dan_new", displayName: "Dan" }))
      .mockResolvedValueOnce(jsonResponse({ accountId: "acc-2", handle: "alex", displayName: "Alex", isFriend: false, isSelf: false, outgoingRequest: false }))
      .mockResolvedValueOnce(emptyResponse(404));

    expect(await getMyHandle()).toEqual({ handle: "dan", displayName: "Dan" });
    expect(await setMyHandle("@Dan_New", "Dan")).toEqual({ handle: "dan_new", displayName: "Dan" });
    expect((await lookupHandle("@alex"))?.accountId).toBe("acc-2");
    expect(await lookupHandle("nobody")).toBeNull();
    expect(await lookupHandle("   ")).toBeNull();
  });

  it("creates friend invites, sends requests, decrypts friends/incoming, accepts, and removes friends", async () => {
    const myVaultKey = newKey();
    const myProfKey = await profileKey(myVaultKey);
    const friendProfKey = await profileKey(newKey());
    const incomingProfKey = await profileKey(newKey());

    await FriendStore.saveKey("acc-friend", friendProfKey);

    const encFriendProfile = toBase64Url(
      await seal(new TextEncoder().encode(JSON.stringify({ name: "Sam", level: 3, achievements: 2 })), friendProfKey),
    );
    const encIncomingKeyPayload = toBase64Url(await seal(new TextEncoder().encode(incomingProfKey), myProfKey));
    const encIncomingProfile = toBase64Url(
      await seal(new TextEncoder().encode(JSON.stringify({ name: "Jamie", level: 2, achievements: 1 })), incomingProfKey),
    );

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/friends/invite" && method === "POST") return jsonResponse({ inviteId: "inv-1" }, 201);
      if (url === "/api/friends/request" && method === "POST") return jsonResponse({ accountId: "acc-target" }, 201);
      if (url === "/api/friends" && method === "GET") {
        return jsonResponse({
          friends: [{ accountId: "acc-friend", profile: encFriendProfile, handle: "sam", displayName: "Sam" }],
          incoming: [
            {
              id: "req-1",
              accountId: "acc-jamie",
              payload: encIncomingKeyPayload,
              profile: encIncomingProfile,
              handle: "jamie",
              displayName: "Jamie",
            },
          ],
          outgoing: [{ id: "out-1", accountId: "acc-out" }],
        });
      }
      if (url === "/api/friends/accept/req-1" && method === "POST") return jsonResponse({ ok: true }, 200);
      if (url === "/api/friends/remove/acc-friend" && method === "POST") return emptyResponse(204);
      return emptyResponse(404);
    });

    const inviteUrl = await createFriendInvite(myVaultKey);
    expect(inviteUrl).toContain("/f/inv-1#k=");

    expect(await sendFriendRequestByInvite("inv-1", friendProfKey, myVaultKey)).toBe("acc-target");
    expect(await sendFriendRequestByHandle("@target")).toBe("acc-target");

    const snap = await fetchFriends(myVaultKey);
    expect(snap.friends[0].profile?.name).toBe("Sam");
    expect(snap.incoming[0].profileKey).toBe(incomingProfKey);
    expect(snap.incoming[0].profile?.name).toBe("Jamie");
    expect(snap.outgoing).toEqual(["acc-out"]);

    await acceptFriendRequest(snap.incoming[0]);
    expect((await FriendStore.keys())["acc-jamie"]).toBe(incomingProfKey);

    await removeFriend("acc-friend");
    expect((await FriendStore.keys())["acc-friend"]).toBeUndefined();
  });

  it("creates, fetches, joins, updates, leaves, and deletes encrypted groups", async () => {
    let storedNameBlob = "";
    let storedEntryBlob = "";
    const joinBodies: Array<{ entryBlob?: string; inviteToken?: string }> = [];

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/groups" && method === "POST") {
        const body = JSON.parse(String(init?.body)) as { nameBlob: string; entryBlob: string };
        storedNameBlob = body.nameBlob;
        storedEntryBlob = body.entryBlob;
        return jsonResponse({ id: "grp-1", inviteToken: "tok-123456789012345678" }, 201);
      }
      if (url === "/api/groups" && method === "GET") {
        return jsonResponse({
          groups: [
            {
              id: "grp-1",
              ownerId: "me",
              isOwner: true,
              rev: 1,
              inviteToken: "tok-123456789012345678",
              nameBlob: storedNameBlob,
              members: [{ accountId: "me", entryBlob: storedEntryBlob }],
            },
          ],
        });
      }
      if (url === "/api/groups/grp-2/join" && method === "POST") {
        joinBodies.push(JSON.parse(String(init?.body)) as { entryBlob?: string; inviteToken?: string });
        return jsonResponse({ ok: true }, 200);
      }
      if (url === "/api/groups/grp-1/entry" && method === "PUT") return jsonResponse({ ok: true }, 200);
      if (url === "/api/groups/grp-1/members/u2" && method === "DELETE") return emptyResponse(204);
      if (url === "/api/groups/grp-2/leave" && method === "POST") return emptyResponse(204);
      if (url === "/api/groups/grp-1" && method === "DELETE") return emptyResponse(204);
      return emptyResponse(404);
    });

    const created = await createGroup("Study Crew", { name: "Dan", link: null });
    expect(created.inviteToken).toBe("tok-123456789012345678");
    expect(created.inviteUrl).toBe(groupInviteLink("grp-1", created.key, "tok-123456789012345678"));
    expect(created.inviteUrl).toContain(`#k=${created.key}&t=tok-123456789012345678`);
    expect(groupInviteLink("grp-1", created.key)).toBe(`https://tempo.xdan.cc/g/grp-1#k=${created.key}`);

    const groups = await fetchGroups();
    expect(groups).toHaveLength(1);
    expect(groups[0].name).toBe("Study Crew");
    expect(groups[0].inviteToken).toBe("tok-123456789012345678");
    expect(groups[0].members[0].entry?.name).toBe("Dan");

    const grp2Key = newKey();
    await joinGroup("grp-2", grp2Key, { name: "Dan", link: null }, "tok-grp2-1234567890123");
    expect(joinBodies[0]?.inviteToken).toBe("tok-grp2-1234567890123");
    expect(await GroupStore.keyFor("grp-2")).toBe(grp2Key);

    await updateGroupEntry("grp-1", created.key, { name: "Dan Updated", link: null });
    await removeGroupMember("grp-1", "u2");
    await leaveGroup("grp-2");
    expect(await GroupStore.keyFor("grp-2")).toBeNull();

    await deleteGroup("grp-1");
    expect(await GroupStore.keyFor("grp-1")).toBeNull();
  });

  it("syncs friend timetables locally and cleans up unfriended timetables", async () => {
    const shareKey = newKey();
    const alexTt = createTimetable({ name: "College", onboarded: true });
    const encrypted = await encryptShare("Alex", alexTt, { rooms: true, notes: false }, shareKey);

    vi.spyOn(globalThis, "fetch").mockResolvedValue(bytesResponse(encrypted, 200));

    await syncFriendAndGroupTimetables(
      [
        {
          accountId: "acc-alex",
          profile: { name: "Alex", level: 1, achievements: 0, link: { id: "sh-alex", key: shareKey } },
          handle: "alex",
          displayName: "Alex",
          identityPub: null,
        },
      ],
      [],
      "acc-me",
    );

    const ttId = await FriendStore.timetableFor("acc-alex");
    expect(ttId).toBeTruthy();
    const col1 = await readCollection();
    expect(col1.timetables.some((t) => t.id === ttId && t.timetable.person === "Alex")).toBe(true);
    expect((await ShareStore.followed())[ttId!]).toBeTruthy();

    // Unfriend Alex -> removes timetable and unfollows
    await syncFriendAndGroupTimetables([], [], "acc-me");
    const col2 = await readCollection();
    expect(col2.timetables.some((t) => t.id === ttId)).toBe(false);
    expect(await FriendStore.timetableFor("acc-alex")).toBeNull();
  });

  it("cleans up group member timetables for left/deleted groups while preserving shared friend references", async () => {
    const alexKey = newKey();
    const bobKey = newKey();
    const alexEnc = await encryptShare("Alex", createTimetable({ name: "Alex Week", onboarded: true }), { rooms: true, notes: false }, alexKey);
    const bobEnc = await encryptShare("Bob", createTimetable({ name: "Bob Week", onboarded: true }), { rooms: true, notes: false }, bobKey);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/t/sh-alex") return bytesResponse(alexEnc, 200);
      if (url === "/api/t/sh-bob") return bytesResponse(bobEnc, 200);
      return emptyResponse(404);
    });

    const alexFriend = {
      accountId: "acc-alex",
      profile: { name: "Alex", level: 1, achievements: 0, link: { id: "sh-alex", key: alexKey } },
      handle: "alex",
      displayName: "Alex",
      identityPub: null,
    };
    const grp = {
      id: "grp-1",
      name: "Study Group",
      ownerId: "acc-me",
      isOwner: true,
      rev: 1,
      members: [
        { accountId: "acc-me", entry: null, identityPub: null, handle: null, displayName: null },
        { accountId: "acc-alex", entry: { name: "Alex", link: { id: "sh-alex", key: alexKey } }, identityPub: null, handle: "alex", displayName: "Alex" },
        { accountId: "acc-bob", entry: { name: "Bob", link: { id: "sh-bob", key: bobKey } }, identityPub: null, handle: "bob", displayName: "Bob" },
      ],
    };

    await syncFriendAndGroupTimetables([alexFriend], [grp], "acc-me");

    const db = await getTempoDb();
    const alexTtId = await db.get("groups", "tt:grp-1:acc-alex");
    const bobTtId = await db.get("groups", "tt:grp-1:acc-bob");
    expect(typeof alexTtId).toBe("string");
    expect(typeof bobTtId).toBe("string");

    // Leave/delete grp-1 while remaining friends with Alex
    await syncFriendAndGroupTimetables([alexFriend], [], "acc-me");

    expect(await db.get("groups", "tt:grp-1:acc-alex")).toBeUndefined();
    expect(await db.get("groups", "tt:grp-1:acc-bob")).toBeUndefined();

    const col = await readCollection();
    // Alex's timetable stays because Alex is still a friend; Bob's is removed & unfollowed
    expect(col.timetables.some((t) => t.id === alexTtId)).toBe(true);
    expect(col.timetables.some((t) => t.id === bobTtId)).toBe(false);
    const followed = await ShareStore.followed();
    expect(followed[alexTtId as string]).toBeTruthy();
    expect(followed[bobTtId as string]).toBeUndefined();
  });
});
