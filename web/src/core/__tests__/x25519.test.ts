import { afterEach, describe, expect, it } from "vitest";
// Shared byte-exact vectors (canonical copy in draft PR #20; this branch
// carries the identical file so web/Android cannot diverge silently).
import vectors from "../../../../docs/crypto-vectors.json";
import {
  __sealToDeterministicForTests,
  __setX25519BackendForTests,
  dmKey,
  fromBase64Url,
  hkdfSha256,
  identityPublicKey,
  identitySeed,
  isSealedWire,
  newKey,
  open,
  openSealed,
  profileKey,
  sealTo,
  toBase64Url,
  x25519Public,
  x25519Shared,
  X25519Backend,
} from "../crypto";

function hex(bytes: Uint8Array): string {
  return Array.from(bytes, (b) => b.toString(16).padStart(2, "0")).join("");
}

function unhex(text: string): Uint8Array {
  const out = new Uint8Array(text.length / 2);
  for (let i = 0; i < out.length; i++) out[i] = parseInt(text.slice(i * 2, i * 2 + 2), 16);
  return out;
}

const backends: X25519Backend[] = ["webcrypto", "noble"];

afterEach(() => __setX25519BackendForTests(null));

describe("shared crypto vectors (docs/crypto-vectors.json)", () => {
  it.each(backends)("RFC 7748 X25519 vectors via %s", async (backend) => {
    __setX25519BackendForTests(backend);
    for (const v of vectors.rfc7748X25519) {
      const out = await x25519Shared(unhex(v.scalar_hex), unhex(v.uCoordinate_hex));
      expect(hex(out)).toBe(v.output_hex);
    }
    const dh = vectors.rfc7748DiffieHellman;
    expect(hex(await x25519Public(unhex(dh.alicePrivateKey_hex)))).toBe(dh.alicePublicKey_hex);
    expect(hex(await x25519Public(unhex(dh.bobPrivateKey_hex)))).toBe(dh.bobPublicKey_hex);
    expect(hex(await x25519Shared(unhex(dh.alicePrivateKey_hex), unhex(dh.bobPublicKey_hex)))).toBe(
      dh.sharedSecret_hex,
    );
    expect(hex(await x25519Shared(unhex(dh.bobPrivateKey_hex), unhex(dh.alicePublicKey_hex)))).toBe(
      dh.sharedSecret_hex,
    );
  });

  it("RFC 5869 HKDF-SHA-256 vectors", async () => {
    for (const v of vectors.rfc5869HkdfSha256) {
      const okm = await hkdfSha256(unhex(v.ikm_hex), unhex(v.salt_hex), unhex(v.info_hex), v.length);
      expect(hex(okm)).toBe(v.okm_hex);
    }
  });

  it.each(backends)("identity derivation via %s", async (backend) => {
    __setX25519BackendForTests(backend);
    for (const v of vectors.identityDerivation) {
      expect(hex(await identitySeed(v.vaultKey_base64url))).toBe(v.identitySeed_hex);
      expect(await identityPublicKey(v.vaultKey_base64url)).toBe(v.identityPublicKey_base64url);
      expect(hex(fromBase64Url(v.identityPublicKey_base64url))).toBe(v.identityPublicKey_hex);
    }
  });

  it("profile key and DM key derivations unchanged", async () => {
    for (const v of vectors.profileKeyDerivation) {
      expect(await profileKey(v.vaultKey_base64url)).toBe(v.profileKey_base64url);
    }
    const dm = vectors.dmKeyDerivation;
    expect(await dmKey(dm.profileKeyAlice_base64url, dm.profileKeyBob_base64url)).toBe(
      dm.dmKey_base64url,
    );
    expect(await dmKey(dm.profileKeyBob_base64url, dm.profileKeyAlice_base64url)).toBe(
      dm.dmKey_base64url,
    );
  });

  it.each(backends)("sealed boxes byte-exact via %s (deterministic hook)", async (backend) => {
    __setX25519BackendForTests(backend);
    const bob = vectors.identityDerivation[1];
    for (const v of vectors.sealedBox) {
      const payload =
        v.kind === "group-key"
          ? {
              v: 1 as const,
              kind: "group-key" as const,
              key: JSON.parse(v.plaintext_utf8).key as string,
              groupId: v.contextId,
            }
          : {
              v: 1 as const,
              kind: "profile-key" as const,
              key: JSON.parse(v.plaintext_utf8).key as string,
            };
      const wire = await __sealToDeterministicForTests(
        v.recipientIdentityPublicKey_base64url,
        payload,
        {
          kind: payload.kind,
          fromAccountId: v.fromAccountId,
          toAccountId: v.toAccountId,
          contextId: v.contextId,
        },
        unhex(v.ephemeralSeed_hex),
        unhex(v.iv_hex),
      );
      expect(wire).toBe(v.wire);
      // And Bob opens it back to the exact payload.
      const opened = await openSealed(await identitySeed(bob.vaultKey_base64url), wire, {
        kind: payload.kind,
        fromAccountId: v.fromAccountId,
        toAccountId: v.toAccountId,
        contextId: v.contextId,
      });
      expect(opened).toEqual(payload);
    }
  });

  it("legacy invite payload opens with the profile key, and is not x1.", async () => {
    const legacy = vectors.legacySeal;
    expect(isSealedWire(legacy.blob_base64url)).toBe(false);
    const plain = await open(
      fromBase64Url(legacy.blob_base64url),
      legacy.sealingKeyProfileKeyBob_base64url,
    );
    expect(new TextDecoder().decode(plain)).toBe(legacy.plaintext_utf8);
    for (const v of vectors.sealedBox) expect(isSealedWire(v.wire)).toBe(true);
    expect(isSealedWire("")).toBe(false);
    expect(isSealedWire(null)).toBe(false);
  });
});

describe("sealed box behaviour", () => {
  it.each(backends)("round-trips profile and group keys via %s, identical wire shape", async (backend) => {
    __setX25519BackendForTests(backend);
    const bobVault = newKey();
    const bobPub = await identityPublicKey(bobVault);
    const bobSeed = await identitySeed(bobVault);
    const key = newKey();

    const profileWire = await sealTo(
      bobPub,
      { v: 1, kind: "profile-key", key },
      { kind: "profile-key", fromAccountId: "alice", toAccountId: "bob", contextId: "" },
    );
    expect(profileWire.startsWith("x1.")).toBe(true);
    expect(profileWire.length).toBeLessThanOrEqual(300);
    await expect(
      openSealed(bobSeed, profileWire, {
        kind: "profile-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "",
      }),
    ).resolves.toEqual({ v: 1, kind: "profile-key", key });

    const groupWire = await sealTo(
      bobPub,
      { v: 1, kind: "group-key", key, groupId: "g1" },
      { kind: "group-key", fromAccountId: "alice", toAccountId: "bob", contextId: "g1" },
    );
    await expect(
      openSealed(bobSeed, groupWire, {
        kind: "group-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "g1",
      }),
    ).resolves.toEqual({ v: 1, kind: "group-key", key, groupId: "g1" });
  });

  it("rejects AAD mismatch: wrong kind, swapped parties, wrong groupId", async () => {
    const bobVault = newKey();
    const bobPub = await identityPublicKey(bobVault);
    const bobSeed = await identitySeed(bobVault);
    const wire = await sealTo(
      bobPub,
      { v: 1, kind: "group-key", key: newKey(), groupId: "g1" },
      { kind: "group-key", fromAccountId: "alice", toAccountId: "bob", contextId: "g1" },
    );
    await expect(
      openSealed(bobSeed, wire, {
        kind: "group-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "g2",
      }),
    ).rejects.toThrow();
    await expect(
      openSealed(bobSeed, wire, {
        kind: "profile-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "",
      }),
    ).rejects.toThrow();
    await expect(
      openSealed(bobSeed, wire, {
        kind: "group-key",
        fromAccountId: "bob",
        toAccountId: "alice",
        contextId: "g1",
      }),
    ).rejects.toThrow();
    // Wrong recipient seed (Alice opening Bob's box).
    const aliceSeed = await identitySeed(newKey());
    await expect(
      openSealed(aliceSeed, wire, {
        kind: "group-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "g1",
      }),
    ).rejects.toThrow();
    // Tampered blob.
    const blob = fromBase64Url(wire.slice(3));
    blob[blob.length - 1] ^= 0xff;
    await expect(
      openSealed(bobSeed, `x1.${toBase64Url(blob)}`, {
        kind: "group-key",
        fromAccountId: "alice",
        toAccountId: "bob",
        contextId: "g1",
      }),
    ).rejects.toThrow();
  });

  it.each(backends)("rejects small-order / all-zero peer keys via %s", async (backend) => {
    __setX25519BackendForTests(backend);
    const seed = await identitySeed(newKey());
    for (const v of vectors.negativeCases.filter((c) => c.peerPublicKey_hex)) {
      await expect(x25519Shared(seed, unhex(v.peerPublicKey_hex!))).rejects.toThrow();
      await expect(
        sealTo(
          toBase64Url(unhex(v.peerPublicKey_hex!)),
          { v: 1, kind: "profile-key", key: newKey() },
          { kind: "profile-key", fromAccountId: "alice", toAccountId: "bob", contextId: "" },
        ),
      ).rejects.toThrow();
    }
  });

  it("forced noble and WebCrypto produce identical deterministic output", async () => {
    const bobPub = await identityPublicKey(newKey());
    const payload = { v: 1 as const, kind: "profile-key" as const, key: newKey() };
    const ctx = {
      kind: "profile-key" as const,
      fromAccountId: "alice",
      toAccountId: "bob",
      contextId: "",
    };
    const eph = new Uint8Array(32).fill(9);
    const iv = new Uint8Array(12).fill(3);
    __setX25519BackendForTests("webcrypto");
    const viaWebCrypto = await __sealToDeterministicForTests(bobPub, payload, ctx, eph, iv);
    __setX25519BackendForTests("noble");
    const viaNoble = await __sealToDeterministicForTests(bobPub, payload, ctx, eph, iv);
    expect(viaNoble).toBe(viaWebCrypto);
  });
});
