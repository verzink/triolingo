import { Link } from "@tanstack/react-router";
import type { MetricDefinition } from "@triolingo/shared/metrics";
import type { MetricPoint, Period } from "@triolingo/shared/progress";
import { metricValue } from "../report/format";
import { conversationTime } from "./history";
import { periodPhrases } from "./period";

export function ProgressTable({
  points,
  metric,
  period,
}: {
  points: MetricPoint[];
  metric: MetricDefinition;
  period: Period;
}) {
  return (
    <table className="mt-3 w-full">
      <caption className="pb-3 text-left text-sm text-muted">
        {metric.label} ({metric.unit}) {periodPhrases[period]}
      </caption>
      <thead>
        <tr className="align-bottom text-sm text-muted">
          <th scope="col" className="pb-2 text-left font-medium">
            Conversation
          </th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">
            {metric.label}
          </th>
          <th scope="col" className="pb-2 pl-3 text-right font-medium">
            Average of the last 3
          </th>
        </tr>
      </thead>
      <tbody>
        {points.map(({ sessionId, startedAt, value, average }) => (
          <tr key={sessionId} className="border-t border-line align-top">
            <th scope="row" className="py-3 text-left font-normal">
              <Link
                to="/stats/sessions/$sessionId"
                params={{ sessionId }}
                className="rounded-sm font-medium text-muted underline underline-offset-4 transition-colors hover:text-ink"
              >
                {conversationTime(startedAt)}
              </Link>
            </th>
            <td className="py-3 pl-3 text-right tabular-nums">{metricValue(value, metric)}</td>
            <td className="py-3 pl-3 text-right tabular-nums">{metricValue(average, metric)}</td>
          </tr>
        ))}
      </tbody>
    </table>
  );
}
