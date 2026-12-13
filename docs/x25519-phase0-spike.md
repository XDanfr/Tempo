# X25519 Phase 0 — Android Bouncy Castle spike + shared test vectors

Status: Phase 0 only. Nothing here is wired into the app, published, or
deployed. Identity publication, friend-request payloads, the key-wrap
mailbox and the reconciler are later phases (see the implementation plan
§5–§8). Do not merge until Dan has reviewed `docs/crypto-vectors.json`;
merging early is nevertheless harmless size-wise (see "Size" — R8 removes
the unwired code), and the Android crypto core can then be built on
directly in Phase 3 instead of rewritten.

## What this branch contains

- `docs/crypto-vectors.json` — shared byte-exact vectors for web + Android:
  RFC 7748 §5.2/§6.1 X25519, RFC 5869 Appendix A HKDF-SHA-256 (cases 1–3),
  identity derivation (plan §5.1), profile-key and `tempo-dm-v1` derivations
  (existing behaviour, pinned so it cannot drift), sealed boxes for
  `profile-key` and `group-key` with fixed ephemeral seed + IV including
  every intermediate (shared secret, HKDF salt/derived key, AAD, plaintext,
  body, blob, `x1.` wire form), the legacy invite-link symmetric payload,
  and negative cases (small-order public keys, AAD mismatch, wrong
  recipient). Every key is a fixed published test value.
- `docs/crypto-vectors.generate.mjs` — deterministic regeneration with Node
  built-ins only (`node docs/crypto-vectors.generate.mjs`). It asserts the
  RFC entries against the RFCs' printed outputs, and Node's built-in HKDF
  against the manual HMAC construction both clients will use.
- `core/data/.../IdentityCrypto.kt` — the Android spike: raw-seed X25519
  API, identity derivation, manual HKDF-SHA-256, `sealKey`/`openSealed`
  exactly per plan §5.2 (ephemeral X25519, HKDF salt
  `ephemeralPub || recipientPub`, info `"tempo-seal-v1"`, AES-256-GCM
  `iv || ciphertext || tag`, blob `0x01 || ephemeralPub || body`, AAD
  `tempo-seal-v1|<kind>|<from>|<to>|<contextId>`, JSON plaintext validated
  on open). Small-order peer keys are rejected via Bouncy Castle's
  `X25519.calculateAgreement` returning false on an all-zero result.
- `core/data/.../IdentityCryptoTest.kt` — asserts the shared vectors file
  (8 tests). The web suite must assert the same file in Phase 2.
- `org.bouncycastle:bcprov-jdk18on:1.87` (current release, Nov 2026) as an
  `implementation` dependency of `:core:data`, version-catalogued.

Deviation from the plan's file table (§8): the code lives in a new
`IdentityCrypto.kt` next to `ShareCrypto.kt` rather than inside it, and
does its own AES-GCM-with-AAD instead of extending `ShareCrypto.seal/open`
in this phase. Same module and package; keeps the timetable-share code
untouched while the construction is under review. Phase 3 can fold the AAD
parameter into `ShareCrypto` if preferred.

## Correctness evidence

- Vectors generated with Node 24 `node:crypto` (OpenSSL X25519 via
  PKCS#8/SPKI DER, HKDF, AES-256-GCM), then independently recomputed from
  the fixture inputs with @noble/curves + @noble/hashes + @noble/ciphers
  2.5.0 (the planned web fallback stack): 44/44 checks byte-identical,
  including sealed-box open, AAD-mismatch rejection, and legacy open.
  Noble throws on small-order peer keys rather than returning zeros — the
  web fallback must catch that and treat it as the same rejection.
- Android: `:core:data:testDebugUnitTest` — all 41 tests pass, including
  the 8 new vector tests (RFC 7748, RFC 5869, identity derivation,
  byte-exact sealed boxes for both kinds, wrong-context/wrong-recipient/
  tamper rejection, small-order rejection, legacy payload open,
  random round-trips). Bouncy Castle is therefore a third implementation
  agreeing byte-for-byte.
- Not yet verified: on-device/emulator execution (no AVD here), API 26–32
  runtime behaviour, and the minified code actually executing (R8 output
  was inspected, not run — see below). The lightweight X25519 classes are
  pure arithmetic with no reflection, JNI or provider registration, so the
  residual R8 risk is low, but Phase 3 should include a release-build
  smoke on a real device/emulator before 0.8.2 ships.

## Size (release, minified + resource-shrunk, unsigned)

Measured in the sandbox from `main` 9df94c2, same build type and flags
(`:app:assembleRelease :app:bundleRelease`):

| Build | APK (bytes) | AAB (bytes) |
| --- | ---: | ---: |
| Baseline `main` | 46,589,083 | 24,936,056 |
| Spike code present but unwired, before resource excludes | 46,605,709 (+16,626) | 24,952,913 (+16,857) |
| `IdentityCrypto` force-kept via a temporary `-keep` rule (simulates Phase 3 wiring), with resource excludes | 46,605,467 (**+16,384**) | 24,952,623 (**+16,567**) |

The bcprov jar itself is 7,337,657 bytes / 6,229 classes, but R8 keeps
only the reachable lightweight code — it inlines
`org.bouncycastle.math.ec.rfc7748.X25519`/`X25519Field` (and the
`Ed25519.scalarMultBaseYZ` helper BC's base-point multiplication uses)
directly into `IdentityCrypto`. The wired cost is therefore **16 KiB of
APK**, nowhere near the ~1 MB stop-and-rethink threshold.

The unwired build's delta was not code at all: the dex was byte-size
identical to baseline, and the +16.6 KB was two Bouncy Castle X.509
message-bundle `.properties` files plus its `META-INF/LICENSE.md` riding
along as resources. This branch therefore adds `packaging.resources`
excludes for those three files in `app/build.gradle.kts`. The committed
state (excludes in, code unwired, no keep rule) was not rebuilt locally
after removing the temporary keep rule; by construction it should land
at essentially baseline size, and CI builds it on the PR.

## R8 / keep rules

None needed. The force-kept release build minified cleanly with no
missing-class errors and no warnings attributable to Bouncy Castle; the
default `proguard-android-optimize.txt` already carries
`-dontwarn org.bouncycastle.**`, and the lightweight classes reference
nothing outside `java.security.SecureRandom`-level platform APIs. Once
Phase 3 wires real callers in, ordinary reachability keeps the code — no
`-keep` rule should be added (the one used for the size measurement above
was temporary and is not in this branch). The multi-release jar layout
(235 `META-INF/versions` entries) caused no D8/R8 complaint.

No JCA provider registration is needed or done: only
`org.bouncycastle.math.ec.rfc7748.X25519` static methods are called.
Android's own shaded `com.android.org.bouncycastle` does not clash with
the `org.bouncycastle` package.

## Notes for later phases

- Wire sizes: profile-key sealed box is 191 chars including `x1.`,
  group-key is 222 — larger than the plan's ~161 estimate (the JSON
  plaintext is longer than estimated) but inside the server's 300-char
  friend-request payload limit and the planned 512-char wrap limit.
- `profileKey`/`dmKey` derivations still live in `Accounts.kt`/
  `ChatClient.kt` (app module) and are not yet vector-asserted on Android;
  the fixture pins them and Node+noble verify them. Phase 3 should move
  those derivations into `:core:data` so `IdentityCryptoTest` can assert
  them directly, or add an app-module vector test.
- HKDF test asserts OKM only; the fixture also carries PRK for
  implementations that expose the extract step.
- The deterministic seal hook (`sealKeyDeterministic`) is `internal` and
  exists only so tests can reproduce the vectors; production `sealKey`
  always draws a fresh ephemeral seed and IV from `SecureRandom`.
