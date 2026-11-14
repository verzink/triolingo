import { metrics } from "@triolingo/shared/metrics";
import { expect, test } from "vitest";
import { metricValue, speakingTime, timesText } from "./format";

test.each([
  [45_400, "45 s"],
  [59_600, "1 min"],
  [754_000, "12 min 34 s"],
])("%i ms of speaking reads as %j", (ms, text) => {
  expect(speakingTime(ms)).toBe(text);
});

test("pace in whole words, other measures to a tenth", () => {
  expect(metricValue(1_204.6, metrics.wpm)).toBe("1,205");
  expect(metricValue(3.14, metrics.errors)).toBe("3.1");
  expect(metricValue(4, metrics.mlr)).toBe("4");
});

test.each([
  [1, "once"],
  [2, "twice"],
  [12, "12 times"],
])("a count of %i reads as %j", (count, text) => {
  expect(timesText(count)).toBe(text);
});
