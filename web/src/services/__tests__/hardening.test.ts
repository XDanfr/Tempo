import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { encryptShare, newKey, seal, toBase64Url } from "../../core/crypto";
import { createCollection, createTimetable, TimetableCollection } from "../../core/model";
import { ApiError, apiRequest } from "../api";

describe("apiRequest hardening", () => {
  const originalFetch = globalThis.fetch;

  afterEach(() => {
    globalThis.fetch = originalFetch;
    vi.restoreAllMocks();
  });

  it("aborts stalled requests after timeoutMs and throws ApiError", async () => {
    globalThis.fetch = vi.fn((_input, init) => {
      return new Promise<Response>((_resolve, reject) => {
        init?.signal?.addEventListener("abort", () => {
          reject(new DOMException("Aborted", "AbortError"));
        });
      });
    }) as typeof fetch;

    await expect(apiRequest("/slow", { timeoutMs: 25 })).rejects.toMatchObject({
      name: "ApiError",
      status: 0,
      message: expect.stringMatching(/timed out/i),
    });
  });

  it("wraps res.arrayBuffer() read failures in ApiError", async () => {
    globalThis.fetch = vi.fn(async () => ({
      status: 200,
      headers: new Headers(),
      arrayBuffer: async () => {
        throw new Error("Stream interrupted");
      },
    })) as unknown as typeof fetch;

    await expect(apiRequest("/broken-stream")).rejects.toBeInstanceOf(ApiError);
  });
});

describe("cloudSync, shareSync, and social hardening", () => {
  beforeEach(() => {
    vi.resetModules();
    vi.clearAllMocks();
    vi.doUnmock("../shareSync");
    vi.doUnmock("../accounts");
    vi.doUnmock("../api");
    vi.doUnmock("../../storage/db");
  });

  it("syncCloudVault throws ApiError(412) after 3 consecutive HTTP 412 conflicts", async () => {
    const col = createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: createTimetable({ name: "Mine", onboarded: true }), updatedAt: 100 }],
    });
    const meta = new Map<string, unknown>();

    vi.doMock("../../storage/db", () => ({
      getMeta: vi.fn(async (k: string) => meta.get(k)),
      setMeta: vi.fn(async (k: string, v: unknown) => {
        meta.set(k, v);
      }),
      readCollection: vi.fn(async () => col),
      updateCollectionAtomic: vi.fn(async (fn: (c: TimetableCollection) => TimetableCollection) => fn(col)),
      getTempoDb: vi.fn(async () => ({
        getAllKeys: vi.fn(async () => []),
        get: vi.fn(async () => undefined),
        put: vi.fn(async () => undefined),
      })),
    }));

    const putVault = vi.fn(async () => null);
    vi.doMock("../accounts", () => ({
      fetchVault: vi.fn(async () => null),
      maybeRotateSession: vi.fn(async () => undefined),
      putVault,
    }));

    vi.doMock("../shareSync", () => ({
      ShareStore: {
        exportRaw: vi.fn(async () => ({})),
        exportMeta: vi.fn(async () => ({ updatedAt: {}, tombstones: {} })),
        mergeRaw: vi.fn(async () => undefined),
      },
    }));

    const { syncCloudVault } = await import("../cloudSync");

    await expect(syncCloudVault("acc-1", newKey())).rejects.toMatchObject({
      name: "ApiError",
      status: 412,
    });
    expect(putVault).toHaveBeenCalledTimes(3);
  });

  it("pushOwnedShares and pullFollowedShares return structured failures for non-410 errors", async () => {
    const shareKey = newKey();
    const tt = createTimetable({ name: "Shared", onboarded: true });
    const col = createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: tt, updatedAt: 100 }],
      profileName: "Alex",
    });

    const shareStoreMap = new Map<string, string>([
      ["own:tt-1", `sh-own|${shareKey}|tok-1|1|0`],
      ["follow:tt-1", `sh-follow|${shareKey}|1`],
    ]);

    vi.doMock("../../storage/db", () => ({
      getTempoDb: vi.fn(async () => ({
        getAllKeys: vi.fn(async () => Array.from(shareStoreMap.keys())),
        get: vi.fn(async (_store: string, k: string) => shareStoreMap.get(k)),
        put: vi.fn(async (_store: string, v: string, k: string) => {
          shareStoreMap.set(k, v);
        }),
        delete: vi.fn(async (_store: string, k: string) => {
          shareStoreMap.delete(k);
        }),
      })),
      updateCollectionAtomic: vi.fn(async (fn: (c: TimetableCollection) => TimetableCollection) => fn(col)),
    }));

    vi.doMock("../api", async (orig) => {
      const actual = await orig<typeof import("../api")>();
      const apiMock = vi.fn(async () => {
        throw new actual.ApiError("Service unavailable", 503);
      });
      return { ...actual, apiRequest: apiMock };
    });

    const { pushOwnedShares, pullFollowedShares } = await import("../shareSync");

    const pushed = await pushOwnedShares(col);
    expect(pushed.failures).toEqual([
      { timetableId: "tt-1", shareId: "sh-own", message: "Service unavailable", status: 503 },
    ]);

    const pulled = await pullFollowedShares(col);
    expect(pulled.failures).toEqual([
      { timetableId: "tt-1", shareId: "sh-follow", message: "Service unavailable", status: 503 },
    ]);
  });

  it("fetchGroups preserves cached group name on decryption error and saves only on successful decryption", async () => {
    const goodKey = newKey();
    const wrongKey = newKey();
    const goodNameBlob = toBase64Url(await seal(new TextEncoder().encode("Study Squad"), goodKey));
    const badNameBlob = toBase64Url(await seal(new TextEncoder().encode("Secret"), newKey()));

    const groupsStore = new Map<string, string>([
      ["key:g-good", goodKey],
      ["key:g-bad", wrongKey],
      ["name:g-bad", "Cached Name"],
    ]);

    const putSpy = vi.fn(async (_store: string, v: string, k: string) => {
      groupsStore.set(k, v);
    });

    vi.doMock("../../storage/db", () => ({
      getMeta: vi.fn(async () => undefined),
      setMeta: vi.fn(async () => undefined),
      getTempoDb: vi.fn(async () => ({
        getAllKeys: vi.fn(async () => Array.from(groupsStore.keys())),
        get: vi.fn(async (_store: string, k: string) => groupsStore.get(k)),
        put: putSpy,
        delete: vi.fn(async () => undefined),
      })),
      updateCollectionAtomic: vi.fn(),
    }));

    vi.doMock("../api", async (orig) => {
      const actual = await orig<typeof import("../api")>();
      return {
        ...actual,
        apiRequest: vi.fn(async () => ({
          status: 200,
          headers: new Headers(),
          bytes: new Uint8Array(),
          text: () => "",
          json: () => ({
            groups: [
              { id: "g-good", ownerId: "me", isOwner: true, rev: 1, nameBlob: goodNameBlob, members: [] },
              { id: "g-bad", ownerId: "me", isOwner: true, rev: 1, nameBlob: badNameBlob, members: [] },
              { id: "g-unknown", ownerId: "me", isOwner: false, rev: 1, nameBlob: "", members: [] },
            ],
          }),
        })),
      };
    });

    const { fetchGroups } = await import("../social");
    const result = await fetchGroups();

    expect(result.find((g) => g.id === "g-good")?.name).toBe("Study Squad");
    expect(result.find((g) => g.id === "g-bad")?.name).toBe("Cached Name");
    expect(result.find((g) => g.id === "g-unknown")?.name).toBe("Group");

    // Only g-good should have triggered GroupStore.saveName
    expect(putSpy).toHaveBeenCalledTimes(1);
    expect(putSpy).toHaveBeenCalledWith("groups", "Study Squad", "name:g-good");
    expect(groupsStore.get("name:g-bad")).toBe("Cached Name");
  });

  it("syncFriendAndGroupTimetables reads c.activeId inside updateCollectionAtomic and reports failed share fetches", async () => {
    const shareKey = newKey();
    const sharedTt = createTimetable({ name: "Friend Table", onboarded: true });
    const ciphertext = await encryptShare("Sam", sharedTt, { rooms: true, notes: false }, shareKey);

    let storedCollection = createCollection({
      activeId: "active-current",
      timetables: [
        { id: "active-current", timetable: createTimetable({ name: "Current", onboarded: true }), updatedAt: 10 },
      ],
    });

    const friendsStore = new Map<string, string>();
    const readCollectionSpy = vi.fn();

    vi.doMock("../../storage/db", () => ({
      getMeta: vi.fn(async () => undefined),
      setMeta: vi.fn(async () => undefined),
      getTempoDb: vi.fn(async () => ({
        getAllKeys: vi.fn(async () => Array.from(friendsStore.keys())),
        get: vi.fn(async (_store: string, k: string) => friendsStore.get(k)),
        put: vi.fn(async (_store: string, v: string, k: string) => {
          friendsStore.set(k, v);
        }),
        delete: vi.fn(async (_store: string, k: string) => {
          friendsStore.delete(k);
        }),
      })),
      readCollection: readCollectionSpy,
      updateCollectionAtomic: vi.fn(async (fn: (c: TimetableCollection) => TimetableCollection) => {
        storedCollection = fn(storedCollection);
        return storedCollection;
      }),
    }));

    vi.doMock("../shareSync", () => ({
      ShareStore: {
        followed: vi.fn(async () => ({})),
        follow: vi.fn(async () => undefined),
        unfollow: vi.fn(async () => undefined),
      },
      fetchShareCiphertext: vi.fn(async (id: string) => {
        if (id === "good-share") return ciphertext;
        throw new ApiError("Share temporarily unavailable", 503);
      }),
    }));

    const { syncFriendAndGroupTimetables } = await import("../social");
    const res = await syncFriendAndGroupTimetables(
      [
        {
          accountId: "f-good",
          handle: "sam",
          displayName: "Sam",
          identityPub: null,
          profile: { name: "Sam", level: 1, achievements: 0, link: { id: "good-share", key: shareKey } },
        },
        {
          accountId: "f-bad",
          handle: "pat",
          displayName: "Pat",
          identityPub: null,
          profile: { name: "Pat", level: 1, achievements: 0, link: { id: "bad-share", key: shareKey } },
        },
      ],
      [],
      "me",
    );

    expect(readCollectionSpy).not.toHaveBeenCalled();
    expect(storedCollection.activeId).toBe("active-current");
    expect(storedCollection.timetables).toHaveLength(2);
    expect(res.failures).toEqual([
      {
        personName: "Pat",
        shareId: "bad-share",
        message: "Share temporarily unavailable",
      },
    ]);
  });

  it("syncFriendAndGroupTimetables suppresses 410/404 gone-share errors and ignores already-deleted unfriended timetables", async () => {
    const shareKey = newKey();
    let storedCollection = createCollection({
      activeId: "tt-mine",
      timetables: [
        { id: "tt-mine", timetable: createTimetable({ name: "Mine", onboarded: true }), updatedAt: 10 },
        { id: "tt-other", timetable: createTimetable({ name: "Other", onboarded: true }), updatedAt: 10 },
      ],
    });

    // Simulate a stale unfriended pointer whose timetable was already removed from collection
    const friendsStore = new Map<string, string>([["tt:ex-friend", "tt-already-deleted"]]);
    const unfollowSpy = vi.fn(async () => undefined);

    vi.doMock("../../storage/db", () => ({
      getMeta: vi.fn(async () => undefined),
      setMeta: vi.fn(async () => undefined),
      getTempoDb: vi.fn(async () => ({
        getAllKeys: vi.fn(async () => Array.from(friendsStore.keys())),
        get: vi.fn(async (_store: string, k: string) => friendsStore.get(k)),
        put: vi.fn(async (_store: string, v: string, k: string) => {
          friendsStore.set(k, v);
        }),
        delete: vi.fn(async (_store: string, k: string) => {
          friendsStore.delete(k);
        }),
      })),
      updateCollectionAtomic: vi.fn(async (fn: (c: TimetableCollection) => TimetableCollection) => {
        storedCollection = fn(storedCollection);
        return storedCollection;
      }),
    }));

    const { ApiError: FreshApiError } = await import("../api");

    vi.doMock("../shareSync", () => ({
      ShareStore: {
        followed: vi.fn(async () => ({})),
        follow: vi.fn(async () => undefined),
        unfollow: unfollowSpy,
      },
      fetchShareCiphertext: vi.fn(async (id: string) => {
        if (id === "gone-410") throw new FreshApiError("The owner stopped sharing this timetable.", 410);
        if (id === "gone-404") throw new FreshApiError("This link has expired or never existed.", 404);
        throw new FreshApiError("Server error", 500);
      }),
    }));

    const { syncFriendAndGroupTimetables } = await import("../social");
    const res = await syncFriendAndGroupTimetables(
      [
        {
          accountId: "f-410",
          handle: "alex",
          displayName: "Alex",
          identityPub: null,
          profile: { name: "Alex", level: 1, achievements: 0, link: { id: "gone-410", key: shareKey } },
        },
        {
          accountId: "f-404",
          handle: "jordan",
          displayName: "Jordan",
          identityPub: null,
          profile: { name: "Jordan", level: 1, achievements: 0, link: { id: "gone-404", key: shareKey } },
        },
        {
          accountId: "f-500",
          handle: "casey",
          displayName: "Casey",
          identityPub: null,
          profile: { name: "Casey", level: 1, achievements: 0, link: { id: "err-500", key: shareKey } },
        },
      ],
      [],
      "me",
    );

    // Stale unfriended entry cleaned up without throwing "Timetable no longer exists"
    expect(unfollowSpy).toHaveBeenCalledWith("tt-already-deleted");
    expect(friendsStore.has("tt:ex-friend")).toBe(false);
    expect(storedCollection.timetables).toHaveLength(2);

    // 410 and 404 gone-share errors are suppressed; only non-gone 500 error is reported
    expect(res.failures).toEqual([
      {
        personName: "Casey",
        shareId: "err-500",
        message: "Server error",
      },
    ]);
  });
});
