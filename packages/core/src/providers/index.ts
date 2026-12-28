import type { ProviderId } from "../types.js";
import type { ProviderAdapter } from "./base.js";
import { antigravityProvider } from "./antigravity.js";
import { claudeProvider } from "./claude.js";
import { codexProvider } from "./codex.js";
import { cursorProvider } from "./cursor.js";
import { grokProvider } from "./grok.js";

export type {
  JsonlStreamStats,
  ParseFileOptions,
  ProviderAdapter,
  ProviderParseResult,
} from "./base.js";
export {
  fileStatOrThrow,
  streamJsonlFile,
} from "./base.js";

export {
  CURSOR_PARSER_VERSION,
  buildCursorResumeCommand,
  cursorProvider,
} from "./cursor.js";
export {
  CODEX_PARSER_VERSION,
  buildCodexResumeCommand,
  codexProvider,
} from "./codex.js";
export {
  CLAUDE_PARSER_VERSION,
  claudeAdapter,
  claudeProvider,
  decodeClaudeProjectDir,
  discoverClaudeFiles,
  parseClaudeFile,
} from "./claude.js";
export {
  ANTIGRAVITY_PARSER_VERSION,
  antigravityAdapter,
  antigravityProvider,
  buildAntigravityResumeCommand,
  discoverAntigravityFiles,
  parseAntigravityFile,
} from "./antigravity.js";
export {
  GROK_PARSER_VERSION,
  buildGrokResumeCommand,
  grokAdapter,
  grokProvider,
  decodeGrokEncodedCwd,
  discoverGrokFiles,
  parseGrokFile,
} from "./grok.js";
export {
  buildCursorQuotaSnapshotFromMembership,
  extractModelNameFromComposerDataJson,
  extractTokenUsageFromBubbleJson,
  lookupCursorComposerModel,
  lookupCursorComposerTokenUsage,
  lookupCursorMembershipSnapshot,
  parseTokenCountField,
  defaultCursorStateVscdbPath,
} from "./cursor-composer.js";

export const ALL_PROVIDERS: readonly ProviderAdapter[] = [
  cursorProvider,
  codexProvider,
  claudeProvider,
  antigravityProvider,
  grokProvider,
] as const;

export function getProviderAdapter(id: ProviderId): ProviderAdapter | undefined {
  return ALL_PROVIDERS.find((p) => p.id === id);
}

export {
  shellQuote,
  wrapResumeWithCd,
} from "./resume-commands.js";