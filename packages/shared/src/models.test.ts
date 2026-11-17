import { describe, expect, test } from "bun:test";
import {
  type PartnerModelId,
  effectivePartnerModel,
  partnerModelIds,
  savedPartnerModelSchema,
} from "./models";

function availableExcept(...missing: PartnerModelId[]): Record<PartnerModelId, boolean> {
  return {
    "gpt-6-astra": true,
    "claude-sonnet-5-5": true,
    ...Object.fromEntries(missing.map((id) => [id, false])),
  };
}

describe("effectivePartnerModel", () => {
  test("keeps the chosen model while it's available", () => {
    expect(effectivePartnerModel("gpt-6-astra", availableExcept("claude-sonnet-5-5"))).toBe(
      "gpt-6-astra",
    );
  });

  test.each([
    ["Claude Sonnet", "gpt-6-astra", "claude-sonnet-5-5"],
    ["the smartest model left", "claude-sonnet-5-5", "gpt-6-astra"],
  ] as const)("an unavailable choice falls back to %s", (_, chosen, effective) => {
    expect(effectivePartnerModel(chosen, availableExcept(chosen))).toBe(effective);
  });

  test("keeps the chosen model when none is available", () => {
    expect(effectivePartnerModel("gpt-6-astra", availableExcept(...partnerModelIds))).toBe(
      "gpt-6-astra",
    );
  });
});

describe("savedPartnerModelSchema", () => {
  test("keeps a model the app offers", () => {
    expect(savedPartnerModelSchema.parse("gpt-6-astra")).toBe("gpt-6-astra");
  });

  test.each([
    ["a model the app no longer offers", "llama-2"],
    ["no model at all", undefined],
  ])("reads %s as Claude Sonnet", (_, saved) => {
    expect(savedPartnerModelSchema.parse(saved)).toBe("claude-sonnet-5-5");
  });
});
