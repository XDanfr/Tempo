# Tempo Social Motion Studio (`tools/social-remotion`)

Programmatic React 19 + Remotion studio for producing 9:16 (`1080x1920`, 30fps & 60fps) Instagram Reels and 4:5 (`1080x1350`) PNG carousel decks for `@axis.eco`, powered by Tempo's real design tokens (`web/src/design/theme.ts`), Outfit variable font (`web/public/fonts/outfit-variable.woff2`), and Material 3 Expressive spring physics (`TempoMotion.kt`).

## Quick start

```bash
# 1. Build Tempo Web so Playwright can capture deterministic screens
cd web && npm ci && npm run build

# 2. Install motion studio dependencies (isolated from web/ and Android APK)
cd ../tools/social-remotion && npm ci

# 3. Capture Tempo Web mobile + desktop PNGs into public/captures/web/
npm run capture:web

# 4. (Optional) Capture Android Compose + Glance Widget 2.0 PNGs into public/captures/android/
npm run capture:android

# 5. Launch interactive Remotion Studio to preview, switch themes, toggle beat-grid, or attach audio
npm run studio

# 6. Export 1080x1920 H.264 MP4 Reels and 1080x1350 PNG carousel stills
#    Prompts whether you want to attach a music track (defaults to silent beat-paced motion).
npm run render
```

### Non-interactive / CI render options

```bash
npm run render -- --non-interactive --no-music --fps 30
npm run render -- --non-interactive --no-music --fps 60 --composition release
npm run render -- --music audio/chill-beat.mp3 --bpm 96
```

## Compositions

- `ReleaseReel` (`1080x1920`, 30fps) & `ReleaseReel60` (`1080x1920`, 60fps)
- `FeatureSpotlightReel` (`1080x1920`, 30fps) & `FeatureSpotlightReel60` (`1080x1920`, 60fps)
- `CarouselSlide` (`1080x1350`, multi-slide deck exported via `remotion still`)

## Guardrails & Licensing

- **Isolation**: Remotion, Playwright, and Chromium dependencies stay inside `tools/social-remotion/` and never enter `web/dist` or the Android APK.
- **Deterministic fixtures**: All automated captures use synthetic showcase data (`ShowcaseFixtures` on Android, `?demo=university` on Tempo Web) with zero real user data.
- **No auto-publishing**: Exports are written locally or uploaded as GitHub Actions artifacts for manual review before posting.
- **Remotion license note**: Remotion is free for individuals and small teams under the Remotion Company License terms. Verify Remotion license compliance if Tempo transitions from a solo project to a multi-person company.
