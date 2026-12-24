import fs from "node:fs";
import os from "node:os";
import path from "node:path";

import { afterEach, describe, expect, it } from "vitest";

import {
  bubbleIdKeyRange,
  extractModelFromChatStoreSystemText,
  extractCreatedAtFromComposerDataJson,
  extractModelNameFromComposerDataJson,
  extractTokenUsageFromComposerDataJson,
  extractTokenUsageFromBubbleJson,
  lookupCursorChatStoreCreatedAt,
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

  it("extracts normalized model names from chat store system prompt", () => {
    expect(
      extractModelFromChatStoreSystemText(
        "You are an AI coding assistant, powered by Composer. You are an interactive CLI tool.",
      ),
    ).toBe("composer");
    expect(
      extractModelFromChatStoreSystemText(
        "You are an AI coding assistant, powered by Cursor Grok 4.6. You are an interactive CLI tool.",
      ),
    ).toBe("cursor-grok-4.6");
    expect(
      extractModelFromChatStoreSystemText(
        "You are an AI coding assistant, powered by Claude Opus 4.8.\n\nYou are an interactive CLI tool.",
      ),
    ).toBe("claude-opus-4.8");
    expect(
      extractModelFromChatStoreSystemText(
        "You are an AI coding assistant, powered by Opus 4.6.\n\nYou are an interactive CLI tool.",
      ),
    ).toBe("claude-opus-4.6");
  });
});

describe("cursor composer createdAt", () => {
  it("parses ms number and ISO string", () => {
    const iso = extractCreatedAtFromComposerDataJson(
      JSON.stringify({ createdAt: 1_796_953_701_948 }),
    );
    expect(iso).toBe(new Date(1_796_953_701_948).toISOString());
    expect(
      extractCreatedAtFromComposerDataJson(
        JSON.stringify({ createdAt: "2026-12-01T12:00:00.000Z" }),
      ),
    ).toBe("2026-12-01T12:00:00.000Z");
  });
});

describe("cursor composer token extraction", () => {
  it("bubbleIdKeyRange bounds keys under a composer id prefix", () => {
    const id = "b8730ac0-9351-4754-b442-bd5e173df76b";
    const { lo, hi } = bubbleIdKeyRange(id);
    expect(lo).toBe(`bubbleId:${id}:`);
    expect(hi).toBe(`bubbleId:${id};`);
    expect(lo < `bubbleId:${id}:turn-1`).toBe(true);
    expect(`bubbleId:${id}:turn-1` < hi).toBe(true);
    expect(`bubbleId:${id}:zzzz` < hi).toBe(true);
    expect(`bubbleId:${id};` < hi).toBe(false);
  });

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

  it("reads promptTokenBreakdown from composerData JSON", () => {
    const u = extractTokenUsageFromComposerDataJson(
      JSON.stringify({
        promptTokenBreakdown: {
          totalUsedTokens: 100,
          categories: [
            { id: "system_prompt", estimatedTokens: 10 },
            { id: "conversation", estimatedTokens: 40 },
          ],
        },
      }),
    );
    expect(u).toEqual({ inputTokens: 60, outputTokens: 40 });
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

describe("cursor chat store createdAt fallback", () => {
  const tmpRoots: string[] = [];

  afterEach(() => {
    for (const root of tmpRoots) {
      fs.rmSync(root, { recursive: true, force: true });
    }
    tmpRoots.length = 0;
  });

  it("reads createdAtMs from meta.json beside store.db", () => {
    const root = fs.mkdtempSync(path.join(os.tmpdir(), "cursor-chats-"));
    tmpRoots.push(root);
    const rawId = "0f0667d2-bec3-4000-8000-000000000001";
    const sessDir = path.join(root, "deadbeef", rawId);
    fs.mkdirSync(sessDir, { recursive: true });
    fs.writeFileSync(
      path.join(sessDir, "meta.json"),
      JSON.stringify({ createdAtMs: 1_796_953_701_948 }),
    );
    fs.writeFileSync(path.join(sessDir, "store.db"), "");
    const iso = lookupCursorChatStoreCreatedAt(rawId, root);
    expect(iso).toBe(new Date(1_796_953_701_948).toISOString());
  });
});