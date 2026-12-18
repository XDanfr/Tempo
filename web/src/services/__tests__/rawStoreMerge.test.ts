import { describe, expect, it, vi } from "vitest";
import { decryptShare, newKey, open, seal } from "../../core/crypto";
import { createCollection, createTimetable } from "../../core/model";
import { setMeta, updateCollectionAtomic } from "../../storage/db";
import { buildVaultEnvelope, parseVaultEnvelope, syncCloudVault, VAULT_FORMAT } from "../cloudSync";
import {
  getRawStoreMeta,
  mergeRawStore,
  RAW_MAX_TOMBSTONES,
  RAW_TOMBSTONE_TTL_MS,
} from "../rawStoreMeta";
import { encodeOwnedShare, pushOwnedShares, shareContentHash, ShareStore } from "../shareSync";
import { FriendStore, GroupStore } from "../social";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/rawStoreMerge & cloudSync LWW", () => {
  it("propagates deletions for shares, friends, and groups without resurrection by stale devices", async () => {
    const now = Date.now();
    const t1 = now - 20_000;
    const t2 = now - 10_000;

    // Stale local device still has share, friend, and group from t1
    const remoteShares = {};
    const remoteSharesMeta = { updatedAt: {}, tombstones: { "own:tt-1": t2, "follow:tt-2": t2 } };
    const localShares = {
      "own:tt-1": "sh1|k1|tok1|1|1",
      "follow:tt-2": "sh2|k2|3",
      "own:tt-keep": "sh3|k3|tok3|0|0",
    };
    const localSharesMeta = {
      updatedAt: { "own:tt-1": t1, "follow:tt-2": t1, "own:tt-keep": t1 },
      tombstones: {},
    };

    const mergedShares = mergeRawStore("shares", remoteShares, remoteSharesMeta, localShares, localSharesMeta, true, now);
    expect(mergedShares.entries).toEqual({ "own:tt-keep": "sh3|k3|tok3|0|0" });
    expect(mergedShares.removedKeys.sort()).toEqual(["follow:tt-2", "own:tt-1"]);
    expect(mergedShares.meta.tombstones["own:tt-1"]).toBe(t2);
    expect(mergedShares.meta.tombstones["follow:tt-2"]).toBe(t2);

    // Friends: remote removed friend f1 and cleared "mine"
    const mergedFriends = mergeRawStore(
      "friends",
      {},
      { updatedAt: {}, tombstones: { "key:f1": t2, "tt:f1": t2, mine: t2 } },
      { "key:f1": "fk1", "tt:f1": "tt-f1", mine: "tt-1", "key:f2": "fk2" },
      { updatedAt: { "key:f1": t1, "tt:f1": t1, mine: t1, "key:f2": t1 }, tombstones: {} },
      true,
      now,
    );
    expect(mergedFriends.entries).toEqual({ "key:f2": "fk2" });
    expect(mergedFriends.meta.tombstones).toEqual({ "key:f1": t2, "tt:f1": t2, mine: t2 });

    // Groups: remote left g1 while local added g2 concurrently
    const mergedGroups = mergeRawStore(
      "groups",
      { "key:g3": "gk3" },
      { updatedAt: { "key:g3": t2 }, tombstones: { "key:g1": t2, "name:g1": t2, "tt:g1:u1": t2 } },
      { "key:g1": "gk1", "name:g1": "Old Group", "tt:g1:u1": "tt-u1", "key:g2": "gk2" },
      { updatedAt: { "key:g1": t1, "name:g1": t1, "tt:g1:u1": t1, "key:g2": t2 }, tombstones: {} },
      true,
      now,
    );
    expect(mergedGroups.entries).toEqual({ "key:g2": "gk2", "key:g3": "gk3" });
    expect(mergedGroups.removedKeys.sort()).toEqual(["key:g1", "name:g1", "tt:g1:u1"]);
  });

  it("propagates privacy flag (rooms/notes) disablement, invalidates upload hash, and never re-uploads unredacted ciphertext", async () => {
    const shareKey = newKey();
    const vaultKey = newKey();
    const now = Date.now();
    await setMeta("session-rotated-at", now);

    const tt = createTimetable({
      name: "My Term",
      onboarded: true,
      subjects: [{ id: "sub1", name: "Math", colour: 0xff2196f3, icon: "BOOK", location: "Secret Room 101" }],
      sessions: [
        {
          id: "ses1",
          subjectId: "sub1",
          day: 1,
          time: { start: 540, end: 600 },
          location: "Secret Room 101",
          notes: "Private study notes",
          cycleWeek: null,
        },
      ],
    });

    await updateCollectionAtomic((c) => ({
      ...c,
      activeId: "tt-1",
      profileName: "Dan",
      timetables: [{ id: "tt-1", timetable: tt, updatedAt: now - 5_000 }],
    }));

    // Stale local device has rooms=true, notes=true and an uploaded hash for that
    const staleShare = { id: "share-1", key: shareKey, token: "tok-1", rooms: true, notes: true };
    await ShareStore.saveOwned("tt-1", staleShare);
    const oldHash = await shareContentHash("Dan", tt, { rooms: true, notes: true });
    await ShareStore.setUploadedHash("tt-1", oldHash);

    // Remote device toggled rooms=false, notes=false at a newer timestamp
    const newerTs = Date.now() + 5_000;
    const updatedShare = { id: "share-1", key: shareKey, token: "tok-1", rooms: false, notes: false };
    const remoteCol = createCollection({
      activeId: "tt-1",
      profileName: "Dan",
      timetables: [{ id: "tt-1", timetable: tt, updatedAt: now - 5_000 }],
    });
    const remoteEnv = buildVaultEnvelope(
      remoteCol,
      { "own:tt-1": encodeOwnedShare(updatedShare) },
      {},
      {},
      { updatedAt: { "own:tt-1": newerTs }, tombstones: {} },
      { updatedAt: {}, tombstones: {} },
      { updatedAt: {}, tombstones: {} },
    );
    const sealedRemote = await seal(new TextEncoder().encode(JSON.stringify(remoteEnv)), vaultKey);

    let uploadedCiphertext: Uint8Array | null = null;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/vault" && method === "GET") {
        return bytesResponse(sealedRemote, 200, { "x-tempo-rev": "2" });
      }
      if (url === "/api/me/vault" && method === "PUT") {
        return jsonResponse({ rev: 3 }, 200);
      }
      if (url === "/api/t/share-1" && method === "PUT") {
        uploadedCiphertext = init?.body instanceof Uint8Array ? init.body : new Uint8Array(init?.body as ArrayBuffer);
        return jsonResponse({ rev: 2 }, 200);
      }
      return emptyResponse(404);
    });

    const syncRes = await syncCloudVault("acc-privacy", vaultKey);
    expect(syncRes.changed).toBe(true);

    // Local own:tt-1 must have rooms=false, notes=false, and hash:tt-1 must be invalidated
    expect(await ShareStore.getOwned("tt-1")).toEqual(updatedShare);
    expect(await ShareStore.getUploadedHash("tt-1")).toBeUndefined();

    // Running pushOwnedShares after sync must upload REDACTED ciphertext (no rooms/notes)
    await pushOwnedShares(syncRes.collection);
    expect(uploadedCiphertext).not.toBeNull();
    const decrypted = await decryptShare(uploadedCiphertext!, shareKey);
    expect(decrypted.timetable.subjects[0].location).toBe("");
    expect(decrypted.timetable.sessions[0].location).toBe("");
    expect(decrypted.timetable.sessions[0].notes).toBe("");
  });

  it("removes hash:<timetableId> when a remote tombstone deletes an own: share so pushOwnedShares skips it", async () => {
    const shareKey = newKey();
    const tt = createTimetable({ name: "My Term", onboarded: true });
    const owned = { id: "share-del", key: shareKey, token: "tok-del", rooms: true, notes: true };
    await ShareStore.saveOwned("tt-del", owned);
    await ShareStore.setUploadedHash("tt-del", "some-hash");

    const localMeta = await ShareStore.exportMeta();
    const delTs = (localMeta.updatedAt["own:tt-del"] ?? Date.now()) + 1_000;

    await ShareStore.mergeRaw({}, { updatedAt: {}, tombstones: { "own:tt-del": delTs } }, true);

    expect(await ShareStore.getOwned("tt-del")).toBeNull();
    expect(await ShareStore.getUploadedHash("tt-del")).toBeUndefined();

    const fetchSpy = vi.spyOn(globalThis, "fetch");
    const col = createCollection({
      activeId: "tt-del",
      timetables: [{ id: "tt-del", timetable: tt, updatedAt: 100 }],
      profileName: "Dan",
    });
    await pushOwnedShares(col);
    expect(fetchSpy).not.toHaveBeenCalled();
  });

  it("clears tombstones when re-sharing, re-adding a friend, or rejoining a group", async () => {
    // Re-share timetable
    const share1 = { id: "sh1", key: "k1", token: "tok1", rooms: true, notes: false };
    await ShareStore.saveOwned("tt-1", share1);
    await ShareStore.forgetOwned("tt-1");
    expect((await ShareStore.exportMeta()).tombstones["own:tt-1"]).toBeGreaterThan(0);

    const share2 = { id: "sh2", key: "k2", token: "tok2", rooms: false, notes: false };
    await ShareStore.saveOwned("tt-1", share2);
    const shareMeta = await ShareStore.exportMeta();
    expect(shareMeta.tombstones["own:tt-1"]).toBeUndefined();
    expect(shareMeta.updatedAt["own:tt-1"]).toBeGreaterThan(0);

    // Re-add friend
    await FriendStore.saveKey("acc-f1", "fk1");
    await FriendStore.forget("acc-f1");
    expect((await getRawStoreMeta("friends")).tombstones["key:acc-f1"]).toBeGreaterThan(0);

    await FriendStore.saveKey("acc-f1", "fk1-new");
    const friendMeta = await getRawStoreMeta("friends");
    expect(friendMeta.tombstones["key:acc-f1"]).toBeUndefined();
    expect(friendMeta.updatedAt["key:acc-f1"]).toBeGreaterThan(0);

    // Rejoin group
    await GroupStore.saveKey("grp-1", "gk1");
    await GroupStore.forget("grp-1");
    expect((await getRawStoreMeta("groups")).tombstones["key:grp-1"]).toBeGreaterThan(0);

    await GroupStore.saveKey("grp-1", "gk1-new");
    const groupMeta = await getRawStoreMeta("groups");
    expect(groupMeta.tombstones["key:grp-1"]).toBeUndefined();
    expect(groupMeta.updatedAt["key:grp-1"]).toBeGreaterThan(0);
  });

  it("supports legacy vaults without metadata fields and preserves flat maps in updated vaults", async () => {
    const col = createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: createTimetable({ name: "Term 1", onboarded: true }), updatedAt: 100 }],
    });

    // Legacy vault payload (no sharesMeta/friendsMeta/groupsMeta)
    const legacyBytes = new TextEncoder().encode(
      JSON.stringify({
        format: VAULT_FORMAT,
        formatVersion: 1,
        collection: JSON.stringify(col),
        shares: { "own:tt-1": "s1|k1|t1|0|0" },
        friends: { "key:f1": "remote-fk" },
        groups: { "key:g1": "remote-gk" },
      }),
    );

    const parsedLegacy = parseVaultEnvelope(legacyBytes);
    expect(parsedLegacy.sharesMeta).toBeNull();
    expect(parsedLegacy.friendsMeta).toBeNull();
    expect(parsedLegacy.groupsMeta).toBeNull();

    // Clean pull (!preferLocal): remote wins
    const cleanMerge = mergeRawStore(
      "friends",
      parsedLegacy.friends,
      parsedLegacy.friendsMeta,
      { "key:f1": "local-fk" },
      { updatedAt: { "key:f1": 500 }, tombstones: {} },
      false,
    );
    expect(cleanMerge.entries["key:f1"]).toBe("remote-fk");

    // Locally modified (preferLocal): local wins
    const dirtyMerge = mergeRawStore(
      "friends",
      parsedLegacy.friends,
      parsedLegacy.friendsMeta,
      { "key:f1": "local-fk" },
      { updatedAt: { "key:f1": 500 }, tombstones: {} },
      true,
    );
    expect(dirtyMerge.entries["key:f1"]).toBe("local-fk");

    // Updated vault keeps formatVersion: 1 and flat maps alongside optional metadata
    const updatedEnv = buildVaultEnvelope(
      col,
      { "own:tt-1": "s1|k1|t1|0|0" },
      { "key:f1": "fk1" },
      { "key:g1": "gk1" },
      { updatedAt: { "own:tt-1": 1000 }, tombstones: {} },
      { updatedAt: { "key:f1": 1000 }, tombstones: {} },
      { updatedAt: { "key:g1": 1000 }, tombstones: {} },
    );
    expect(updatedEnv.formatVersion).toBe(1);
    expect(updatedEnv.shares).toEqual({ "own:tt-1": "s1|k1|t1|0|0" });
    expect(updatedEnv.friends).toEqual({ "key:f1": "fk1" });
    expect(updatedEnv.groups).toEqual({ "key:g1": "gk1" });
    expect(updatedEnv.sharesMeta?.updatedAt["own:tt-1"]).toBe(1000);
  });

  it("triggers a vault push on pure deletion and excludes device-local keys from vault & tombstones", async () => {
    const vaultKey = newKey();
    await setMeta("session-rotated-at", Date.now());
    await updateCollectionAtomic((c) => ({
      ...c,
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: createTimetable({ name: "Term 1", onboarded: true }), updatedAt: 100 }],
    }));

    await ShareStore.saveOwned("tt-1", { id: "s1", key: "k1", token: "t1", rooms: true, notes: true });
    await ShareStore.setUploadedHash("tt-1", "device-only-hash");

    const pushedEnvelopes: Array<ReturnType<typeof parseVaultEnvelope>> = [];
    let currentRev = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/vault" && method === "GET") return emptyResponse(404);
      if (url === "/api/me/vault" && method === "PUT") {
        currentRev++;
        const body = init?.body instanceof Uint8Array ? init.body : new Uint8Array(init?.body as ArrayBuffer);
        const plain = await open(body, vaultKey);
        pushedEnvelopes.push(parseVaultEnvelope(plain));
        return jsonResponse({ rev: currentRev }, 200);
      }
      return emptyResponse(404);
    });

    await syncCloudVault("acc-push", vaultKey);
    expect(pushedEnvelopes).toHaveLength(1);
    expect(pushedEnvelopes[0].shares["hash:tt-1"]).toBeUndefined();
    expect(pushedEnvelopes[0].sharesMeta?.updatedAt["hash:tt-1"]).toBeUndefined();

    // Pure deletion of share should change extrasHash and trigger a second PUT with tombstone
    await ShareStore.forgetOwned("tt-1");
    await syncCloudVault("acc-push", vaultKey);
    expect(pushedEnvelopes).toHaveLength(2);
    expect(pushedEnvelopes[1].shares["own:tt-1"]).toBeUndefined();
    expect(pushedEnvelopes[1].sharesMeta?.tombstones["own:tt-1"]).toBeGreaterThan(0);
    expect(pushedEnvelopes[1].sharesMeta?.tombstones["hash:tt-1"]).toBeUndefined();
  });

  it("prunes tombstones older than 90 days and caps tombstone count", () => {
    const now = 1_800_000_000_000;
    const oldTs = now - RAW_TOMBSTONE_TTL_MS - 1;
    const freshTs = now - 1_000;

    const tombstones: Record<string, number> = {
      "key:expired": oldTs,
      "key:fresh": freshTs,
    };
    for (let i = 0; i < RAW_MAX_TOMBSTONES + 25; i++) {
      tombstones[`key:bulk-${i}`] = now - 10_000 + i;
    }

    const merged = mergeRawStore(
      "friends",
      {},
      { updatedAt: {}, tombstones },
      {},
      { updatedAt: {}, tombstones: {} },
      false,
      now,
    );

    expect(merged.meta.tombstones["key:expired"]).toBeUndefined();
    expect(Object.keys(merged.meta.tombstones).length).toBeLessThanOrEqual(RAW_MAX_TOMBSTONES);
    expect(merged.meta.tombstones["key:fresh"]).toBe(freshTs);
  });
});
