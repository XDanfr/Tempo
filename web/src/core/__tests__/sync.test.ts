import { describe, expect, it } from "vitest";
import { mergeCollections, newKey, open, seal } from "../crypto";
import { createCollection, createTimetable } from "../model";
import { buildVaultEnvelope, parseVaultEnvelope } from "../../services/cloudSync";
import {
  encodeFollowedShare,
  encodeOwnedShare,
  parseFollowedShare,
  parseOwnedShare,
} from "../../services/shareSync";

describe("ShareStore & CloudSync Vault Compatibility", () => {
  it("serializes and parses Android pipe-delimited owned and followed share entries", () => {
    const owned = {
      id: "AbCdEfGhIjKlMnOpQrStUv",
      key: "0123456789abcdef0123456789abcdef0123456789_",
      token: "secret-owner-token-123",
      rooms: true,
      notes: false,
    };
    const encodedOwn = encodeOwnedShare(owned);
    expect(encodedOwn).toBe("AbCdEfGhIjKlMnOpQrStUv|0123456789abcdef0123456789abcdef0123456789_|secret-owner-token-123|1|0");
    expect(parseOwnedShare(encodedOwn)).toEqual(owned);
    expect(parseOwnedShare("malformed")).toBeNull();

    const followed = encodeFollowedShare({ id: owned.id, key: owned.key }, 4);
    expect(followed).toBe(`${owned.id}|${owned.key}|4`);
    expect(parseFollowedShare(followed)).toEqual({
      link: { id: owned.id, key: owned.key },
      rev: 4,
    });
  });

  it("encrypts, decrypts, and merges CloudSync vault envelopes cleanly", async () => {
    const vaultKey = newKey();
    const tt = createTimetable({ name: "College", onboarded: true });
    const col = createCollection({
      activeId: "local",
      timetables: [{ id: "local", timetable: tt, updatedAt: 500 }],
      profileName: "Dan",
    });

    const envelope = buildVaultEnvelope(
      col,
      { "own:local": "id|key|tok|0|0" },
      { "key:acc1": "pk1" },
      { "key:grp1": "gk1" },
    );

    const sealed = await seal(new TextEncoder().encode(JSON.stringify(envelope)), vaultKey);
    const opened = await open(sealed, vaultKey);
    const parsed = parseVaultEnvelope(opened);

    expect(parsed.collection.profileName).toBe("Dan");
    expect(parsed.shares["own:local"]).toBe("id|key|tok|0|0");
    expect(parsed.friends["key:acc1"]).toBe("pk1");
    expect(parsed.groups["key:grp1"]).toBe("gk1");

    const localNewer = createCollection({
      activeId: "local",
      timetables: [{ id: "local", timetable: { ...tt, name: "College Updated" }, updatedAt: 900 }],
      profileName: "Dan",
    });
    const merged = mergeCollections(parsed.collection, localNewer, true);
    expect(merged.timetables[0].timetable.name).toBe("College Updated");
  });
});
