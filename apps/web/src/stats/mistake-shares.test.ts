import { type Period, type PeriodMistake, periodMistakes } from "@triolingo/shared/progress";
import { expect, test } from "vitest";
import { mistakeShares } from "./mistake-shares";
import { sampleStats, statsNow } from "./test-stats";

function shares(period: Period): string[] {
  return mistakeShares(periodMistakes(sampleStats.patterns, period, statsNow)).map(
    ({ title, share }) => `${title} ${share}`,
  );
}

function mistake(id: number, inPeriod: number): PeriodMistake {
  return {
    id,
    title: `Pattern ${id}`,
    rule: "",
    status: "new",
    inPeriod,
    overall: 0,
    examples: [],
  };
}

test("ranks the patterns by their share of the mistakes", () => {
  expect(shares(30)).toEqual([
    "Articles before singular nouns 38%",
    "Past tense for finished events 31%",
    "Comparatives with -er 8%",
    "Word order in questions 8%",
    "Prepositions of time 8%",
    "Third person -s 8%",
  ]);
});

test("folds everything after the top five into Other", () => {
  expect(shares("all")).toEqual([
    "Past tense for finished events 29%",
    "Articles before singular nouns 24%",
    "Third person -s 19%",
    "Prepositions of time 14%",
    "Comparatives with -er 5%",
    "Other 10%",
  ]);
  expect(
    mistakeShares(periodMistakes(sampleStats.patterns, "all", statsNow)).at(-1)?.id,
  ).toBeNull();
});

test("never rounds a share down to 0%", () => {
  expect(mistakeShares([mistake(1, 300), mistake(2, 1)]).map(({ share }) => share)).toEqual([
    "100%",
    "<1%",
  ]);
});
