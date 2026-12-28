import { execSync } from "node:child_process";
import * as esbuild from "esbuild";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const coreLite = path.join(__dirname, "bundle/core-lite.ts");
const repoRoot = path.resolve(__dirname, "../..");

function formatBuildDate(d = new Date()) {
  const pad = (n) => String(n).padStart(2, "0");
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())} ${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

function gitSha8(cwd) {
  try {
    return execSync("git rev-parse --short=8 HEAD", {
      cwd,
      encoding: "utf8",
      stdio: ["ignore", "pipe", "ignore"],
    }).trim();
  } catch {
    return "unknown";
  }
}

const pkg = JSON.parse(
  fs.readFileSync(path.join(__dirname, "package.json"), "utf8"),
);
const buildDate =
  process.env.SESSION_HUB_BUILD_DATE?.trim() || formatBuildDate();
const commitSha8 =
  process.env.SESSION_HUB_COMMIT_SHA8?.trim() || gitSha8(repoRoot);

await esbuild.build({
  entryPoints: [path.join(__dirname, "src/extension.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  outfile: path.join(__dirname, "dist/extension.cjs"),
  external: ["vscode"],
  sourcemap: true,
  define: {
    __SESSION_HUB_EXT_VERSION__: JSON.stringify(pkg.version),
    __SESSION_HUB_BUILD_DATE__: JSON.stringify(buildDate),
    __SESSION_HUB_COMMIT_SHA8__: JSON.stringify(commitSha8),
  },
  alias: {
    "@session-hub/core": coreLite,
  },
  logLevel: "info",
});