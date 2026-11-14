import { Link } from "@tanstack/react-router";
import type { MetricDefinition } from "@triolingo/shared/metrics";
import type { MetricPoint, Period } from "@triolingo/shared/progress";
import { area, curveMonotoneX, line } from "d3-shape";
import { useEffect, useId, useState } from "react";
import { metricValue } from "../report/format";
import { AverageLine } from "./AverageLine";
import { dotMark, lineMark } from "./chart-marks";
import { chartHeight, chartScales, margin, tickCount } from "./chart-scales";
import { conversationTime } from "./history";

type ChartProps = { points: MetricPoint[]; period: Period; now: number; metric: MetricDefinition };

type PlotProps = {
  points: MetricPoint[];
  metric: MetricDefinition;
  scales: ReturnType<typeof chartScales>;
  width: number;
  hintId: string;
};

const labelGap = 8;

const unitBaseline = 12;

const dateBaseline = chartHeight - 8;

const tooltipGap = 24;

export function ProgressChart({ points, period, now, metric }: ChartProps) {
  const [width, setWidth] = useState<number | null>(null);
  const hintId = useId();

  return (
    <>
      <div
        ref={(element) => {
          if (element === null) {
            return undefined;
          }
          setWidth(element.clientWidth);
          const observer = new ResizeObserver(() => setWidth(element.clientWidth));
          observer.observe(element);
          return () => observer.disconnect();
        }}
        className="relative mt-3"
        style={{ height: chartHeight }}
      >
        {width !== null && (
          <Plot
            points={points}
            metric={metric}
            scales={chartScales(points, period, now, width, metric.max)}
            width={width}
            hintId={hintId}
          />
        )}
      </div>
      <p id={hintId} className="mt-2 text-sm text-muted">
        Use the arrow keys to move between conversations and Enter to open one.
      </p>
    </>
  );
}

function pointName({ startedAt, value, average }: MetricPoint, metric: MetricDefinition): string {
  return `${conversationTime(startedAt)}: ${metricValue(value, metric)} ${metric.unit}, average ${metricValue(average, metric)}`;
}

function nearestPoint(points: MetricPoint[], x: (time: number) => number, pointerX: number) {
  const distance = ({ startedAt }: MetricPoint) => Math.abs(x(startedAt) - pointerX);
  const shortest = Math.min(...points.map(distance));
  return points.find((point) => distance(point) === shortest);
}

function targetIndex(key: string, index: number, last: number): number | null {
  switch (key) {
    case "ArrowLeft":
      return Math.max(index - 1, 0);
    case "ArrowRight":
      return Math.min(index + 1, last);
    case "Home":
      return 0;
    case "End":
      return last;
    default:
      return null;
  }
}

function Plot({ points, metric, scales, width, hintId }: PlotProps) {
  const [hoveredId, setHoveredId] = useState<string | null>(null);
  const [focusedId, setFocusedId] = useState<string | null>(null);
  const [lastFocusedId, setLastFocusedId] = useState<string | null>(null);
  const { x, y, xTicks, yTicks, xTickLabel } = scales;
  const fillId = useId();
  const tickLabel = y.tickFormat(tickCount);
  const averageAt = ({ average }: MetricPoint) => y(average);
  const timeAt = ({ startedAt }: MetricPoint) => x(startedAt);
  const averageLine = line(timeAt, averageAt).curve(curveMonotoneX)(points);
  const averageFill = area(timeAt, chartHeight - margin.bottom, averageAt).curve(curveMonotoneX)(
    points,
  );
  const pointWithId = (id: string | null) => points.find(({ sessionId }) => sessionId === id);
  const shown = pointWithId(hoveredId) ?? pointWithId(focusedId);
  const tabbable = pointWithId(lastFocusedId) ?? points.at(-1);

  return (
    <>
      <svg aria-hidden width={width} height={chartHeight}>
        <defs>
          <linearGradient id={fillId} x1="0" x2="0" y1="0" y2="1">
            <stop
              offset="0"
              className="[stop-color:var(--color-accent-bright)] [stop-opacity:0.5]"
            />
            <stop offset="1" className="[stop-color:var(--color-accent-bright)] [stop-opacity:0]" />
          </linearGradient>
        </defs>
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
          {metric.unit}
        </text>
        {xTicks.map((tick) => (
          <text
            key={tick.getTime()}
            x={x(tick)}
            y={dateBaseline}
            textAnchor="middle"
            className="fill-muted text-xs"
          >
            {xTickLabel(tick)}
          </text>
        ))}
        <path
          d={averageFill ?? undefined}
          fill={`url(#${fillId})`}
          className="forced-colors:hidden"
        />
        {shown !== undefined && (
          <line
            x1={x(shown.startedAt)}
            x2={x(shown.startedAt)}
            y1={margin.top}
            y2={chartHeight - margin.bottom}
            className="stroke-white/25"
            shapeRendering="crispEdges"
          />
        )}
        <AverageLine d={averageLine ?? undefined} />
      </svg>
      <fieldset
        aria-label={`${metric.label} by conversation`}
        aria-describedby={hintId}
        className="absolute inset-0"
        onPointerMove={(event) => {
          const pointerX = event.clientX - event.currentTarget.getBoundingClientRect().left;
          setHoveredId(nearestPoint(points, x, pointerX)?.sessionId ?? null);
        }}
        onPointerLeave={() => setHoveredId(null)}
      >
        {points.map((point, index) => (
          <Link
            key={point.sessionId}
            to="/stats/sessions/$sessionId"
            params={{ sessionId: point.sessionId }}
            aria-label={pointName(point, metric)}
            tabIndex={point === tabbable ? 0 : -1}
            className="absolute flex size-6 -translate-1/2 items-center justify-center rounded-full"
            style={{ left: x(point.startedAt), top: y(point.value) }}
            onFocus={() => {
              setFocusedId(point.sessionId);
              setLastFocusedId(point.sessionId);
            }}
            onBlur={() => setFocusedId(null)}
            onKeyDown={(event) => {
              const modified = event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
              const target = modified ? null : targetIndex(event.key, index, points.length - 1);
              if (target !== null) {
                event.preventDefault();
                event.currentTarget.parentElement?.querySelectorAll("a")[target]?.focus();
              }
            }}
          >
            <span className="size-2.5 rounded-full bg-lavender shadow-[0_0_10px_var(--color-accent-bright)] ring-2 ring-canvas forced-color-adjust-none forced-colors:bg-[CanvasText]" />
          </Link>
        ))}
      </fieldset>
      {shown !== undefined && (
        <>
          <span
            aria-hidden
            className="pointer-events-none absolute size-3.5 -translate-1/2 rounded-full bg-white shadow-glow ring-4 ring-accent-bright/40 forced-color-adjust-none forced-colors:bg-[Highlight]"
            style={{ left: x(shown.startedAt), top: y(shown.value) }}
          />
          <Tooltip
            key={shown.sessionId}
            point={shown}
            metric={metric}
            pointX={x(shown.startedAt)}
            width={width}
          />
        </>
      )}
    </>
  );
}

function Tooltip({
  point,
  metric,
  pointX,
  width,
}: {
  point: MetricPoint;
  metric: MetricDefinition;
  pointX: number;
  width: number;
}) {
  const [dismissed, setDismissed] = useState(false);

  useEffect(() => {
    if (dismissed) {
      return undefined;
    }
    const listeners = new AbortController();
    window.addEventListener(
      "keydown",
      (event) => {
        if (event.key === "Escape") {
          setDismissed(true);
        }
      },
      { signal: listeners.signal },
    );
    return () => listeners.abort();
  }, [dismissed]);

  if (dismissed) {
    return null;
  }
  const side =
    pointX < width / 2 ? { left: pointX + tooltipGap } : { right: width - pointX + tooltipGap };
  return (
    <div
      aria-hidden
      className="pointer-events-none absolute rounded-xl border border-white/12 bg-raised/90 px-3.5 py-2.5 text-sm whitespace-nowrap shadow-glass"
      style={{ top: margin.top, ...side }}
    >
      <p className="text-xs text-muted">{conversationTime(point.startedAt)}</p>
      <p className="mt-1.5 flex items-center gap-2">
        <span className={`mx-1 ${dotMark}`} />
        <span>
          <span className="font-semibold">{metricValue(point.value, metric)}</span>{" "}
          <span className="text-muted">{metric.unit}</span>
        </span>
      </p>
      <p className="mt-0.5 flex items-center gap-2">
        <span className={lineMark} />
        <span>
          <span className="font-semibold">{metricValue(point.average, metric)}</span>{" "}
          <span className="text-muted">average</span>
        </span>
      </p>
    </div>
  );
}
