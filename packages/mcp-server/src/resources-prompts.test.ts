import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { InMemoryTransport } from "@modelcontextprotocol/sdk/inMemory.js";
import {
  runIncrementalScan,
  SessionHubDatabase,
  type SessionId,
} from "@session-hub/core";

import { createSessionHubMcpServer } from "./server.js";
import type { McpToolHost } from "./host.js";

const repoRoot = join(dirname(fileURLToPath(import.meta.url)), "../../..");
const codexId = "codex:a1111111-1111-4111-8111-111111111111" as SessionId;

describe("MCP resources and prompts", () => {
  let db: SessionHubDatabase;
  let client: Client | undefined;

  beforeEach(async () => {
    db = new SessionHubDatabase({ memory: true });
    await runIncrementalScan(db, {
      full: true,
      roots: {
        cursor: [join(repoRoot, "fixtures/cursor")],
        codex: [join(repoRoot, "fixtures/codex")],
        claude: [join(repoRoot, "fixtures/claude")],
        antigravity: [join(repoRoot, "fixtures/antigravity")],
        grok: [join(repoRoot, "fixtures/grok")],
      },
    });
    const host: McpToolHost = {
      db,
      autoRefresh: false,
      writeToolsEnabled: false,
      scanOptions: { roots: { codex: [join(repoRoot, "fixtures/codex")] } },
    };
    const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
    const server = createSessionHubMcpServer(host);
    await server.connect(serverTransport);
    client = new Client({ name: "test", version: "0" });
    await client.connect(clientTransport);
  });

  afterEach(async () => {
    await client?.close();
    db.close();
  });

  it("lists and reads session://recent", async () => {
    const { resources } = await client.listResources();
    expect(resources.some((r) => r.uri === "session://recent")).toBe(true);
    const body = await client.readResource({ uri: "session://recent" });
    const text = body.contents[0]?.text ?? "";
    expect(text).toContain("sessions");
    expect(text).toContain(codexId);
  });

  it("reads session changes template resource", async () => {
    const uri = `session://${encodeURIComponent(codexId)}/changes`;
    const body = await client.readResource({ uri });
    const text = body.contents[0]?.text ?? "";
    expect(text).toContain("files");
    expect(text).toContain(codexId);
  });

  it("lists and renders prompts", async () => {
    const { prompts } = await client.listPrompts();
    const names = prompts.map((p) => p.name);
    expect(names).toContain("resume-last-task");
    expect(names).toContain("weekly-summary");

    const resume = await client.getPrompt({ name: "resume-last-task", arguments: { cwd: "/tmp" } });
    const resumeText = resume.messages[0]?.content;
    expect(resumeText?.type).toBe("text");
    if (resumeText?.type === "text") {
      expect(resumeText.text).toContain("untrusted");
      expect(resumeText.text).toContain("/tmp");
    }

    const weekly = await client.getPrompt({ name: "weekly-summary", arguments: { days: "14" } });
    const weeklyText = weekly.messages[0]?.content;
    if (weeklyText?.type === "text") {
      expect(weeklyText.text).toContain("14");
      expect(weeklyText.text).toContain("session_history");
    }
  });
});