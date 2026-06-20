import { metrics } from "@triolingo/shared/metrics";
import { metricSeries, splitByPeriod } from "@triolingo/shared/progress";
import { expect, test } from "vitest";
import { chartScales } from "./chart-scales";
import { sampleStats, statsNow } from "./test-stats";

const width = 640;

const pace = metricSeries(sampleStats.conversations, "wpm");

const lastThirtyDays = splitByPeriod(pace, 30, statsNow).current;

const august = (date: number) => new Date(2026, 7, date);

const september = (date: number) => new Date(2026, 8, date);

const october = (date: number) => new Date(2026, 9, date);

function allTimeLabels(firstConversation: Date): string[] {
  const point = {
    sessionId: "00000000-0000-4000-8000-000000000101",
    startedAt: firstConversation.getTime(),
    value: 5,
    average: 5,
  };
  const { xTicks, xTickLabel } = chartScales([point], "all", statsNow, width);
  return xTicks.map(xTickLabel);
}

test("spans the 30 days up to the end of today with a tick each Sunday", () => {
  const { x, xTicks } = chartScales(lastThirtyDays, 30, statsNow, width);

  expect(x.domain()).toEqual([september(24), october(24)]);
  expect(xTicks).toEqual([september(27), october(4), october(11), october(18)]);
});

test("names each tick by its day and month within a year", () => {
  const { xTicks, xTickLabel } = chartScales(lastThirtyDays, 30, statsNow, width);

  expect(xTicks.map(xTickLabel)).toEqual(["27 Sept", "4 Oct", "11 Oct", "18 Oct"]);
});

test("names months and years once the axis spans more than a year", () => {
  expect(allTimeLabels(new Date(2023, 0, 5))).toEqual(["2024", "2025", "2026"]);
  expect(allTimeLabels(new Date(2025, 6, 1))).toEqual(["Jul", "Oct", "2026", "Apr", "Jul", "Oct"]);
  expect(allTimeLabels(new Date(2025, 9, 23))).toEqual(["2026", "Apr", "Jul", "Oct"]);
  expect(allTimeLabels(new Date(2025, 9, 24))).toEqual(["1 Jan", "1 Apr", "1 Jul", "1 Oct"]);
});

test("leaves tomorrow off the time axis", () => {
  const saturday = new Date(2026, 9, 24, 12).getTime();

  expect(chartScales(pace, 7, saturday, width).xTicks).toEqual([
    october(19),
    october(21),
    october(23),
  ]);
});

test("starts all time on the day of the first conversation", () => {
  expect(chartScales(pace, "all", statsNow, width).x.domain()[0]).toEqual(august(4));
});

test("rounds the pace out to whole steps", () => {
  expect(chartScales(lastThirtyDays, 30, statsNow, width).y.domain()).toEqual([100, 125]);
});

test("gives a single conversation this morning a week and some room around its value", () => {
  const point = {
    sessionId: "00000000-0000-4000-8000-000000000101",
    startedAt: new Date(2026, 9, 23, 9, 30).getTime(),
    value: 5,
    average: 5,
  };
  const { x, y } = chartScales([point], "all", statsNow, width);

  expect(x.domain()[0]).toEqual(october(17));
  expect(y.domain()).toEqual([4, 6]);
});

test("keeps a flat series at zero off the negative side", () => {
  const point = {
    sessionId: "00000000-0000-4000-8000-000000000101",
    startedAt: new Date(2026, 9, 23, 9, 30).getTime(),
    value: 0,
    average: 0,
  };

  expect(chartScales([point], "all", statsNow, width).y.domain()).toEqual([0, 1]);
});

test("keeps a flat share of correct sounds from going past 100", () => {
  const point = {
    sessionId: "00000000-0000-4000-8000-000000000101",
    startedAt: new Date(2026, 9, 23, 9, 30).getTime(),
    value: 96,
    average: 96,
  };
  const { y } = chartScales([point], "all", statsNow, width, metrics.correctSounds.max);

  expect(y.domain()).toEqual([85, 100]);
});
