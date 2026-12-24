/** SQLite and Zod index-freshness fields require integer epoch milliseconds. */
export function normalizeFileMtimeMs(ms: number): number {
  if (!Number.isFinite(ms)) {
    return 0;
  }
  return Math.trunc(ms);
}