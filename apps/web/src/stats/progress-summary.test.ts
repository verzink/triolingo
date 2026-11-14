import { type MetricKey, metrics } from "@triolingo/shared/metrics";
import { metricMeans, metricSeries, type Period } from "@triolingo/shared/progress";
import { expect, test } from "vitest";
import { progressSummary } from "./progress-summary";
import { sampleStats, statsNow } from "./test-stats";

function summary(key: MetricKey, period: Period) {
  const means = metricMeans(metricSeries(sampleStats.conversations, key), period, statsNow);
  return progressSummary(means, metrics[key], period);
}

test("compares the pace of the last 30 days with the 30 days before", () => {
  expect(summary("wpm", 30)).toEqual({
    average: "On average 111 words/min in the last 30 days",
    change: {
      direction: "up",
      trend: "better",
      text: "Better than the previous 30 days (99 words/min)",
    },
  });
});

test("calls fewer mistakes better while the number goes down", () => {
  expect(summary("errors", 30)).toEqual({
    average: "On average 3.9 per 100 words in the last 30 days",
    change: {
      direction: "down",
      trend: "better",
      text: "Better than the previous 30 days (5.4 per 100 words)",
    },
  });
});

test("has nothing to compare with over all time", () => {
  expect(summary("wpm", "all")).toEqual({
    average: "On average 104 words/min so far",
    change: null,
  });
});

test("says when it got worse or stayed about the same", () => {
  expect(progressSummary({ current: 100, previous: 120 }, metrics.wpm, 7)?.change).toEqual({
    direction: "down",
    trend: "worse",
    text: "Worse than the previous 7 days (120 words/min)",
  });
  expect(progressSummary({ current: 101, previous: 100 }, metrics.wpm, 30)?.change).toEqual({
    direction: "same",
    trend: "same",
    text: "About the same as the previous 30 days (100 words/min)",
  });
});

test("has no summary without a measurement in the period", () => {
  expect(progressSummary({ current: null, previous: 120 }, metrics.wpm, 30)).toBeNull();
});
