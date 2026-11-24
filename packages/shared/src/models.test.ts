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
    ["the default, GPT-6.2 Astra", "claude-sonnet-5-5", "gpt-6-astra"],
    ["the smartest model left", "gpt-6-astra", "claude-sonnet-5-5"],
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
  ])("reads %s as the default, GPT-6.2 Astra", (_, saved) => {
    expect(savedPartnerModelSchema.parse(saved)).toBe("gpt-6-astra");
  });
});
