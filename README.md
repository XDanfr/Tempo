<p align="center">
  <img src="docs/tempo-icon.svg" width="96" alt="Tempo app icon">
</p>

<h1 align="center">Tempo</h1>

<p align="center"><em>The social timetable.</em></p>

<p align="center">A flexible Material 3 Expressive timetable for school, college, work and everyday life.</p>

<p align="center"><strong>Made by XDan</strong></p>

## Get Tempo

Download the latest stable APK from [GitHub Releases](https://github.com/XDanfr/Tempo/releases). Tempo works on Android 8.0 (Oreo) and newer.

Tempo checks for new releases automatically and lets you know when one is ready. Tap Update to download it, and Android asks before installing. You can turn automatic checks off in Settings.

## Plan your week

- **See your day, live.** Schedule opens on today with a live countdown, a moving now-line and what's next. Swipe between days, or tap the date to jump anywhere.
- **Your week at a glance.** The Week tab shows every block on one grid, with totals for sessions, scheduled time, free time and breaks, and a breakdown by subject. Switch between the whole week and what's still ahead.
- **Find frees with friends & groups.** Add friends by `@handle` or invite link, create groups, and see when you're all free, on your day and across the week.
- **Message and drop pins.** Chat with friends and groups with end-to-end encryption, and drop map pins for meet-ups.
- **Optional passkey accounts.** Sign in with a passkey to sync your encrypted timetables, friends, groups and share links across devices — or use Tempo completely offline without an account.
- **Set up in a minute.** Tell Tempo what the timetable is for and it suggests your days, hours, periods and breaks, with one-tap subject suggestions.
- **Make schedules that fit your life.** Keep separate timetables for school, college, work or personal activities, with alternating weeks (up to 52), holidays and one-off changes.
- **Edit without worry.** Every change can be undone straight from the snackbar. Duplicate or split sessions, and edit selected recurring sessions together.
- **Celebrate, if you want to.** Confetti when your day's done. Turn on check-ins to earn XP and keep a gentle streak that weekends and holidays never break. It's optional and off whenever you like.
- **Make it yours.** Twelve subject colours, icons, rooms, and Forest, Ocean, Amber, Red, Violet, Rose or wallpaper-based Material You themes in light, dark or system mode.
- **Keep your schedule close.** An adaptive home-screen widget shows what's now and next, from a compact countdown to a mini agenda.
- **Back up and share files.** Export a `.tempo.json` backup, or share a day or week as an image.

## See Tempo in action

<p align="center">
  <img src="docs/screenshots/home-fold.jpg" width="260" alt="Tempo's Home on a foldable inner screen showing today's rhythm, quick actions and achievements">
  &nbsp;
  <img src="docs/screenshots/timetable-fold.jpg" width="260" alt="Tempo's Schedule on a foldable inner screen">
  &nbsp;
  <img src="docs/screenshots/friends-fold.jpg" width="260" alt="Tempo's Friends and Groups tab on a foldable inner screen">
</p>

<p align="center">
  <img src="docs/screenshots/schedule.jpg" width="230" alt="Tempo's Schedule showing a finished day, the week strip and a timeline of sessions and breaks">
  &nbsp;
  <img src="docs/screenshots/week.jpg" width="230" alt="Tempo's Week tab with XP earned, weekly totals and frees shared with Alex and Sam">
  &nbsp;
  <img src="docs/screenshots/setup-periods.jpg" width="230" alt="Tempo's setup asking how many periods there are and how long breaks, lunch and changeovers last">
</p>

<p align="center"><em>The social timetable: Home, Schedule, Friends & Groups, and setup that suggests the details for you.</em></p>

<details>
  <summary>More screenshots</summary>

  <p align="center">
    <img src="docs/screenshots/account-fold.jpg" width="230" alt="Tempo's Profile and optional passkey account setup">
    &nbsp;
    <img src="docs/screenshots/schedule-checkins.jpg" width="230" alt="Schedule in dark mode with lesson check-ins and the day's XP and streak">
    &nbsp;
    <img src="docs/screenshots/setup.jpg" width="230" alt="Setup asking what the timetable is for: school, college or university, work or shifts, or personal">
  </p>
</details>

## Widgets at a glance

<p align="center"><img src="docs/screenshots/widgets-all-done.jpg" width="560" alt="Tempo's widgets showing the themed All done state after the final lesson of the week"></p>

## Updates and privacy

Your timetables, vault keys and messages are end-to-end encrypted on your device before they ever leave it. Tempo works completely offline without an account; if you opt into a passkey account or share links, encrypted data is stored in an EU-jurisdiction Cloudflare D1 database (`tempo.xdan.cc`). Update checks contact GitHub and do not send your timetable.

## What’s next

Calendar `.ics` integration, Wear OS companion, experience-integrity polish and optional homework tracking are planned. See the [roadmap](docs/ROADMAP.md) for details.

## Support Tempo

[Report a bug or suggest a feature](https://github.com/XDanfr/Tempo/issues) · [Sponsor XDan](https://github.com/sponsors/XDanfr) · [xdan.cc](https://xdan.cc)

<details>
  <summary>For contributors</summary>

Open the project in Android Studio with JDK 17 and Android SDK 37.1 (build-tools 36.0.0). The Widget 2.0 branch uses AGP 9.2.1 / Gradle 9.4.1 and Glance 1.3.0-alpha02; Android 8+ and target SDK 36 are retained. The Gradle wrapper is included:

```sh
./gradlew :core:model:test :core:schedule:test :core:data:testDebugUnitTest :app:testDebugUnitTest :app:lintDebug :app:assembleDebug
# With an Android emulator or test device connected:
./gradlew :app:connectedDebugAndroidTest
```

Release builds use R8 minification and resource shrinking. See [architecture](docs/ARCHITECTURE.md) for module boundaries. Outfit is bundled under the SIL Open Font Licence; its licence is included with the font assets.

</details>
