import type { Period } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { Dash } from "../ui/Dash";
import { type Change, ChangeIcon } from "./ChangeIcon";
import { CountUp } from "./CountUp";
import { type Kpi, kpis } from "./kpis";

export function KpiTiles({
  conversations,
  period,
  now,
}: {
  conversations: Stats["conversations"];
  period: Period;
  now: number;
}) {
  return (
    <dl className="mt-8 grid grid-cols-2 gap-3 sm:grid-cols-4">
      {kpis(conversations, period, now).map((kpi) => (
        <Tile key={kpi.label} {...kpi} />
      ))}
    </dl>
  );
}

function Tile({ label, value, unit, change }: Kpi) {
  return (
    <div className="rounded-lg border border-line bg-surface p-4">
      <dt className="text-sm text-muted">{label}</dt>
      <dd className="mt-1 text-3xl font-semibold tracking-tight">
        {value === null ? (
          <Dash label="not measured yet" />
        ) : (
          <>
            <CountUp value={value} />
            {unit !== null && (
              <>
                {" "}
                <span className="text-sm font-normal tracking-normal whitespace-nowrap text-muted">
                  {unit}
                </span>
              </>
            )}
          </>
        )}
      </dd>
      {change !== null && <ChangeLine {...change} />}
    </div>
  );
}

function ChangeLine({ direction, text }: Change) {
  return (
    <dd className="mt-1 flex gap-1.5 text-sm text-pretty text-muted">
      <ChangeIcon direction={direction} />
      {text}
    </dd>
  );
}
