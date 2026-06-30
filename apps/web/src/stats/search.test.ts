import { expect, test } from "vitest";
import { statsSearchSchema } from "./search";

test("starts from the last 30 days and leaves the language open", () => {
  expect(statsSearchSchema.parse({})).toEqual({ period: 30 });
});

test("keeps a period and a language it knows", () => {
  expect(statsSearchSchema.parse({ period: 7, language: "es" })).toEqual({
    period: 7,
    language: "es",
  });
  expect(statsSearchSchema.parse({ period: "all" })).toEqual({ period: "all" });
});

test.each([12, "weird"])("falls back to 30 days for the period %j", (period) => {
  expect(statsSearchSchema.parse({ period, language: "es" })).toEqual({
    period: 30,
    language: "es",
  });
});

test("drops a language it doesn't know", () => {
  expect(statsSearchSchema.parse({ period: 90, language: "xx" })).toEqual({ period: 90 });
});

test("keeps a measure it knows and drops one it doesn't", () => {
  expect(statsSearchSchema.parse({ metric: "errors" })).toEqual({ period: 30, metric: "errors" });
  expect(statsSearchSchema.parse({ metric: "nonsense" })).toEqual({ period: 30 });
});
