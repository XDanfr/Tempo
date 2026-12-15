#!/usr/bin/env node
/**
 * Regenerates docs/crypto-vectors.json — the shared cross-platform test
 * vectors for Tempo's X25519 identity keys and sealed-box key wraps
 * (implementation plan §5.1/§5.2/§11, Phase 0).
 *
 * Usage:  node docs/crypto-vectors.generate.mjs
 *
 * Node built-ins only (node:crypto / OpenSSL). Every value in the fixture is
 * a fixed, published test value — never use any of these keys for real data.
 * The RFC 7748 / RFC 5869 entries are asserted against the RFCs' printed
 * outputs, so a broken local crypto stack fails loudly instead of silently
 * regenerating wrong vectors. The Tempo-specific values were additionally
 * cross-checked byte-for-byte against @noble/curves + @noble/hashes +
 * @noble/ciphers (the planned web fallback stack) when first generated;
 * Android asserts the same file in core/data unit tests.
 */
import { createCipheriv, createHash, createHmac, createPrivateKey, createPublicKey, diffieHellman, hkdfSync } from "node:crypto";
import { writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const hex = (buf) => Buffer.from(buf).toString("hex");
const unhex = (s) => Buffer.from(s, "hex");
const b64url = (buf) => Buffer.from(buf).toString("base64url");
const utf8 = (s) => Buffer.from(s, "utf8");
const seq = (start, len) => Buffer.from(Array.from({ length: len }, (_, i) => start + i));
const sha256 = (buf) => createHash("sha256").update(buf).digest();

function assertEqual(actual, expected, label) {
  if (actual !== expected) throw new Error(`${label}: got ${actual}, expected ${expected}`);
}

// ---- X25519 raw-seed API via OpenSSL (PKCS#8 / SPKI DER prefixes) ----
const PKCS8_PREFIX = unhex("302e020100300506032b656e04220420");
const SPKI_PREFIX = unhex("302a300506032b656e032100");
const priv = (seed) => createPrivateKey({ key: Buffer.concat([PKCS8_PREFIX, seed]), format: "der", type: "pkcs8" });
const pub = (raw) => createPublicKey({ key: Buffer.concat([SPKI_PREFIX, raw]), format: "der", type: "spki" });
const x25519Public = (seed) =>
  createPublicKey(priv(seed)).export({ format: "der", type: "spki" }).subarray(SPKI_PREFIX.length);
const x25519Shared = (seed, peerPub) => diffieHellman({ privateKey: priv(seed), publicKey: pub(peerPub) });

// ---- HKDF-SHA-256 (manual, as both clients will implement it) + PRK ----
function hkdfManual(ikm, salt, info, length) {
  const effectiveSalt = salt.length === 0 ? Buffer.alloc(32) : salt;
  const prk = createHmac("sha256", effectiveSalt).update(ikm).digest();
  const blocks = [];
  let t = Buffer.alloc(0);
  for (let i = 1; blocks.reduce((n, b) => n + b.length, 0) < length; i++) {
    t = createHmac("sha256", prk).update(Buffer.concat([t, info, Buffer.from([i])])).digest();
    blocks.push(t);
  }
  return { prk, okm: Buffer.concat(blocks).subarray(0, length) };
}
function hkdf(ikm, salt, info, length) {
  const manual = hkdfManual(ikm, salt, info, length);
  // Node's built-in HKDF must agree with the manual construction.
  assertEqual(hex(Buffer.from(hkdfSync("sha256", ikm, salt, info, length))), hex(manual.okm), "hkdfSync vs manual");
  return manual;
}

// ---- AES-256-GCM, Tempo wire form: iv || ciphertext || tag(16) ----
function aesGcmSeal(key, iv, plaintext, aad) {
  const cipher = createCipheriv("aes-256-gcm", key, iv);
  if (aad) cipher.setAAD(aad);
  const ct = Buffer.concat([cipher.update(plaintext), cipher.final()]);
  return Buffer.concat([iv, ct, cipher.getAuthTag()]);
}

// ---- Fixed test inputs (published test values only) ----
const vaultKeyAlice = seq(0x00, 32); // 00 01 … 1f
const vaultKeyBob = seq(0x20, 32); //   20 21 … 3f
const groupKey = seq(0x40, 32); //      40 41 … 5f
const ALICE = "test-account-alice";
const BOB = "test-account-bob";
const GROUP_ID = "test-group-1";

// ---- Existing derivations (must not change) ----
const profileKeyOf = (vaultKeyBytes) => sha256(utf8(b64url(vaultKeyBytes) + "tempo-profile"));
const profileKeyAlice = profileKeyOf(vaultKeyAlice);
const profileKeyBob = profileKeyOf(vaultKeyBob);
const sortedProfileKeys = [b64url(profileKeyAlice), b64url(profileKeyBob)].sort();
const dmMaterial = `tempo-dm-v1:${sortedProfileKeys[0]}:${sortedProfileKeys[1]}`;
const dmKey = sha256(utf8(dmMaterial));

// ---- Identity derivation (plan §5.1) ----
const identityOf = (vaultKeyBytes) => {
  const seed = sha256(Buffer.concat([utf8("tempo-identity-v1:"), vaultKeyBytes]));
  return { seed, publicKey: x25519Public(seed) };
};
const identityAlice = identityOf(vaultKeyAlice);
const identityBob = identityOf(vaultKeyBob);

// ---- Sealed box (plan §5.2), deterministic test hook: fixed ephemeral + IV ----
function sealedBox({ kind, fromAccountId, toAccountId, contextId, keyBase64url, groupId, recipientIdentity, ephemeralSeed, iv }) {
  const ephemeralPublicKey = x25519Public(ephemeralSeed);
  const sharedSecret = x25519Shared(ephemeralSeed, recipientIdentity.publicKey);
  if (sharedSecret.every((b) => b === 0)) throw new Error("all-zero shared secret");
  // The recipient must derive the identical secret from the ephemeral key.
  assertEqual(hex(x25519Shared(recipientIdentity.seed, ephemeralPublicKey)), hex(sharedSecret), "sealed-box shared secret symmetry");
  const salt = Buffer.concat([ephemeralPublicKey, recipientIdentity.publicKey]);
  const info = utf8("tempo-seal-v1");
  const { okm: derivedKey } = hkdf(sharedSecret, salt, info, 32);
  const aad = utf8(`tempo-seal-v1|${kind}|${fromAccountId}|${toAccountId}|${contextId}`);
  const plaintextObject = groupId
    ? { v: 1, kind, key: keyBase64url, groupId }
    : { v: 1, kind, key: keyBase64url };
  const plaintext = utf8(JSON.stringify(plaintextObject));
  const body = aesGcmSeal(derivedKey, iv, plaintext, aad);
  const blob = Buffer.concat([Buffer.from([0x01]), ephemeralPublicKey, body]);
  return {
    name: `sealed-box-${kind}`,
    kind,
    fromAccountId,
    toAccountId,
    contextId,
    recipientIdentityPublicKey_hex: hex(recipientIdentity.publicKey),
    recipientIdentityPublicKey_base64url: b64url(recipientIdentity.publicKey),
    ephemeralSeed_hex: hex(ephemeralSeed),
    ephemeralPublicKey_hex: hex(ephemeralPublicKey),
    sharedSecret_hex: hex(sharedSecret),
    hkdfSalt_hex: hex(salt),
    hkdfInfo_utf8: "tempo-seal-v1",
    derivedKey_hex: hex(derivedKey),
    aad_utf8: aad.toString("utf8"),
    plaintext_utf8: plaintext.toString("utf8"),
    iv_hex: hex(iv),
    body_hex: hex(body),
    blob_hex: hex(blob),
    blob_base64url: b64url(blob),
    wire: `x1.${b64url(blob)}`,
  };
}

const sealedProfileKey = sealedBox({
  kind: "profile-key",
  fromAccountId: ALICE,
  toAccountId: BOB,
  contextId: "",
  keyBase64url: b64url(profileKeyAlice),
  recipientIdentity: identityBob,
  ephemeralSeed: seq(0xa0, 32),
  iv: seq(0x00, 12),
});
const sealedGroupKey = sealedBox({
  kind: "group-key",
  fromAccountId: ALICE,
  toAccountId: BOB,
  contextId: GROUP_ID,
  keyBase64url: b64url(groupKey),
  groupId: GROUP_ID,
  recipientIdentity: identityBob,
  ephemeralSeed: seq(0xc0, 32),
  iv: seq(0x10, 12),
});

// ---- Legacy symmetric seal (invite-link friend request payload) ----
// Requester seals UTF-8 of their own profile key (base64url text) under the
// inviter's profile key. Production IV is random; the vector fixes it.
const legacyIv = seq(0x20, 12);
const legacyPlaintext = utf8(b64url(profileKeyAlice));
const legacyBlob = aesGcmSeal(profileKeyBob, legacyIv, legacyPlaintext, null);

// ---- RFC vectors, asserted against the printed RFC outputs ----
const rfc7748 = [
  {
    name: "rfc7748-5.2-vector-1",
    scalar_hex: "a546e36bf0527c9d3b16154b82465edd62144c0ac1fc5a18506a2244ba449ac4",
    uCoordinate_hex: "e6db6867583030db3594c1a424b15f7c726624ec26b3353b10a903a6d0ab1c4c",
    output_hex: "c3da55379de9c6908e94ea4df28d084f32eccf03491c71f754b4075577a28552",
  },
  {
    name: "rfc7748-5.2-vector-2",
    scalar_hex: "4b66e9d4d1b4673c5ad22691957d6af5c11b6421e0ea01d42ca4169e7918ba0d",
    uCoordinate_hex: "e5210f12786811d3f4b7959d0538ae2c31dbe7106fc03c3efc4cd549c715a493",
    output_hex: "95cbde9476e8907d7aade45cb4b873f88b595a68799fa152e6f8f7647aac7957",
  },
];
for (const v of rfc7748) {
  assertEqual(hex(x25519Shared(unhex(v.scalar_hex), unhex(v.uCoordinate_hex))), v.output_hex, v.name);
}
const aliceBob = {
  name: "rfc7748-6.1-alice-bob",
  alicePrivateKey_hex: "77076d0a7318a57d3c16c17251b26645df4c2f87ebc0992ab177fba51db92c2a",
  alicePublicKey_hex: "8520f0098930a754748b7ddcb43ef75a0dbf3a0d26381af4eba4a98eaa9b4e6a",
  bobPrivateKey_hex: "5dab087e624a8a4b79e17f8b83800ee66f3bb1292618b6fd1c2f8b27ff88e0eb",
  bobPublicKey_hex: "de9edb7d7b7dc1b4d35b61c2ece435373f8343c85b78674dadfc7e146f882b4f",
  sharedSecret_hex: "4a5d9d5ba4ce2de1728e3bf480350f25e07e21c947d19e3376f09b3c1e161742",
};
assertEqual(hex(x25519Public(unhex(aliceBob.alicePrivateKey_hex))), aliceBob.alicePublicKey_hex, "alice public");
assertEqual(hex(x25519Public(unhex(aliceBob.bobPrivateKey_hex))), aliceBob.bobPublicKey_hex, "bob public");
assertEqual(hex(x25519Shared(unhex(aliceBob.alicePrivateKey_hex), unhex(aliceBob.bobPublicKey_hex))), aliceBob.sharedSecret_hex, "alice shared");
assertEqual(hex(x25519Shared(unhex(aliceBob.bobPrivateKey_hex), unhex(aliceBob.alicePublicKey_hex))), aliceBob.sharedSecret_hex, "bob shared");

const rfc5869 = [
  {
    name: "rfc5869-a.1-test-case-1",
    ikm_hex: "0b".repeat(22),
    salt_hex: "000102030405060708090a0b0c",
    info_hex: "f0f1f2f3f4f5f6f7f8f9",
    length: 42,
    prk_hex: "077709362c2e32df0ddc3f0dc47bba6390b6c73bb50f9c3122ec844ad7c2b3e5",
    okm_hex: "3cb25f25faacd57a90434f64d0362f2a2d2d0a90cf1a5a4c5db02d56ecc4c5bf34007208d5b887185865",
  },
  {
    name: "rfc5869-a.2-test-case-2",
    ikm_hex: hex(seq(0x00, 80)),
    salt_hex: hex(seq(0x60, 80)),
    info_hex: hex(seq(0xb0, 80)),
    length: 82,
    prk_hex: "06a6b88c5853361a06104c9ceb35b45cef760014904671014a193f40c15fc244",
    okm_hex:
      "b11e398dc80327a1c8e7f78c596a49344f012eda2d4efad8a050cc4c19afa97c59045a99cac7827271cb41c65e590e09da3275600c2f09b8367793a9aca3db71cc30c58179ec3e87c14c01d5c1f3434f1d87",
  },
  {
    name: "rfc5869-a.3-test-case-3-zero-salt-info",
    ikm_hex: "0b".repeat(22),
    salt_hex: "",
    info_hex: "",
    length: 42,
    prk_hex: "19ef24a32c717b167f33a91d6f648bdf96596776afdb6377ac434c1c293ccb04",
    okm_hex: "8da4e775a563c18f715f802a063c5a31b8a11f5c5ee1879ec3454e5f3c738d2d9d201395faa4b61a96c8",
  },
];
for (const v of rfc5869) {
  const { prk, okm } = hkdf(unhex(v.ikm_hex), unhex(v.salt_hex), unhex(v.info_hex), v.length);
  assertEqual(hex(prk), v.prk_hex, `${v.name} prk`);
  assertEqual(hex(okm), v.okm_hex, `${v.name} okm`);
}

const fixture = {
  format: "tempo-crypto-vectors",
  version: 1,
  warning:
    "TEST VECTORS ONLY. Every key in this file is a fixed, published test value. Never use any of them for real accounts, vaults, profiles, groups or messages.",
  purpose:
    "Byte-exact shared vectors for Tempo's X25519 identity keys and sealed-box key wraps (Phase 0). Web (WebCrypto + @noble/curves fallback) and Android (Bouncy Castle lightweight) test suites must both assert against this file so any byte-order, clamping, HKDF or AAD divergence fails CI on one side or the other.",
  encodings:
    "Field suffixes state the encoding: _hex is lowercase hex, _base64url is unpadded base64url (RFC 4648 §5, as used on the wire), _utf8 is the literal string whose UTF-8 bytes are the input. All byte strings are in wire order (X25519 keys/seeds are little-endian encodings per RFC 7748; no reversal anywhere).",
  constructions: {
    identityKey:
      "identitySeed = SHA-256(UTF8(\"tempo-identity-v1:\") || vaultKeyBytes); identityPublicKey = X25519(identitySeed, basepoint u=9). vaultKeyBytes is the base64url-decoded 32-byte vault key. The seed is not pre-clamped; clamping happens inside X25519 (RFC 7748).",
    sealedBox:
      "ephemeralPublicKey = X25519(ephemeralSeed, basepoint); sharedSecret = X25519(ephemeralSeed, recipientIdentityPublicKey), rejected if all zero; derivedKey = HKDF-SHA-256(ikm=sharedSecret, salt=ephemeralPublicKey || recipientIdentityPublicKey, info=UTF8(\"tempo-seal-v1\"), L=32); body = AES-256-GCM(derivedKey, iv, plaintext, aad) in wire form iv || ciphertext || tag(16); blob = 0x01 || ephemeralPublicKey || body; wire = \"x1.\" + base64url(blob). aad = UTF8(\"tempo-seal-v1|<kind>|<fromAccountId>|<toAccountId>|<contextId>\") with contextId \"\" for profile-key and the groupId for group-key. plaintext is compact JSON {\"v\":1,\"kind\":...,\"key\":<base64url>} plus \"groupId\" for group-key, keys in that order. Production ephemeralSeed and iv are random; vectors fix them.",
    profileKey:
      "profileKey = base64url(SHA-256(UTF8(vaultKeyBase64url + \"tempo-profile\"))). Note: hashes the base64url TEXT of the vault key, not the raw bytes (existing behaviour, unchanged).",
    dmKey:
      "dmKey = base64url(SHA-256(UTF8(\"tempo-dm-v1:\" + sortedProfileKeys[0] + \":\" + sortedProfileKeys[1]))) where the two profile keys are base64url strings sorted lexicographically (existing behaviour, unchanged).",
    legacySeal:
      "Legacy invite-link payload: base64url(AES-256-GCM(inviterProfileKeyBytes, iv, UTF8(requesterProfileKeyBase64url))) in wire form iv || ciphertext || tag(16), no AAD, no prefix. Production iv is random; the vector fixes it.",
  },
  fixedInputs:
    "Alice vault key bytes are 00 01 … 1f, Bob's are 20 21 … 3f, the group key is 40 41 … 5f. Account IDs are test-account-alice / test-account-bob, groupId is test-group-1. Sealed boxes are Alice sealing to Bob's identity key.",
  rfc7748X25519: rfc7748,
  rfc7748DiffieHellman: aliceBob,
  rfc5869HkdfSha256: rfc5869,
  identityDerivation: [
    {
      name: "identity-alice",
      accountId: ALICE,
      vaultKey_hex: hex(vaultKeyAlice),
      vaultKey_base64url: b64url(vaultKeyAlice),
      identitySeed_hex: hex(identityAlice.seed),
      identityPublicKey_hex: hex(identityAlice.publicKey),
      identityPublicKey_base64url: b64url(identityAlice.publicKey),
    },
    {
      name: "identity-bob",
      accountId: BOB,
      vaultKey_hex: hex(vaultKeyBob),
      vaultKey_base64url: b64url(vaultKeyBob),
      identitySeed_hex: hex(identityBob.seed),
      identityPublicKey_hex: hex(identityBob.publicKey),
      identityPublicKey_base64url: b64url(identityBob.publicKey),
    },
  ],
  profileKeyDerivation: [
    {
      name: "profile-key-alice",
      accountId: ALICE,
      vaultKey_base64url: b64url(vaultKeyAlice),
      profileKey_hex: hex(profileKeyAlice),
      profileKey_base64url: b64url(profileKeyAlice),
    },
    {
      name: "profile-key-bob",
      accountId: BOB,
      vaultKey_base64url: b64url(vaultKeyBob),
      profileKey_hex: hex(profileKeyBob),
      profileKey_base64url: b64url(profileKeyBob),
    },
  ],
  dmKeyDerivation: {
    name: "dm-key-alice-bob",
    profileKeyAlice_base64url: b64url(profileKeyAlice),
    profileKeyBob_base64url: b64url(profileKeyBob),
    sortedProfileKeys_base64url: sortedProfileKeys,
    material_utf8: dmMaterial,
    dmKey_hex: hex(dmKey),
    dmKey_base64url: b64url(dmKey),
  },
  sealedBox: [sealedProfileKey, sealedGroupKey],
  legacySeal: {
    name: "legacy-invite-payload-alice-to-bob",
    description:
      "Alice (requester) seals her profile key under Bob's (inviter's) profile key, as in today's invite-link friend request. Open with Bob's profile key bytes; plaintext is Alice's profile key as base64url text.",
    sealingKeyProfileKeyBob_hex: hex(profileKeyBob),
    sealingKeyProfileKeyBob_base64url: b64url(profileKeyBob),
    plaintext_utf8: b64url(profileKeyAlice),
    iv_hex: hex(legacyIv),
    blob_hex: hex(legacyBlob),
    blob_base64url: b64url(legacyBlob),
  },
  negativeCases: [
    {
      name: "small-order-public-key-zero",
      peerPublicKey_hex: "00".repeat(32),
      expected: "reject: X25519 shared secret is all zero (small-order peer public key)",
    },
    {
      name: "small-order-public-key-one",
      peerPublicKey_hex: "01" + "00".repeat(31),
      expected: "reject: X25519 shared secret is all zero (small-order peer public key)",
    },
    {
      name: "sealed-box-aad-mismatch",
      description:
        "Opening sealedBox[0] (profile-key) with any other AAD — e.g. kind group-key, swapped from/to, or a non-empty contextId — must fail AES-GCM authentication. Likewise sealedBox[1] opened with a different groupId in the AAD must fail.",
      expected: "reject: AES-256-GCM tag verification failure",
    },
    {
      name: "sealed-box-wrong-recipient",
      description:
        "Opening either sealedBox entry with Alice's identity seed instead of Bob's must fail (different shared secret, tag verification failure).",
      expected: "reject: AES-256-GCM tag verification failure",
    },
  ],
};

const outPath = join(dirname(fileURLToPath(import.meta.url)), "crypto-vectors.json");
writeFileSync(outPath, JSON.stringify(fixture, null, 2) + "\n");
console.log(`wrote ${outPath}`);
