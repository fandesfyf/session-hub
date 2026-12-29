import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const pkgRoot = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const repoRoot = path.resolve(pkgRoot, "../..");
const skillsSrcRoot = path.join(repoRoot, "skills");
const skillsDestRoot = path.join(pkgRoot, "assets/skills");

if (!fs.existsSync(skillsSrcRoot)) {
  console.error(`[copy-skill-asset] missing skills dir: ${skillsSrcRoot}`);
  process.exit(1);
}

const skillDirs = fs
  .readdirSync(skillsSrcRoot, { withFileTypes: true })
  .filter((d) => d.isDirectory())
  .map((d) => d.name);

if (skillDirs.length === 0) {
  console.error(`[copy-skill-asset] no skill packages under ${skillsSrcRoot}`);
  process.exit(1);
}

for (const id of skillDirs) {
  const src = path.join(skillsSrcRoot, id, "SKILL.md");
  const dest = path.join(skillsDestRoot, id, "SKILL.md");
  if (!fs.existsSync(src)) {
    console.error(`[copy-skill-asset] missing source: ${src}`);
    process.exit(1);
  }
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.copyFileSync(src, dest);
  console.error(`[copy-skill-asset] ${id} -> ${dest}`);
}