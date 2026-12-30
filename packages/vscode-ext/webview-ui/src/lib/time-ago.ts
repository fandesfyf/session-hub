import { t } from "./i18n.js";

export function timeAgo(iso: string): string {
  const ts = Date.parse(iso);
  if (Number.isNaN(ts)) return iso;
  const sec = Math.max(0, Math.floor((Date.now() - ts) / 1000));
  if (sec < 45) return t("time.justNow");
  if (sec < 60) return t("time.secondsAgo", { n: sec });
  const min = Math.floor(sec / 60);
  if (min < 60) return t("time.minutesAgo", { n: min });
  const hr = Math.floor(min / 60);
  if (hr < 48) return t("time.hoursAgo", { n: hr });
  const day = Math.floor(hr / 24);
  if (day < 30) return t("time.daysAgo", { n: day });
  return new Date(ts).toLocaleDateString();
}