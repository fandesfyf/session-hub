import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import { loadLatestCodexRolloutRateLimits } from "./quota-codex-local.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

describe("loadLatestCodexRolloutRateLimits", () => {
  it("reads newest rollout token_count rate_limits without auth.json", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "codex-home-"));
    tempDirs.push(home);
    const sessions = path.join(home, "sessions", "2026", "12", "01");
    fs.mkdirSync(sessions, { recursive: true });
    const older = path.join(sessions, "rollout-old.jsonl");
    const newer = path.join(sessions, "rollout-new.jsonl");
    fs.writeFileSync(
      older,
      `${JSON.stringify({
        timestamp: "2026-12-01T09:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: { primary: { used_percent: 5 } },
        },
      })}\n`,
    );
    const now = Date.now();
    fs.utimesSync(older, now / 1000 - 60, now / 1000 - 60);
    fs.writeFileSync(
      newer,
      `${JSON.stringify({
        timestamp: "2026-12-01T12:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: {
            primary: { used_percent: 33, limit_window_seconds: 18_000 },
            secondary: { used_percent: 7, limit_window_seconds: 6_048_000 },
          },
        },
      })}\n`,
    );
    fs.utimesSync(newer, now / 1000, now / 1000);
    const hit = loadLatestCodexRolloutRateLimits({ codexHome: home, maxFiles: 10 });
    expect(hit?.limits).toMatchObject({
      primary: { used_percent: 33 },
      secondary: { used_percent: 7 },
    });
  });
});