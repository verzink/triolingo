import { useId } from "react";
import {
  bowlPower,
  coreHeight,
  dip,
  dipCenter,
  dipWidth,
  domePower,
  node,
  outerShell,
  ribbons,
  rightReach,
  type Shell,
  shells,
} from "./scene";
import { waveNumber } from "./shader";

const width = 360;
const height = 200;
const unit = 88;

const toX = (u: number) => (width / 2 + u * unit).toFixed(1);
const toY = (v: number) => (height / 2 - v * unit).toFixed(1);

function smoothstep(from: number, to: number, value: number): number {
  const t = Math.min(1, Math.max(0, (value - from) / (to - from)));
  return t * t * (3 - 2 * t);
}

function bump(u: number, center: number, left: number, right: number, power: number): number {
  return Math.exp(-(Math.abs((u - center) / (u < center ? left : right)) ** power));
}

function trace(curve: (u: number) => number, from: number, to: number): string {
  const points: string[] = [];
  for (let step = 0; step <= 60; step++) {
    const u = from + ((to - from) * step) / 60;
    points.push(`${toX(u)} ${toY(curve(u))}`);
  }
  return `M ${points.join(" L ")}`;
}

const domeOf = (shell: Shell) => (u: number) =>
  shell.dome * bump(u, shell.center, shell.domeLeft, shell.domeRight, domePower);
const bowlOf = (shell: Shell) => (u: number) =>
  -shell.bowl * bump(u, shell.center + shell.bowlShift, shell.bowlLeft, shell.bowlRight, bowlPower);

function ribbonOf(amplitude: number) {
  return (u: number) => {
    const reach = 1 + (rightReach - 1) * smoothstep(-0.5, 0.7, u);
    const envelope = reach * Math.exp(-((Math.abs(u) / 1.3) ** 6));
    const mid = -dip * Math.exp(-(((u - dipCenter) / dipWidth) ** 2));
    return mid + envelope * amplitude * Math.sin(waveNumber * (u - node));
  };
}

const outlines = shells
  .slice(0, 2)
  .flatMap((shell) => [trace(domeOf(shell), -1.1, 1.25), trace(bowlOf(shell), -1.1, 1.2)]);
const lensTop = trace(domeOf(outerShell), -1.25, 1.35);
const lensBottom = trace(bowlOf(outerShell), 1.35, -1.25).replace("M", "L");
const lens = `${lensTop} ${lensBottom} Z`;
const strands = ribbons.slice(0, 4).map(({ amplitude }) => trace(ribbonOf(amplitude), -1.4, 1.45));

export function OrbFallback({ className }: { className?: string }) {
  const id = useId();
  const hues = `${id}hues`;
  const soft = `${id}soft`;
  const halo = `${id}halo`;
  const core = `${id}core`;
  return (
    <svg viewBox={`0 0 ${width} ${height}`} className={className}>
      <defs>
        <linearGradient id={hues} gradientUnits="userSpaceOnUse" x1={toX(-1.2)} x2={toX(1.25)}>
          <stop offset="0" stopColor="#6feeff" />
          <stop offset="0.35" stopColor="#2f6dff" />
          <stop offset="0.55" stopColor="#5148f5" />
          <stop offset="0.75" stopColor="#9146f4" />
          <stop offset="1" stopColor="#8200f0" />
        </linearGradient>
        <radialGradient id={halo}>
          <stop offset="0" stopColor="#3a3fe0" stopOpacity="0.45" />
          <stop offset="1" stopColor="#3a3fe0" stopOpacity="0" />
        </radialGradient>
        <radialGradient id={core}>
          <stop offset="0" stopColor="#ffffff" />
          <stop offset="0.35" stopColor="#d9d0ff" stopOpacity="0.85" />
          <stop offset="1" stopColor="#9146f4" stopOpacity="0" />
        </radialGradient>
        <filter id={soft} x="-20%" y="-40%" width="140%" height="180%">
          <feGaussianBlur stdDeviation="3" />
        </filter>
      </defs>
      <g className="forced-colors:hidden">
        <ellipse cx={toX(0.1)} cy={toY(0.02)} rx="150" ry="92" fill={`url(#${halo})`} />
        <path d={lens} fill={`url(#${hues})`} opacity="0.22" />
        <g fill="none" stroke={`url(#${hues})`} strokeWidth="5" filter={`url(#${soft})`}>
          {[...outlines, ...strands].map((path) => (
            <path key={path} d={path} />
          ))}
        </g>
        <ellipse
          cx={toX(0)}
          cy={toY(-0.875)}
          rx="60"
          ry="3"
          fill="#4f6dff"
          filter={`url(#${soft})`}
        />
        <ellipse cx={toX(node)} cy={toY(coreHeight)} rx="46" ry="14" fill={`url(#${core})`} />
      </g>
      <g
        fill="none"
        stroke={`url(#${hues})`}
        strokeWidth="1.2"
        className="forced-colors:stroke-[CanvasText]"
      >
        {[...outlines, ...strands].map((path) => (
          <path key={path} d={path} />
        ))}
      </g>
    </svg>
  );
}
