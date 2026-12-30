import { describe, expect, it } from "vitest";
import { i18nMessageKeys, setUiLocale, t, uiLocale } from "./i18n.js";

describe("i18n", () => {
  it("zh-CN and en share the same keys", () => {
    const zh = new Set(i18nMessageKeys("zh-CN"));
    const en = new Set(i18nMessageKeys("en"));
    const onlyZh = [...zh].filter((k) => !en.has(k));
    const onlyEn = [...en].filter((k) => !zh.has(k));
    expect(onlyZh).toEqual([]);
    expect(onlyEn).toEqual([]);
  });

  it("setUiLocale normalizes IDE language tags", () => {
    setUiLocale("zh-CN");
    expect(uiLocale()).toBe("zh-CN");
    expect(t("nav.refresh")).toBe("刷新");

    setUiLocale("zh-hans");
    expect(uiLocale()).toBe("zh-CN");

    setUiLocale("en-US");
    expect(uiLocale()).toBe("en");
    expect(t("nav.refresh")).toBe("Refresh");

    setUiLocale(undefined);
    expect(uiLocale()).toBe("zh-CN");

    setUiLocale("");
    expect(uiLocale()).toBe("zh-CN");
  });
});