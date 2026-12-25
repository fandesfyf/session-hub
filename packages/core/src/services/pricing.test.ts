import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  PRICING_TABLE_UPDATED_AT,
  PRICING_TABLE_VERSION,
  calculateCost,
  getBuiltinPricingTable,
  mergePricingTables,
  resolveModelRates,
  resolvePricingTable,
  stripInferenceSuffix,
} from "./pricing.js";

describe("pricing", () => {
  const tmpFiles: string[] = [];

  afterEach(() => {
    for (const f of tmpFiles) {
      fs.rmSync(f, { force: true });
    }
    tmpFiles.length = 0;
  });

  it("exposes builtin table metadata", () => {
    const table = getBuiltinPricingTable();
    expect(table.version).toBe(PRICING_TABLE_VERSION);
    expect(table.updatedAt).toBe(PRICING_TABLE_UPDATED_AT);
    expect(table.models["claude-sonnet-4"]).toBeDefined();
    expect(table.models["grok-3-mini"]).toBeDefined();
  });

  it("calculates cost for known models", () => {
    const cost = calculateCost("claude-sonnet-4-20250514", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(cost.inputUsd).toBe(3);
    expect(cost.totalUsd).toBe(3);
    expect(cost.pricingVersion).toBe(PRICING_TABLE_VERSION);
  });

  it("strips inference suffixes for offline model rate lookup", () => {
    expect(stripInferenceSuffix("gemini-4-hydrogen-medium")).toBe(
      "gemini-4-hydrogen",
    );
    const rates = resolveModelRates(
      "gemini-helium-high",
      getBuiltinPricingTable(),
    );
    expect(rates?.inputPerMillion).toBe(1.25);
  });

  it("calculates offline estimate for Cursor gemini-4-hydrogen", () => {
    const cost = calculateCost("gemini-4-hydrogen", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(cost.totalUsd).toBe(1.25);
  });

  it("calculates offline estimates for Antigravity gemini slugs", () => {
    expect(
      calculateCost("gemini-4-neon-medium", { inputTokens: 1_000_000 }).totalUsd,
    ).toBe(1.25);
    expect(
      calculateCost("gemini-4-carbon-high", { inputTokens: 1_000_000 }).totalUsd,
    ).toBe(1.25);
    expect(
      calculateCost("gemini-3.8-flash", { inputTokens: 1_000_000 }).totalUsd,
    ).toBe(0.15);
  });

  it("calculates estimated cost for Cursor composer-2.5 models", () => {
    const cost = calculateCost("composer-2.5", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(cost.totalUsd).toBe(3);
    expect(cost.inputUsd).toBe(0.5);
    expect(cost.outputUsd).toBe(2.5);

    const fastCost = calculateCost("composer-2.5-fast", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(fastCost.totalUsd).toBe(0.5);
  });

  it("calculates estimated cost for Grok 4.x models", () => {
    const cost = calculateCost("grok-4.7", {
      inputTokens: 1_000_000,
      outputTokens: 1_000_000,
    });
    expect(cost.totalUsd).toBe(18);
    const cursorGrok = calculateCost("cursor-grok-4.6-high-fast", {
      inputTokens: 1_000_000,
      outputTokens: 0,
    });
    expect(cursorGrok.totalUsd).toBe(3);
  });

  it("merges custom pricing file overrides", () => {
    const customPath = path.join(os.tmpdir(), `pricing-${Date.now()}.json`);
    tmpFiles.push(customPath);
    fs.writeFileSync(
      customPath,
      JSON.stringify({
        version: "test-override",
        updatedAt: "2026-01-01T00:00:00Z",
        models: {
          "my-local-model": {
            inputPerMillion: 1,
            outputPerMillion: 2,
          },
        },
      }),
    );
    const merged = resolvePricingTable(customPath);
    expect(merged.models["my-local-model"]?.outputPerMillion).toBe(2);
    expect(merged.models["gpt-4o"]).toBeDefined();

    const cost = calculateCost(
      "my-local-model",
      { outputTokens: 2_000_000 },
      mergePricingTables(getBuiltinPricingTable(), {
        version: "x",
        updatedAt: "y",
        models: {
          "my-local-model": {
            inputPerMillion: 1,
            outputPerMillion: 2,
          },
        },
      }),
    );
    expect(cost.outputUsd).toBe(4);
  });
});