import { expect, test } from "vitest";
import { mistakeCounts } from "./mistakes";

test.each([
  [4, 6, 30, "4 times in the last 30 days, 6 in total"],
  [2, 5, 7, "Twice in the last 7 days, 5 in total"],
  [1, 1, 30, "Once in the last 30 days"],
  [5, 5, 30, "5 times in the last 30 days"],
  [6, 6, "all", "6 times so far"],
] as const)("%i of %i mistakes in the period %j read as %j", (inPeriod, overall, period, line) => {
  expect(mistakeCounts(inPeriod, overall, period)).toBe(line);
});
