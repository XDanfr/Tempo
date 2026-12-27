import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

// In-memory stand-in for IndexedDB (social.ts stores); the reconciler itself
// is driven through injected deps below.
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
  newKey,
  openSealed,
  profileKey,
  sealTo,
} from "../../core/crypto";
import {
  __resetKeyExchangeThrottleForTests,
  clearKeyExchangeStateForPeer,
  depositProfileKeyWrap,
  KeyExchangeDeps,
  runKeyExchange,
} from "../keyExchange";
import type { FriendPerson, GroupSnapshot } from "../social";

// ---- fake server ----
interface StoredWrap {
  id: string;
  fromAccount: string;
  toAccount: string;
  kind: string;
  contextId: string;
  blob: string;
}

class FakeServer {
  wraps: StoredWrap[] = [];
  postBatchSizes: number[] = [];
  requests: string[] = [];
  oldServer = false;
  private seq = 0;
  currentAccount = "";

  handler = async (url: string, init?: RequestInit): Promise<Response> => {
    const method = init?.method ?? "GET";
    this.requests.push(`${method} ${url}`);
    const reply = (status: number, body?: unknown) =>
      ({
        status,
        headers: new Headers(),
        arrayBuffer: async () =>
          new TextEncoder().encode(body === undefined ? "" : JSON.stringify(body)).buffer,
      }) as unknown as Response;
    if (this.oldServer) return reply(404, { error: "not found" });
    if (url === "/api/key-wraps" && method === "GET") {
      return reply(200, {
        wraps: this.wraps
          .filter((w) => w.toAccount === this.currentAccount)
          .map((w) => ({
            id: w.id,
            fromAccount: w.fromAccount,
            kind: w.kind,
            contextId: w.contextId,
            blob: w.blob,
            createdAt: 0,
          })),
      });
    }
    if (url === "/api/key-wraps" && method === "POST") {
      const body = JSON.parse(String(init?.body)) as {
        wraps: Array<{ toAccount: string; kind: string; contextId?: string; blob: string }>;
      };
      this.postBatchSizes.push(body.wraps.length);
      const results = body.wraps.map((w) => {
        const contextId = w.contextId ?? "";
        this.wraps = this.wraps.filter(
          (x) =>
            !(
              x.toAccount === w.toAccount &&
              x.fromAccount === this.currentAccount &&
              x.kind === w.kind &&
              x.contextId === contextId
            ),
        );
        this.wraps.push({
          id: `wrap-${++this.seq}`,
          fromAccount: this.currentAccount,
          toAccount: w.toAccount,
          kind: w.kind,
          contextId,
          blob: w.blob,
        });
        return { ok: true };
      });
      return reply(200, { results });
    }
    const ack = /^\/api\/key-wraps\/(.+)$/.exec(url);
    if (ack && method === "DELETE") {
      this.wraps = this.wraps.filter(
        (w) => !(w.id === decodeURIComponent(ack[1]) && w.toAccount === this.currentAccount),
      );
      return reply(204);
    }
    return reply(404, { error: "not found" });
  };
}

// ---- per-device deps ----
function makeDevice(nowRef: { now: number }) {
  const meta = new Map<string, unknown>();
  const friendKeys: Record<string, string> = {};
  const groupKeys: Record<string, string> = {};
  const deps: KeyExchangeDeps = {
    getMeta: async (key) => meta.get(key) as never,
    setMeta: async (key, value) => void meta.set(key, value),
    friendKeys: async () => ({ ...friendKeys }),
    saveFriendKey: async (accountId, key) => void (friendKeys[accountId] = key),
    groupKeys: async () => ({ ...groupKeys }),
    saveGroupKey: async (groupId, key) => void (groupKeys[groupId] = key),
    now: () => nowRef.now,
  };
  return { deps, meta, friendKeys, groupKeys };
}

function friend(accountId: string, identityPub: string | null): FriendPerson {
  return { accountId, profile: null, handle: null, displayName: null, identityPub };
}

function group(id: string, members: Array<[string, string | null]>): GroupSnapshot {
  return {
    id,
    name: "Group",
    ownerId: members[0]?.[0] ?? "",
    isOwner: false,
    rev: 1,
    members: members.map(([accountId, identityPub]) => ({
      accountId,
      entry: null,
      identityPub,
      handle: null,
      displayName: null,
    })),
  };
}

let server: FakeServer;
let nowRef: { now: number };

beforeEach(() => {
  server = new FakeServer();
  nowRef = { now: 1_700_000_000_000 };
  __resetKeyExchangeThrottleForTests();
  vi.stubGlobal("fetch", server.handler);
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("key-exchange reconciler", () => {
  it("deposits profile-key wraps in BOTH directions after acceptance, even with no payload", async () => {
    const aliceVault = newKey();
    const bobVault = newKey();
    const alicePub = await identityPublicKey(aliceVault);
    const bobPub = await identityPublicKey(bobVault);
    const alice = makeDevice(nowRef);
    const bob = makeDevice(nowRef);

    // Alice's reconciler deposits her profile key to Bob.
    server.currentAccount = "alice";
    const r1 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r1.deposited).toBe(1);

    // Bob collects + applies, and his reconciler deposits back to Alice.
    server.currentAccount = "bob";
    const r2 = await runKeyExchange("bob", bobVault, [friend("alice", alicePub)], [], {
      force: true,
      deps: bob.deps,
    });
    expect(r2.appliedProfileKeys).toBe(1);
    expect(r2.deposited).toBe(1);
    expect(bob.friendKeys["alice"]).toBe(await profileKey(aliceVault));

    // Alice collects Bob's key. Both sides now hold both profile keys.
    server.currentAccount = "alice";
    const r3 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r3.appliedProfileKeys).toBe(1);
    expect(alice.friendKeys["bob"]).toBe(await profileKey(bobVault));
    expect(server.wraps).toHaveLength(0); // all acked
  });

  it("applies only if missing, never overwrites, leaves undecryptable wraps unacked", async () => {
    const aliceVault = newKey();
    const bobVault = newKey();
    const bobPub = await identityPublicKey(bobVault);
    const bob = makeDevice(nowRef);
    const existingKey = newKey();
    bob.friendKeys["alice"] = existingKey;

    // Legit wrap (would overwrite if policy were wrong) + forged blob.
    const legit = await sealTo(
      bobPub,
      { v: 1, kind: "profile-key", key: await profileKey(aliceVault) },
      { kind: "profile-key", fromAccountId: "alice", toAccountId: "bob", contextId: "" },
    );
    server.wraps.push(
      { id: "w1", fromAccount: "alice", toAccount: "bob", kind: "profile-key", contextId: "", blob: legit },
      { id: "w2", fromAccount: "alice", toAccount: "bob", kind: "profile-key", contextId: "", blob: "x1.not-a-real-blob" },
      { id: "w3", fromAccount: "alice", toAccount: "bob", kind: "group-key", contextId: "g1", blob: legit },
    );
    server.currentAccount = "bob";
    const r = await runKeyExchange("bob", bobVault, [friend("alice", null)], [], {
      force: true,
      deps: bob.deps,
    });
    expect(r.appliedProfileKeys).toBe(0);
    expect(bob.friendKeys["alice"]).toBe(existingKey);
    // Legit wrap acked (already held); undecryptable ones stay in the
    // mailbox rather than being destroyed while the sender's marker
    // suppresses any re-deposit.
    expect(server.wraps.map((w) => w.id)).toEqual(["w2", "w3"]);
  });

  it("distributes group keys only where held, skipping self and pub-less members", async () => {
    const aliceVault = newKey();
    const bobPub = await identityPublicKey(newKey());
    const carolPub = await identityPublicKey(newKey());
    const alice = makeDevice(nowRef);
    const groupKey = newKey();
    alice.groupKeys["g1"] = groupKey;
    // g2 key not held -> no distribution for g2.
    server.currentAccount = "alice";
    const r = await runKeyExchange(
      "alice",
      aliceVault,
      [],
      [
        group("g1", [["alice", await identityPublicKey(aliceVault)], ["bob", bobPub], ["carol", null]]),
        group("g2", [["alice", null], ["carol", carolPub]]),
      ],
      { force: true, deps: alice.deps },
    );
    expect(r.deposited).toBe(1);
    expect(server.wraps).toHaveLength(1);
    expect(server.wraps[0]).toMatchObject({ toAccount: "bob", kind: "group-key", contextId: "g1" });
  });

  it("marker throttling: no resend within 30 days, resend after", async () => {
    const aliceVault = newKey();
    const bobPub = await identityPublicKey(newKey());
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";
    const run = () =>
      runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
        force: true,
        deps: alice.deps,
      });
    expect((await run()).deposited).toBe(1);
    nowRef.now += 86_400_000; // +1 day
    expect((await run()).deposited).toBe(0);
    nowRef.now += 30 * 86_400_000; // +31 days total
    expect((await run()).deposited).toBe(1);
    // Markers live in meta, keyed per account.
    expect(Array.from(alice.meta.keys()).some((k) => k.startsWith("key-exchange:sent:"))).toBe(true);
  });

  it("old server (404): unavailable, no deposits attempted, no markers written", async () => {
    server.oldServer = true;
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";
    const r = await runKeyExchange(
      "alice",
      newKey(),
      [friend("bob", await identityPublicKey(newKey()))],
      [],
      { force: true, deps: alice.deps },
    );
    expect(r.unavailable).toBe(true);
    expect(r.deposited).toBe(0);
    expect(server.requests).toEqual(["GET /api/key-wraps"]);
    expect(alice.meta.size).toBe(0);
  });

  it("pinning: refuses to auto-wrap to a changed identity key and warns", async () => {
    const aliceVault = newKey();
    const bobPub1 = await identityPublicKey(newKey());
    const bobPub2 = await identityPublicKey(newKey());
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";
    const r1 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub1)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r1.deposited).toBe(1);
    expect(r1.pinningWarnings).toEqual([]);

    nowRef.now += 31 * 86_400_000; // markers expired; only pinning can block
    const r2 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub2)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r2.deposited).toBe(0);
    expect(r2.pinningWarnings).toEqual(["bob"]);
    // Original key still receives wraps.
    const r3 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub1)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r3.deposited).toBe(1);
  });

  it("batches deposits in chunks of at most 50", async () => {
    const aliceVault = newKey();
    const alice = makeDevice(nowRef);
    const friends: FriendPerson[] = [];
    for (let i = 0; i < 60; i++) {
      friends.push(friend(`friend-${i}`, await identityPublicKey(newKey())));
    }
    server.currentAccount = "alice";
    const r = await runKeyExchange("alice", aliceVault, friends, [], {
      force: true,
      deps: alice.deps,
    });
    expect(r.deposited).toBe(60);
    expect(server.postBatchSizes).toEqual([50, 10]);
  });

  it("depositProfileKeyWrap respects markers and pinning, never throws on old server", async () => {
    const aliceVault = newKey();
    const bobVault = newKey();
    const bobPub = await identityPublicKey(bobVault);
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";
    await expect(
      depositProfileKeyWrap("alice", aliceVault, "bob", bobPub, alice.deps),
    ).resolves.toBe(true);
    expect(server.wraps).toHaveLength(1);
    // Bob can open it.
    const opened = await openSealed(await identitySeed(bobVault), server.wraps[0].blob, {
      kind: "profile-key",
      fromAccountId: "alice",
      toAccountId: "bob",
      contextId: "",
    });
    expect(opened.key).toBe(await profileKey(aliceVault));
    // Marker: second deposit is a no-op success.
    await expect(
      depositProfileKeyWrap("alice", aliceVault, "bob", bobPub, alice.deps),
    ).resolves.toBe(true);
    expect(server.postBatchSizes).toHaveLength(1);
    // Changed key: refused.
    const bobPub2 = await identityPublicKey(newKey());
    await expect(
      depositProfileKeyWrap("alice", aliceVault, "bob", bobPub2, alice.deps),
    ).resolves.toBe(false);
    // Old server: false, no throw.
    server.oldServer = true;
    const carol = makeDevice(nowRef);
    await expect(
      depositProfileKeyWrap("alice", aliceVault, "carol", bobPub, carol.deps),
    ).resolves.toBe(false);
  });

  it("re-deposits after unfriend/re-add instead of marker-suppressing for 30 days", async () => {
    const aliceVault = newKey();
    const bobPub = await identityPublicKey(newKey());
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";
    const run = (friends: FriendPerson[]) =>
      runKeyExchange("alice", aliceVault, friends, [], { force: true, deps: alice.deps });

    expect((await run([friend("bob", bobPub)])).deposited).toBe(1);
    // Unfriended: a run with Bob absent prunes his sent-marker.
    expect((await run([])).deposited).toBe(0);
    // Re-added within the marker window: deposit happens again.
    expect((await run([friend("bob", bobPub)])).deposited).toBe(1);
    // Accept-path force deposit also bypasses the marker.
    await expect(
      depositProfileKeyWrap("alice", aliceVault, "bob", bobPub, alice.deps, { force: true }),
    ).resolves.toBe(true);
    expect(server.postBatchSizes).toHaveLength(3);
    // Clearing peer state (unfriend handler) removes marker + pin.
    await clearKeyExchangeStateForPeer("alice", "bob", alice.deps);
    expect((await run([friend("bob", bobPub)])).deposited).toBe(1);
  });

  it("retries later instead of marking sent when POST /key-wraps returns non-array results or invalid JSON", async () => {
    const aliceVault = newKey();
    const bobPub = await identityPublicKey(newKey());
    const alice = makeDevice(nowRef);
    server.currentAccount = "alice";

    // 1. 200 with missing/non-array results
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/key-wraps" && init?.method === "POST") {
        return {
          status: 200,
          headers: new Headers(),
          arrayBuffer: async () => new TextEncoder().encode(JSON.stringify({ ok: true })).buffer,
        } as unknown as Response;
      }
      return server.handler(url, init);
    });
    const r1 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r1.deposited).toBe(0);
    expect(alice.meta.size).toBe(0);

    // 2. 200 with invalid JSON
    vi.stubGlobal("fetch", async (url: string, init?: RequestInit) => {
      if (url === "/api/key-wraps" && init?.method === "POST") {
        return {
          status: 200,
          headers: new Headers(),
          arrayBuffer: async () => new TextEncoder().encode("<html>proxy error</html>").buffer,
        } as unknown as Response;
      }
      return server.handler(url, init);
    });
    const r2 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r2.deposited).toBe(0);
    expect(alice.meta.size).toBe(0);

    // 3. Normal server succeeds on retry because no sent-marker was recorded
    vi.stubGlobal("fetch", server.handler);
    const r3 = await runKeyExchange("alice", aliceVault, [friend("bob", bobPub)], [], {
      force: true,
      deps: alice.deps,
    });
    expect(r3.deposited).toBe(1);
  });
});
