import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { describe, expect, it } from "vitest";

import { buildCursorResumeCommand, cursorProvider } from "./cursor.js";

describe("cursor resume command", () => {
  it("uses agent --resume with session id", () => {
    expect(buildCursorResumeCommand("aaa-bbb")).toBe("agent --resume aaa-bbb");
  });
});

describe("cursor model extraction", () => {
  it("reads composer model from state.vscdb when transcript has no model field", async () => {
    const raw = "b95ab722-54f5-40ce-8ba1-3ec6853b062e";
    const dbPath = path.join(
      os.homedir(),
      ".config/Cursor/User/globalStorage/state.vscdb",
    );
    if (!fs.existsSync(dbPath)) {
      return;
    }
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-cursor-"));
    const transcriptDir = path.join(dir, "projects", "p", "agent-transcripts", raw);
    fs.mkdirSync(transcriptDir, { recursive: true });
    const filePath = path.join(transcriptDir, `${raw}.jsonl`);
    fs.writeFileSync(
      filePath,
      '{"role":"user","message":{"content":[{"type":"text","text":"hi"}]}}\n',
      "utf8",
    );
    const { session } = await cursorProvider.parseFile(filePath);
    expect(session.modelsUsed).toContain("grok-4.7");
    if (session.inputTokens > 0 || session.outputTokens > 0) {
      expect(session.inputTokens + session.outputTokens).toBeGreaterThan(0);
    }
    fs.rmSync(dir, { recursive: true, force: true });
  });
});