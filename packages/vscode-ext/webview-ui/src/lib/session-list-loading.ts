/** When to show list empty hint vs initial loading spinner. */
export function shouldShowSessionsInitialLoading(
  sessionCount: number,
  listLoading: boolean,
  listEverLoaded: boolean,
): boolean {
  return sessionCount === 0 && listLoading && !listEverLoaded;
}

export function shouldShowSessionsEmptyHint(
  sessionCount: number,
  listLoading: boolean,
  listEverLoaded: boolean,
): boolean {
  return sessionCount === 0 && !listLoading && listEverLoaded;
}