import { describe, expect, it, vi } from "vitest";

vi.mock("vscode", () => ({
  window: {
    createStatusBarItem: () => ({
      show: vi.fn(),
      dispose: vi.fn(),
      command: "",
      text: "",
      tooltip: "",
    }),
  },
  StatusBarAlignment: { Right: 1 },
  ThemeColor: class ThemeColor {},
}));

import { SessionHubStatusBar } from "./status-bar.js";

describe("SessionHubStatusBar open dashboard wiring", () => {
  it("does not expose openDashboard (status bar uses command only)", () => {
    const daemon = {
      indexStatus: async () => ({
        session_count: 0,
        index_freshness: { possibly_stale: false },
      }),
      usage: async () => ({ buckets: [] }),
    };
    const bar = new SessionHubStatusBar(daemon as never);
    expect(typeof (bar as { openDashboard?: unknown }).openDashboard).toBe("undefined");
  });
});