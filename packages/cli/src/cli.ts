import fs from "node:fs";
import path from "node:path";

import {
  archiveSessionJsonl,
  convertClaudeJsonlLinesToCodexLines,
  convertCodexJsonlLinesToClaudeLines,
  resolveDataDir,
  resolveSessionJsonlArchivePath,
  exportSessionMarkdown,
  forkSessionFromTurn,
  importSessionMarkdown,
  restoreArchive,
  runIncrementalScan,
  verifyArchive,
  isProcessAlive,
  probeDaemonHealth,
  readDaemonEndpoint,
  type NormalizedMessage,
  type ProviderId,
  type SessionId,
} from "@session-hub/core";

import { openDb, refreshIndex } from "./lib/db.js";
import { startDaemon } from "./lib/daemon-server.js";
import { runDoctor } from "./lib/doctor.js";
import {
  installMcp,
  installSkill,
  parseInstallTarget,
} from "./lib/install.js";
import {
  buildContext,
  getFileTimeline,
  getSessionChanges,
  getSessionPage,
  grepSessions,
  listSessions,
  resolveTargetSession,
  searchSessions,
} from "./lib/queries.js";
import {
  emit,
  fail,
  hasFlag,
  setCliJsonMode,
  takeFlag,
  takeOptionalNumber,
  wantsJson,
} from "./lib/output.js";
import { requireSessionId } from "./lib/session-resolve.js";
import { loadCliBuildInfo } from "./build-info.js";
import { setupDaemonProcessLogging } from "./lib/daemon-log.js";
import { stopDaemon } from "./lib/daemon-stop.js";
import { uninstallSessionHub } from "./lib/uninstall.js";
import { CLI_VERSION, printVersionLine } from "./version.js";

export async function runCli(argv: string[]): Promise<number> {
  if (argv.length === 0 || argv[0] === "--help" || argv[0] === "-h") {
    printHelp();
    return 0;
  }
  if (argv[0] === "--version" || argv[0] === "-V") {
    process.stdout.write(`${printVersionLine()}\n`);
    return 0;
  }

  const cmd = argv[0]!;
  const args = [...argv.slice(1)];
  if (
    args[0] === "--help" ||
    args[0] === "-h" ||
    hasFlag(args, "--help") ||
    hasFlag(args, "-h")
  ) {
    if (printSubcommandHelp(cmd)) {
      return 0;
    }
  }
  const json = wantsJson(argv);
  setCliJsonMode(json);

  try {
    switch (cmd) {
      case "reindex":
        return await cmdReindex(args, json);
      case "list":
        return await cmdList(args, json);
      case "search":
        return await cmdSearch(args, json);
      case "context":
        return await cmdContext(args, json);
      case "show":
        return await cmdShow(args, json);
      case "grep":
        return await cmdGrep(args, json);
      case "changes":
        return await cmdChanges(args, json);
      case "timeline":
        return await cmdTimeline(args, json);
      case "usage":
        return await cmdUsage(args, json);
      case "meta":
        return await cmdMeta(args, json);
      case "export":
        return await cmdExport(args, json);
      case "import":
        return await cmdImport(args, json);
      case "archive":
        return await cmdArchive(args, json);
      case "fork":
        return await cmdFork(args, json);
      case "convert":
        return await cmdConvert(args, json);
      case "serve":
        return await cmdServe(args, json);
      case "install-mcp":
        return cmdInstallMcp(args, json);
      case "install-skill":
        return cmdInstallSkill(args, json);
      case "doctor":
        return await cmdDoctor(args, json);
      case "daemon":
        return await cmdDaemon(args, json);
      case "uninstall":
        return await cmdUninstall(args, json);
      default:
        fail(`unknown command: ${cmd}`);
    }
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    if (json) {
      emit({ ok: false, error: msg }, true);
    } else {
      process.stderr.write(`shub: ${msg}\n`);
    }
    return 1;
  }
  return 0;
}

function printHelp(): void {
  process.stdout.write(`session-hub CLI (shub) ${CLI_VERSION}

Usage: shub <command> [options]

Commands:
  reindex, list, search, context, show, grep, changes, timeline, usage
  meta, export, import, archive, fork, convert
  serve, daemon, install-mcp, install-skill, uninstall, doctor

Global: --json  --help  --version
`);
}

function printSubcommandHelp(cmd: string): boolean {
  switch (cmd) {
    case "install-mcp":
      process.stdout.write(`shub install-mcp — register Session Hub MCP server

Usage: shub install-mcp [--target cursor|claude|codex|all] [--dry-run] [--json]

  --target   Where to merge MCP config (default: all)
  --dry-run  Print preview without writing files
`);
      return true;
    case "install-skill":
      process.stdout.write(`shub install-skill — copy Session Hub SKILL.md into agent skill dirs

Usage: shub install-skill [--target cursor|claude|codex|all] [--dry-run] [--json]

  --target   Agent skill roots to update (default: all)
  --dry-run  Report destinations without copying
`);
      return true;
    case "daemon":
      process.stdout.write(`shub daemon — manage the background indexer daemon

Usage: shub daemon stop [--json]

  stop   Send SIGTERM to the recorded daemon pid; clear endpoint/lock files
`);
      return true;
    case "uninstall":
      process.stdout.write(`shub uninstall — remove MCP entries and bundled skills

Usage: shub uninstall [--target cursor|claude|codex|all] [--purge-data] [--dry-run] [--json]

  Stops the daemon first. Default keeps ~/.local/share/session-hub data unless --purge-data.
`);
      return true;
    default:
      return false;
  }
}

async function cmdReindex(args: string[], json: boolean): Promise<number> {
  const full = hasFlag(args, "--full");
  const db = openDb();
  const summary = await runIncrementalScan(
    db,
    full ? { full: true } : undefined,
  );
  const payload = {
    indexed_files: summary.indexed,
    skipped_files: summary.skipped,
    scanned_files: summary.scanned,
    errors: summary.errors,
    duration_ms: summary.durationMs,
  };
  emit(
    payload,
    json,
    (d) => {
      const p = d as typeof payload;
      return `indexed ${p.indexed_files}, skipped ${p.skipped_files}, ${p.duration_ms}ms`;
    },
  );
  return 0;
}

async function cmdList(args: string[], json: boolean): Promise<number> {
  const db = openDb();
  await refreshIndex(db);
  const tool = takeFlag(args, "--tool") as SessionId extends `${infer P}:${string}`
    ? P
    : never;
  const cwd = takeFlag(args, "--cwd");
  const limit = takeOptionalNumber(args, "--limit");
  const includeHidden = hasFlag(args, "--include-hidden");
  const data = listSessions(db, { tool, cwd, limit, includeHidden });
  emit(data, json, (d) => {
    const p = d as typeof data;
    return p.sessions.map((s) => `${s.session_id}  ${s.title}`).join("\n");
  });
  return 0;
}

async function cmdSearch(args: string[], json: boolean): Promise<number> {
  const query = args.shift();
  if (!query) {
    fail("search requires <query>");
  }
  const mode =
    (takeFlag(args, "--mode") as "quick" | "deep" | undefined) ?? "quick";
  const tool = takeFlag(args, "--tool") as never;
  const cwd = takeFlag(args, "--cwd");
  const timeframe = takeFlag(args, "--timeframe");
  const limit = takeOptionalNumber(args, "--limit");
  const cursor = takeFlag(args, "--cursor");
  const db = openDb();
  await refreshIndex(db);
  const data = searchSessions(db, {
    query,
    mode,
    tool,
    cwd,
    timeframe,
    limit,
    cursor,
  });
  emit(data, json);
  return 0;
}

async function cmdContext(args: string[], json: boolean): Promise<number> {
  const db = openDb();
  await refreshIndex(db);
  let sessionIdArg: string | undefined;
  if (args[0] && !args[0].startsWith("-")) {
    sessionIdArg = args.shift();
  }
  const tool = takeFlag(args, "--tool") as never;
  const whichVal = takeFlag(args, "--which");
  const which = whichVal === "last" ? ("last" as const) : undefined;
  const cwd = takeFlag(args, "--cwd");
  const exclude = takeFlag(args, "--exclude");
  const query = takeFlag(args, "--query");
  const turnCount = takeOptionalNumber(args, "--turn-count");
  const maxChars = takeOptionalNumber(args, "--max-chars");

  const resolved = resolveTargetSession(db, {
    session_id: sessionIdArg,
    tool,
    which,
    cwd,
    exclude_session_id: exclude,
  });
  const sessionId = requireSessionId(resolved);
  const data = buildContext(db, sessionId, {
    query,
    turn_count: turnCount,
    max_chars: maxChars,
  });
  emit(data, json, (d) => {
    const p = d as typeof data;
    return p.context_block;
  });
  return 0;
}

async function cmdShow(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("show requires <session_id>");
  }
  const turn = takeOptionalNumber(args, "--turn");
  const limit = takeOptionalNumber(args, "--limit");
  const cursor = takeFlag(args, "--cursor");
  const maxChars = takeOptionalNumber(args, "--max-chars");
  const maxToolChars = takeOptionalNumber(args, "--max-tool-chars");
  const db = openDb();
  await refreshIndex(db);
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);
  const data = getSessionPage(db, sessionId, {
    turn,
    turn_limit: limit,
    cursor,
    max_chars: maxChars,
    max_tool_chars: maxToolChars,
  });
  emit(data, json);
  return 0;
}

async function cmdGrep(args: string[], json: boolean): Promise<number> {
  const pattern = args.shift();
  if (!pattern) {
    fail("grep requires <pattern>");
  }
  const tool = takeFlag(args, "--tool") as never;
  const cwd = takeFlag(args, "--cwd");
  const limit = takeOptionalNumber(args, "--limit");
  const db = openDb();
  await refreshIndex(db);
  const data = await grepSessions(db, { pattern, tool, cwd, limit });
  emit(data, json);
  return 0;
}

async function cmdChanges(args: string[], json: boolean): Promise<number> {
  const db = openDb();
  await refreshIndex(db);
  let sessionIdArg: string | undefined;
  if (args[0] && !args[0].startsWith("-")) {
    sessionIdArg = args.shift();
  }
  const tool = takeFlag(args, "--tool") as never;
  const whichVal = takeFlag(args, "--which");
  const which = whichVal === "last" ? ("last" as const) : undefined;
  const cwd = takeFlag(args, "--cwd");
  const file = takeFlag(args, "--file");
  const format =
    (takeFlag(args, "--format") as "summary" | "diff" | undefined) ?? "summary";
  const maxChars = takeOptionalNumber(args, "--max-chars");
  const resolved = resolveTargetSession(db, {
    session_id: sessionIdArg,
    tool,
    which,
    cwd,
  });
  const sessionId = requireSessionId(resolved);
  const data = await getSessionChanges(db, sessionId, {
    file,
    format,
    max_chars: maxChars,
  });
  emit(data, json);
  return 0;
}

async function cmdTimeline(args: string[], json: boolean): Promise<number> {
  const file = args.shift();
  if (!file) {
    fail("timeline requires <file>");
  }
  const tool = takeFlag(args, "--tool") as never;
  const cwd = takeFlag(args, "--cwd");
  const limit = takeOptionalNumber(args, "--limit");
  const db = openDb();
  const data = getFileTimeline(db, file, { tool, cwd, limit });
  emit(data, json);
  return 0;
}

async function cmdUsage(args: string[], json: boolean): Promise<number> {
  takeFlag(args, "--since");
  const provider = takeFlag(args, "--provider");
  const db = openDb();
  let rows = db.getUsageStats();
  if (provider) {
    rows = rows.filter((r) => r.provider === provider);
  }
  const payload = {
    buckets: rows.map((r) => ({
      key: r.provider,
      input_tokens: r.inputTokens,
      output_tokens: r.outputTokens,
      cache_read_tokens: r.cacheReadTokens,
      cache_creation_tokens: r.cacheCreationTokens,
      estimated_cost_usd: r.totalCost,
      session_count: r.sessionCount,
    })),
  };
  emit(payload, json);
  return 0;
}

async function cmdMeta(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("meta requires <session_id>");
  }
  const db = openDb();
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);

  const payload: Record<string, unknown> = { session_id: sessionId };
  if (hasFlag(args, "--pin")) {
    db.updateSessionMeta(sessionId, { pinned: true });
    payload.pinned = true;
  }
  if (hasFlag(args, "--unpin")) {
    db.updateSessionMeta(sessionId, { pinned: false });
    payload.pinned = false;
  }
  if (hasFlag(args, "--hide")) {
    db.updateSessionMeta(sessionId, { hidden: true });
    payload.hidden = true;
  }
  if (hasFlag(args, "--unhide")) {
    db.updateSessionMeta(sessionId, { hidden: false });
    payload.hidden = false;
  }
  const title = takeFlag(args, "--title");
  if (title !== undefined) {
    db.updateSessionMeta(sessionId, { customTitle: title || null });
    payload.custom_title = title || null;
  }
  if (hasFlag(args, "--delete")) {
    db.deleteSession(sessionId);
    payload.deleted = true;
  }
  if (hasFlag(args, "--export-backup")) {
    const out = path.join(resolveDataDir(), "metadata.json");
    fs.mkdirSync(path.dirname(out), { recursive: true });
    fs.writeFileSync(out, `${JSON.stringify(db.exportMetadataSnapshot(), null, 2)}\n`);
    payload.metadata_export_path = out;
  }
  emit(payload, json);
  return 0;
}

async function cmdExport(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("export requires <session_id>");
  }
  const outFile = takeFlag(args, "--out");
  const db = openDb();
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);
  const session = db.getSessionById(sessionId);
  if (!session) {
    fail("session not found");
  }
  const messages = db.getSessionMessages(sessionId).map((m) => m.message);
  const markdown = exportSessionMarkdown(session, messages);
  const dest =
    outFile ??
    path.join(resolveDataDir(), "exports", `${sessionId.replace(":", "_")}.md`);
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, markdown, "utf8");
  emit({ files: [dest], session_id: sessionId }, json);
  return 0;
}

async function cmdImport(args: string[], json: boolean): Promise<number> {
  const mdPath = args.shift();
  if (!mdPath) {
    fail("import requires <markdown_file>");
  }
  const raw = fs.readFileSync(mdPath, "utf8");
  const imported = importSessionMarkdown(raw);
  const db = openDb();
  const now = new Date().toISOString();
  const provider = (imported.provider ?? "cursor") as ProviderId;
  const rawId =
    imported.sessionId?.includes(":") === true
      ? imported.sessionId.split(":")[1]!
      : `import-${Date.now()}`;
  const sessionId = (imported.sessionId ?? `${provider}:${rawId}`) as SessionId;
  const messages: NormalizedMessage[] = [];
  let seq = 0;
  for (const m of imported.messages) {
    if (m.role !== "user" && m.role !== "assistant") {
      continue;
    }
    messages.push({ seq: seq++, role: m.role, text: m.text });
  }
  const session = {
    sessionId,
    provider,
    rawId,
    title: imported.title ?? "Imported session",
    cwd: imported.cwd,
    lastModified: imported.lastModified ?? now,
    filePath: mdPath,
    sourceFilePath:
      imported.sourceFilePath && imported.sourceFilePath.toLowerCase().endsWith(".jsonl")
        ? imported.sourceFilePath
        : undefined,
    fileSize: Buffer.byteLength(raw),
    fileMtimeMs: Date.now(),
    parserVersion: "import",
    sourceMissing: false,
    userMessages: messages.filter((m) => m.role === "user").length,
    aiMessages: messages.filter((m) => m.role === "assistant").length,
    inputTokens: 0,
    outputTokens: 0,
    cacheReadTokens: 0,
    cacheCreationTokens: 0,
    filesChanged: 0,
    totalAdditions: 0,
    totalDeletions: 0,
    pinned: false,
    hidden: false,
    archived: false,
  };
  const indexed = messages.map((m, i) => ({
    turnIndex: Math.floor(i / 2),
    message: m,
  }));
  db.upsertSessionBundle(session, indexed, []);
  emit({ session_id: sessionId, imported_path: mdPath }, json);
  return 0;
}

async function cmdArchive(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("archive requires <session_id>");
  }
  const verify = hasFlag(args, "--verify");
  const restoreTarget = takeFlag(args, "--restore");
  const db = openDb();
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);

  if (restoreTarget) {
    const record = db.getArchive(sessionId);
    if (!record) {
      fail("no archive record for session");
    }
    if (verify) {
      const v = verifyArchive(record);
      if (!v.ok) {
        fail(v.reason ?? "verify failed");
      }
    }
    restoreArchive(record, restoreTarget);
    emit({ session_id: sessionId, restored_to: restoreTarget }, json);
    return 0;
  }

  const session = db.getSessionById(sessionId);
  if (!session) {
    fail("session not found");
  }
  const archivesDir = path.join(resolveDataDir(), "archives");
  const jsonlPath = resolveSessionJsonlArchivePath(session);
  const record = archiveSessionJsonl(sessionId, jsonlPath, archivesDir);
  db.recordArchive(record);
  if (verify) {
    const v = verifyArchive(record);
    if (!v.ok) {
      fail(v.reason ?? "verify failed");
    }
  }
  emit({ session_id: sessionId, archive_path: record.archivePath }, json);
  return 0;
}

async function cmdFork(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("fork requires <session_id>");
  }
  const turnStr = takeFlag(args, "--turn");
  if (!turnStr) {
    fail("fork requires --turn <N>");
  }
  const turn = Number.parseInt(turnStr, 10);
  if (!Number.isFinite(turn) || !Number.isInteger(turn) || turn < 1) {
    fail("fork --turn must be a positive integer (>= 1)");
  }
  const outFile = takeFlag(args, "--out");
  const db = openDb();
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);
  const session = db.getSessionById(sessionId);
  if (!session) {
    fail("session not found");
  }
  const messages = db.getSessionMessages(sessionId).map((m) => m.message);
  const forked = forkSessionFromTurn(session, messages, turn);
  const dest =
    outFile ??
    path.join(
      resolveDataDir(),
      "forks",
      `${forked.session.sessionId.replace(":", "_")}.jsonl`,
    );
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${forked.jsonlLines.join("\n")}\n`, "utf8");
  emit(
    {
      new_session_id: forked.session.sessionId,
      output_path: dest,
    },
    json,
  );
  return 0;
}

async function cmdConvert(args: string[], json: boolean): Promise<number> {
  const sessionIdArg = args.shift();
  if (!sessionIdArg) {
    fail("convert requires <session_id>");
  }
  const to = takeFlag(args, "--to");
  if (to !== "claude" && to !== "codex") {
    fail("convert requires --to claude|codex");
  }
  const outFile = takeFlag(args, "--out");
  const db = openDb();
  const resolved = db.resolveSessionId(sessionIdArg);
  const sessionId = requireSessionId(resolved);
  const session = db.getSessionById(sessionId);
  if (!session) {
    fail("session not found");
  }
  if (!fs.existsSync(session.filePath)) {
    fail("source JSONL missing");
  }
  if (to === session.provider) {
    fail(
      `convert cannot map ${session.provider} -> ${to}; supported pairs: claude -> codex, codex -> claude`,
    );
  }
  if (to === "codex" && session.provider !== "claude") {
    fail(
      `convert to codex requires a claude session (got ${session.provider}); supported: claude -> codex`,
    );
  }
  if (to === "claude" && session.provider !== "codex") {
    fail(
      `convert to claude requires a codex session (got ${session.provider}); supported: codex -> claude`,
    );
  }
  const lines = fs.readFileSync(session.filePath, "utf8").split("\n").filter(Boolean);
  let converted: string[];
  if (to === "codex") {
    converted = convertClaudeJsonlLinesToCodexLines(lines, session);
  } else {
    converted = convertCodexJsonlLinesToClaudeLines(lines, session);
  }
  const dest =
    outFile ??
    path.join(
      resolveDataDir(),
      "converted",
      `${sessionId.replace(":", "_")}-to-${to}.jsonl`,
    );
  fs.mkdirSync(path.dirname(dest), { recursive: true });
  fs.writeFileSync(dest, `${converted.join("\n")}\n`, "utf8");
  emit({ output_path: dest, session_id: sessionId }, json);
  return 0;
}

async function cmdDaemon(args: string[], json: boolean): Promise<number> {
  const sub = args[0];
  if (sub !== "stop") {
    fail(`unknown daemon subcommand: ${sub ?? "(none)"}. Try: shub daemon stop`);
  }
  const result = await stopDaemon();
  const payload = {
    stopped: result.stopped,
    pid: result.pid,
    was_alive: result.was_alive,
    message: result.message,
  };
  emit(payload, json, () => result.message);
  return 0;
}

async function cmdUninstall(args: string[], json: boolean): Promise<number> {
  const target = parseInstallTarget(takeFlag(args, "--target") ?? "all");
  const purgeData = hasFlag(args, "--purge-data");
  const dryRun = hasFlag(args, "--dry-run");
  const summary = await uninstallSessionHub({ target, purgeData, dryRun });
  emit(summary, json, () =>
    dryRun
      ? `dry-run uninstall target=${target} (data kept unless --purge-data)`
      : `uninstalled target=${target} data_purged=${summary.data_dir_purged}`,
  );
  return 0;
}

async function cmdServe(args: string[], json: boolean): Promise<number> {
  setupDaemonProcessLogging();
  const port = takeOptionalNumber(args, "--port");
  const token = takeFlag(args, "--token");
  const watch = hasFlag(args, "--watch");
  const parentPid = takeOptionalNumber(args, "--parent-pid");
  const ignoreRegistry = hasFlag(args, "--ignore-registry");

  if (!ignoreRegistry && port === undefined) {
    const ep = readDaemonEndpoint();
    if (ep && isProcessAlive(ep.pid) && (await probeDaemonHealth(ep))) {
      const info = {
        host: ep.host,
        port: ep.port,
        token: ep.token,
        pid: ep.pid,
        reused: true as const,
      };
      if (json) {
        emit(info, true);
      } else {
        process.stdout.write(`${JSON.stringify(info)}\n`);
        process.stderr.write(
          `shub: reusing daemon at http://${ep.host}:${ep.port} (pid ${ep.pid})\n`,
        );
      }
      return 0;
    }
  }

  const db = openDb();
  const buildInfo = loadCliBuildInfo();
  const daemon = await startDaemon({
    db,
    port,
    token,
    watch,
    version: buildInfo.version ?? CLI_VERSION,
    commit: buildInfo.commit,
    build_date: buildInfo.build_date,
    onReady: (info) => {
      process.stdout.write(`${JSON.stringify(info)}\n`);
    },
  });

  let shuttingDown = false;
  const shutdown = async () => {
    if (shuttingDown) {
      return;
    }
    shuttingDown = true;
    if (parentWatch) {
      clearInterval(parentWatch);
      parentWatch = undefined;
    }
    await daemon.close();
    db.close();
    process.exit(0);
  };
  process.on("SIGINT", () => void shutdown());
  process.on("SIGTERM", () => void shutdown());

  let parentWatch: ReturnType<typeof setInterval> | undefined;
  if (parentPid != null && parentPid > 0) {
    parentWatch = setInterval(() => {
      try {
        process.kill(parentPid, 0);
      } catch {
        void shutdown();
      }
    }, 5_000);
    parentWatch.unref?.();
  }

  if (parentPid != null && parentPid > 0 && !process.stdin.isTTY) {
    process.stdin.resume();
    process.stdin.on("end", () => void shutdown());
    process.stdin.on("close", () => void shutdown());
  }

  if (json) {
    emit(
      {
        host: "127.0.0.1",
        port: daemon.port,
        token: daemon.token,
        pid: process.pid,
      },
      true,
    );
  }

  return await new Promise(() => {
    /* keep alive until signal */
  });
}

function cmdInstallMcp(args: string[], json: boolean): number {
  const target = parseInstallTarget(takeFlag(args, "--target") ?? "all");
  const dryRun = hasFlag(args, "--dry-run");
  const results = installMcp(target, dryRun);
  emit({ results }, json);
  return 0;
}

function cmdInstallSkill(args: string[], json: boolean): number {
  const target = parseInstallTarget(takeFlag(args, "--target") ?? "all");
  const skill = takeFlag(args, "--skill");
  const dryRun = hasFlag(args, "--dry-run");
  const results = installSkill(target, dryRun, skill);
  emit({ results }, json);
  return 0;
}

async function cmdDoctor(_args: string[], json: boolean): Promise<number> {
  const db = openDb();
  const report = await runDoctor(db);
  emit(report, json, (d) => {
    const p = d as typeof report;
    return `health=${p.health} sessions=${p.database.session_count} db=${p.database.path}`;
  });
  return 0;
}