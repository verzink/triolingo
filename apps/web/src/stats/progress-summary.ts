import { type MetricDefinition, trendOf } from "@triolingo/shared/metrics";
import type { Period } from "@triolingo/shared/progress";
import { metricValue } from "../report/format";
import type { Change } from "./ChangeIcon";
import { periodPhrases, previousPhrases } from "./period";

const trendWords = {
  better: "Better than",
  worse: "Worse than",
  same: "About the same as",
} as const;

type Trend = keyof typeof trendWords;

export function progressSummary(
  { current, previous }: { current: number | null; previous: number | null },
  metric: MetricDefinition,
  period: Period,
): { average: string; change: (Change & { trend: Trend }) | null } | null {
  if (current === null) {
    return null;
  }
  const average = `On average ${metricValue(current, metric)} ${metric.unit} ${periodPhrases[period]}`;
  const trend = trendOf(metric, current, previous);
  if (trend === null || previous === null || period === "all") {
    return { average, change: null };
  }
  const direction = trend === "same" ? "same" : current > previous ? "up" : "down";
  const before = `${metricValue(previous, metric)} ${metric.unit}`;
  return {
    average,
    change: {
      direction,
      trend,
      text: `${trendWords[trend]} ${previousPhrases[period]} (${before})`,
    },
  };
}
