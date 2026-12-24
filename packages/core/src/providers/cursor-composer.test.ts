import { describe, expect, it } from "vitest";

import {
  extractModelNameFromComposerDataJson,
  lookupCursorComposerModel,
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