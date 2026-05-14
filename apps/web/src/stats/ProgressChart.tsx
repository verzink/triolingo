import type { MetricPoint, Period } from "@triolingo/shared/progress";
import { line } from "d3-shape";
import { useState } from "react";
import { chartHeight, chartScales, margin, tickCount } from "./chart-scales";

type ChartProps = { points: MetricPoint[]; period: Period; now: number; unit: string };

const dayAndMonth = new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short" });

const labelGap = 8;

const unitBaseline = 12;

const dateBaseline = chartHeight - 8;

export function ProgressChart(props: ChartProps) {
  const [width, setWidth] = useState<number | null>(null);

  return (
    <div
      ref={(element) => {
        if (element === null) {
          return undefined;
        }
        const observer = new ResizeObserver(() => setWidth(element.clientWidth));
        observer.observe(element);
        return () => observer.disconnect();
      }}
      className="relative mt-3"
      style={{ height: chartHeight }}
    >
      {width !== null && <Plot {...props} width={width} />}
    </div>
  );
}

function Plot({ points, period, now, unit, width }: ChartProps & { width: number }) {
  const { x, y, xTicks, yTicks } = chartScales(points, period, now, width);
  const tickLabel = y.tickFormat(tickCount);
  const averageLine = line()(points.map(({ startedAt, average }) => [x(startedAt), y(average)]));

  return (
    <svg aria-hidden width={width} height={chartHeight}>
      {yTicks.map((tick) => (
        <line
          key={tick}
          x1={margin.left}
          x2={width - margin.right}
          y1={y(tick)}
          y2={y(tick)}
          className="stroke-line"
          shapeRendering="crispEdges"
        />
      ))}
      {yTicks.map((tick) => (
        <text
          key={tick}
          x={margin.left - labelGap}
          y={y(tick)}
          dominantBaseline="central"
          textAnchor="end"
          className="fill-muted text-xs tabular-nums"
        >
          {tickLabel(tick)}
        </text>
      ))}
      <text y={unitBaseline} className="fill-muted text-xs">
        {unit}
      </text>
      {xTicks.map((tick) => (
        <text
          key={tick.getTime()}
          x={x(tick)}
          y={dateBaseline}
          textAnchor="middle"
          className="fill-muted text-xs"
        >
          {dayAndMonth.format(tick)}
        </text>
      ))}
      <path
        d={averageLine ?? undefined}
        className="fill-none stroke-accent"
        strokeWidth={2}
        strokeLinejoin="round"
        strokeLinecap="round"
      />
      {points.map(({ sessionId, startedAt, value }) => (
        <circle
          key={sessionId}
          cx={x(startedAt)}
          cy={y(value)}
          r={5}
          className="fill-muted stroke-canvas"
          strokeWidth={2}
        />
      ))}
    </svg>
  );
}
