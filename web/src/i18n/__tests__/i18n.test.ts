import { afterEach, describe, expect, it } from "vitest";
import {
  en,
  getActiveLocale,
  getLocalePreference,
  resetLocaleForTests,
  setLocalePreference,
  t,
  tp,
  translate,
  zh,
} from "../index";

function extractPlaceholders(value: string): string[] {
  return [...value.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
}

describe("web i18n", () => {
  afterEach(() => {
    window.localStorage.clear();
    resetLocaleForTests("en");
  });

  it("keeps exact key parity between English and Chinese catalogs", () => {
    const enKeys = Object.keys(en).sort();
    const zhKeys = Object.keys(zh).sort();
    expect(zhKeys).toEqual(enKeys);
  });

  it("has non-empty values and matching placeholders across catalogs", () => {
    for (const key of Object.keys(en) as Array<keyof typeof en>) {
      expect(en[key].trim().length, `en.${key} should not be empty`).toBeGreaterThan(0);
      expect(zh[key].trim().length, `zh.${key} should not be empty`).toBeGreaterThan(0);
      expect(
        extractPlaceholders(zh[key]),
        `placeholder mismatch for ${key}`,
      ).toEqual(extractPlaceholders(en[key]));
    }
  });

  it("interpolates variables and selects plural forms", () => {
    expect(translate("en", "settings_cycle_weeks", { count: 2 })).toBe("2-week cycle");
    expect(translate("zh", "settings_cycle_weeks", { count: 2 })).toBe("2 周循环");
    expect(translate("en", "feedback_undone", { label: "Maths" })).toBe("Undid Maths");
    expect(translate("zh", "feedback_undone", { label: "Maths" })).toBe("已撤销：Maths");

    resetLocaleForTests("en");
    expect(tp("count_periods_one", "count_periods_other", 1)).toBe("1 period");
    expect(tp("count_periods_one", "count_periods_other", 4)).toBe("4 periods");

    resetLocaleForTests("zh");
    expect(tp("count_periods_one", "count_periods_other", 1)).toBe("1 节课");
    expect(tp("count_periods_one", "count_periods_other", 4)).toBe("4 节课");
  });

  it("persists locale preference and updates document.documentElement.lang", () => {
    setLocalePreference("zh");
    expect(getLocalePreference()).toBe("zh");
    expect(getActiveLocale()).toBe("zh");
    expect(document.documentElement.lang).toBe("zh");
    expect(window.localStorage.getItem("tempo-locale")).toBe("zh");
    expect(t("nav_timetable")).toBe("课表");

    setLocalePreference("en");
    expect(document.documentElement.lang).toBe("en");
    expect(t("nav_timetable")).toBe("Timetable");

    setLocalePreference("system");
    expect(window.localStorage.getItem("tempo-locale")).toBeNull();
  });
});
