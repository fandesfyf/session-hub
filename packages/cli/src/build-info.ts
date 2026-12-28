import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { CLI_VERSION } from "./version.js";

export interface CliBuildInfo {
  version: string;
  commit?: string;
  build_date?: string;
}

function readJsonBuildInfo(filePath: string): Partial<CliBuildInfo> | undefined {
  try {
    if (!fs.existsSync(filePath)) {
      return undefined;
    }
    const raw = fs.readFileSync(filePath, "utf8");
    const parsed = JSON.parse(raw) as Partial<CliBuildInfo>;
    return parsed;
  } catch {
    return undefined;
  }
}

/** Build metadata baked at `pnpm build` (or env override). */
export function loadCliBuildInfo(): CliBuildInfo {
  const fromEnv: CliBuildInfo = {
    version: CLI_VERSION,
    commit: process.env.SESSION_HUB_COMMIT_SHA8?.trim() || undefined,
    build_date: process.env.SESSION_HUB_BUILD_DATE?.trim() || undefined,
  };
  const distDir = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
  const fromFile = readJsonBuildInfo(path.join(distDir, "build-info.json"));
  return {
    version: fromFile?.version ?? fromEnv.version,
    commit: fromEnv.commit ?? fromFile?.commit,
    build_date: fromEnv.build_date ?? fromFile?.build_date,
  };
}