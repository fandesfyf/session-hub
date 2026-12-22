import { pathToFileURL } from "node:url";

import { runCli } from "./cli.js";

export { CLI_VERSION, printVersionLine } from "./version.js";
export { runCli } from "./cli.js";
export { startDaemon } from "./lib/daemon-server.js";

async function main(): Promise<void> {
  const code = await runCli(process.argv.slice(2));
  if (code !== 0) {
    process.exit(code);
  }
}

const isMain =
  process.argv[1] !== undefined &&
  import.meta.url === pathToFileURL(process.argv[1]).href;

if (isMain) {
  main().catch((e) => {
    process.stderr.write(`shub: ${e instanceof Error ? e.message : String(e)}\n`);
    process.exit(1);
  });
}