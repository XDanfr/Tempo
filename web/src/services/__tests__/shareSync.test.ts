import { describe, expect, it, vi } from "vitest";
import { encryptShare, newKey } from "../../core/crypto";
import { addTimetableToCollection, createCollection, createTimetable } from "../../core/model";
import { setDemoModeActive } from "../../demo/demoMode";
import { readCollection, updateCollectionAtomic } from "../../storage/db";
import {
  createShareForTimetable,
  fetchShareCiphertext,
  fetchShareIfChanged,
  pullFollowedShares,
  pushOwnedShares,
  ShareStore,
  stopSharingTimetable,
  updateShareOptions,
} from "../shareSync";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/shareSync", () => {
  it("persists, exports, and imports owned and followed shares in ShareStore", async () => {
    const owned = { id: "sh1", key: "k1", token: "tok1", rooms: true, notes: false };
    await ShareStore.saveOwned("tt-1", owned);
    expect(await ShareStore.getOwned("tt-1")).toEqual(owned);
    expect(await ShareStore.allOwned()).toEqual({ "tt-1": owned });

    await ShareStore.follow("tt-2", { id: "sh2", key: "k2" }, 3);
    expect(await ShareStore.followed()).toEqual({ "tt-2": { link: { id: "sh2", key: "k2" }, rev: 3 } });

    const raw = await ShareStore.exportRaw();
    const metaBeforeDelete = await ShareStore.exportMeta();
    expect(Object.keys(raw).sort()).toEqual(["follow:tt-2", "own:tt-1"]);
    expect(metaBeforeDelete.updatedAt["own:tt-1"]).toBeGreaterThan(0);
    expect(metaBeforeDelete.updatedAt["follow:tt-2"]).toBeGreaterThan(0);

    await ShareStore.forgetOwned("tt-1");
    await ShareStore.unfollow("tt-2");
    expect(await ShareStore.getOwned("tt-1")).toBeNull();
    expect(await ShareStore.followed()).toEqual({});

    // Merging older remote snapshot does NOT resurrect locally deleted shares
    await ShareStore.mergeRaw(raw, metaBeforeDelete, false);
    expect(await ShareStore.getOwned("tt-1")).toBeNull();
    expect(await ShareStore.followed()).toEqual({});

    // A strictly newer remote write supersedes the tombstone and restores the shares
    const metaAfterDelete = await ShareStore.exportMeta();
    const newerTs = Math.max(
      metaAfterDelete.tombstones["own:tt-1"] ?? 0,
      metaAfterDelete.tombstones["follow:tt-2"] ?? 0,
    ) + 1000;
    await ShareStore.mergeRaw(
      raw,
      {
        updatedAt: { "own:tt-1": newerTs, "follow:tt-2": newerTs },
        tombstones: {},
      },
      false,
    );
    expect(await ShareStore.getOwned("tt-1")).toEqual(owned);
    expect((await ShareStore.followed())["tt-2"]?.rev).toBe(3);
  });

  it("creates, updates, pushes, and stops sharing an owned timetable", async () => {
    const tt = createTimetable({ name: "My Week", onboarded: true });
    let putCalls = 0;
    let deleteCalls = 0;

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/t" && method === "POST") {
        return jsonResponse({ id: "share-abc", ownerToken: "tok-xyz" }, 201);
      }
      if (url === "/api/t/share-abc" && method === "PUT") {
        putCalls++;
        return jsonResponse({ rev: putCalls + 1 }, 200);
      }
      if (url === "/api/t/share-abc" && method === "DELETE") {
        deleteCalls++;
        return emptyResponse(204);
      }
      return emptyResponse(404);
    });

    const created = await createShareForTimetable("tt-1", "Dan", tt, { rooms: true, notes: false });
    expect(created.id).toBe("share-abc");
    expect(created.token).toBe("tok-xyz");

    const updated = await updateShareOptions("tt-1", "Dan", tt, created, { rooms: false, notes: true });
    expect(updated.rooms).toBe(false);
    expect(updated.notes).toBe(true);
    expect(putCalls).toBe(1);

    // pushOwnedShares skips when hash unchanged
    const col = createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: tt, updatedAt: 100 }],
      profileName: "Dan",
    });
    await pushOwnedShares(col);
    expect(putCalls).toBe(1);

    // pushOwnedShares uploads when timetable changed
    const modifiedCol = createCollection({
      activeId: "tt-1",
      timetables: [{ id: "tt-1", timetable: { ...tt, name: "Changed Name" }, updatedAt: 200 }],
      profileName: "Dan",
    });
    await pushOwnedShares(modifiedCol);
    expect(putCalls).toBe(2);

    await stopSharingTimetable("tt-1", updated);
    expect(deleteCalls).toBe(1);
    expect(await ShareStore.getOwned("tt-1")).toBeNull();
  });

  it("handles fetchShareCiphertext and fetchShareIfChanged status codes", async () => {
    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(bytesResponse(new Uint8Array([10, 20]), 200))
      .mockResolvedValueOnce(emptyResponse(410))
      .mockResolvedValueOnce(emptyResponse(304))
      .mockResolvedValueOnce(bytesResponse(new Uint8Array([30]), 200, { "x-tempo-rev": "5" }));

    expect(Array.from(await fetchShareCiphertext("s1"))).toEqual([10, 20]);
    await expect(fetchShareCiphertext("s-gone")).rejects.toThrow("The owner stopped sharing this timetable.");
    expect(await fetchShareIfChanged("s1", 2)).toBeNull();
    expect(await fetchShareIfChanged("s1", 2)).toEqual({ rev: 5, bytes: new Uint8Array([30]) });
  });

  it("pulls updated followed shares and removes revoked (410) shares", async () => {
    const shareKey = newKey();
    const friendInitial = createTimetable({ name: "Alex · Week", person: "Alex", onboarded: true });
    const friendUpdated = createTimetable({
      name: "Alex · Week",
      person: "Alex",
      onboarded: true,
      subjects: [{ id: "sub1", name: "Physics", colour: 0xff2196f3, icon: "SCIENCE", location: "Lab 2" }],
    });
    const encrypted = await encryptShare("Alex", friendUpdated, { rooms: true, notes: false }, shareKey);

    const col = await updateCollectionAtomic((c) => {
      const withAlex = addTimetableToCollection(c, "friend-alex", friendInitial);
      return addTimetableToCollection(withAlex, "friend-sam", createTimetable({ name: "Sam · Week", person: "Sam", onboarded: true }));
    });

    await ShareStore.follow("friend-alex", { id: "sh-alex", key: shareKey }, 1);
    await ShareStore.follow("friend-sam", { id: "sh-sam", key: newKey() }, 1);

    vi.spyOn(globalThis, "fetch").mockImplementation(async (input) => {
      const url = String(input);
      if (url === "/api/t/sh-alex") return bytesResponse(encrypted, 200, { "x-tempo-rev": "2" });
      if (url === "/api/t/sh-sam") return emptyResponse(410);
      return emptyResponse(404);
    });

    const result = await pullFollowedShares(col);
    expect(result.removedNames).toEqual(["Sam"]);

    const storedCol = await readCollection();
    const alexEntry = storedCol.timetables.find((t) => t.id === "friend-alex");
    expect(alexEntry?.timetable.subjects.some((s) => s.name === "Physics")).toBe(true);
    expect(storedCol.timetables.some((t) => t.id === "friend-sam")).toBe(false);
    expect((await ShareStore.followed())["friend-alex"]?.rev).toBe(2);
    expect((await ShareStore.followed())["friend-sam"]).toBeUndefined();
  });

  it("returns empty object from ShareStore.exportRaw() while demo mode is active", async () => {
    await ShareStore.saveOwned("tt-demo-guard", {
      id: "sh-demo",
      key: "k-demo",
      token: "tok-demo",
      rooms: true,
      notes: false,
    });
    expect(Object.keys(await ShareStore.exportRaw())).toContain("own:tt-demo-guard");

    setDemoModeActive(true);
    try {
      expect(await ShareStore.exportRaw()).toEqual({});
    } finally {
      setDemoModeActive(false);
    }
  });
});
