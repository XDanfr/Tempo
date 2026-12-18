# Localization Guide

Tempo supports multi-language UI strings on both **Android** and **Web** using standard, translator-friendly resource catalogs with shared `snake_case` keys.

Simplified Chinese (`zh`) is included as the reference example translation alongside the default English (`en`) catalog.

## File Layout

| Platform | Default (English) | Example Translation (Chinese) |
| --- | --- | --- |
| Android | `app/src/main/res/values/strings.xml` | `app/src/main/res/values-zh/strings.xml` |
| Web | `web/src/i18n/locales/en.json` | `web/src/i18n/locales/zh.json` |

Both platforms also expose an in-app **Settings → Language** picker (`System default`, `English`, `中文`).

- On **Android 13+**, the picker delegates to the system `LocaleManager` so it stays in sync with Android's per-app language settings (`app/src/main/res/xml/locales_config.xml`).
- On **Android 8–12**, the selection is stored in `SharedPreferences` and applied in `MainActivity.attachBaseContext`.
- On **Web**, the selection is stored in `localStorage` under `tempo-locale`, synced to `<html lang>`, and updates the UI immediately without reloading.

## Adding a New Language

1. **Android**
   - Copy `app/src/main/res/values/strings.xml` to `app/src/main/res/values-<code>/strings.xml` and translate all values (keep format placeholders like `%1$d` and `%1$s` intact).
   - Add `<locale android:name="<code>" />` to `app/src/main/res/xml/locales_config.xml`.
   - Add the language option to `LocaleStore.supportedOptions` in `app/src/main/java/cc/xdan/tempo/i18n/LocaleStore.kt` and its label to `languageOptionLabel` in `app/src/main/java/cc/xdan/tempo/i18n/LocalizedLabels.kt`.

2. **Web**
   - Copy `web/src/i18n/locales/en.json` to `web/src/i18n/locales/<code>.json` and translate all values (keep interpolation placeholders like `{count}` and `{label}` intact).
   - Register the catalog in `web/src/i18n/index.ts` (`SupportedLocale`, `CATALOGS`, `LOCALE_OPTIONS`, `SUPPORTED_LOCALES`, `normalizeTag`, and `readStoredPreference`).
   - Add the label branch in `localeLabel` in `web/src/screens/SettingsScreen.tsx`.

3. **Verify parity**
   - Web: `npm --prefix web test -- --run src/i18n/__tests__/i18n.test.ts`
   - Android: `./gradlew :app:testDebugUnitTest --tests cc.xdan.tempo.i18n.LocalizationParityTest`
