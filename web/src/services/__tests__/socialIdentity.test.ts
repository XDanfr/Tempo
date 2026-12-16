import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for IndexedDB.
vi.mock("../../storage/db", () => {
  const stores = new Map<string, Map<string, unknown>>();
  const store = (name: string) => {
    if (!stores.has(name)) stores.set(name, new Map());
    return stores.get(name)!;
  };
  return {
    __stores: stores,
    getTempoDb: async () => ({
      get: async (name: string, key: string) => store(name).get(key),
      put: async (name: string, value: unknown, key: string) => void store(name).set(key, value),
      delete: async (name: string, key: string) => void store(name).delete(key),
      getAllKeys: async (name: string) => Array.from(store(name).keys()),
    }),
    getMeta: async (key: string) => store("meta").get(key),
    setMeta: async (key: string, value: unknown) => void store("meta").set(key, value),
    deleteMeta: async (key: string) => void store("meta").delete(key),
    readCollection: async () => {
      throw new Error("not used");
    },
    updateCollectionAtomic: async () => {
      throw new Error("not used");
    },
  };
});

import {
  identityPublicKey,
  identitySeed,
  isSealedWire,
  newKey,
  openSealed,
  profileKey,
  seal,
  sealTo,
  toBase64Url,
} from "../../core/crypto";
import { publishIdentityKey } from "../accounts";
import {
  acceptFriendRequest,
  fetchFriends,
  fetchGroups,
  FriendStore,
  GroupStore,
  memberDisplayName,
  refreshOwnGroupEntries,
  sendFriendRequestByHandle,
  sendFriendRequestByInvite,
} from "../social";
// @ts-expect-error test-only export from the db mock
import { __stores } from "../../storage/db";

interface Captured {
  method: string;
  url: string;
  body: Record<string, unknown> | null;
}

let captured: Captured[] = [];
let routes: Array<{
  match: (method: string, url: string) => boolean;
  status: number;
  body?: unknown;
}> = [];

function stubFetch() {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    let body: Record<string, unknown> | null = null;
    try {
      body = init?.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
    } catch {
      body = null;
    }
    captured.push({ method, url, body });
    const route = routes.find((r) => r.match(method, url));
    const status = route?.status ?? 404;
    const payload = route?.body;
    return {
      status,
      headers: new Headers(),
      arrayBuffer: async () =>
        new TextEncoder().encode(payload === undefined ? "" : JSON.stringify(payload)).buffer,
    } as unknown as Response;
  });
}

beforeEach(() => {
  captured = [];
  routes = [];
  (__stores as Map<string, Map<string, unknown>>).clear();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("handle friend requests seal the profile key", () => {
  it("seals to the recipient identity key when published", async () => {
    const aliceVault = newKey();
    const bobVault = newKey();
    const bobPub = await identityPublicKey(bobVault);
    routes = [
      {
        match: (m, u) => m === "GET" && u === "/api/handles/bob",
        status: 200,
        body: {
          accountId: "bob",
          handle: "bob",
          displayName: "Bob",
          isFriend: false,
          isSelf: false,
          outgoingRequest: false,
          identityPub: bobPub,
        },
      },
      {
        match: (m, u) => m === "POST" && u === "/api/friends/request",
        status: 201,
        body: { accountId: "bob" },
      },
    ];
    await sendFriendRequestByHandle("bob", "alice", aliceVault);
    const post = captured.find((c) => c.url === "/api/friends/request");
    expect(post?.body?.handle).toBe("bob");
    expect(isSealedWire(post?.body?.payload as string)).toBe(true);
    expect((post?.body?.payload as string).length).toBeLessThanOrEqual(300);
    const opened = await openSealed(
      await identitySeed(bobVault),
      post?.body?.payload as string,
      { kind: "profile-key", fromAccountId: "alice", toAccountId: "bob", contextId: "" },
    );
    expect(opened.key).toBe(await profileKey(aliceVault));
  });

  it("sends no payload when the recipient has no identity key (old client/server)", async () => {
    routes = [
      {
        match: (m, u) => m === "GET" && u === "/api/handles/bob",
        status: 200,
        // identityPub absent entirely, as an old server returns
        body: {
          accountId: "bob",
          handle: "bob",
          displayName: "Bob",
          isFriend: false,
          isSelf: false,
          outgoingRequest: false,
        },
      },
      {
        match: (m, u) => m === "POST" && u === "/api/friends/request",
        status: 201,
        body: { accountId: "bob" },
      },
    ];
    await sendFriendRequestByHandle("bob", "alice", newKey());
    const post = captured.find((c) => c.url === "/api/friends/request");
    expect(post?.body).toEqual({ handle: "bob" });
  });
});

describe("fetchFriends payload discrimination", () => {
  it("opens x1. payloads with the identity seed and legacy payloads as before", async () => {
    const bobVault = newKey(); // me
    const aliceVault = newKey(); // handle requester
    const carolVault = newKey(); // invite requester
    const bobPub = await identityPublicKey(bobVault);
    const x1Payload = await sealTo(
      bobPub,
      { v: 1, kind: "profile-key", key: await profileKey(aliceVault) },
      { kind: "profile-key", fromAccountId: "alice", toAccountId: "bob", contextId: "" },
    );
    const legacyPayload = toBase64Url(
      await seal(
        new TextEncoder().encode(await profileKey(carolVault)),
        await profileKey(bobVault),
      ),
    );
    routes = [
      {
        match: (m, u) => m === "GET" && u === "/api/friends",
        status: 200,
        body: {
          friends: [
            { accountId: "dave", profile: null, handle: "dave", displayName: "Dave", identityPub: await identityPublicKey(newKey()) },
            { accountId: "erin", profile: null, handle: null, displayName: null },
          ],
          incoming: [
            { id: "r1", accountId: "alice", payload: x1Payload, profile: null, handle: "alice", displayName: "Alice", identityPub: await identityPublicKey(aliceVault) },
            { id: "r2", accountId: "carol", payload: legacyPayload, profile: null, handle: null, displayName: null },
            { id: "r3", accountId: "frank", payload: "", profile: null, handle: null, displayName: null },
            { id: "r4", accountId: "grace", payload: "x1.garbage", profile: null, handle: null, displayName: null },
          ],
          outgoing: [],
        },
      },
    ];
    const snap = await fetchFriends(bobVault, "bob");
    expect(snap.incoming[0].profileKey).toBe(await profileKey(aliceVault));
    expect(snap.incoming[0].identityPub).toBe(await identityPublicKey(aliceVault));
    expect(snap.incoming[1].profileKey).toBe(await profileKey(carolVault));
    expect(snap.incoming[1].identityPub).toBeNull();
    expect(snap.incoming[2].profileKey).toBeNull();
    expect(snap.incoming[3].profileKey).toBeNull();
    expect(snap.friends[0].identityPub).not.toBeNull();
    expect(snap.friends[1].identityPub).toBeNull();
  });
});

describe("invite requests and accept", () => {
  it("sendFriendRequestByInvite saves the inviter's key locally", async () => {
    const inviterKey = newKey();
    routes = [
      {
        match: (m, u) => m === "POST" && u === "/api/friends/request",
        status: 201,
        body: { accountId: "inviter" },
      },
    ];
    const accountId = await sendFriendRequestByInvite("invite-1", inviterKey, newKey());
    expect(accountId).toBe("inviter");
    expect((await FriendStore.keys())["inviter"]).toBe(inviterKey);
  });

  it("accept saves the requester key (fill-only) and deposits a wrap back", async () => {
    const bobVault = newKey(); // me, accepting
    const aliceVault = newKey(); // requester
    const alicePub = await identityPublicKey(aliceVault);
    routes = [
      { match: (m, u) => m === "POST" && u.startsWith("/api/friends/accept/"), status: 200, body: {} },
      {
        match: (m, u) => m === "POST" && u === "/api/key-wraps",
        status: 200,
        body: { results: [{ ok: true }] },
      },
    ];
    await acceptFriendRequest(
      {
        id: "r1",
        accountId: "alice",
        profileKey: await profileKey(aliceVault),
        profile: null,
        handle: "alice",
        displayName: "Alice",
        identityPub: alicePub,
      },
      "bob",
      bobVault,
    );
    expect((await FriendStore.keys())["alice"]).toBe(await profileKey(aliceVault));
    const deposit = captured.find((c) => c.url === "/api/key-wraps");
    const wraps = deposit?.body?.wraps as Array<Record<string, unknown>>;
    expect(wraps).toHaveLength(1);
    expect(wraps[0]).toMatchObject({ toAccount: "alice", kind: "profile-key" });
    const opened = await openSealed(await identitySeed(aliceVault), wraps[0].blob as string, {
      kind: "profile-key",
      fromAccountId: "bob",
      toAccountId: "alice",
      contextId: "",
    });
    expect(opened.key).toBe(await profileKey(bobVault));

    // Existing key is never overwritten by a later accept payload.
    const existing = (await FriendStore.keys())["alice"];
    await acceptFriendRequest(
      {
        id: "r2",
        accountId: "alice",
        profileKey: newKey(),
        profile: null,
        handle: null,
        displayName: null,
        identityPub: null,
      },
      "bob",
      bobVault,
    );
    expect((await FriendStore.keys())["alice"]).toBe(existing);
  });

  it("accept still succeeds when the wrap deposit hits an old server (404)", async () => {
    routes = [
      { match: (m, u) => m === "POST" && u.startsWith("/api/friends/accept/"), status: 200, body: {} },
      { match: (m, u) => m === "POST" && u === "/api/key-wraps", status: 404, body: { error: "nf" } },
    ];
    await expect(
      acceptFriendRequest(
        {
          id: "r1",
          accountId: "alice",
          profileKey: null, // payload never decrypted: reconciler will heal
          profile: null,
          handle: null,
          displayName: null,
          identityPub: await identityPublicKey(newKey()),
        },
        "bob",
        newKey(),
      ),
    ).resolves.toBeUndefined();
  });
});

describe("publishIdentityKey tolerance", () => {
  it.each([
    [204, "published"],
    [404, "unavailable"],
    [409, "conflict"],
    [429, "failed"],
    [500, "failed"],
  ])("status %i -> %s, never throws", async (status, expected) => {
    routes = [{ match: (m, u) => m === "PUT" && u === "/api/me/identity", status, body: {} }];
    await expect(publishIdentityKey(newKey())).resolves.toBe(expected);
    const put = captured.find((c) => c.url === "/api/me/identity");
    expect(typeof put?.body?.publicKey).toBe("string");
    expect((put?.body?.publicKey as string).length).toBe(43);
  });

  it("network failure -> failed", async () => {
    vi.stubGlobal("fetch", async () => {
      throw new Error("offline");
    });
    await expect(publishIdentityKey(newKey())).resolves.toBe("failed");
  });
});

describe("group member names and entry refresh", () => {
  it("memberDisplayName fallback chain", () => {
    const base = { accountId: "x", entry: null, identityPub: null, handle: null, displayName: null };
    expect(memberDisplayName({ ...base, entry: { name: "Entry Name", link: null }, displayName: "Display", handle: "h" })).toBe("Entry Name");
    expect(memberDisplayName({ ...base, entry: { name: "Member", link: null }, displayName: "Display", handle: "h" })).toBe("Display");
    expect(memberDisplayName({ ...base, handle: "h" })).toBe("@h");
    expect(memberDisplayName(base)).toBe("Member");
  });

  it("fetchGroups parses member identity fields, absent -> null", async () => {
    routes = [
      {
        match: (m, u) => m === "GET" && u === "/api/groups",
        status: 200,
        body: {
          groups: [
            {
              id: "g1",
              ownerId: "alice",
              isOwner: false,
              rev: 1,
              nameBlob: "",
              members: [
                { accountId: "alice", entryBlob: "", identityPub: "pub", handle: "alice", displayName: "Alice" },
                { accountId: "bob", entryBlob: "" },
              ],
            },
          ],
        },
      },
    ];
    const groups = await fetchGroups();
    expect(groups[0].members[0]).toMatchObject({ identityPub: "pub", handle: "alice", displayName: "Alice" });
    expect(groups[0].members[1]).toMatchObject({ identityPub: null, handle: null, displayName: null });
  });

  it("refreshOwnGroupEntries updates a stale/placeholder entry once", async () => {
    const groupKey = newKey();
    await GroupStore.saveKey("g1", groupKey);
    routes = [
      { match: (m, u) => m === "PUT" && u === "/api/groups/g1/entry", status: 200, body: {} },
    ];
    const groups = [
      {
        id: "g1",
        name: "Group",
        ownerId: "bob",
        isOwner: false,
        rev: 1,
        members: [
          { accountId: "me", entry: { name: "Member", link: null }, identityPub: null, handle: null, displayName: null },
          { accountId: "bob", entry: { name: "Bob", link: null }, identityPub: null, handle: null, displayName: null },
        ],
      },
    ];
    await refreshOwnGroupEntries(groups, "me", "Real Name");
    expect(captured.filter((c) => c.url === "/api/groups/g1/entry")).toHaveLength(1);
    expect(groups[0].members[0].entry?.name).toBe("Real Name");
    // Second call: entry already current, no PUT.
    captured = [];
    await refreshOwnGroupEntries(groups, "me", "Real Name");
    expect(captured).toHaveLength(0);
  });
});
