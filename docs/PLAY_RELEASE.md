# Google Play Store Release & Compliance Audit

This document describes Tempo's `play` distribution flavor (`app/src/play/`), the Google Play compliance audit performed against `cc.xdan.tempo`, open follow-ups outside the initial build-target change, and the Play Console declarations and build commands required for release.

## 1. Distribution Flavors

`app/build.gradle.kts` defines `flavorDimensions += "distribution"` with two flavors sharing `applicationId = "cc.xdan.tempo"`:

| Flavor | Default | `SIDELOAD_UPDATES_ENABLED` | Signing config | Purpose |
| --- | --- | --- | --- | --- |
| `standard` | Yes (`isDefault = true`) | `true` | `release` (when `TEMPO_KEYSTORE_*` are set) | Direct GitHub APK distribution & QA (`standardQa` adds `.qa` suffix) |
| `play` | No | `false` | `playUpload` (when `TEMPO_PLAY_KEYSTORE_*` are set), else `release` (when `TEMPO_KEYSTORE_*` are set) | Google Play Store AAB distribution |

### Signing Environment Variables

- **Standard / fallback release signing:** `TEMPO_KEYSTORE_PATH`, `TEMPO_KEYSTORE_PASSWORD`, `TEMPO_KEY_ALIAS`, `TEMPO_KEY_PASSWORD`
- **Dedicated Play upload key signing (optional):** `TEMPO_PLAY_KEYSTORE_PATH`, `TEMPO_PLAY_KEYSTORE_PASSWORD`, `TEMPO_PLAY_KEY_ALIAS`, `TEMPO_PLAY_KEY_PASSWORD`

If any variable in a signing group is set, all four in that group are required. When both groups are set, `playRelease` explicitly selects `playUpload` via `androidComponents.onVariants`.

## 2. Policy Blockers Resolved in the `play` Flavor

1. **In-app APK self-updater removed (Device and Network Abuse / Unknown Sources policy):**
   - `app/src/play/AndroidManifest.xml` strips:
     - `android.permission.REQUEST_INSTALL_PACKAGES` (`tools:node="remove"`)
     - `cc.xdan.tempo.updates.UpdateDownloadReceiver` (`tools:node="remove"`)
     - `androidx.core.content.FileProvider` (`tools:node="remove"`)
   - `TempoUpdates.kt`, `ReleaseUpdateWorker`, `VerifyUpdateWorker`, and `UpdateDownloadReceiver` early-return / no-op when `!BuildConfig.SIDELOAD_UPDATES_ENABLED`.
   - `UpdateControls` and `UpdatePrompt` early-return when `!BuildConfig.SIDELOAD_UPDATES_ENABLED`.
   - `SettingsScreen` hides the **Updates** row and guards `SettingsPage.UPDATES` when `!BuildConfig.SIDELOAD_UPDATES_ENABLED` (with dynamic segmented corner indexing).
2. **Unnecessary precise location stripped:**
   - `org.maplibre.gl:android-sdk-opengl:13.8.0` transitively merges `android.permission.ACCESS_FINE_LOCATION`. Tempo only requests `ACCESS_COARSE_LOCATION` and does not use MapLibre's `LocationEngine` or `locationComponent`.
   - `app/src/play/AndroidManifest.xml` strips `android.permission.ACCESS_FINE_LOCATION` (`tools:node="remove"`), keeping location strictly approximate.
3. **Automated manifest guard:**
   - `scripts/check_play_manifest.py` inspects `app/build/intermediates/merged_manifest/playRelease/processPlayReleaseMainManifest/AndroidManifest.xml` and fails if `REQUEST_INSTALL_PACKAGES`, `ACCESS_FINE_LOCATION`, `UpdateDownloadReceiver`, `FileProvider`, `android:debuggable="true"`, or any permission outside the verified allowlist is present.

## 3. Critical Follow-Ups Identified During Audit (Action Required Before Publishing)

> [!WARNING]
> **PNG sharing currently relies on the removed `FileProvider` authority (`${applicationId}.updates`).**
> `app/src/main/java/cc/xdan/tempo/ui/ExportCore.kt` (line 488) calls:
> `FileProvider.getUriForFile(context, "${context.packageName}.updates", outFile)`
> This is used by four features: `PngExportSheet.kt`, `HomeScreen.kt` (weekly recap share), `AddByHandleScreen.kt` (handle QR card share), and `ProfileScreen.kt` (achievement badge share).
> Because `app/src/play/AndroidManifest.xml` removes `androidx.core.content.FileProvider` (to drop the updater's `Download/` path), **tapping Share PNG in the `play` build will throw `IllegalArgumentException` until split into a dedicated share-only `FileProvider` authority** (e.g. `${applicationId}.shares` backed by a `share_paths.xml` exposing only `<cache-path name="shared_pngs" path="shared_pngs/" />`), leaving the updater `Download/` path isolated to `src/standard/`.

Additional pre-launch items found in files outside this change set:

1. **Privacy Policy link & policy content updates:** `https://xdan.cc/tempo/privacy/` is **live (HTTP 200, last updated 12 Dec 2026)** and is now linked directly from `AboutTempo.kt` (`R.string.settings_privacy`). Before Play submission, update the hosted policy to document the newer features:
   - **E2EE voice notes & `RECORD_AUDIO` runtime permission:** 15s AAC/Opus audio stored inline inside encrypted messages (30-day TTL), never recorded in the background.
   - **Photo Picker (`PickVisualMedia`), zero storage permissions, & ephemeral image relay:** WebRTC P2P direct transfer and 15-min zero-DB Cloudflare Cache-API ephemeral encrypted image relay (`<= 512 KB`).
   - **Rich chat payloads:** Replies, reactions, polls, and shared free-slot cards (all E2EE inside the thread payload).
   - **Safety controls:** Local account blocking & report guidance (`mailto:support@xdan.cc` draft).
   - **Account Deletion anchor:** Add a `#account-deletion` anchor on `https://xdan.cc/tempo/privacy/` (or a dedicated URL) for Google Play Console's Account Deletion declaration.
2. **External web account deletion URL:** In-app account deletion **is implemented** in `ProfileScreen.kt` (`ap_account_delete` -> `Accounts.delete(signedIn)` + `AccountSpaces.deleteAccount(...)` + `AccountStore.clear(...)` + `ShareStore.forget(...)`). Google Play's Account Deletion Policy also requires a **public web link** in Play Console where users can delete their account or learn how to do so without reinstalling the app (note: Tempo Web at `https://tempo.xdan.cc` already supports `deleteAccount` in `web/src/state/accountStore.ts`).
3. **GitHub Sponsors link in `AboutTempo.kt`:** `AboutTempo.kt` renders a `"Sponsor XDan"` button linking to `https://github.com/sponsors/XDanfr`. Consider gating it behind a `BuildConfig` flag (disabled on `play`) to avoid friction with Google Play Payments Policy reviewers.
4. **In-app UGC reporting / user blocking:** Tempo supports removing friends/pending requests (`Accounts.removeFriend`), leaving groups (`Accounts.leaveGroup`), and group owner moderation, all within E2EE DMs/groups/pins and handles. Before enabling wider public handle discovery on Play, evaluate whether Play's User-Generated Content policy requires an explicit in-app **Block user** list and **Report** mechanism/contact for abusive handles or messages (note that E2EE payloads cannot be server-moderated, so reporting should document what metadata or user-selected snapshot the reporter submits).
5. **Debug/QA capture script (`scripts/capture-showcase.sh`):** No APK path is hardcoded in `scripts/capture-showcase.sh` (it launches an already-installed `cc.xdan.tempo.qa` package via `adb`), so it needs no changes. Its APK now outputs at `app/build/outputs/apk/standard/qa/` instead of `app/build/outputs/apk/qa/`.
6. **Play `targetSdk`:** `app/build.gradle.kts` currently sets `targetSdk = 36` (`compileSdk = 37.1`). Verify it meets the active Google Play target API requirement at submission time.

## 4. Permissions & Play Console Declarations

Every permission present in the merged `playRelease` manifest is audited below:

### App-Declared Permissions

| Permission | Justification & Play Console Notes |
| --- | --- |
| `INTERNET` | Optional passkey account sync, E2EE share links/friends/groups/chat (`tempo.xdan.cc`), map tiles & geocoding. App works fully offline without an account. |
| `RECEIVE_BOOT_COMPLETED` | Reschedules timetable home-screen widget refresh boundaries after reboot (`WidgetClockReceiver`). |
| `SCHEDULE_EXACT_ALARM` | Used for exact timetable widget lesson/break boundary transitions, with user-granted special access flow (`WidgetConfigureActivity`) and graceful fallback when not granted. Verify Play Console "Alarms & reminders" policy eligibility (core calendar/timetable boundary updates vs. migrating to `setWindow` / WorkManager if Play requests removal). |
| `POST_NOTIFICATIONS` | Runtime-requested (Android 13+) for optional chat/message/bubble notifications and updates on `standard`. |
| `VIBRATE` | Haptic/vibration feedback for notifications and interactions. |
| `ACCESS_COARSE_LOCATION` | Runtime-requested, one-shot `LocationManager.getLastKnownLocation` in `MapPickerScreen.kt` to bias map search around the user's approximate area. No background tracking, no continuous updates, no Play Services location SDK. `ACCESS_FINE_LOCATION` is explicitly stripped in `play`. |
| `RECORD_AUDIO` | Declared for runtime-requested E2EE voice note recording in chat. Never recorded in the background; must show clear UI indication when recording. |

**Storage & Media permissions:** None. Any photo/media selection uses Android's system picker (`PickVisualMedia` / intent pickers), requiring zero `READ_MEDIA_IMAGES`, `READ_MEDIA_VIDEO`, or `READ_EXTERNAL_STORAGE` permissions.

### Transitive Library Permissions (Verified via Manifest Merger Report)

| Permission | Source Artifact | Why Present |
| --- | --- | --- |
| `ACCESS_NETWORK_STATE` | `androidx.work:work-runtime:2.11.2`, `org.maplibre.gl:android-sdk-opengl:13.8.0` | Normal permission for connectivity checks and WorkManager network constraints. |
| `ACCESS_WIFI_STATE` | `org.maplibre.gl:android-sdk-opengl:13.8.0` | Normal permission (`android.hardware.wifi` feature is marked `required="false"`). |
| `WAKE_LOCK` | `androidx.work:work-runtime:2.11.2` | Normal permission for WorkManager background jobs. |
| `FOREGROUND_SERVICE` | `androidx.work:work-runtime:2.11.2` | Normal permission declared by WorkManager's `SystemForegroundService`. Tempo does not start any foreground service or declare a `foregroundServiceType`. |
| `USE_BIOMETRIC`, `USE_FINGERPRINT` | `androidx.biometric:biometric:1.1.0` via `androidx.credentials:credentials-play-services-auth:1.5.0` | Normal permissions for WebAuthn passkey authentication via Credential Manager. |
| `cc.xdan.tempo.DYNAMIC_RECEIVER_NOT_EXPORTED_PERMISSION` | `androidx.core:core:1.19.0` | Signature-level app-scoped permission for `ContextCompat` non-exported dynamic receivers. |

## 5. Data Safety & Encryption Summary

- **Offline-first:** Timetables, check-ins, streaks, and settings stay local unless the user creates a passkey account or creates share links.
- **No ads, no third-party analytics, no tracking SDKs:** Tempo ships no advertising or analytics libraries.
- **End-to-end encryption:**
  - Client-side `AES/GCM/NoPadding` encryption for vaults, timetables, shares, and messages (`core/data/src/main/java/cc/xdan/tempo/data/ShareCrypto.kt`).
  - `X25519` identity keys (via Bouncy Castle `org.bouncycastle.math.ec.rfc7748.X25519`) with HKDF-SHA256 sealed boxes (`IdentityCrypto.kt`).
  - Share decryption keys stay in URL `#k=` fragments and are not sent to the server.
- **Server storage & retention (`server/share/src/index.js`):**
  - EU-jurisdiction Cloudflare D1 stores opaque IDs, ciphertext, revisions, sizes, expiry, hashed owner/session tokens, WebAuthn public keys, and published X25519 public keys.
  - Chat messages expire after `MESSAGE_TTL` (30 days); deleted shares/groups keep tombstones for 30 days (`TOMBSTONE`) before daily Cron deletion.
  - Ephemeral chat media uses a **zero-DB relay** (Cloudflare Cache API with bounded in-memory fallback), max `512 KiB`, expiring after `900 s` (15 minutes).
- **Encryption export compliance:** Tempo uses standard, publicly available cryptographic algorithms (`AES-256-GCM`, `X25519`, `HKDF-SHA256`, WebAuthn) solely for end-to-end encryption and authentication of user data. Declare accordingly in Play Console / regional export questionnaires if prompted.

## 6. Build & Verification Commands

```bash
# Build Play release App Bundle
./gradlew :app:bundlePlayRelease

# Verify merged Play release manifest against strict allowlist / blocklist
python3 scripts/check_play_manifest.py

# Standard flavor unit tests, lint, debug/QA/release builds
./gradlew :app:testStandardDebugUnitTest :app:lintStandardDebug :app:assembleStandardDebug :app:assembleStandardQa :app:assembleStandardRelease
```

### CI Workflows

- `.github/workflows/android.yml` builds and verifies both `standard` and `play` (`bundlePlayRelease` + `python3 scripts/check_play_manifest.py`).
- `.github/workflows/bundle.yml` builds the signed Play AAB (`:app:bundlePlayRelease`, `app/build/outputs/bundle/playRelease/app-play-release.aab`) and runs `python3 scripts/check_play_manifest.py`.
- `.github/workflows/release.yml` builds and publishes the signed `standard` GitHub APK (`app/build/outputs/apk/standard/release/app-standard-release.apk`) and `tempo-update.json`.
