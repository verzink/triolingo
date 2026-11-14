import { describe, expect, test } from "bun:test";
import { metrics, trendOf } from "./metrics";

describe("trendOf", () => {
  test("null when a value is missing", () => {
    expect(trendOf(metrics.wpm, null, 120)).toBeNull();
    expect(trendOf(metrics.wpm, 120, null)).toBeNull();
  });

  test.each([
    ["wpm", 120, 100, "better"],
    ["wpm", 80, 100, "worse"],
    ["errors", 3, 4, "better"],
    ["errors", 5, 4, "worse"],
    ["wpm", 104, 100, "same"],
    ["errors", 96, 100, "same"],
    ["longPauses", 0, 0, "same"],
    ["longPauses", 2, 0, "worse"],
    ["mtld", 40, 0, "better"],
  ] as const)("%s: %d after %d is %s", (key, now, before, trend) => {
    expect(trendOf(metrics[key], now, before)).toBe(trend);
  });
});
