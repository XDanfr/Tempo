import { describe, expect, it, vi } from "vitest";
import { newKey, seal } from "../../core/crypto";
import { createCollection, createTimetable } from "../../core/model";
import { getMeta, readCollection, setMeta, updateCollectionAtomic } from "../../storage/db";
import {
  buildVaultEnvelope,
  getLastSyncedAt,
  parseVaultEnvelope,
  syncCloudVault,
  VAULT_FORMAT,
} from "../cloudSync";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/cloudSync", () => {
  it("rejects unknown vault formats in parseVaultEnvelope", () => {
    const bad = new TextEncoder().encode(JSON.stringify({ format: "unknown.format", formatVersion: 1, collection: "{}" }));
    expect(() => parseVaultEnvelope(bad)).toThrow("Unknown cloud format");
  });

  it("uploads an onboarded local collection and skips redundant uploads when unchanged", async () => {
    const vaultKey = newKey();
    await updateCollectionAtomic((c) => ({
      ...c,
      profileName: "Dan",
      timetables: c.timetables.map((t) => ({
        ...t,
        timetable: { ...t.timetable, onboarded: true, name: "Term 1" },
      })),
    }));

    // Prevent session rotation call during sync
    await setMeta("session-rotated-at", Date.now());

    let putCount = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/vault" && method === "GET") return emptyResponse(404);
      if (url === "/api/me/vault" && method === "PUT") {
        putCount++;
        return jsonResponse({ rev: 1 }, 200);
      }
      return emptyResponse(404);
    });

    const first = await syncCloudVault("acc-1", vaultKey);
    expect(putCount).toBe(1);
    expect(first.lastSyncedAt).toBeGreaterThan(0);
    expect(await getLastSyncedAt("acc-1")).toBe(first.lastSyncedAt);
    expect(await getMeta<number>("rev_acc-1")).toBe(1);

    // Second sync with unchanged collection & extras should skip PUT
    await syncCloudVault("acc-1", vaultKey);
    expect(putCount).toBe(1);
  });

  it("pulls remote vault into an un-onboarded local collection and retries on 412 conflict", async () => {
    const vaultKey = newKey();
    await setMeta("session-rotated-at", Date.now());

    const remoteCol = createCollection({
      activeId: "remote-1",
      timetables: [
        {
          id: "remote-1",
          timetable: createTimetable({ name: "Cloud Term", onboarded: true }),
          updatedAt: 500,
        },
      ],
      profileName: "Cloud User",
    });
    const env = buildVaultEnvelope(remoteCol, { "own:remote-1": "id|key|tok|1|0" }, { "key:f1": "fk1" }, {});
    expect(env.format).toBe(VAULT_FORMAT);
    const sealed = await seal(new TextEncoder().encode(JSON.stringify(env)), vaultKey);

    let vaultPutAttempts = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/vault" && method === "GET") {
        return bytesResponse(sealed, 200, { "x-tempo-rev": "2" });
      }
      if (url === "/api/me/vault" && method === "PUT") {
        vaultPutAttempts++;
        if (vaultPutAttempts === 1) return emptyResponse(412);
        return jsonResponse({ rev: 3 }, 200);
      }
      return emptyResponse(404);
    });

    const res = await syncCloudVault("acc-2", vaultKey);
    expect(res.changed).toBe(true);
    expect(vaultPutAttempts).toBe(2);
    const local = await readCollection();
    expect(local.timetables.some((t) => t.timetable.name === "Cloud Term")).toBe(true);
    expect(await getMeta<number>("rev_acc-2")).toBe(3);
  });

  it("does not upload when local collection has no onboarded timetables or tombstones", async () => {
    const vaultKey = newKey();
    await setMeta("session-rotated-at", Date.now());

    const fetchSpy = vi.spyOn(globalThis, "fetch").mockResolvedValue(emptyResponse(404));
    const res = await syncCloudVault("acc-empty", vaultKey);
    expect(res.changed).toBe(false);
    expect(res.lastSyncedAt).toBe(0);
    expect(fetchSpy).toHaveBeenCalledTimes(1); // Only GET /me/vault
  });

  it("serializes concurrent syncCloudVault calls via Web Locks so only one POST /me/session/rotate runs", async () => {
    const vaultKey = newKey();
    await setMeta("session-rotated-at", 0);

    const originalLocks = (navigator as unknown as { locks?: LockManager }).locks;
    const lockQueues = new Map<string, Promise<unknown>>();
    const acquiredLocks: string[] = [];
    const request = vi.fn((name: string, callback: () => Promise<unknown>) => {
      acquiredLocks.push(name);
      const prev = lockQueues.get(name) ?? Promise.resolve();
      const next = prev.then(() => callback());
      lockQueues.set(name, next.catch(() => undefined));
      return next;
    });
    Object.defineProperty(navigator, "locks", {
      configurable: true,
      value: { request },
    });

    let rotateCalls = 0;
    vi.spyOn(globalThis, "fetch").mockImplementation(async (input, init) => {
      const url = String(input);
      const method = init?.method ?? "GET";
      if (url === "/api/me/vault" && method === "GET") return emptyResponse(404);
      if (url === "/api/me/session/rotate" && method === "POST") {
        rotateCalls++;
        await new Promise((r) => setTimeout(r, 15));
        return jsonResponse({ cookieSession: true }, 200);
      }
      return emptyResponse(404);
    });

    try {
      await Promise.all([syncCloudVault("acc-lock", vaultKey), syncCloudVault("acc-lock", vaultKey)]);
      expect(rotateCalls).toBe(1);
      expect(acquiredLocks.filter((n) => n === "tempo-cloud-sync")).toHaveLength(2);
      expect(acquiredLocks.filter((n) => n === "tempo-session-rotate")).toHaveLength(1);
    } finally {
      Object.defineProperty(navigator, "locks", {
        configurable: true,
        value: originalLocks,
      });
    }
  });
});
