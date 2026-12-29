import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import fs from "node:fs";
import os from "node:os";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import {
  runIncrementalScan,
  SessionHubDatabase,
  type SessionId,
} from "@session-hub/core";

import { listRegisteredMcpToolNames } from "./server.js";
import type { McpToolHost } from "./host.js";
import { executeMcpTool } from "./tools.js";
import { WRITE_TOOLS_DISABLED_CODE } from "./write-gate.js";
import { ToolInputError } from "./errors.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");

function fixtureRoots() {
  return {
    cursor: [join(repoRoot, "fixtures/cursor")],
    codex: [join(repoRoot, "fixtures/codex")],
    claude: [join(repoRoot, "fixtures/claude")],
    antigravity: [join(repoRoot, "fixtures/antigravity")],
    grok: [join(repoRoot, "fixtures/grok")],
  };
}

describe("MCP write tools gate", () => {
  let db: SessionHubDatabase;
  let hostReadonly: McpToolHost;
  let hostWrite: McpToolHost;
  const codexId = "codex:a1111111-1111-4111-8111-111111111111" as SessionId;

  beforeEach(async () => {
    db = new SessionHubDatabase({ memory: true });
    hostReadonly = {
      db,
      autoRefresh: false,
      writeToolsEnabled: false,
      scanOptions: { roots: fixtureRoots() },
    };
    hostWrite = { ...hostReadonly, writeToolsEnabled: true };
    await runIncrementalScan(db, { full: true, roots: fixtureRoots() });
  });

  afterEach(() => {
    db.close();
  });

  it("does not register mutation tools when write gate is off", () => {
    expect(listRegisteredMcpToolNames(hostReadonly)).not.toContain("rename_session");
    expect(listRegisteredMcpToolNames(hostReadonly)).toContain("export_session_markdown");
    expect(listRegisteredMcpToolNames(hostWrite)).toContain("rename_session");
  });

  it("export_session_markdown returns markdown without writing by default", async () => {
    const out = (await executeMcpTool(hostReadonly, "export_session_markdown", {
      session_id: codexId,
    })) as { markdown: string; session_id: string };
    expect(out.session_id).toBe(codexId);
    expect(out.markdown).toContain("---");
    expect(out.markdown.length).toBeGreaterThan(50);
  });

  it("rejects output_path when write tools disabled", async () => {
    const tmp = join(os.tmpdir(), `shub-export-${Date.now()}.md`);
    await expect(
      executeMcpTool(hostReadonly, "export_session_markdown", {
        session_id: codexId,
        output_path: tmp,
      }),
    ).rejects.toMatchObject({
      details: { code: WRITE_TOOLS_DISABLED_CODE },
    });
    expect(fs.existsSync(tmp)).toBe(false);
  });

  it("rename pin hide update SQLite only when write enabled", async () => {
    const jsonlPath = db.getSessionById(codexId)?.filePath;
    expect(jsonlPath).toBeTruthy();
    const before = fs.readFileSync(jsonlPath!, "utf8");

    await executeMcpTool(hostWrite, "rename_session", {
      session_id: codexId,
      title: "Renamed via MCP",
    });
    await executeMcpTool(hostWrite, "pin_session", { session_id: codexId, pinned: true });
    await executeMcpTool(hostWrite, "hide_session", { session_id: codexId, hidden: true });

    const row = db.getSessionById(codexId);
    expect(row?.customTitle).toBe("Renamed via MCP");
    expect(row?.pinned).toBe(true);
    expect(row?.hidden).toBe(true);
    expect(fs.readFileSync(jsonlPath!, "utf8")).toBe(before);

    await expect(
      executeMcpTool(hostReadonly, "rename_session", {
        session_id: codexId,
        title: "Nope",
      }),
    ).rejects.toBeInstanceOf(ToolInputError);
  });
});