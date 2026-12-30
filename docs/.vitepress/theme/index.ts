import DefaultTheme from "vitepress/theme";
import type { Theme } from "vitepress";
import PromoVideo from "../components/PromoVideo.vue";
import "./custom.css";

export default {
  extends: DefaultTheme,
  enhanceApp({ app }) {
    app.component("PromoVideo", PromoVideo);
  },
} satisfies Theme;
