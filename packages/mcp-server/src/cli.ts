import { randomBytes } from "node:crypto";
import { createServer } from "node:http";

import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { StreamableHTTPServerTransport } from "@modelcontextprotocol/sdk/server/streamableHttp.js";
import {
  SessionHubDatabase,
  resolveDbPath,
} from "@session-hub/core";

import type { McpToolHost } from "./host.js";
import { createSessionHubMcpServer } from "./server.js";
import { resolveWriteToolsEnabled } from "./write-gate.js";

export interface CliOptions {
  http?: boolean | undefined;
  port?: number | undefined;
  dbPath?: string | undefined;
}

function resolveBearerToken(): string {
  const fromEnv = process.env.SESSION_HUB_MCP_TOKEN?.trim();
  if (fromEnv) {
    return fromEnv;
  }
  const generated = randomBytes(24).toString("base64url");
  process.stderr.write(
    `[session-hub-mcp] Generated SESSION_HUB_MCP_TOKEN (set env to reuse): ${generated}\n`,
  );
  return generated;
}

async function readJsonBody(
  req: import("node:http").IncomingMessage,
): Promise<unknown> {
  const chunks: Buffer[] = [];
  for await (const chunk of req) {
    chunks.push(typeof chunk === "string" ? Buffer.from(chunk) : chunk);
  }
  if (chunks.length === 0) {
    return undefined;
  }
  const raw = Buffer.concat(chunks).toString("utf8");
  if (!raw) {
    return undefined;
  }
  try {
    return JSON.parse(raw) as unknown;
  } catch {
    const err = new Error("Invalid JSON body");
    (err as Error & { statusCode: number }).statusCode = 400;
    throw err;
  }
}

export async function runMcpCli(argv: string[], hostOverride?: McpToolHost): Promise<void> {
  const http = argv.includes("--http");
  const portIdx = argv.indexOf("--port");
  const port =
    portIdx >= 0 ? Number.parseInt(argv[portIdx + 1] ?? "39217", 10) : 39217;
  const dbIdx = argv.indexOf("--db");
  const dbPath = dbIdx >= 0 ? argv[dbIdx + 1] : undefined;

  const writeToolsEnabled = resolveWriteToolsEnabled(argv);
  const ownedDb = hostOverride?.db ?? new SessionHubDatabase({ dbPath: dbPath ?? resolveDbPath() });
  const host: McpToolHost =
    hostOverride ??
    {
      db: ownedDb,
      autoRefresh: true,
      writeToolsEnabled,
    };
  if (hostOverride && hostOverride.writeToolsEnabled === undefined) {
    host.writeToolsEnabled = writeToolsEnabled;
  }

  if (http) {
    const token = resolveBearerToken();
    const httpServer = createServer(async (req, res) => {
      if (req.url !== "/mcp" || req.method !== "POST") {
        res.writeHead(404);
        res.end("Not found");
        return;
      }
      const auth = req.headers.authorization ?? "";
      if (auth !== `Bearer ${token}`) {
        res.writeHead(401);
        res.end("Unauthorized");
        return;
      }
      const server: McpServer = createSessionHubMcpServer(host);
      const transport = new StreamableHTTPServerTransport({
        sessionIdGenerator: undefined,
      });
      try {
        await server.connect(transport);
        const body = await readJsonBody(req);
        await transport.handleRequest(req, res, body);
        res.on("close", () => {
          void transport.close();
          void server.close();
        });
      } catch (err) {
        console.error("[session-hub-mcp] HTTP error:", err);
        if (!res.headersSent) {
          const status =
            err &&
            typeof err === "object" &&
            "statusCode" in err &&
            typeof (err as { statusCode: number }).statusCode === "number"
              ? (err as { statusCode: number }).statusCode
              : 500;
          res.writeHead(status);
          res.end(status === 400 ? "Bad request" : "Internal error");
        }
      }
    });
    await new Promise<void>((resolve) => {
      httpServer.listen(port, "127.0.0.1", () => {
        process.stderr.write(
          `[session-hub-mcp] HTTP MCP listening on http://127.0.0.1:${port}/mcp (Bearer required)\n`,
        );
        resolve();
      });
    });
    return;
  }

  const server = createSessionHubMcpServer(host);
  const transport = new StdioServerTransport();
  await server.connect(transport);
}