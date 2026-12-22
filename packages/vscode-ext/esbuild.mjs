import * as esbuild from "esbuild";
import path from "node:path";
import { fileURLToPath } from "node:url";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const coreLite = path.join(__dirname, "bundle/core-lite.ts");

await esbuild.build({
  entryPoints: [path.join(__dirname, "src/extension.ts")],
  bundle: true,
  platform: "node",
  format: "cjs",
  target: "node20",
  outfile: path.join(__dirname, "dist/extension.cjs"),
  external: ["vscode"],
  sourcemap: true,
  alias: {
    "@session-hub/core": coreLite,
  },
  logLevel: "info",
});