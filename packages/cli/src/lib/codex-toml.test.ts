import { describe, expect, it } from "vitest";

import {
  mergeCodexConfigToml,
  removeSessionHubFromCodexToml,
  sessionHubMcpTomlBlock,
} from "./codex-toml.js";

describe("codex config.toml merge", () => {
  it("appends session-hub block to empty file", () => {
    const launch = { command: "node", args: ["/entry.js"] };
    const { text, changed } = mergeCodexConfigToml("", launch);
    expect(changed).toBe(true);
    expect(text).toContain("[mcp_servers.session-hub]");
    expect(text).toContain('args = ["/entry.js"]');
  });

  it("replaces existing session-hub section idempotently", () => {
    const initial = `[other]
key = 1

[mcp_servers.session-hub]
command = "old"
args = ["/old.js"]

[mcp_servers.session-hub.env]
SESSION_HUB_DB_PATH = "/tmp/a"
`;
    const launch = { command: "node", args: ["/new.js"] };
    const first = mergeCodexConfigToml(initial, launch, "/db/x");
    const second = mergeCodexConfigToml(first.text, launch, "/db/x");
    expect(first.changed).toBe(true);
    expect(second.changed).toBe(false);
    expect(first.text).toContain('[mcp_servers.session-hub]');
    expect(first.text).toContain('args = ["/new.js"]');
    expect(first.text).toContain("SESSION_HUB_DB_PATH = \"/db/x\"");
    expect(first.text).toContain("[other]");
    expect(first.text).not.toContain("/old.js");
  });

  it("preserves top-level keys and comments before first section", () => {
    const initial = `model = "gpt-5"
approval_policy = "on-request"
# global note

[other]
x = 1
`;
    const { text, changed } = mergeCodexConfigToml(initial, {
      command: "node",
      args: ["/e.js"],
    });
    expect(changed).toBe(true);
    expect(text).toContain('model = "gpt-5"');
    expect(text).toContain("approval_policy");
    expect(text).toContain("# global note");
    expect(text).toContain("[other]");
    expect(text).toContain("[mcp_servers.session-hub]");
  });

  it("preview block omits env when db path unset", () => {
    const block = sessionHubMcpTomlBlock({ command: "node", args: ["/e.js"] });
    expect(block).not.toContain(".env]");
  });

  it("removeSessionHubFromCodexToml strips session-hub sections only", () => {
    const initial = `[keep]
a = 1

[mcp_servers.session-hub]
command = "node"
`;
    const { text, changed } = removeSessionHubFromCodexToml(initial);
    expect(changed).toBe(true);
    expect(text).toContain("[keep]");
    expect(text).not.toContain("session-hub");
  });
});