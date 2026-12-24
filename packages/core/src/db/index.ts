export { defaultDataDir, resolveDataDir, resolveDbPath } from "./paths.js";
export { normalizeFileMtimeMs } from "./mtime.js";
export { SCHEMA_VERSION, migrate } from "./schema.js";
export { escapeFts5Match, likePatternContains } from "./fts.js";
export {
  SessionHubDatabase,
  type IndexedMessage,
  type SearchQuickParams,
  type SearchQuickResult,
  type ListRecentParams,
  type SessionMetaUpdate,
  type MetadataSnapshotV1,
  type UsageStatsRow,
  type ModelUsageStatsRow,
  type FileSessionHit,
  type SessionHubDatabaseOptions,
} from "./database.js";