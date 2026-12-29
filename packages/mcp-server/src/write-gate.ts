import { ToolInputError } from "./errors.js";

/** Default OFF: only SQLite metadata writes when explicitly enabled. */
export function resolveWriteToolsEnabled(
  argv: string[],
  env: NodeJS.ProcessEnv = process.env,
): boolean {
  if (argv.includes("--enable-write-tools")) {
    return true;
  }
  const raw = env.SESSION_HUB_ENABLE_WRITE_TOOLS?.trim();
  return raw === "1" || raw?.toLowerCase() === "true";
}

export const WRITE_TOOLS_DISABLED_CODE = "write_tools_disabled";

export function writeToolsDisabledError(): ToolInputError {
  return new ToolInputError(
    "Write tools are disabled. Set SESSION_HUB_ENABLE_WRITE_TOOLS=1 or pass --enable-write-tools to session-hub-mcp.",
    { code: WRITE_TOOLS_DISABLED_CODE },
  );
}