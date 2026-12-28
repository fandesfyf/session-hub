import { Client } from "@modelcontextprotocol/sdk/client/index.js";
import { StdioClientTransport } from "@modelcontextprotocol/sdk/client/stdio.js";
import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it } from "vitest";

const distIndex = path.join(
  path.dirname(fileURLToPath(import.meta.url)),
  "../dist/index.js",
);

describe("session-hub-mcp main entry", () => {
  const clients: Client[] = [];

  afterEach(async () => {
    for (const client of clients.splice(0)) {
      await client.close();
    }
  });

  it(
    "responds to initialize via a symlinked argv[1]",
    async () => {
      if (!fs.existsSync(distIndex)) {
        throw new Error(`build required: missing ${distIndex}`);
      }
      const dir = fs.mkdtempSync(path.join(os.tmpdir(), "shub-mcp-link-"));
      const link = path.join(dir, "session-hub-mcp");
      let entryPath = distIndex;
      if (process.platform !== "win32") {
        fs.symlinkSync(distIndex, link);
        entryPath = link;
      }
      const dbPath = path.join(dir, "test.db");
      const transport = new StdioClientTransport({
        command: process.execPath,
        args: [entryPath],
        env: {
          ...process.env,
          SESSION_HUB_DB_PATH: dbPath,
          SESSION_HUB_SKIP_REFRESH: "1",
        },
      });
      const client = new Client({ name: "test", version: "0" });
      clients.push(client);
      await client.connect(transport);
      const info = client.getServerVersion();
      expect(info?.name).toBe("session-hub");
      expect(info?.version).toMatch(/^\d+\.\d+\.\d+/);
      const { tools } = await client.listTools();
      expect(tools.length).toBeGreaterThanOrEqual(7);
      clients.pop();
      await client.close();
      fs.rmSync(dir, { recursive: true, force: true });
    },
    30_000,
  );
});