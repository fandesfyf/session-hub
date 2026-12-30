import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import PromoVideo from "../components/PromoVideo.vue";
import "./custom.css";

const LANG_KEY = "sh-docs-lang-pref";

function maybeAutoRedirectLocale(): void {
  if (typeof window === "undefined") {
    return;
  }
  const { pathname, search, hash } = window.location;
  const isZh = pathname.startsWith("/session-hub/zh/") || pathname === "/session-hub/zh";
  const isRoot =
    pathname === "/session-hub/" ||
    pathname === "/session-hub" ||
    pathname === "/session-hub/index.html";

  // Remember explicit navigation to /zh/ or switching back to English root
  try {
    const saved = window.sessionStorage.getItem(LANG_KEY);
    if (isZh) {
      window.sessionStorage.setItem(LANG_KEY, "zh");
      return;
    }
    if (saved === "zh" && isRoot) {
      window.sessionStorage.setItem(LANG_KEY, "en");
      return;
    }
    if (saved === "en") {
      return;
    }
    if (isRoot) {
      const lang = (navigator.languages?.[0] ?? navigator.language ?? "").toLowerCase();
      if (lang.startsWith("zh")) {
        window.sessionStorage.setItem(LANG_KEY, "zh");
        window.location.replace(`/session-hub/zh/${search}${hash}`);
      }
    }
  } catch {
    /* ignore storage errors */
  }
}

export default {
  extends: DefaultTheme,
  enhanceApp({ app, router }) {
    app.component("PromoVideo", PromoVideo);
    if (typeof window !== "undefined") {
      maybeAutoRedirectLocale();
      const origAfterRouteChanged = router.onAfterRouteChanged;
      router.onAfterRouteChanged = (to) => {
        if (to.startsWith("/session-hub/zh")) {
          try {
            window.sessionStorage.setItem(LANG_KEY, "zh");
          } catch {
            /* ignore */
          }
        }
        origAfterRouteChanged?.(to);
      };
    }
  },
} satisfies Theme;
