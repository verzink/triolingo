import { metrics } from "@triolingo/shared/metrics";
import {
  dayStreak,
  metricMeans,
  metricSeries,
  type Period,
  practiceTotals,
} from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import type { Change } from "./ChangeIcon";
import { previousPhrases } from "./period";

export type Kpi = {
  label: "Conversations" | "Minutes spoken" | "Day streak" | "Average pace";
  value: number | null;
  unit: string | null;
  change: Change | null;
};

type Windows = { current: number | null; previous: number | null };

const minuteMs = 60_000;

function rounded({ current, previous }: Windows, round: (value: number) => number): Windows {
  return {
    current: current === null ? null : round(current),
    previous: previous === null ? null : round(previous),
  };
}

function changeSince(previous: number, current: number, period: Exclude<Period, "all">): Change {
  const before = previous.toLocaleString("en-GB");
  const since = previousPhrases[period];
  if (current > previous) {
    return { direction: "up", text: `Up from ${before} in ${since}` };
  }
  if (current < previous) {
    return { direction: "down", text: `Down from ${before} in ${since}` };
  }
  return { direction: "same", text: `Same as ${since}` };
}

function tile(
  label: Kpi["label"],
  unit: string | null,
  { current, previous }: Windows,
  period: Period,
): Kpi {
  return {
    label,
    value: current,
    unit,
    change:
      current === null || previous === null || period === "all"
        ? null
        : changeSince(previous, current, period),
  };
}

export function kpis(conversations: Stats["conversations"], period: Period, now: number): Kpi[] {
  const totals = practiceTotals(conversations, period, now);
  const minutes = rounded(totals.speakingMs, (ms) => Math.round(ms / minuteMs));
  const pace = rounded(metricMeans(metricSeries(conversations, "wpm"), period, now), Math.round);
  return [
    tile("Conversations", null, totals.conversations, period),
    tile("Minutes spoken", null, minutes, period),
    { label: "Day streak", value: dayStreak(conversations, now), unit: null, change: null },
    tile("Average pace", metrics.wpm.unit, pace, period),
  ];
}
