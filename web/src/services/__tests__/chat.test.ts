import { describe, expect, it, vi } from "vitest";
import { newKey, profileKey, seal, toBase64Url } from "../../core/crypto";
import {
  cacheDecryptedMedia,
  ChatMessage,
  dmThreadId,
  dmThreadKey,
  downloadEphemeralMedia,
  externalMapUrl,
  fetchThreadMessages,
  getCachedDecryptedMedia,
  isVisibleChatMessage,
  messagePreviewText,
  resetMediaCacheForTests,
  resolveActivePins,
  resolvePollResults,
  resolveReactions,
  resolveThreadKey,
  SavedSpotsStore,
  searchPlaces,
  sendThreadMessage,
  uploadEphemeralMedia,
} from "../chat";
import { decryptAndVerifyImage, encryptImageBytes } from "../p2pMedia";
import { BlockedStore, FriendStore, GroupStore } from "../social";
import { bytesResponse, emptyResponse, jsonResponse } from "../../test/httpMock";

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

  it("folds reactions chronologically and hides non-timeline message types", () => {
    const msgs: ChatMessage[] = [
      { id: "m1", threadId: "g1", senderId: "u1", createdAt: 100, payload: { v: 1, type: "text", text: "Hi" } },
      { id: "m2", threadId: "g1", senderId: "u2", createdAt: 110, payload: { v: 1, type: "reaction", text: "", targetMessageId: "m1", emoji: "🔥", reactionAction: "add" } },
      { id: "m3", threadId: "g1", senderId: "u1", createdAt: 120, payload: { v: 1, type: "reaction", text: "", targetMessageId: "m1", emoji: "🔥", reactionAction: "add" } },
      { id: "m4", threadId: "g1", senderId: "u2", createdAt: 130, payload: { v: 1, type: "reaction", text: "", targetMessageId: "m1", emoji: "🔥", reactionAction: "remove" } },
      { id: "m5", threadId: "g1", senderId: "u2", createdAt: 140, payload: { v: 1, type: "reaction", text: "", targetMessageId: "m1", emoji: "👍", reactionAction: "add" } },
      { id: "m6", threadId: "g1", senderId: "u2", createdAt: 150, payload: { v: 1, type: "reaction", text: "", targetMessageId: "m1", emoji: "👍", reactionAction: "remove" } },
      { id: "m7", threadId: "g1", senderId: "u1", createdAt: 160, payload: { v: 1, type: "rtc_signal", text: "", signalId: "s1", signalKind: "offer", signalData: "{}" } },
      { id: "m8", threadId: "g1", senderId: "u1", createdAt: 170, payload: { v: 1, type: "voice", text: "", audioB64: "abc", audioMime: "audio/webm", audioDurationMs: 3200, waveform: [10, 40, 80] } },
      { id: "m9", threadId: "g1", senderId: "u1", createdAt: 180, payload: { v: 1, type: "image", text: "Sunset", mediaId: "id1", mediaKey: "k1" } },
      { id: "m10", threadId: "g1", senderId: "u1", createdAt: 190, payload: { v: 1, type: "free_slot", text: "", freeSlot: { dateIso: "2026-12-31", startMin: 600, endMin: 660, note: "Coffee?" } } },
    ];

    expect(msgs.filter(isVisibleChatMessage).map((m) => m.id)).toEqual(["m1", "m8", "m9", "m10"]);

    const reactions = resolveReactions(msgs);
    expect(reactions.get("m1")?.get("🔥")).toEqual(["u1"]);
    expect(reactions.get("m1")?.has("👍")).toBe(false);
    expect(messagePreviewText(msgs[7])).toContain("Voice message");
    expect(messagePreviewText(msgs[8])).toContain("Sunset");
    expect(messagePreviewText(msgs[9])).toContain("Coffee?");
  });

  it("aggregates single-choice and multi-choice polls accurately", () => {
    const msgs: ChatMessage[] = [
      {
        id: "p1",
        threadId: "g1",
        senderId: "u1",
        createdAt: 100,
        payload: { v: 1, type: "poll", text: "", poll: { id: "poll-single", question: "Where?", options: ["Cafe", "Library"], multi: false } },
      },
      { id: "v1", threadId: "g1", senderId: "u1", createdAt: 110, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-single", pollOptionIndex: 0 } },
      { id: "v2", threadId: "g1", senderId: "u1", createdAt: 120, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-single", pollOptionIndex: 1 } },
      { id: "v3", threadId: "g1", senderId: "u2", createdAt: 130, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-single", pollOptionIndex: 99 } },
      {
        id: "p2",
        threadId: "g1",
        senderId: "u1",
        createdAt: 200,
        payload: { v: 1, type: "poll", text: "", poll: { id: "poll-multi", question: "Days?", options: ["Mon", "Tue", "Wed"], multi: true } },
      },
      { id: "mv1", threadId: "g1", senderId: "u2", createdAt: 210, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-multi", pollOptionIndex: 0 } },
      { id: "mv2", threadId: "g1", senderId: "u2", createdAt: 220, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-multi", pollOptionIndex: 2 } },
      { id: "mv3", threadId: "g1", senderId: "u2", createdAt: 230, payload: { v: 1, type: "poll_vote", text: "", replyToPollId: "poll-multi", pollOptionIndex: 0 } },
    ];

    const results = resolvePollResults(msgs);
    expect(results.get("poll-single")?.optionVoters).toEqual([[], ["u1"]]);
    expect(results.get("poll-single")?.uniqueVoters).toEqual(["u1"]);
    expect(results.get("poll-multi")?.optionVoters).toEqual([[], [], ["u2"]]);
  });

  it("uploads/downloads ephemeral media, verifies encrypted image SHA-256, caches decrypted media, and tracks block/mute", async () => {
    resetMediaCacheForTests();
    const raw = new Uint8Array([10, 20, 30, 40, 50]);
    const bundle = await encryptImageBytes(raw);
    const decrypted = await decryptAndVerifyImage(bundle.encrypted, bundle.mediaKey, bundle.mediaSha256);
    expect(decrypted).toEqual(raw);
    await expect(decryptAndVerifyImage(bundle.encrypted, bundle.mediaKey, "deadbeef")).rejects.toThrow("integrity");

    vi.spyOn(globalThis, "fetch")
      .mockResolvedValueOnce(jsonResponse({ mediaId: "med1234567890123456789", expiresInSec: 900 }, 201))
      .mockResolvedValueOnce(bytesResponse(bundle.encrypted, 200))
      .mockResolvedValueOnce(emptyResponse(404));

    const up = await uploadEphemeralMedia("dm:a:b", bundle.encrypted);
    expect(up.expiresInSec).toBe(900);
    const dl = await downloadEphemeralMedia("dm:a:b", up.mediaId);
    expect(dl).toEqual(bundle.encrypted);
    const missing = await downloadEphemeralMedia("dm:a:b", "missing");
    expect(missing).toBeNull();

    await cacheDecryptedMedia("m-cache-1", raw, "image/webp");
    const cached = await getCachedDecryptedMedia("m-cache-1");
    expect(cached).toEqual({ bytes: raw, mime: "image/webp" });

    await BlockedStore.block("bad-user");
    expect((await BlockedStore.list()).blocked).toContain("bad-user");
    await BlockedStore.toggleMute("dm:a:b");
    expect((await BlockedStore.list()).muted).toContain("dm:a:b");
    await BlockedStore.unblock("bad-user");
    expect((await BlockedStore.list()).blocked).not.toContain("bad-user");
  });
});
