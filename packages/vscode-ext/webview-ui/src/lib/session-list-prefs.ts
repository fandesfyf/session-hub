import {
  DEFAULT_SESSION_LIST_SORT,
  type SessionListSortKey,
} from "./session-list-sort.js";

const STORAGE_KEY = "session-hub.sessionListPrefs";

export type SessionListGroupBy = "project" | "none" | "provider" | "model";

export type SessionListPrefs = {
  sortKey: SessionListSortKey;
  groupBy: SessionListGroupBy;
  compactRows: boolean;
  /** When true, list row opens session in editor panel (`panel/open`) instead of inline history. */
  openChatInEditor: boolean;
};

const DEFAULT_PREFS: SessionListPrefs = {
  sortKey: DEFAULT_SESSION_LIST_SORT,
  groupBy: "project",
  compactRows: false,
  openChatInEditor: false,
};

const GROUP_BY_KEYS = new Set<SessionListGroupBy>([
  "project",
  "none",
  "provider",
  "model",
]);

const SORT_KEYS = new Set<SessionListSortKey>([
  "date-desc",
  "date-asc",
  "messages-desc",
  "messages-asc",
  "changes-desc",
  "changes-asc",
  "size-desc",
  "size-asc",
]);

export const SESSION_LIST_PREFS_EVENT = "session-hub:session-list-prefs";

export function readSessionListPrefs(): SessionListPrefs {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return { ...DEFAULT_PREFS };
    const parsed = JSON.parse(raw) as Partial<SessionListPrefs>;
    return {
      sortKey:
        parsed.sortKey && SORT_KEYS.has(parsed.sortKey)
          ? parsed.sortKey
          : DEFAULT_PREFS.sortKey,
      groupBy:
        parsed.groupBy && GROUP_BY_KEYS.has(parsed.groupBy)
          ? parsed.groupBy
          : DEFAULT_PREFS.groupBy,
      compactRows: Boolean(parsed.compactRows),
      openChatInEditor: Boolean(parsed.openChatInEditor),
    };
  } catch {
    return { ...DEFAULT_PREFS };
  }
}

export function writeSessionListPrefs(prefs: SessionListPrefs): void {
  localStorage.setItem(STORAGE_KEY, JSON.stringify(prefs));
  window.dispatchEvent(new CustomEvent(SESSION_LIST_PREFS_EVENT));
}