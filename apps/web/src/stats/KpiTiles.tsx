import type { Period } from "@triolingo/shared/progress";
import type { Stats } from "@triolingo/shared/stats";
import { AudioLines, Clock, Flame, type LucideIcon, MessageCircle } from "lucide-react";
import { Dash } from "../ui/Dash";
import { glassCard } from "../ui/glass-card";
import { type Change, ChangeIcon } from "./ChangeIcon";
import { CountUp } from "./CountUp";
import { type Kpi, kpis } from "./kpis";

const icons: Record<Kpi["label"], LucideIcon> = {
  Conversations: MessageCircle,
  "Minutes spoken": Clock,
  "Day streak": Flame,
  "Average pace": AudioLines,
};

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
    <dl className="grid grid-cols-2 gap-3 sm:gap-5 lg:grid-cols-4">
      {kpis(conversations, period, now).map((kpi) => (
        <Tile key={kpi.label} {...kpi} />
      ))}
    </dl>
  );
}

function Tile({ label, value, unit, change }: Kpi) {
  const Icon = icons[label];

  return (
    <div className={`p-4 sm:px-5 sm:py-4.5 ${glassCard}`}>
      <dt className="flex items-center gap-2 text-sm font-semibold">
        <Icon aria-hidden className="size-4.5 shrink-0 text-accent-ink" />
        {label}
      </dt>
      <dd className="mt-2.5 text-[2rem]/none font-semibold tracking-tight sm:text-[2.5rem]/none">
        {value === null ? (
          <Dash label="not measured yet" />
        ) : (
          <>
            <CountUp value={value} />
            {unit !== null && (
              <>
                {" "}
                <span className="text-sm font-medium tracking-normal whitespace-nowrap text-muted">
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

// Every tile counts something where more is better.
function ChangeLine({ direction, text }: Change) {
  return (
    <dd
      className={`mt-3 flex gap-1.5 text-sm text-pretty ${direction === "up" ? "text-positive" : "text-muted"}`}
    >
      <ChangeIcon direction={direction} />
      {text}
    </dd>
  );
}
