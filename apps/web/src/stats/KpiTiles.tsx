import type { Period } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { ArrowDown, ArrowUp, Minus } from "lucide-react";
import { Dash } from "../ui/Dash";
import { CountUp } from "./CountUp";
import { type Kpi, kpis } from "./kpis";

const changeIcons = { up: ArrowUp, down: ArrowDown, same: Minus };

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
      {change !== null && <Change {...change} />}
    </div>
  );
}

function Change({ direction, text }: NonNullable<Kpi["change"]>) {
  const Icon = changeIcons[direction];

  return (
    <dd className="mt-1 flex gap-1.5 text-sm text-pretty text-muted">
      <Icon aria-hidden className="mt-0.5 size-4 shrink-0" />
      {text}
    </dd>
  );
}
