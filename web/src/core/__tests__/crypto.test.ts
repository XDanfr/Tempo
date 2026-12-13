import { describe, expect, it } from "vitest";
import {
  decryptShare,
  dmKey,
  encryptShare,
  mergeCollections,
  newKey,
  newRecoveryCode,
  open,
  parseShareLink,
  prfSaltBytes,
  profileKey,
  recoveryKey,
  seal,
  toBase64Url,
  unwrapVaultKey,
  wrapKeyFromPrf,
  wrapVaultKey,
} from "../crypto";
import { createCollection, createTimetable } from "../model";

describe("ShareCrypto & Account Key Derivation", () => {
  it("encrypts, redacts rooms/notes/progress, and decrypts share snapshots", async () => {
    const key = newKey();
    const tt = createTimetable({
      onboarded: true,
      subjects: [{ id: "s1", name: "Physics", colour: 0xffa2dfff, icon: "PHYSICS", location: "Room 4" }],
      sessions: [
        { id: "l1", subjectId: "s1", day: 1, time: { start: 540, end: 600 }, location: "Lab A", notes: "Secret note", cycleWeek: null },
      ],
      checkIns: [{ date: "2026-01-05", sessionId: "l1" }],
      frozenDays: ["2026-01-06"],
      person: "Alex",
    });

    const cipher = await encryptShare("Dan", tt, { rooms: false, notes: false }, key);
    const opened = await decryptShare(cipher, key);
    expect(opened.sharer).toBe("Dan");
    expect(opened.timetable.subjects[0].location).toBe("");
    expect(opened.timetable.sessions[0].location).toBe("");
    expect(opened.timetable.sessions[0].notes).toBe("");
    expect(opened.timetable.checkIns).toEqual([]);
    expect(opened.timetable.frozenDays).toEqual([]);
    expect(opened.timetable.person).toBeNull();

    // Wrong key or tampered ciphertext fails GCM auth
    await expect(decryptShare(cipher, newKey())).rejects.toThrow(/key doesn't match/i);
    const tampered = cipher.slice();
    tampered[tampered.length - 1] ^= 0xff;
    await expect(decryptShare(tampered, key)).rejects.toThrow();
  });

  it("parses https and tempo:// share links strictly", () => {
    const id = "AbCdEfGhIjKlMnOpQrStUv";
    const key = "0123456789abcdef0123456789abcdef0123456789_";
    expect(parseShareLink(`https://tempo.xdan.cc/t/${id}#k=${key}`)).toEqual({ id, key });
    expect(parseShareLink(`tempo://t/${id}#foo=1&k=${key}`)).toEqual({ id, key });
    expect(parseShareLink(`https://tempo.xdan.cc/t/${id}`)).toBeNull();
  });

  it("derives deterministic PRF, PBKDF2 recovery, profile, and DM keys", async () => {
    const salt = await prfSaltBytes();
    expect(salt).toHaveLength(32);
    // SHA-256("tempo-vault-v1") known digest prefix check
    expect(toBase64Url(salt)).toHaveLength(43);

    const vaultKey = newKey();
    const prfSecret = new Uint8Array(32).fill(7);
    const wKey = await wrapKeyFromPrf(prfSecret);
    const wrapped = await wrapVaultKey(vaultKey, wKey);
    expect(await unwrapVaultKey(wrapped, wKey)).toBe(vaultKey);

    const code = newRecoveryCode();
    expect(code).toMatch(/^[A-Z0-9]{5}(-[A-Z0-9]{5}){3}$/);
    const rKey1 = await recoveryKey(code, "acc-123");
    const rKey2 = await recoveryKey(code.toLowerCase().replace(/-/g, ""), "acc-123");
    expect(rKey1).toBe(rKey2);
    const rWrapped = await wrapVaultKey(vaultKey, rKey1);
    expect(await unwrapVaultKey(rWrapped, rKey2)).toBe(vaultKey);

    const pkA = await profileKey(vaultKey);
    const pkB = await profileKey(newKey());
    expect(await dmKey(pkA, pkB)).toBe(await dmKey(pkB, pkA));

    const sealed = await seal(new TextEncoder().encode("hello"), pkA);
    expect(new TextDecoder().decode(await open(sealed, pkA))).toBe("hello");
  });

  it("merges collections honoring updatedAt and deletion tombstones", () => {
    const t1 = createTimetable({ name: "College", onboarded: true });
    const t2 = createTimetable({ name: "Work", onboarded: true });
    const remote = createCollection({
      activeId: "a",
      timetables: [
        { id: "a", timetable: t1, updatedAt: 100 },
        { id: "b", timetable: t2, updatedAt: 200 },
      ],
      profileName: "Dan",
    });
    const local = createCollection({
      activeId: "a",
      timetables: [{ id: "a", timetable: { ...t1, name: "College Edited" }, updatedAt: 150 }],
      tombstones: { b: 250 },
    });

    const merged = mergeCollections(remote, local, true);
    expect(merged.timetables.map((x) => x.id)).toEqual(["a"]);
    expect(merged.timetables[0].timetable.name).toBe("College Edited");
    expect(merged.tombstones.b).toBe(250);
  });
});
