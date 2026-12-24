# Tempo v0.8 & Tempo Web — 14-Day Instagram Relaunch Pack (`@axis.eco`)

This pack addresses [GitHub issue #75](https://github.com/XDanfr/Tempo/issues/75) by restarting `@axis.eco` with four calm, factual, Material 3 Expressive posts over 14 days and replacing outdated Android-only messaging with Tempo's cross-platform reality: **Android, iOS Safari, and PC browsers at `tempo.xdan.cc`**.

All four posts are backed by runnable manifests in `tools/social-studio/manifests/v08-relaunch/`, using Outfit (`web/public/fonts/outfit-variable.woff2`), Material 3 Expressive radii (`12px`–`32px` from `web/src/design/theme.ts`), official preset color schemes (`Forest`, `Ocean`, `Amber`, `Red`, `Violet`, `Rose`), and canonical university demo fixtures (`Nadia Lin` / `@nadia`, `Samira Patel` / `@samira`, `Leo Chen` / `@leo`, `Studio Squad`, hero timestamp `2026-10-14T10:25:00`) with zero real PII.

---

## 1. Profile Bio & Link Update (`@axis.eco`)

Publish this bio update on **Day 1** before posting Reel #1:

- **Name:** `Tempo — Social Timetable`
- **Bio copy (ready to paste):**
  ```text
  Calm, Material 3 Expressive timetable for uni, school & work.
  Live day view, shared frees, encrypted chat & adaptive widgets.
  Works on Android, iOS Safari & PC — free and offline-first.
  ```
- **Website link:** `https://tempo.xdan.cc`
- **Action link label (if used):** `Open Tempo Web`

---

## 2. Oct 11 Launch Reel Follow-Up & Pinned Comment

Target post: [`https://www.instagram.com/reel/DeVmtL0I6t7/`](https://www.instagram.com/reel/DeVmtL0I6t7/)

### Ready-to-post reply to `@defo.nott.poppy`
> `@defo.nott.poppy` It's live on iOS now — open `tempo.xdan.cc` in Safari and tap Share → Add to Home Screen. Works offline, syncs with passkeys, and runs on laptops too.

### Ready-to-pin clarifying comment (for the Oct 11 Reel)
> Update: Tempo now works on iOS, PC, and Android. Open `tempo.xdan.cc` in iOS Safari (Add to Home Screen for the full app feel) or any desktop browser, or grab the Android release from our link in bio.

---

## 3. Mandatory Music-or-Silent Export Checklist (Reels 1 & 3)

Before exporting either 9:16 Reel, decide whether to attach an audio track (such as an `@xdan.wav` track) or keep the default silent beat-paced cut:

- [ ] **Post 1 (Day 1 — 18.0s Reel, 100 BPM / 0.6s beat grid):**
  - [ ] **Default (silent beat-paced):** Render without audio (`--non-interactive`). Every cut, quote card, and subtitle is readable with sound muted.
  - [ ] **With music (optional):** Pass `--audio /path/to/track.mp3` (e.g. an `@xdan.wav` track at ~100 BPM) or select audio inside Instagram Reels before publishing.
- [ ] **Post 3 (Day 8 — 15.0s Reel, 120 BPM / 0.5s beat grid):**
  - [ ] **Default (silent beat-paced):** Render without audio (`--non-interactive`). Every widget size callout and visual transition is readable with sound muted.
  - [ ] **With music (optional):** Pass `--audio /path/to/track.mp3` (e.g. an `@xdan.wav` track at ~120 BPM) or select audio inside Instagram Reels before publishing.

---

## 4. 14-Day Posting Schedule

| Day | Target Date | Format | Dimensions | Title | Manifest |
| --- | --- | --- | --- | --- | --- |
| Day 1 | 2026-12-26 | 9:16 Reel (~18.0s, 100 BPM) | `1080×1920` H.264 MP4 | Now on iOS, PC, and Android | `manifests/v08-relaunch/post-1-cross-platform-reel.yaml` |
| Day 4 | 2026-12-29 | 4:5 Carousel (6 slides) | `1080×1350` PNG | What's new in Tempo 0.8 | `manifests/v08-relaunch/post-2-whats-new-v08-carousel.yaml` |
| Day 8 | 2027-01-02 | 9:16 Reel (~15.0s, 120 BPM) | `1080×1920` H.264 MP4 | Glance Widget 2.0 | `manifests/v08-relaunch/post-3-glance-widget-reel.yaml` |
| Day 12 | 2027-01-06 | 4:5 Carousel (5 slides) | `1080×1350` PNG | Find free time with friends at uni | `manifests/v08-relaunch/post-4-uni-free-time-carousel.yaml` |

### Prerequisites (run once)
```bash
cd web && npm ci && npm run build
cd ../tools/social-studio && npm ci
```

---

## 5. Post 1 (Day 1 — 2026-12-26): "Now on iOS, PC, and Android" (9:16 Reel, 18.0s)

- **Format:** `1080×1920` H.264 MP4, 30 fps, `100 BPM` (`0.6s` per beat, 30 beats total = `18.0s`).
- **Palette & Typography:** Forest dark (`#0B0F0A` to `#386A25`, accent `#B7F397` from `docs/readme/banner.svg`) + Ocean dark (`#A2DFFF` from `web/src/design/theme.ts`), Outfit variable font (`web/public/fonts/outfit-variable.woff2`).
- **Render command (silent beat-paced default):**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-1-cross-platform-reel.yaml --non-interactive
  ```
- **Render command (with optional `@xdan.wav` audio track):**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-1-cross-platform-reel.yaml --audio /path/to/track.mp3
  ```

### Beat-Paced Storyboard (`100 BPM` / `0.6s` per beat)

| Time | Beats | Scene ID | Visual & Source Asset | On-Screen Copy |
| --- | --- | --- | --- | --- |
| `0.0s–2.4s` | 4 | `ios-comment-hook` | Real `@defo.nott.poppy` comment card on Forest dark M3E stage (`#0B0F0A` / `#B7F397`) | `"mate i want this for uni thats sick"` · **Tempo now runs on iOS, PC, and Android.** |
| `2.4s–6.0s` | 6 | `ios-safari-pwa` | Tempo Web on iOS Safari mobile capture (`showIosInstallHint: true`) showing the real Add to Home Screen banner (`web/src/components/AppShell.tsx`) | **Add to Home Screen in two taps.** Full offline timetable, live countdowns, and Material 3 Expressive themes in Safari. |
| `6.0s–10.2s` | 7 | `pc-bento-week` | Split desktop + mobile native `@m3e/react` views (`timetable-week` desktop + `now` mobile, Ocean dark `#A2DFFF`) | **Bento Home and full Week grid.** Plan your week on a big screen with instant sync to your pocket. |
| `10.2s–14.4s` | 7 | `android-passkey-schedule` | Android-framed live schedule (`deviceFrame: android`, `hideCheckInButton: true`) + floating `docs/screenshots/account-fold.jpg` cutout (`Passkey sync`) | **End-to-end encrypted across devices.** Optional passkey accounts sync your timetables and friends privately. |
| `14.4s–18.0s` | 6 | `brand-cta` | Tempo SVG icon (`docs/readme/banner.svg`) + scalloped M3E background shapes + platform pills (`iOS Safari`, `PC Browser`, `Android`) | **Now on iOS, PC, and Android.** `tempo.xdan.cc` |

### Caption (also in `docs/social/v08-relaunch/post-1-caption.md`)
> Tempo now runs on iOS, PC, and Android at tempo.xdan.cc.
>
> A lot of you asked for an iOS version after our October post. Tempo Web is live now — open it in iOS Safari, add it to your Home Screen, or use the desktop week view on your laptop.
>
> • Works offline in iOS Safari, desktop browsers, and on Android
> • Optional passkey accounts with end-to-end encrypted cloud sync
> • Live day countdown, full week grid, and shared frees with friends
> • Free, private, and no account required to get started
>
> Open tempo.xdan.cc from the link in bio, or grab the Android release on GitHub.
>
> `#TempoApp #TempoWeb #UniLife #StudySetup #TimetableApp #Material3Expressive #iOSWebApp`

### Alt Text
> Vertical 18-second Reel showing an Instagram comment asking for Tempo on iOS, followed by Tempo Web running in iOS Safari with the Add to Home Screen banner, the desktop week grid and Bento Home on PC, Android passkey sync and live schedule view, and a closing Tempo icon card pointing to tempo.xdan.cc on iOS, PC, and Android.

---

## 6. Post 2 (Day 4 — 2026-12-29): "What's new in Tempo 0.8" (4:5 6-Slide Carousel)

- **Format:** 6 PNG slides, `1080×1350` (4:5), safe margins `84px` horizontal / `100px` vertical.
- **Grounded in:** `releases.json`, `docs/CHANGELOG.md`, and `app/src/main/java/cc/xdan/tempo/ui/WhatsNew.kt`.
- **Render command:**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-2-whats-new-v08-carousel.yaml --non-interactive
  ```

### Slide Specifications (`1080×1350`)

| Slide | ID | Theme & Accent | Source Asset(s) | Headline & Copy |
| --- | --- | --- | --- | --- |
| 1 | `cover` | Forest dark (`#B7F397`) | Web demo `now` mobile + `.tempo-bento-hero-row .tempo-bento-card` cutout | **What's new in Tempo 0.8** — Passkey cloud sync, friends and groups, encrypted chat with meet-up pins, and Tempo Web for iOS and PC. |
| 2 | `passkey-accounts` | Forest dark (`#ACE0D3`) | `docs/screenshots/account-fold.jpg` | **Optional passkey accounts and E2EE cloud sync.** Sign in with a passkey — no password, email, or phone number. Your timetables stay end-to-end encrypted across devices. |
| 3 | `friends-groups` | Ocean dark (`#A2DFFF`) | `docs/screenshots/friends-fold.jpg` + Web `shared-frees` cutout | **Friends, groups, and shared free time.** Add friends by `@handle` or create groups up to 30 people to see when everyone is free together. |
| 4 | `encrypted-chat-pins` | Violet dark (`#D3BCFF`) | Web demo `chat` mobile + `meetups` pin cutout | **Encrypted chat and meet-up pins.** Message friends and groups privately with self-healing X25519 keys, or drop a map pin for meet-ups. |
| 5 | `bento-home` | Forest light (`#386A25`) | `docs/screenshots/home-fold.jpg` | **Bento Home and 4-tab layout.** Refreshed Now, Timetable, Meet-ups, and Friends tabs with expressive Material 3 motion. |
| 6 | `share-handle` | Forest dark (`#B7F397`) | Web demo `now` desktop (`1280×800`) | **Share your `tempo.xdan.cc/@handle`** — Send a clean profile link that opens in Tempo across iOS Safari, Android, and PC browsers. |

### Caption (also in `docs/social/v08-relaunch/post-2-caption.md`)
> What's new in Tempo 0.8 (and 0.8.2).
>
> A calm look at everything that shipped since October — optional passkey sync, friends and groups, encrypted chat with meet-up pins, Bento Home, and Tempo Web for iOS and PC.
>
> • Optional passkey accounts with end-to-end encrypted cloud sync
> • Friends and groups (up to 30 members) to spot shared free time
> • Encrypted chat and meet-up map pins with self-healing X25519 keys
> • Refreshed Bento Home and 4-tab layout across Android, iOS, and PC
> • Short profile links at tempo.xdan.cc/@handle
>
> Try Tempo Web at tempo.xdan.cc or update on Android via GitHub Releases.
>
> `#TempoApp #Tempo08 #Material3Expressive #PrivacyFirst #TimetableApp #OpenSource`

### Alt Text (per slide)
1. Forest dark cover slide titled "What's new in Tempo 0.8" with a live mobile Now screen and floating Now card cutout.
2. Profile and optional passkey account setup screen explaining passwordless end-to-end encrypted cloud sync.
3. Friends and Groups screen paired with a floating Shared Frees card showing overlapping free periods.
4. Violet dark encrypted group chat screen with a floating meet-up map pin card.
5. Light-mode Bento Home screen showing today's rhythm, quick actions, and the four-tab navigation layout.
6. Desktop Tempo Web preview closing slide inviting users to share their `tempo.xdan.cc/@handle` across iOS, Android, and PC.

---

## 7. Post 3 (Day 8 — 2027-01-02): "Glance Widget 2.0" (9:16 Reel, 15.0s)

- **Format:** `1080×1920` H.264 MP4, 30 fps, `120 BPM` (`0.5s` per beat, 30 beats total = `15.0s`).
- **Grounded in:** `docs/WIDGET_2_0.md` and `releases.json` (v0.8.2 Glance widget rebuild).
- **Palette & Typography:** Ocean (`#A2DFFF`) and Forest (`#B7F397`) dark tonal surfaces, Outfit variable font.
- **Render command (silent beat-paced default):**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-3-glance-widget-reel.yaml --non-interactive
  ```
- **Render command (with optional `@xdan.wav` audio track):**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-3-glance-widget-reel.yaml --audio /path/to/track.mp3
  ```

### Beat-Paced Storyboard (`120 BPM` / `0.5s` per beat)

| Time | Beats | Scene ID | Source Asset(s) | On-Screen Copy |
| --- | --- | --- | --- | --- |
| `0.0s–2.5s` | 5 | `widget-hook` | `docs/screenshots/widget-2.0-rewrite-wide.png` on Ocean dark (`#A2DFFF`) | **One widget that grows with your home screen.** Resize freely to reveal more context — built with Jetpack Glance and Outfit typography. |
| `2.5s–5.5s` | 6 | `widget-compact-2x1` | `docs/screenshots/widget-2.0-compact-split.png` on Forest dark (`#B7F397`) | **Live countdown at a glance.** Connected Material 3 Expressive segments keep your current class and timer readable. |
| `5.5s–8.5s` | 6 | `widget-square-2x2` | `docs/screenshots/widget-2.0-rewrite-square.png` on Ocean dark (`#A2DFFF`) | **Expressive shapes that fit your grid.** Clear hierarchy with subject colours, tabular countdowns, and mirrored corners. |
| `8.5s–11.5s` | 6 | `widget-wide-4x2` | `docs/screenshots/widget-2.0-rewrite-wide.png` + floating `docs/screenshots/widget-2.0-rewrite-agenda.png` (`Mini agenda`) on Forest dark | **Split hero plus what's up next.** Expand to reveal your next session and a mini agenda without opening the app. |
| `11.5s–15.0s` | 7 | `widget-all-done-outro` | Native Glance Widget 2.0 All done showcase (`widgetShowcase: all-done`, matching `GlanceWidgetRenderer.kt` across Wide 4×2, Square 2×2 with 9-sided cookie checkmark badge, and Compact 2×1 in Forest, Ocean, and Violet themes) | **Calm finish when your day wraps up.** Theme-matched completion cards on Android, plus Tempo Web at `tempo.xdan.cc` for iOS & PC. |

### Caption (also in `docs/social/v08-relaunch/post-3-caption.md`)
> One widget that grows with your home screen.
>
> Glance Widget 2.0 is rebuilt from the ground up with Jetpack Glance, Outfit typography, and responsive Material 3 Expressive layouts that adapt as you resize.
>
> • Compact 2×1 live countdown with mirrored connected segments
> • Square 2×2 expressive shape with subject-colour hierarchy
> • Wide 4×2 split hero and expanded mini agenda
> • Themed All done state once your last session wraps up
>
> Update Tempo on Android via GitHub Releases, or open Tempo Web on iOS and PC at tempo.xdan.cc.
>
> `#TempoApp #AndroidWidgets #JetpackGlance #Material3Expressive #HomeScreenSetup #TimetableApp`

### Alt Text
> Vertical 15-second Reel showcasing Tempo's Glance Widget 2.0 resizing from a compact 2x1 live countdown pill to a 2x2 expressive square, a 4x2 split hero with mini agenda, and themed All done completion cards, ending with a link to tempo.xdan.cc.

---

## 8. Post 4 (Day 12 — 2027-01-06): "Find free time with friends at uni" (4:5 5-Slide Carousel)

- **Format:** 5 PNG slides, `1080×1350` (4:5), safe margins `84px` horizontal / `100px` vertical.
- **Fixtures:** Canonical university demo mode (`Nadia Lin` / `@nadia`, `Samira Patel` / `@samira`, `Leo Chen` / `@leo`, `Studio Squad`, `2026-10-14T10:25:00`).
- **Render command:**
  ```bash
  cd tools/social-studio
  npm run render -- manifests/v08-relaunch/post-4-uni-free-time-carousel.yaml --non-interactive
  ```

### Slide Specifications (`1080×1350`)

| Slide | ID | Theme & Accent | Source Asset(s) | Headline & Copy |
| --- | --- | --- | --- | --- |
| 1 | `cover` | Forest dark (`#B7F397`) | Web demo `now` mobile (`Nadia Lin` / `@nadia`) + floating Now card cutout | **Find free time with friends at uni.** See your live day, spot shared gaps with your circle, and stay in sync across iOS, Android, and PC. |
| 2 | `day-checkins` | Ocean dark (`#A2DFFF`) | Web demo `timetable-day` mobile (`Nadia Lin` / `@nadia`) | **Live day view and gentle check-in streaks.** Follow the moving now-line, check in to sessions for optional XP, and keep streaks intact over weekends and holidays. |
| 3 | `week-shared-frees` | Forest dark (`#ACE0D3`) | Split Web demo `timetable-week` desktop + `groups` mobile (`Samira Patel`, `Leo Chen`, `Studio Squad`) | **Weekly grid and shared frees.** Compare schedules with Samira Patel, Leo Chen, and Studio Squad to see when everyone is free at a glance. |
| 4 | `six-m3e-themes` | Six-theme showcase (`Forest`, `Ocean`, `Amber`, `Red`, `Violet`, `Rose`) | Native M3E 6-theme tonal card grid (`web/src/design/theme.ts`) | **Six Material 3 Expressive themes.** Switch between Forest, Ocean, Amber, Red, Violet, and Rose in light, dark, or system mode. |
| 5 | `handle-qr-invite` | Violet dark (`#D3BCFF`) | Web demo `groups` mobile (`@nadia`) + CTA swatch row | **Share your `/@handle` and QR invite card.** Friends can view and add your schedule on Android, iOS Safari, or any PC browser at `tempo.xdan.cc`. |

### Caption (also in `docs/social/v08-relaunch/post-4-caption.md`)
> Find free time with friends at uni without comparing screenshots.
>
> Open your live day view, check in to classes if you like gentle streaks, and compare weekly grids with your group across Android, iOS Safari, and PC.
>
> • Live day timeline with moving now-line and optional check-in streaks
> • Full week grid showing shared free gaps with friends and groups
> • Six Material 3 Expressive themes (Forest, Ocean, Amber, Red, Violet, Rose)
> • Shareable tempo.xdan.cc/@handle links and QR invites that work on any device
>
> Try the live uni demo or set up your own timetable at tempo.xdan.cc.
>
> `#TempoApp #UniLife #StudentLife #StudySetup #TimetableApp #Material3Expressive`

### Alt Text (per slide)
1. Forest dark cover slide titled "Find free time with friends at uni" showing Nadia Lin's live mobile Now screen and floating countdown card.
2. Ocean dark daily timeline showing Nadia Lin's live university schedule, moving now-line, and gentle check-in streaks.
3. Split desktop week grid and mobile Friends view highlighting shared free periods with Samira Patel, Leo Chen, and Studio Squad.
4. Six Material 3 Expressive theme preview cards for Forest, Ocean, Amber, Red, Violet, and Rose in dark mode.
5. Violet dark closing slide showcasing Tempo's shareable `/@handle` and QR invite flow across Android, iOS Safari, and PC browsers.
