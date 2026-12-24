import { describe, expect, it } from "vitest";

import {
  extractModelNameFromComposerDataJson,
  extractTokenUsageFromBubbleJson,
  lookupCursorComposerModel,
  lookupCursorComposerTokenUsage,
  lookupCursorMembershipSnapshot,
  parseTokenCountField,
} from "./cursor-composer.js";

describe("cursor composer model extraction", () => {
  it("reads modelName from composerData JSON", () => {
    const model = extractModelNameFromComposerDataJson(
      JSON.stringify({
        modelConfig: {
          modelName: "grok-4.7",
          selectedModels: [{ modelId: "composer-2.5" }],
        },
      }),
    );
    expect(model).toBe("grok-4.7");
  });

  it("falls back to selectedModels[0].modelId", () => {
    const model = extractModelNameFromComposerDataJson(
      JSON.stringify({
        modelConfig: { selectedModels: [{ modelId: "composer-2.5" }] },
      }),
    );
    expect(model).toBe("composer-2.5");
  });

  it("lookup returns undefined for missing db path", () => {
    expect(
      lookupCursorComposerModel("00000000-0000-0000-0000-000000000000", "/no/such/state.vscdb"),
    ).toBeUndefined();
  });
});

describe("cursor composer token extraction", () => {
  it("parses tokenCount object and JSON string", () => {
    expect(parseTokenCountField({ inputTokens: 10, outputTokens: 2 })).toEqual({
      inputTokens: 10,
      outputTokens: 2,
    });
    expect(
      parseTokenCountField(JSON.stringify({ inputTokens: 1, outputTokens: 0 })),
    ).toEqual({ inputTokens: 1, outputTokens: 0 });
    expect(parseTokenCountField({ inputTokens: 0, outputTokens: 0 })).toBeUndefined();
  });

  it("sums tokenCount from bubble JSON", () => {
    const u = extractTokenUsageFromBubbleJson(
      JSON.stringify({ tokenCount: { inputTokens: 100, outputTokens: 5 } }),
    );
    expect(u).toEqual({ inputTokens: 100, outputTokens: 5 });
  });

  it("aggregates bubbles from readonly state.vscdb when present", () => {
    const usage = lookupCursorComposerTokenUsage("b8730ac0-9351-4754-b442-bd5e173df76b");
    if (!usage) {
      return;
    }
    expect(usage.inputTokens).toBeGreaterThan(0);
    expect(usage.outputTokens).toBeGreaterThan(0);
  });

  it("reads membership metadata without secrets", () => {
    const m = lookupCursorMembershipSnapshot();
    if (!m) {
      return;
    }
    expect(m.membershipType.length).toBeGreaterThan(0);
    expect(JSON.stringify(m)).not.toMatch(/accessToken|refreshToken/i);
  });
});