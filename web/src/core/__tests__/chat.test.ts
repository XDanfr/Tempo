import { describe, expect, it } from "vitest";
import { fromBase64Url, newKey, open, profileKey, seal, toBase64Url } from "../crypto";
import { ChatMessage, dmThreadId, dmThreadKey, mergeChatMessages, resolveActivePins } from "../../services/chat";

describe("E2EE Chat, DM Keys & Active Pins", () => {
  it("generates deterministic sorted DM thread IDs and symmetric DM keys", async () => {
    expect(dmThreadId("accB", "accA")).toBe("dm:accA:accB");
    expect(dmThreadId("accA", "accB")).toBe("dm:accA:accB");

    const vaultA = newKey();
    const vaultB = newKey();
    const pkA = await profileKey(vaultA);
    const pkB = await profileKey(vaultB);

    expect(await dmThreadKey(vaultA, pkB)).toBe(await dmThreadKey(vaultB, pkA));
  });

  it("encrypts/decrypts chat payloads and folds RSVPs & pin_clear into activePins", async () => {
    const groupKey = newKey();
    const payload = { v: 1, type: "text" as const, text: "Meet at Tesco?" };
    const sealed = toBase64Url(await seal(new TextEncoder().encode(JSON.stringify(payload)), groupKey));
    const opened = JSON.parse(new TextDecoder().decode(await open(fromBase64Url(sealed), groupKey)));
    expect(opened.text).toBe("Meet at Tesco?");

    const now = 1_700_000_000_000;
    const msgs: ChatMessage[] = [
      {
        id: "m1",
        threadId: "g1",
        senderId: "u1",
        createdAt: 100,
        payload: {
          v: 1,
          type: "pin",
          text: "Tesco",
          pin: { id: "p1", name: "Tesco Express", latitude: 51.5, longitude: -0.1, untilEpochMs: now + 60_000 },
        },
      },
      {
        id: "m2",
        threadId: "g1",
        senderId: "u2",
        createdAt: 110,
        payload: { v: 1, type: "rsvp", text: "", replyToPinId: "p1", rsvp: "maybe" },
      },
      {
        id: "m3",
        threadId: "g1",
        senderId: "u2",
        createdAt: 120,
        payload: { v: 1, type: "rsvp", text: "", replyToPinId: "p1", rsvp: "on_my_way" },
      },
      {
        id: "m4",
        threadId: "g1",
        senderId: "u3",
        createdAt: 130,
        payload: {
          v: 1,
          type: "pin",
          text: "Library",
          pin: { id: "p2", name: "Library", untilEpochMs: now + 60_000 },
        },
      },
      {
        id: "m5",
        threadId: "g1",
        senderId: "u3",
        createdAt: 140,
        payload: { v: 1, type: "pin_clear", text: "", replyToPinId: "p2" },
      },
    ];

    const active = resolveActivePins(msgs, now);
    expect(active).toHaveLength(1);
    expect(active[0].pin.id).toBe("p1");
    expect(active[0].goingIds).toEqual(["u1", "u2"]);
    expect(active[0].maybeIds).toEqual([]);
  });

  it("merges poll results into UI state without dropping optimistic sends", () => {
    const msg = (id: string, createdAt: number): ChatMessage => ({
      id,
      threadId: "dm:a:b",
      senderId: "a",
      createdAt,
      payload: { v: 1, type: "text", text: id },
    });
    // Poll started before the optimistic send landed: its result lacks m2.
    const uiState = [msg("m1", 100), msg("m2", 200)];
    const pollResult = [msg("m1", 100)];
    expect(mergeChatMessages(uiState, pollResult).map((m) => m.id)).toEqual(["m1", "m2"]);
    // Next poll brings the reply; union is deduped and ordered.
    const nextPoll = [msg("m1", 100), msg("m2", 200), msg("m3", 300)];
    expect(mergeChatMessages(uiState, nextPoll).map((m) => m.id)).toEqual(["m1", "m2", "m3"]);
    expect(mergeChatMessages([], nextPoll)).toBe(nextPoll);
    expect(mergeChatMessages(uiState, [])).toBe(uiState);
  });
});
