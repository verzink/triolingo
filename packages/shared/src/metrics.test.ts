import { describe, expect, test } from "bun:test";
import { metrics, trendOf } from "./metrics";

describe("trendOf", () => {
  test("returns null when either value is missing", () => {
    expect(trendOf(metrics.wpm, null, 120)).toBeNull();
    expect(trendOf(metrics.wpm, 120, null)).toBeNull();
  });

  test("rates a change under 5% as the same in either direction", () => {
    expect(trendOf(metrics.wpm, 104, 100)).toBe("same");
    expect(trendOf(metrics.errors, 96, 100)).toBe("same");
  });

  test("rates a rise as better when higher is better", () => {
    expect(trendOf(metrics.wpm, 120, 100)).toBe("better");
    expect(trendOf(metrics.wpm, 80, 100)).toBe("worse");
  });

  test("rates a drop as better when lower is better", () => {
    expect(trendOf(metrics.errors, 3, 4)).toBe("better");
    expect(trendOf(metrics.errors, 5, 4)).toBe("worse");
  });

  test("compares against a previous value of zero", () => {
    expect(trendOf(metrics.longPauses, 0, 0)).toBe("same");
    expect(trendOf(metrics.longPauses, 2, 0)).toBe("worse");
    expect(trendOf(metrics.mtld, 40, 0)).toBe("better");
  });
});
