import type { SessionAnchor } from "../types.js";

export type SessionListSortKey =
  | "date-desc"
  | "date-asc"
  | "messages-desc"
  | "messages-asc"
  | "changes-desc"
  | "changes-asc"
  | "size-desc"
  | "size-asc";

export const DEFAULT_SESSION_LIST_SORT: SessionListSortKey = "date-desc";

export const SESSION_LIST_SORT_OPTIONS: Array<{
  key: SessionListSortKey;
  label: string;
  title: string;
  group: "sort";
}> = [
  {
    key: "date-desc",
    label: "日期（最新）",
    title: "按会话最后修改时间（last_modified），新的在前",
    group: "sort",
  },
  {
    key: "date-asc",
    label: "日期（最旧）",
    title: "按会话最后修改时间（last_modified），旧的在前",
    group: "sort",
  },
  {
    key: "messages-desc",
    label: "消息（从高到低）",
    title: "按会话消息总数（message_count / turn_count），多的在前",
    group: "sort",
  },
  {
    key: "messages-asc",
    label: "消息（从低到高）",
    title: "按会话消息总数（message_count / turn_count），少的在前",
    group: "sort",
  },
  {
    key: "changes-desc",
    label: "更改（从高到低）",
    title: "按改动的文件个数（files_changed），不是代码行数",
    group: "sort",
  },
  {
    key: "changes-asc",
    label: "更改（从低到高）",
    title: "按改动的文件个数（files_changed），不是代码行数",
    group: "sort",
  },
  {
    key: "size-desc",
    label: "文件大小（从大到小）",
    title: "按原始记录文件字节大小（file_size）",
    group: "sort",
  },
  {
    key: "size-asc",
    label: "文件大小（从小到大）",
    title: "按原始记录文件字节大小（file_size）",
    group: "sort",
  },
];

export function sessionMessageCount(session: SessionAnchor): number {
  if (session.message_count !== undefined) return session.message_count;
  if (session.turn_count !== undefined) return session.turn_count;
  return 0;
}

export function sessionFilesChanged(session: SessionAnchor): number {
  return session.files_changed ?? 0;
}

export function sessionFileSize(session: SessionAnchor): number {
  return session.file_size ?? 0;
}

export function compareSessionAnchors(
  a: SessionAnchor,
  b: SessionAnchor,
  key: SessionListSortKey,
): number {
  switch (key) {
    case "date-desc":
      return Date.parse(b.last_modified) - Date.parse(a.last_modified);
    case "date-asc":
      return Date.parse(a.last_modified) - Date.parse(b.last_modified);
    case "messages-desc":
      return sessionMessageCount(b) - sessionMessageCount(a);
    case "messages-asc":
      return sessionMessageCount(a) - sessionMessageCount(b);
    case "changes-desc":
      return sessionFilesChanged(b) - sessionFilesChanged(a);
    case "changes-asc":
      return sessionFilesChanged(a) - sessionFilesChanged(b);
    case "size-desc":
      return sessionFileSize(b) - sessionFileSize(a);
    case "size-asc":
      return sessionFileSize(a) - sessionFileSize(b);
    default:
      return 0;
  }
}

/** Stable tie-break: newer date first, then title. */
function tieBreak(a: SessionAnchor, b: SessionAnchor, primary: number): number {
  if (primary !== 0) return primary;
  const byDate = Date.parse(b.last_modified) - Date.parse(a.last_modified);
  if (byDate !== 0) return byDate;
  return a.title.localeCompare(b.title);
}

export function sortSessionAnchors(
  sessions: SessionAnchor[],
  key: SessionListSortKey = DEFAULT_SESSION_LIST_SORT,
): SessionAnchor[] {
  return [...sessions].sort((a, b) => tieBreak(a, b, compareSessionAnchors(a, b, key)));
}