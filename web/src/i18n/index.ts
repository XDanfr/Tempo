import { useSyncExternalStore } from "react";
import en from "./locales/en.json";
import zh from "./locales/zh.json";

export type SupportedLocale = "en" | "zh";
export type LocalePreference = "system" | SupportedLocale;
export type TranslationKey = keyof typeof en;
export type TranslationVars = Record<string, string | number>;

const STORAGE_KEY = "tempo-locale";

const CATALOGS: Record<SupportedLocale, Record<string, string>> = {
  en,
  zh,
};

export interface LocaleOption {
  code: LocalePreference;
  nativeLabel: string;
}

export const LOCALE_OPTIONS: ReadonlyArray<LocaleOption> = [
  { code: "system", nativeLabel: "" },
  { code: "en", nativeLabel: "English" },
  { code: "zh", nativeLabel: "中文" },
];

export const SUPPORTED_LOCALES: ReadonlyArray<SupportedLocale> = ["en", "zh"];

const listeners = new Set<() => void>();

function normalizeTag(raw: string | null | undefined): SupportedLocale | null {
  if (!raw) return null;
  const base = raw.trim().toLowerCase().split(/[-_]/)[0];
  if (base === "en" || base === "zh") return base;
  return null;
}

export function detectSystemLocale(): SupportedLocale {
  if (typeof navigator === "undefined") return "en";
  const candidates = navigator.languages?.length ? navigator.languages : [navigator.language];
  for (const tag of candidates) {
    const match = normalizeTag(tag);
    if (match) return match;
  }
  return "en";
}

function readStoredPreference(): LocalePreference {
  if (typeof window === "undefined") return "system";
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (raw === "en" || raw === "zh" || raw === "system") return raw;
  } catch {
    // ignore storage failures
  }
  return "system";
}

let currentPreference: LocalePreference = readStoredPreference();

function syncDocumentLang(locale: SupportedLocale): void {
  if (typeof document !== "undefined" && document.documentElement) {
    document.documentElement.lang = locale;
  }
}

export function resolveLocale(preference: LocalePreference = currentPreference): SupportedLocale {
  return preference === "system" ? detectSystemLocale() : preference;
}

export function getLocalePreference(): LocalePreference {
  return currentPreference;
}

export function getActiveLocale(): SupportedLocale {
  return resolveLocale(currentPreference);
}

export function setLocalePreference(preference: LocalePreference): void {
  currentPreference = preference;
  if (typeof window !== "undefined") {
    try {
      if (preference === "system") {
        window.localStorage.removeItem(STORAGE_KEY);
      } else {
        window.localStorage.setItem(STORAGE_KEY, preference);
      }
    } catch {
      // ignore storage failures
    }
  }
  syncDocumentLang(resolveLocale(preference));
  for (const listener of listeners) {
    listener();
  }
}

export function resetLocaleForTests(preference: LocalePreference = "en"): void {
  currentPreference = preference;
  syncDocumentLang(resolveLocale(preference));
  for (const listener of listeners) {
    listener();
  }
}

function interpolate(template: string, vars?: TranslationVars): string {
  if (!vars) return template;
  return template.replace(/\{(\w+)\}/g, (match, name: string) => {
    const value = vars[name];
    return value === undefined ? match : String(value);
  });
}

export function translate(
  locale: SupportedLocale,
  key: TranslationKey,
  vars?: TranslationVars,
): string {
  const catalog = CATALOGS[locale];
  const template = catalog?.[key] ?? CATALOGS.en[key] ?? key;
  return interpolate(template, vars);
}

export function t(key: TranslationKey, vars?: TranslationVars): string {
  return translate(getActiveLocale(), key, vars);
}

export function tp(
  oneKey: TranslationKey,
  otherKey: TranslationKey,
  count: number,
  vars?: TranslationVars,
): string {
  const key = count === 1 ? oneKey : otherKey;
  return t(key, { count, ...vars });
}

function subscribe(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

function getSnapshot(): LocalePreference {
  return currentPreference;
}

function getServerSnapshot(): LocalePreference {
  return "system";
}

export function useI18n() {
  const preference = useSyncExternalStore(subscribe, getSnapshot, getServerSnapshot);
  const locale = resolveLocale(preference);
  return {
    preference,
    locale,
    setPreference: setLocalePreference,
    t: (key: TranslationKey, vars?: TranslationVars) => translate(locale, key, vars),
    tp: (oneKey: TranslationKey, otherKey: TranslationKey, count: number, vars?: TranslationVars) =>
      translate(locale, count === 1 ? oneKey : otherKey, { count, ...vars }),
  };
}

// Initialize document lang on module load.
syncDocumentLang(getActiveLocale());

export { en, zh };

export function localizedSessionWord(raw: string): string {
  if (raw === "lesson") return t("word_session_lesson");
  if (raw === "shift") return t("word_session_shift");
  if (raw === "activity") return t("word_session_activity");
  return t("word_session_session");
}

export function localizedSubjectWord(raw: string): string {
  if (raw === "module") return t("word_subject_module");
  if (raw === "activity") return t("word_subject_activity");
  return t("word_subject_subject");
}

export function localizedAchievementTitle(id: string): string {
  const key = `ach_${id.toLowerCase()}_title` as TranslationKey;
  return key in en ? t(key) : id;
}

export function localizedAchievementDetail(id: string): string {
  const key = `ach_${id.toLowerCase()}_detail` as TranslationKey;
  return key in en ? t(key) : "";
}
