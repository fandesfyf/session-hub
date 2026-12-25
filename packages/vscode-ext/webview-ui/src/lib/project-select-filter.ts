import {
  abbreviateHomePath,
  projectFolderName,
} from "./sessions-grouping.js";
import { isCurrentWorkspace } from "./session-meta.js";

export interface ProjectSelectItem {
  /** Filter value (project key). */
  key: string;
  path: string;
  count: number;
}

export function filterProjectSelectItems(
  items: ProjectSelectItem[],
  query: string,
): ProjectSelectItem[] {
  const q = query.trim().toLowerCase();
  if (!q) return items;
  return items.filter((item) => {
    const folder = projectFolderName(item.path).toLowerCase();
    const key = item.key.toLowerCase();
    const path = item.path.toLowerCase();
    const short = abbreviateHomePath(item.path).toLowerCase();
    return (
      folder.includes(q) ||
      key.includes(q) ||
      path.includes(q) ||
      short.includes(q)
    );
  });
}

export function sortProjectSelectItems(
  items: ProjectSelectItem[],
  currentWorkspace?: string,
): ProjectSelectItem[] {
  return [...items].sort((a, b) => {
    if (currentWorkspace) {
      const aCur = isCurrentWorkspace(a.path, currentWorkspace);
      const bCur = isCurrentWorkspace(b.path, currentWorkspace);
      if (aCur && !bCur) return -1;
      if (!aCur && bCur) return 1;
    }
    if (b.count !== a.count) return b.count - a.count;
    return projectFolderName(a.path).localeCompare(projectFolderName(b.path), "zh");
  });
}