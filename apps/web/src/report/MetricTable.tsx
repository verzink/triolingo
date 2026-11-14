import { languages } from "@triolingo/shared/languages";
import { type MetricDefinition, metrics, trendOf } from "@triolingo/shared/metrics";
import { baselineDays, type Report } from "@triolingo/shared/report";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Dash } from "../ui/Dash";
import { metricValue } from "./format";

const trendWords = { better: "better", worse: "worse", same: "about the same" } as const;

const trendTones = { better: "text-positive", worse: "text-ink", same: "text-muted" } as const;

export function MetricTable({
  report,
}: {
  report: Pick<Report, "metrics" | "baselineConversations" | "practiceLanguage">;
}) {
  const compared = report.baselineConversations > 0;

  return (
    <table className="w-full">
      <caption className="pb-4 text-left text-sm text-muted">
        {captionText(report.baselineConversations, languages[report.practiceLanguage].name)}
      </caption>
      <thead>
        <tr className="align-bottom text-sm text-muted">
          <th scope="col" className="pb-2 text-left font-medium">
            Measure
          </th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">
            This time
          </th>
          {compared && (
            <>
              <th scope="col" className="pb-2 pl-3 text-right font-medium">
                {baselineDays}-day average
              </th>
              <th scope="col" className="pb-2 pl-3 text-left font-medium">
                Change
              </th>
            </>
          )}
        </tr>
      </thead>
      <tbody>
        {report.metrics.map((measure) => (
          <MetricRow key={measure.key} measure={measure} compared={compared} />
        ))}
      </tbody>
    </table>
  );
}

function captionText(conversations: number, language: string): string {
  if (conversations === 0) {
    return `Nothing to compare with yet: no ${language} conversations in the ${baselineDays} days before this one.`;
  }
  const noun = conversations === 1 ? "conversation" : "conversations";
  return `Averages come from ${conversations} ${language} ${noun} in the ${baselineDays} days before this one.`;
}

function MetricRow({
  measure: { key, value, baseline },
  compared,
}: {
  measure: Report["metrics"][number];
  compared: boolean;
}) {
  const metric = metrics[key];

  return (
    <tr className="border-t border-line align-top">
      <th scope="row" className="py-3 text-left font-normal">
        {metric.label}
        <span className="block text-sm text-muted">{metric.unit}</span>
      </th>
      <td className="py-3 pl-3 text-right font-semibold tabular-nums">
        {metricValue(value, metric)}
      </td>
      {compared && (
        <>
          <td className="py-3 pl-3 text-right tabular-nums">
            {baseline === null ? <Dash label="no average yet" /> : metricValue(baseline, metric)}
          </td>
          <td className="py-3 pl-3">
            <Change metric={metric} value={value} baseline={baseline} />
          </td>
        </>
      )}
    </tr>
  );
}

function Change({
  metric,
  value,
  baseline,
}: {
  metric: MetricDefinition;
  value: number;
  baseline: number | null;
}) {
  const trend = trendOf(metric, value, baseline);
  if (trend === null || baseline === null) {
    return <span className="sr-only">nothing to compare</span>;
  }
  const Icon = trend === "same" ? Minus : value > baseline ? ArrowUp : ArrowDown;

  return (
    <span className={`flex gap-1.5 ${trendTones[trend]}`}>
      <Icon aria-hidden className="mt-1 size-4 shrink-0" />
      {trendWords[trend]}
    </span>
  );
}
