import { t } from "./i18n.js";
import { PRIMARY_PROVIDER_IDS, type ProviderId, type SessionAnchor } from "../types.js";
import { isCurrentWorkspace, normalizePath } from "./session-meta.js";
import type { SessionListGroupBy } from "./session-list-prefs.js";
import {
  DEFAULT_SESSION_LIST_SORT,
  sortSessionAnchors,
  type SessionListSortKey,
} from "./session-list-sort.js";

/** Unix home directory path (/home/user or /Users/user). */
export function isHomeDirectoryPath(path: string): boolean {
  const n = normalizePath(path);
  if (/^\/(?:home|Users)\/[^/]+$/.test(n)) return true;
  return /^[A-Za-z]:\/Users\/[^/]+$/i.test(n);
}

export function projectFolderName(path: string): string {
  const cwd = path?.trim();
  if (!cwd) return t("group.noProjectPath");
  if (isHomeDirectoryPath(cwd)) return "~";
  const parts = cwd.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? cwd;
}

export function abbreviateHomePath(path: string, homePrefix?: string): string {
  const n = normalizePath(path);
  if (!n) return "";
  if (homePrefix) {
    const home = normalizePath(homePrefix);
    if (n === home) return "~";
    if (n.startsWith(`${home}/`)) return `~${n.slice(home.length)}`;
  }
  const m = n.match(/^\/(?:home|Users)\/[^/]+(\/.*)?$/);
  if (m) {
    const rest = m[1] ?? "";
    return rest ? `~${rest}` : "~";
  }
  const win = n.match(/^[A-Za-z]:\/Users\/[^/]+(\/.*)?$/i);
  if (win) {
    const rest = win[1] ?? "";
    return rest ? `~${rest}` : "~";
  }
  return n;
}

/** Display path with `$HOME` abbreviated as `~`. */
export const shortenPathForDisplay = abbreviateHomePath;

export function projectKey(session: SessionAnchor): string {
  const cwd = session.cwd?.trim();
  if (!cwd) return t("group.noProjectPath");
  return projectFolderName(cwd);
}

export function projectPath(session: SessionAnchor): string {
  return session.cwd ?? "";
}

export interface ProjectGroup {
  key: string;
  path: string;
  groupBy: SessionListGroupBy;
  provider?: ProviderId;
  modelLabel?: string;
  sessions: SessionAnchor[];
}

const UNKNOWN_MODEL_KEY = "__unknown_model__";

export function groupSessions(
  sessions: SessionAnchor[],
  groupBy: SessionListGroupBy,
  sortKey: SessionListSortKey = DEFAULT_SESSION_LIST_SORT,
): ProjectGroup[] {
  switch (groupBy) {
    case "none":
      return [
        {
          key: "",
          path: "",
          groupBy: "none",
          sessions: sortSessionAnchors(sessions, sortKey),
        },
      ];
    case "provider":
      return groupByProvider(sessions, sortKey);
    case "model":
      return groupByModel(sessions, sortKey);
    default:
      return groupByProject(sessions, sortKey);
  }
}

function groupByProvider(
  sessions: SessionAnchor[],
  sortKey: SessionListSortKey,
): ProjectGroup[] {
  const map = new Map<ProviderId, SessionAnchor[]>();
  for (const p of PRIMARY_PROVIDER_IDS) {
    map.set(p, []);
  }
  for (const s of sessions) {
    map.get(s.provider)?.push(s);
  }
  const groups: ProjectGroup[] = [];
  for (const p of PRIMARY_PROVIDER_IDS) {
    const list = map.get(p) ?? [];
    if (list.length === 0) continue;
    groups.push({
      key: p,
      path: "",
      groupBy: "provider",
      provider: p,
      sessions: sortSessionAnchors(list, sortKey),
    });
  }
  return groups;
}

function groupByModel(
  sessions: SessionAnchor[],
  sortKey: SessionListSortKey,
): ProjectGroup[] {
  const map = new Map<string, SessionAnchor[]>();
  for (const s of sessions) {
    const label = s.model?.trim() || UNKNOWN_MODEL_KEY;
    const bucket = map.get(label);
    if (bucket) bucket.push(s);
    else map.set(label, [s]);
  }
  const groups: ProjectGroup[] = [];
  for (const [label, list] of map.entries()) {
    groups.push({
      key: label,
      path: "",
      groupBy: "model",
      modelLabel: label === UNKNOWN_MODEL_KEY ? undefined : label,
      sessions: sortSessionAnchors(list, sortKey),
    });
  }
  return sortSessionGroupsByRecency(groups);
}

export function groupByProject(
  sessions: SessionAnchor[],
  sortKey: SessionListSortKey = DEFAULT_SESSION_LIST_SORT,
): ProjectGroup[] {
  const map = new Map<string, ProjectGroup>();
  for (const s of sessions) {
    const key = projectKey(s);
    const path = projectPath(s);
    let g = map.get(key);
    if (!g) {
      g = { key, path, groupBy: "project", sessions: [] };
      map.set(key, g);
    }
    g.sessions.push(s);
  }
  for (const g of map.values()) {
    g.sessions = sortSessionAnchors(g.sessions, sortKey);
  }
  return sortProjectGroups([...map.values()]);
}

export function sortSessionGroupsByRecency(groups: ProjectGroup[]): ProjectGroup[] {
  return [...groups].sort((a, b) => {
    const ta = a.sessions[0] ? Date.parse(a.sessions[0].last_modified) : 0;
    const tb = b.sessions[0] ? Date.parse(b.sessions[0].last_modified) : 0;
    return tb - ta;
  });
}

export function sortProjectGroups(
  groups: ProjectGroup[],
  currentWorkspace?: string,
): ProjectGroup[] {
  return [...groups].sort((a, b) => {
    if (currentWorkspace) {
      const aCur = isCurrentWorkspace(a.path, currentWorkspace);
      const bCur = isCurrentWorkspace(b.path, currentWorkspace);
      if (aCur && !bCur) return -1;
      if (!aCur && bCur) return 1;
    }
    const ta = a.sessions[0] ? Date.parse(a.sessions[0].last_modified) : 0;
    const tb = b.sessions[0] ? Date.parse(b.sessions[0].last_modified) : 0;
    return tb - ta;
  });
}

export function sumSessionCost(sessions: SessionAnchor[]): number {
  return sessions.reduce((acc, s) => acc + (s.estimated_cost_usd ?? 0), 0);
}