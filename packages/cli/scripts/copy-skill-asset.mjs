import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(pkgRoot, "../..");
const src = path.join(repoRoot, "skills/session-hub/SKILL.md");
const dest = path.join(pkgRoot, "assets/skills/session-hub/SKILL.md");

if (!fs.existsSync(src)) {
  console.error(`[copy-skill-asset] missing source: ${src}`);
  process.exit(1);
}
fs.mkdirSync(path.dirname(dest), { recursive: true });
fs.copyFileSync(src, dest);