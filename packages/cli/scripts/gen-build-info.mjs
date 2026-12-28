import { execSync } from "node:child_process";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(pkgRoot, "../..");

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
    return undefined;
  }
}

const pkg = JSON.parse(
  fs.readFileSync(path.join(pkgRoot, "package.json"), "utf8"),
);
const rawCommit =
  process.env.SESSION_HUB_COMMIT_SHA8?.trim() || gitSha8(repoRoot);
const build_date =
  process.env.SESSION_HUB_BUILD_DATE?.trim() || formatBuildDate();

const info = {
  version: pkg.version,
  build_date,
  ...(rawCommit ? { commit: rawCommit } : {}),
};

const outPath = path.join(pkgRoot, "dist/build-info.json");
fs.mkdirSync(path.dirname(outPath), { recursive: true });
fs.writeFileSync(outPath, `${JSON.stringify(info, null, 2)}\n`);
console.log(`[gen-build-info] wrote ${outPath}`);