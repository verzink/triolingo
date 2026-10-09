import type { MetricDefinition } from "@triolingo/shared/metrics";

export function speakingTime(ms: number): string {
  const totalSeconds = Math.round(ms / 1000);
  const minutes = Math.floor(totalSeconds / 60);
  const seconds = totalSeconds % 60;
  if (minutes === 0) {
    return `${seconds} s`;
  }
  return seconds === 0 ? `${minutes} min` : `${minutes} min ${seconds} s`;
}

export function metricValue(
  value: number,
  { decimals }: Pick<MetricDefinition, "decimals">,
): string {
  return value.toLocaleString("en-GB", { maximumFractionDigits: decimals });
}

export function timesText(count: number): string {
  if (count === 1) {
    return "once";
  }
  return count === 2 ? "twice" : `${count} times`;
}
