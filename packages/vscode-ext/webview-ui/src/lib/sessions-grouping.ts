import type { SessionAnchor } from "../types.js";
import { isCurrentWorkspace } from "./session-meta.js";
import {
  DEFAULT_SESSION_LIST_SORT,
  sortSessionAnchors,
  type SessionListSortKey,
} from "./session-list-sort.js";

export function projectKey(session: SessionAnchor): string {
  const cwd = session.cwd?.trim();
  if (!cwd) return "（无项目路径）";
  const parts = cwd.replace(/\\/g, "/").split("/").filter(Boolean);
  return parts[parts.length - 1] ?? cwd;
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