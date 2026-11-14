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
import { Card } from "./Card";
import { ChangeIcon } from "./ChangeIcon";
import { dotMark, lineMark } from "./chart-marks";
import { periodPhrases } from "./period";
import { ProgressChart } from "./ProgressChart";
import { progressSummary } from "./progress-summary";
import { ProgressTable } from "./ProgressTable";
import { statsSearchSchema, useUpdateSearch } from "./search";
import { SelectBox } from "./SelectBox";

const title = "Progress";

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
  const [asTable, setAsTable] = useState(false);
  const hintId = useId();
  const available = availableMetrics(conversations);
  const shown = available.find((key) => key === metric) ?? available.at(0);

  if (shown === undefined) {
    return (
      <Card
        title={title}
        subline="Nothing measured yet. Numbers show up once a conversation has feedback."
      />
    );
  }
  const definition = metrics[shown];
  const series = metricSeries(conversations, shown);
  const points = splitByPeriod(series, period, now).current;
  const summary = progressSummary(metricMeans(series, period, now), definition, period);

  return (
    <Card
      title={title}
      subline={definition.hint}
      sublineId={hintId}
      aside={
        <div className="flex flex-wrap items-center gap-3">
          <MeasurePicker available={available} shown={shown} hintId={hintId} />
          {summary !== null && (
            <button type="button" className={outlineButton} onClick={() => setAsTable(!asTable)}>
              {asTable ? "Show as a chart" : "Show as a table"}
            </button>
          )}
        </div>
      }
    >
      {summary === null ? (
        <p className="mt-5">No measurements {periodPhrases[period]}.</p>
      ) : (
        <>
          <div className="mt-5 flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
            <div>
              <p className="font-semibold">{summary.average}</p>
              {summary.change !== null && (
                <p
                  className={`mt-1 flex gap-1.5 text-sm text-pretty ${summary.change.trend === "better" ? "text-positive" : "text-muted"}`}
                >
                  <ChangeIcon direction={summary.change.direction} />
                  {summary.change.text}
                </p>
              )}
            </div>
            {!asTable && <Legend />}
          </div>
          {asTable ? (
            <ProgressTable points={points} metric={definition} period={period} />
          ) : (
            <ProgressChart
              key={`${shown} ${period}`}
              points={points}
              period={period}
              now={now}
              metric={definition}
            />
          )}
        </>
      )}
    </Card>
  );
}

function MeasurePicker({
  available,
  shown,
  hintId,
}: {
  available: MetricKey[];
  shown: MetricKey;
  hintId: string;
}) {
  const selectId = useId();
  const updateSearch = useUpdateSearch();

  return (
    <div className="flex items-center gap-3">
      <label htmlFor={selectId} className="text-sm text-muted">
        Measure
      </label>
      <SelectBox
        id={selectId}
        value={shown}
        describedBy={hintId}
        onChange={(value) => updateSearch({ metric: statsSearchSchema.shape.metric.parse(value) })}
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
      </SelectBox>
    </div>
  );
}

function Legend() {
  return (
    <div aria-hidden className="grid gap-1 text-sm text-muted">
      <span className="flex items-center gap-2">
        <span className={`mx-1 ${dotMark}`} />
        Each conversation
      </span>
      <span className="flex items-center gap-2">
        <span className={lineMark} />
        Average of the last 3 conversations
      </span>
    </div>
  );
}
