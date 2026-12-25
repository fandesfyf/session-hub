/** In-memory monotonic revision for multi-client session list sync. */
export function createDataRevisionTracker(): {
  readonly value: number;
  bump: () => void;
  bumpIf: (condition: boolean) => void;
} {
  let value = 0;
  return {
    get value() {
      return value;
    },
    bump() {
      value += 1;
    },
    bumpIf(condition: boolean) {
      if (condition) {
        value += 1;
      }
    },
  };
}