import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { describe, expect, it } from "vitest";

import { inspectShubChannel } from "./shub-channel.js";

describe("inspectShubChannel", () => {
  it("detects workspace dev shub and release shub on PATH", () => {
    const tmp = fs.mkdtempSync(path.join(os.tmpdir(), "sh-channel-"));
    try {
      const repoBin = path.join(tmp, "repo", "packages", "cli", "bin", "shub");
      const repoDist = path.join(tmp, "repo", "packages", "cli", "dist", "index.js");
      fs.mkdirSync(path.dirname(repoBin), { recursive: true });
      fs.mkdirSync(path.dirname(repoDist), { recursive: true });
      fs.writeFileSync(repoBin, "#!/usr/bin/env bash\n");
      fs.writeFileSync(repoDist, "");

      const devLinkDir = path.join(tmp, "bin-dev");
      fs.mkdirSync(devLinkDir, { recursive: true });
      const devEntry = process.platform === "win32" ? repoDist : path.join(devLinkDir, "shub");
      if (process.platform !== "win32") {
        fs.symlinkSync(repoBin, devEntry);
      }

      const relDir = path.join(tmp, "bin-rel");
      fs.mkdirSync(relDir, { recursive: true });
      const relBin = path.join(relDir, process.platform === "win32" ? "shub.cmd" : "shub");
      fs.writeFileSync(relBin, process.platform === "win32" ? "@echo off\n" : "#!/usr/bin/env node\n");

      const pathEnv = `${devLinkDir}${path.delimiter}${relDir}`;
      const info = inspectShubChannel({
        configuredPath: "",
        activePath: devEntry,
        workspaceFolders: [path.join(tmp, "repo")],
        pathEnv,
      });
      expect(info.channel).toBe("dev");
      expect(info.devAvailable).toBe(true);
      expect(info.devPath).toBe(process.platform === "win32" ? repoDist : repoBin);
      expect(info.releaseAvailable).toBe(true);
      expect(info.releasePath).toBe(relBin);

      const relInfo = inspectShubChannel({
        configuredPath: relBin,
        activePath: relBin,
        workspaceFolders: [path.join(tmp, "repo")],
        pathEnv,
      });
      expect(relInfo.channel).toBe("release");
    } finally {
      fs.rmSync(tmp, { recursive: true, force: true });
    }
  });

  it("classifies unrelated configured path as custom", () => {
    const info = inspectShubChannel({
      configuredPath: path.join(os.tmpdir(), "custom-my-shub"),
      activePath: path.join(os.tmpdir(), "custom-my-shub"),
      workspaceFolders: [],
      pathEnv: "",
    });
    expect(info.channel).toBe("custom");
    expect(info.devAvailable).toBe(false);
    expect(info.releaseAvailable).toBe(false);
  });
});
