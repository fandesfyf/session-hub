import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

/** Read `version` from the package.json one level above `src/` or `dist/`. */
export function readNearestPackageVersion(
  moduleUrl: string,
  fallback = "0.0.0",
): string {
  try {
    const dir = dirname(fileURLToPath(moduleUrl));
    const raw = readFileSync(join(dir, "..", "package.json"), "utf8");
    const parsed = JSON.parse(raw) as { version?: unknown };
    return typeof parsed.version === "string" && parsed.version.length > 0
      ? parsed.version
      : fallback;
  } catch {
    return fallback;
  }
}