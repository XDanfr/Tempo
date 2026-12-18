import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for IndexedDB (same pattern as socialIdentity.test.ts).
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

import { newKey, profileKey, toBase64Url } from "../../core/crypto";
import { createCollection, createTimetable, todayIsoLocal } from "../../core/model";
import { openEncryptedProfile } from "../accounts";
import { publishDisplayName } from "../profilePublish";
import { encodeOwnedShare } from "../shareSync";
import { FriendStore } from "../social";
// @ts-expect-error test-only export from the db mock
import { __stores } from "../../storage/db";

interface Captured {
  method: string;
  url: string;
  json: Record<string, unknown> | null;
  bytes: Uint8Array | null;
}

let captured: Captured[] = [];
let handle: { handle: string | null; displayName: string | null } = { handle: null, displayName: null };

function stubFetch() {
  vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
    const method = init?.method ?? "GET";
    let json: Record<string, unknown> | null = null;
    let bytes: Uint8Array | null = null;
    if (init?.body instanceof ArrayBuffer) bytes = new Uint8Array(init.body);
    else if (init?.body) {
      try {
        json = JSON.parse(String(init.body)) as Record<string, unknown>;
      } catch {
        json = null;
      }
    }
    captured.push({ method, url, json, bytes });
    let status = 404;
    let payload: unknown;
    if (method === "PUT" && url === "/api/me/profile") status = 204;
    if (method === "GET" && url === "/api/handles/me") {
      status = 200;
      payload = handle;
    }
    if (method === "PUT" && url === "/api/handles/me") {
      status = 200;
      payload = { handle: json?.handle, displayName: json?.displayName };
    }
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
  handle = { handle: null, displayName: null };
  (__stores as Map<string, Map<string, unknown>>).clear();
  stubFetch();
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

const profilePuts = () => captured.filter((c) => c.method === "PUT" && c.url === "/api/me/profile");
const handlePuts = () => captured.filter((c) => c.method === "PUT" && c.url === "/api/handles/me");

describe("publishDisplayName", () => {
  it("publishes the encrypted profile and refreshes a stale handle display_name", async () => {
    const vaultKey = newKey();
    handle = { handle: "dan", displayName: "Tempo user" };
    const collection = createCollection({ profileName: "Dan" });

    await expect(publishDisplayName(vaultKey, collection)).resolves.toBe(true);

    expect(profilePuts()).toHaveLength(1);
    const blob = toBase64Url(profilePuts()[0].bytes!);
    const profile = await openEncryptedProfile(blob, await profileKey(vaultKey));
    expect(profile?.name).toBe("Dan");
    expect(profile?.link ?? null).toBeNull();

    expect(handlePuts()).toHaveLength(1);
    expect(handlePuts()[0].json).toEqual({ handle: "dan", displayName: "Dan" });
  });

  it("preserves the shared-timetable link when republishing", async () => {
    const vaultKey = newKey();
    await FriendStore.setSharedTimetable("tt1");
    const stores = __stores as Map<string, Map<string, unknown>>;
    if (!stores.has("shares")) stores.set("shares", new Map());
    stores.get("shares")!.set(
      "own:tt1",
      encodeOwnedShare({ id: "share1", key: "sharekey", token: "tok", rooms: true, notes: false }),
    );
    const collection = createCollection({ profileName: "Dan" });

    await publishDisplayName(vaultKey, collection);

    const blob = toBase64Url(profilePuts()[0].bytes!);
    const profile = await openEncryptedProfile(blob, await profileKey(vaultKey));
    expect(profile?.name).toBe("Dan");
    expect(profile?.link).toEqual({ id: "share1", key: "sharekey" });
  });

  it("skips the encrypted profile rather than wiping the link when the owned share is missing", async () => {
    const vaultKey = newKey();
    await FriendStore.setSharedTimetable("tt-missing");
    handle = { handle: "dan", displayName: "Tempo user" };
    const collection = createCollection({ profileName: "Dan" });

    await publishDisplayName(vaultKey, collection);

    expect(profilePuts()).toHaveLength(0);
    // Handle display_name still self-heals.
    expect(handlePuts()).toHaveLength(1);
  });

  it("publishes nothing for a blank name", async () => {
    const vaultKey = newKey();
    const collection = createCollection({ profileName: "  " });

    await expect(publishDisplayName(vaultKey, collection)).resolves.toBe(false);
    expect(captured).toHaveLength(0);
  });

  it("computes published level from ownTimetable even when a friend's timetable is active", async () => {
    const vaultKey = newKey();
    const today = todayIsoLocal();
    const ownTt = createTimetable({
      name: "Mine",
      person: null,
      onboarded: true,
      checkIns: [],
    });
    const friendCheckIns = Array.from({ length: 30 }, (_, i) => ({
      date: today,
      sessionId: `s-${i}`,
    }));
    const friendTt = createTimetable({
      name: "Alex's timetable",
      person: "Alex",
      onboarded: true,
      checkIns: friendCheckIns,
    });
    const collection = createCollection({
      activeId: "friend",
      profileName: "Dan",
      timetables: [
        { id: "mine", timetable: ownTt, updatedAt: 100 },
        { id: "friend", timetable: friendTt, updatedAt: 100 },
      ],
    });

    await publishDisplayName(vaultKey, collection);

    expect(profilePuts()).toHaveLength(1);
    const blob = toBase64Url(profilePuts()[0].bytes!);
    const profile = await openEncryptedProfile(blob, await profileKey(vaultKey));
    // Friend's 30 check-ins would yield 300+ XP (level >= 3), whereas own timetable has 0 check-ins (level 1).
    expect(profile?.level).toBe(1);
  });
});
