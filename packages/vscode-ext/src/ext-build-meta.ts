import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import type { VersionTriple } from "@session-hub/core";

function readPkgVersion(): string {
  try {
    const pkgRoot = path.resolve(
      path.dirname(fileURLToPath(import.meta.url)),
      "..",
    );
    const pkg = JSON.parse(
      fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8"),
    ) as { version: string };
    return pkg.version;
  } catch {
    return "0.0.0";
  }
}

/** Values injected by `esbuild.mjs` at bundle time; dev/tests fall back to package.json. */
export function getExtensionBuildMeta(): VersionTriple {
  return {
    version: __SESSION_HUB_EXT_VERSION__ ?? readPkgVersion(),
    buildDate: __SESSION_HUB_BUILD_DATE__ ?? "",
    commit: __SESSION_HUB_COMMIT_SHA8__ ?? "unknown",
  };
}