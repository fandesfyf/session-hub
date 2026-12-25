import type { SessionAnchor } from "../types.js";
import { isCurrentWorkspace, normalizePath } from "./session-meta.js";
import {
  DEFAULT_SESSION_LIST_SORT,
  sortSessionAnchors,
  type SessionListSortKey,
} from "./session-list-sort.js";

/** Unix home directory path (/home/user or /Users/user). */
export function isHomeDirectoryPath(path: string): boolean {
  const n = normalizePath(path);
  return /^\/(?:home|Users)\/[^/]+$/.test(n);
}

export function projectFolderName(path: string): string {
  const cwd = path?.trim();
  if (!cwd) return "（无项目路径）";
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
  return n;
}

/** Display path with `$HOME` abbreviated as `~`. */
export const shortenPathForDisplay = abbreviateHomePath;

export function projectKey(session: SessionAnchor): string {
  const cwd = session.cwd?.trim();
  if (!cwd) return "（无项目路径）";
  return projectFolderName(cwd);
}

export function projectPath(session: SessionAnchor): string {
  return session.cwd ?? "";
}

export interface ProjectGroup {
  key: string;
  path: string;
  sessions: SessionAnchor[];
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
      g = { key, path, sessions: [] };
      map.set(key, g);
    }
    g.sessions.push(s);
  }
  for (const g of map.values()) {
    g.sessions = sortSessionAnchors(g.sessions, sortKey);
  }
  return sortProjectGroups([...map.values()]);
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