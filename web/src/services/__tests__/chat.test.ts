import { describe, expect, it, vi } from "vitest";
import { newKey, profileKey, seal, toBase64Url } from "../../core/crypto";
import {
  ChatMessage,
  dmThreadId,
  dmThreadKey,
  externalMapUrl,
  fetchThreadMessages,
  resolveActivePins,
  resolveThreadKey,
  SavedSpotsStore,
  searchPlaces,
  sendThreadMessage,
} from "../chat";
import { FriendStore, GroupStore } from "../social";
import { emptyResponse, jsonResponse } from "../../test/httpMock";

describe("services/chat", () => {
  it("derives symmetric DM thread IDs and thread keys for DM and group threads", async () => {
    expect(dmThreadId("acc-b", "acc-a")).toBe("dm:acc-a:acc-b");
    expect(dmThreadId("acc-a", "acc-b")).toBe("dm:acc-a:acc-b");

    const vaultA = newKey();
    const vaultB = newKey();
    const profA = await profileKey(vaultA);
    const profB = await profileKey(vaultB);

    const keyAB = await dmThreadKey(vaultA, profB);
    const keyBA = await dmThreadKey(vaultB, profA);
    expect(keyAB).toBe(keyBA);

    await FriendStore.saveKey("acc-b", profB);
    expect(await resolveThreadKey("acc-a", vaultA, "dm:acc-a:acc-b")).toBe(keyAB);
    expect(await resolveThreadKey("acc-a", null, "dm:acc-a:acc-b")).toBeNull();

    await GroupStore.saveKey("grp-1", "group-secret-key");
    expect(await resolveThreadKey("acc-a", vaultA, "grp-1")).toBe("group-secret-key");
  });

  it("encrypts sent messages and fetches/decrypts with ETag 304 caching", async () => {
    const threadKey = newKey();
    const msg1Blob = toBase64Url(
      await seal(new TextEncoder().encode(JSON.stringify({ v: 1, type: "text", text: "Hello!" })), threadKey),
    );

    const fetchSpy = vi
      .spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse(
          {
            messages: [
              { id: "m1", senderId: "acc-a", bodyBlob: msg1Blob, createdAt: 1000 },
              { id: "m-bad", senderId: "acc-b", bodyBlob: "not-valid-cipher", createdAt: 1005 },
            ],
          },
          200,
          { etag: '"v1"' },
        ),
      )
      .mockResolvedValueOnce(emptyResponse(304))
      .mockResolvedValueOnce(jsonResponse({ id: "m2", senderId: "acc-a", createdAt: 2000 }, 201));

    const first = await fetchThreadMessages("grp-1", threadKey, []);
    expect(first).toHaveLength(1);
    expect(first[0].payload.text).toBe("Hello!");

    // 304 returns cached array without modification
    const cached = await fetchThreadMessages("grp-1", threadKey, []);
    expect(cached).toEqual([]);
    const secondHeaders = fetchSpy.mock.calls[1][1]?.headers as Headers;
    expect(secondHeaders.get("If-None-Match")).toBe('"v1"');

    const sent = await sendThreadMessage("grp-1", threadKey, { v: 1, type: "text", text: "On my way" });
    expect(sent).toMatchObject({ id: "m2", threadId: "grp-1", senderId: "acc-a", createdAt: 2000 });
  });

  it("aggregates active pins, RSVPs, expirations, and clears", () => {
    const now = 10_000;
    const msgs: ChatMessage[] = [
      {
        id: "m1",
        threadId: "grp-1",
        senderId: "u1",
        createdAt: 1000,
        payload: {
          v: 1,
          type: "pin",
          text: "Meet at Cafe",
          pin: { id: "p1", name: "Library Cafe", untilEpochMs: now + 60_000 },
        },
      },
      {
        id: "m2",
        threadId: "grp-1",
        senderId: "u2",
        createdAt: 1100,
        payload: { v: 1, type: "rsvp", text: "", replyToPinId: "p1", rsvp: "maybe" },
      },
      {
        id: "m3",
        threadId: "grp-1",
        senderId: "u2",
        createdAt: 1200,
        payload: { v: 1, type: "rsvp", text: "", replyToPinId: "p1", rsvp: "on_my_way" },
      },
      {
        id: "m4",
        threadId: "grp-1",
        senderId: "u3",
        createdAt: 1300,
        payload: { v: 1, type: "rsvp", text: "", replyToPinId: "p1", rsvp: "cant_go" },
      },
      {
        id: "m5",
        threadId: "grp-1",
        senderId: "u1",
        createdAt: 1400,
        payload: {
          v: 1,
          type: "pin",
          text: "Expired",
          pin: { id: "p-expired", name: "Old Spot", untilEpochMs: now - 1 },
        },
      },
      {
        id: "m6",
        threadId: "grp-1",
        senderId: "u1",
        createdAt: 1500,
        payload: {
          v: 1,
          type: "pin",
          text: "Cleared",
          pin: { id: "p-cleared", name: "Cancelled Spot", untilEpochMs: now + 60_000 },
        },
      },
      {
        id: "m7",
        threadId: "grp-1",
        senderId: "u1",
        createdAt: 1600,
        payload: { v: 1, type: "pin_clear", text: "", replyToPinId: "p-cleared" },
      },
    ];

    const active = resolveActivePins(msgs, now);
    expect(active).toHaveLength(1);
    expect(active[0].pin.id).toBe("p1");
    expect(active[0].goingIds.sort()).toEqual(["u1", "u2"]);
    expect(active[0].cantGoIds).toEqual(["u3"]);
    expect(active[0].maybeIds).toEqual([]);
  });

  it("searches places via Photon with Nominatim fallback and manages SavedSpotsStore", async () => {
    expect(await searchPlaces("a")).toEqual([]);

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(
        jsonResponse({
          features: [
            {
              geometry: { coordinates: [-0.12, 51.51] },
              properties: { osm_id: 42, name: "Cafe Nero", street: "High St", city: "London" },
            },
          ],
        }),
      )
      .mockRejectedValueOnce(new Error("Photon down"))
      .mockResolvedValueOnce(
        jsonResponse([{ display_name: "Central Library, Main Rd, London", lat: "51.52", lon: "-0.13" }]),
      );

    const photonRes = await searchPlaces("Cafe");
    expect(photonRes).toHaveLength(1);
    expect(photonRes[0]).toMatchObject({ name: "Cafe Nero", latitude: 51.51, longitude: -0.12 });

    const nomRes = await searchPlaces("Library");
    expect(nomRes).toHaveLength(1);
    expect(nomRes[0]).toMatchObject({ name: "Central Library", latitude: 51.52, longitude: -0.13 });

    await SavedSpotsStore.save(photonRes[0]);
    expect(await SavedSpotsStore.list()).toHaveLength(1);
    await SavedSpotsStore.remove(photonRes[0].id);
    expect(await SavedSpotsStore.list()).toEqual([]);

    expect(externalMapUrl(51.5, -0.1, "Park")).toContain("51.5");
  });
});
