import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it, vi } from "vitest";

import { SessionHubDatabase } from "../db/index.js";
import { recordQuotaRefreshResults } from "./quota-usage-snapshots.js";

const tempDirs: string[] = [];

afterEach(() => {
  for (const dir of tempDirs.splice(0)) {
    fs.rmSync(dir, { recursive: true, force: true });
  }
  vi.restoreAllMocks();
  vi.unstubAllEnvs();
});

describe("recordQuotaRefreshResults", () => {
  it("does not overwrite codex pct with not_logged_in when rollout exists", () => {
    const home = fs.mkdtempSync(path.join(os.tmpdir(), "shub-db-"));
    tempDirs.push(home);
    const sessions = path.join(home, ".codex", "sessions", "2026", "12", "02");
    fs.mkdirSync(sessions, { recursive: true });
    fs.writeFileSync(
      path.join(sessions, "rollout-test.jsonl"),
      `${JSON.stringify({
        timestamp: "2026-12-02T10:00:00.000Z",
        type: "event_msg",
        payload: {
          type: "token_count",
          rate_limits: { primary: { used_percent: 44 } },
        },
      })}\n`,
    );
    vi.stubEnv("HOME", home);
    vi.stubEnv("USERPROFILE", home);
    vi.spyOn(os, "homedir").mockReturnValue(home);
    const dbPath = path.join(home, "test.db");
    const db = new SessionHubDatabase(dbPath);
    db.recordQuotaSnapshot({
      provider: "codex",
      recordedAt: "2026-12-01T00:00:00.000Z",
      rawJson: JSON.stringify({
        source: "quota_fetch",
        status: "not_logged_in",
        windows: [],
        message: "Codex CLI 未登录（无 auth.json）",
      }),
    });
    recordQuotaRefreshResults(db, [
      {
        provider: "codex",
        status: "not_logged_in",
        reason: "missing_credentials",
        message: "Codex CLI 未登录（无 auth.json）",
        windows: [],
        recordedAt: new Date().toISOString(),
      },
    ]);
    const latest = db.getLatestQuota("codex");
    expect(latest?.usedPct).toBe(44);
    db.close();
  });
});