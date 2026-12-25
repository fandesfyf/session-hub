import fs from "node:fs";
import os from "node:os";
import path from "node:path";

/** USD per 1M tokens (input / output / cache read / cache creation). */
export interface ModelPricingRates {
  inputPerMillion: number;
  outputPerMillion: number;
  cacheReadPerMillion?: number;
  cacheCreationPerMillion?: number;
}

export interface PricingTable {
  version: string;
  updatedAt: string;
  models: Record<string, ModelPricingRates>;
}

export interface TokenUsageForCost {
  inputTokens?: number;
  outputTokens?: number;
  cacheReadTokens?: number;
  cacheCreationTokens?: number;
}

export const PRICING_TABLE_VERSION = "2026-01-session-hub-1";
export const PRICING_TABLE_UPDATED_AT = "2026-12-22T00:00:00.000Z";

const BUILTIN_MODELS: Record<string, ModelPricingRates> = {
  "claude-opus-4": {
    inputPerMillion: 15,
    outputPerMillion: 75,
    cacheReadPerMillion: 1.5,
    cacheCreationPerMillion: 18.75,
  },
  "claude-sonnet-4": {
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.3,
    cacheCreationPerMillion: 3.75,
  },
  "claude-haiku-4": {
    inputPerMillion: 0.8,
    outputPerMillion: 4,
    cacheReadPerMillion: 0.08,
    cacheCreationPerMillion: 1,
  },
  "gpt-4o": {
    inputPerMillion: 2.5,
    outputPerMillion: 10,
    cacheReadPerMillion: 1.25,
  },
  "gpt-4o-mini": {
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
  },
  "gpt-4.1": {
    inputPerMillion: 2,
    outputPerMillion: 8,
    cacheReadPerMillion: 0.5,
  },
  "o3": {
    inputPerMillion: 10,
    outputPerMillion: 40,
  },
  "o4-mini": {
    inputPerMillion: 1.1,
    outputPerMillion: 4.4,
  },
  "codex-mini": {
    inputPerMillion: 1.5,
    outputPerMillion: 6,
  },
  "gemini-2.5-pro": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-2.5-flash": {
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
  },
  "grok-3": {
    inputPerMillion: 3,
    outputPerMillion: 15,
  },
  "grok-3-mini": {
    inputPerMillion: 0.3,
    outputPerMillion: 0.5,
  },
  // Offline estimated rates for Grok 4.x and Cursor Composer models; override via ~/.local/share/session-hub/pricing.json.
  "grok-4.7": {
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.75,
  },
  "grok-4.6": {
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.75,
  },
  "grok-4.5": {
    inputPerMillion: 3,
    outputPerMillion: 15,
    cacheReadPerMillion: 0.75,
  },
  "composer-2.5": {
    inputPerMillion: 0.5,
    outputPerMillion: 2.5,
    cacheReadPerMillion: 0.2,
  },
  "composer-2": {
    inputPerMillion: 0.5,
    outputPerMillion: 2.5,
    cacheReadPerMillion: 0.2,
  },
  // Cursor Gemini-family slugs (offline estimate; override via pricing.json).
  "gemini-4-hydrogen": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-helium": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-4-argon": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-4-neon": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-4-carbon": {
    inputPerMillion: 1.25,
    outputPerMillion: 10,
    cacheReadPerMillion: 0.31,
  },
  "gemini-3.8-flash": {
    inputPerMillion: 0.15,
    outputPerMillion: 0.6,
    cacheReadPerMillion: 0.04,
  },
};

export function getBuiltinPricingTable(): PricingTable {
  return {
    version: PRICING_TABLE_VERSION,
    updatedAt: PRICING_TABLE_UPDATED_AT,
    models: { ...BUILTIN_MODELS },
  };
}

export function defaultPricingJsonPath(): string {
  return path.join(
    os.homedir(),
    ".local",
    "share",
    "session-hub",
    "pricing.json",
  );
}

export function loadPricingTableFromFile(
  filePath?: string,
): PricingTable | null {
  const target = filePath ?? defaultPricingJsonPath();
  try {
    const raw = fs.readFileSync(target, "utf8");
    const parsed = JSON.parse(raw) as PricingTable;
    if (!parsed.models || typeof parsed.models !== "object") {
      return null;
    }
    return {
      version: parsed.version ?? "custom",
      updatedAt: parsed.updatedAt ?? new Date().toISOString(),
      models: parsed.models,
    };
  } catch {
    return null;
  }
}

export function mergePricingTables(
  base: PricingTable,
  override: PricingTable,
): PricingTable {
  return {
    version: override.version || base.version,
    updatedAt: override.updatedAt || base.updatedAt,
    models: { ...base.models, ...override.models },
  };
}

export function resolvePricingTable(customPath?: string): PricingTable {
  const builtin = getBuiltinPricingTable();
  const fileTable = loadPricingTableFromFile(customPath);
  if (!fileTable) {
    return builtin;
  }
  return mergePricingTables(builtin, fileTable);
}

function normalizeModelKey(model: string): string {
  return model.trim().toLowerCase();
}

const INFERENCE_SUFFIXES = ["-xhigh", "-high", "-medium", "-low", "-fast"] as const;

/** Strip Antigravity / Cursor reasoning-strength suffixes for offline rate lookup. */
export function stripInferenceSuffix(modelKey: string): string {
  let key = modelKey;
  let changed = true;
  while (changed) {
    changed = false;
    for (const suffix of INFERENCE_SUFFIXES) {
      if (key.endsWith(suffix)) {
        key = key.slice(0, -suffix.length);
        changed = true;
        break;
      }
    }
  }
  return key;
}

/** Longest prefix / substring match against table keys. */
export function resolveModelRates(
  model: string,
  table: PricingTable,
): ModelPricingRates | null {
  const key = normalizeModelKey(model);
  if (table.models[key]) {
    return table.models[key];
  }

  const stripped = stripInferenceSuffix(key);
  if (stripped !== key && table.models[stripped]) {
    return table.models[stripped]!;
  }

  const entries = Object.entries(table.models).sort(
    (a, b) => b[0].length - a[0].length,
  );
  for (const [pattern, rates] of entries) {
    if (key.includes(pattern) || pattern.includes(key)) {
      return rates;
    }
  }
  return null;
}

function tokensToCost(tokens: number, perMillion: number): number {
  if (tokens <= 0 || perMillion <= 0) {
    return 0;
  }
  return (tokens / 1_000_000) * perMillion;
}

export interface CostBreakdown {
  model: string;
  totalUsd: number;
  inputUsd: number;
  outputUsd: number;
  cacheReadUsd: number;
  cacheCreationUsd: number;
  pricingVersion: string;
  matchedRateKey?: string;
}

export function calculateCost(
  model: string,
  usage: TokenUsageForCost,
  customTable?: PricingTable,
): CostBreakdown {
  const table = customTable ?? resolvePricingTable();
  const rates = resolveModelRates(model, table);

  const inputTokens = usage.inputTokens ?? 0;
  const outputTokens = usage.outputTokens ?? 0;
  const cacheReadTokens = usage.cacheReadTokens ?? 0;
  const cacheCreationTokens = usage.cacheCreationTokens ?? 0;

  if (!rates) {
    return {
      model,
      totalUsd: 0,
      inputUsd: 0,
      outputUsd: 0,
      cacheReadUsd: 0,
      cacheCreationUsd: 0,
      pricingVersion: table.version,
    };
  }

  const inputUsd = tokensToCost(inputTokens, rates.inputPerMillion);
  const outputUsd = tokensToCost(outputTokens, rates.outputPerMillion);
  const cacheReadUsd = tokensToCost(
    cacheReadTokens,
    rates.cacheReadPerMillion ?? 0,
  );
  const cacheCreationUsd = tokensToCost(
    cacheCreationTokens,
    rates.cacheCreationPerMillion ?? 0,
  );

  const totalUsd =
    inputUsd + outputUsd + cacheReadUsd + cacheCreationUsd;

  return {
    model,
    totalUsd: Math.round(totalUsd * 1e6) / 1e6,
    inputUsd,
    outputUsd,
    cacheReadUsd,
    cacheCreationUsd,
    pricingVersion: table.version,
  };
}