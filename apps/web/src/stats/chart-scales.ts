import { dayStart, type MetricPoint, type Period } from "@triolingo/shared/progress";
import { scaleLinear, scaleTime } from "d3-scale";

export const chartHeight = 240;

export const tickCount = 4;

export const margin = { top: 24, right: 12, bottom: 28, left: 44 };

const shortestSpanDays = 7;

const flatPaddingShare = 0.1;

const smallestFlatPadding = 1;

const yearDays = 365;

const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

const shortMonth = new Intl.DateTimeFormat("en-GB", { month: "short" });

function dayAndMonthLabel(tick: Date): string {
  return dayAndMonth.format(tick);
}

function monthOrYearLabel(tick: Date): string {
  return tick.getMonth() === 0 ? String(tick.getFullYear()) : shortMonth.format(tick);
}

function firstDay(points: MetricPoint[], period: Period, now: number): number {
  if (period !== "all") {
    return dayStart(now, period - 1);
  }
  const weekStart = dayStart(now, shortestSpanDays - 1);
  const [first] = points;
  return first === undefined ? weekStart : Math.min(dayStart(first.startedAt, 0), weekStart);
}

function valueExtent(points: MetricPoint[], max: number): [number, number] {
  const values = points.flatMap(({ value, average }) => [value, average]);
  const low = Math.min(...values);
  const high = Math.max(...values);
  if (low !== high) {
    return [low, high];
  }
  const padding = Math.max(Math.abs(low) * flatPaddingShare, smallestFlatPadding);
  return [Math.max(0, low - padding), Math.min(max, high + padding)];
}

export function chartScales(
  points: MetricPoint[],
  period: Period,
  now: number,
  width: number,
  max = Number.POSITIVE_INFINITY,
) {
  const start = firstDay(points, period, now);
  const tomorrow = dayStart(now, -1);
  const x = scaleTime()
    .domain([start, tomorrow])
    .range([margin.left, width - margin.right]);
  const y = scaleLinear()
    .domain(valueExtent(points, max))
    .nice(tickCount)
    .range([chartHeight - margin.bottom, margin.top]);
  return {
    x,
    y,
    xTicks: x.ticks(tickCount).filter((tick) => tick.getTime() < tomorrow),
    yTicks: y.ticks(tickCount),
    xTickLabel: start < dayStart(tomorrow, yearDays) ? monthOrYearLabel : dayAndMonthLabel,
  };
}
