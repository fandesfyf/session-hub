import fs from "node:fs";
import path from "node:path";

export type ShubChannel = "dev" | "release" | "custom" | "auto";

export interface ShubChannelInfo {
  channel: ShubChannel;
  configuredPath: string;
  activePath: string;
  devAvailable: boolean;
  devPath?: string;
  releaseAvailable: boolean;
  releasePath?: string;
}

function safeRealpath(p: string): string {
  try {
    return fs.realpathSync(p);
  } catch {
    return path.resolve(p);
  }
}

function looksLikeRepoDevShub(filePath: string): boolean {
  const norm = safeRealpath(filePath).replace(/\\/g, "/");
  return (
    norm.endsWith("/packages/cli/bin/shub") ||
    norm.endsWith("/packages/cli/dist/index.js")
  );
}

export function findWorkspaceDevShub(
  workspaceFolders: string[],
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  for (const root of workspaceFolders) {
    const distEntry = path.join(root, "packages", "cli", "dist", "index.js");
    const binEntry = path.join(root, "packages", "cli", "bin", "shub");
    if (platform === "win32") {
      if (fs.existsSync(distEntry)) {
        return distEntry;
      }
      continue;
    }
    if (fs.existsSync(binEntry) && fs.existsSync(distEntry)) {
      return binEntry;
    }
    if (fs.existsSync(distEntry)) {
      return distEntry;
    }
  }
  return undefined;
}

export function findReleaseShubOnPath(
  pathEnv: string | undefined = process.env.PATH,
  platform: NodeJS.Platform = process.platform,
): string | undefined {
  if (!pathEnv) {
    return undefined;
  }
  const sep = platform === "win32" ? ";" : ":";
  const names = platform === "win32" ? ["shub.cmd", "shub.exe", "shub"] : ["shub"];
  for (const dir of pathEnv.split(sep)) {
    if (!dir) {
      continue;
    }
    for (const name of names) {
      const candidate = path.join(dir, name);
      if (!fs.existsSync(candidate)) {
        continue;
      }
      if (looksLikeRepoDevShub(candidate)) {
        continue;
      }
      return candidate;
    }
  }
  return undefined;
}

export function inspectShubChannel(input: {
  configuredPath: string;
  activePath: string;
  workspaceFolders: string[];
  pathEnv?: string;
  platform?: NodeJS.Platform;
}): ShubChannelInfo {
  const configuredPath = input.configuredPath.trim();
  const rawActivePath = input.activePath.trim();
  const devPath = findWorkspaceDevShub(input.workspaceFolders, input.platform);
  const releasePath = findReleaseShubOnPath(input.pathEnv, input.platform);
  const activePath =
    rawActivePath === "shub" && releasePath ? releasePath : rawActivePath;

  let channel: ShubChannel = "auto";
  if (configuredPath.length > 0) {
    if (looksLikeRepoDevShub(configuredPath)) {
      channel = "dev";
    } else if (
      releasePath &&
      safeRealpath(configuredPath) === safeRealpath(releasePath)
    ) {
      channel = "release";
    } else {
      channel = "custom";
    }
  } else if (activePath.length > 0) {
    if (looksLikeRepoDevShub(activePath)) {
      channel = "dev";
    } else if (
      releasePath &&
      safeRealpath(activePath) === safeRealpath(releasePath)
    ) {
      channel = "release";
    } else {
      channel = "auto";
    }
  }

  return {
    channel,
    configuredPath,
    activePath,
    devAvailable: Boolean(devPath),
    devPath,
    releaseAvailable: Boolean(releasePath),
    releasePath,
  };
}
