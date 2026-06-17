import { type MetricDefinition, type MetricKey, metrics } from "@triolingo/shared/metrics";
import {
  availableMetrics,
  metricMeans,
  metricSeries,
  type Period,
  splitByPeriod,
} from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { useId, useState } from "react";
import { outlineButton } from "../ui/outline-button";
import { Section } from "../ui/Section";
import { ChangeIcon } from "./ChangeIcon";
import { periodPhrases } from "./period";
import { ProgressChart } from "./ProgressChart";
import { progressSummary } from "./progress-summary";
import { ProgressTable } from "./ProgressTable";
import { statsSearchSchema, useUpdateSearch } from "./search";

const groupLabels: Record<MetricDefinition["group"], string> = {
  fluency: "Fluency",
  accuracy: "Accuracy",
  vocabulary: "Vocabulary",
  pronunciation: "Pronunciation",
};

export function ProgressSection({
  conversations,
  period,
  now,
  metric,
}: {
  conversations: Stats["conversations"];
  period: Period;
  now: number;
  metric: MetricKey | undefined;
}) {
  const available = availableMetrics(conversations);
  const shown = available.find((key) => key === metric) ?? available.at(0);

  return (
    <Section title="Progress">
      {shown === undefined ? (
        <p>Nothing measured yet. Measurements appear once a conversation's feedback is ready.</p>
      ) : (
        <>
          <MeasurePicker available={available} shown={shown} />
          <MetricProgress conversations={conversations} metric={shown} period={period} now={now} />
        </>
      )}
    </Section>
  );
}

function MeasurePicker({ available, shown }: { available: MetricKey[]; shown: MetricKey }) {
  const selectId = useId();
  const hintId = useId();
  const updateSearch = useUpdateSearch();

  return (
    <div>
      <label htmlFor={selectId} className="block text-sm text-muted">
        Measure
      </label>
      <select
        id={selectId}
        value={shown}
        aria-describedby={hintId}
        className="mt-1 rounded-md border border-muted bg-surface px-3 py-1 text-sm"
        onChange={(event) =>
          updateSearch({ metric: statsSearchSchema.shape.metric.parse(event.currentTarget.value) })
        }
      >
        {[...Map.groupBy(available, (key) => metrics[key].group)].map(([group, keys]) => (
          <optgroup key={group} label={groupLabels[group]}>
            {keys.map((key) => (
              <option key={key} value={key}>
                {metrics[key].label}
              </option>
            ))}
          </optgroup>
        ))}
      </select>
      <p id={hintId} className="mt-1 text-sm text-muted">
        {metrics[shown].hint}
      </p>
    </div>
  );
}

function MetricProgress({
  conversations,
  metric,
  period,
  now,
}: {
  conversations: Stats["conversations"];
  metric: MetricKey;
  period: Period;
  now: number;
}) {
  const [asTable, setAsTable] = useState(false);
  const definition = metrics[metric];
  const series = metricSeries(conversations, metric);
  const points = splitByPeriod(series, period, now).current;
  const summary = progressSummary(metricMeans(series, period, now), definition, period);

  if (summary === null) {
    return <p className="mt-6">No measurements {periodPhrases[period]}.</p>;
  }
  return (
    <>
      <p className="mt-6">{summary.average}</p>
      {summary.change !== null && (
        <p className="mt-1 flex gap-1.5 text-sm text-pretty text-muted">
          <ChangeIcon direction={summary.change.direction} />
          {summary.change.text}
        </p>
      )}
      <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
        {!asTable && <Legend />}
        <button
          type="button"
          className={`ml-auto ${outlineButton}`}
          onClick={() => setAsTable(!asTable)}
        >
          {asTable ? "Show as a chart" : "Show as a table"}
        </button>
      </div>
      {asTable ? (
        <ProgressTable points={points} metric={definition} period={period} />
      ) : (
        <ProgressChart
          key={`${metric} ${period}`}
          points={points}
          period={period}
          now={now}
          metric={definition}
        />
      )}
    </>
  );
}

function Legend() {
  return (
    <div aria-hidden className="flex flex-wrap gap-x-5 gap-y-1 text-sm text-muted">
      <span className="flex items-center gap-2">
        <span className="mx-1 size-2 rounded-full bg-muted forced-color-adjust-none" />
        Each conversation
      </span>
      <span className="flex items-center gap-2">
        <span className="h-0.5 w-4 rounded-full bg-accent forced-color-adjust-none" />
        Average of the last 3 conversations
      </span>
    </div>
  );
}
