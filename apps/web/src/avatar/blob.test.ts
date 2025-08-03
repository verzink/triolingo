import { expect, test } from "vitest";
import { blobPath } from "./blob";

type Point = { x: number; y: number };
type Curve = { start: Point; control1: Point; control2: Point; end: Point };

const circle = { cx: 100, cy: 100, radius: 80, wobble: 0, energy: 0, time: 0 };

function numbersOf(path: string): number[] {
  return (path.match(/-?[\d.]+/g) ?? []).map(Number);
}

function curvesOf(path: string): Curve[] {
  const numbers = numbersOf(path);
  const point = (index: number) => ({
    x: numbers[index] ?? Number.NaN,
    y: numbers[index + 1] ?? Number.NaN,
  });
  return Array.from({ length: (numbers.length - 2) / 6 }, (_, curve) => ({
    start: point(curve * 6),
    control1: point(curve * 6 + 2),
    control2: point(curve * 6 + 4),
    end: point(curve * 6 + 6),
  }));
}

function distanceFromCentre({ x, y }: Point): number {
  return Math.hypot(x - circle.cx, y - circle.cy);
}

function anchorDistances(path: string): number[] {
  return curvesOf(path).map(({ end }) => distanceFromCentre(end));
}

function middleOf({ start, control1, control2, end }: Curve): Point {
  return {
    x: (start.x + 3 * control1.x + 3 * control2.x + end.x) / 8,
    y: (start.y + 3 * control1.y + 3 * control2.y + end.y) / 8,
  };
}

function direction(from: Point, to: Point): Point {
  const length = Math.hypot(to.x - from.x, to.y - from.y);
  return { x: (to.x - from.x) / length, y: (to.y - from.y) / length };
}

function mean(values: number[]): number {
  return values.reduce((sum, value) => sum + value, 0) / values.length;
}

test("the same shape always gives the same path", () => {
  const shape = { ...circle, wobble: 0.08, energy: 0.4, time: 12.3 };

  expect(blobPath(shape)).toBe(blobPath({ ...shape }));
});

test("the path is one closed outline of eight curves with numbers rounded to 2 decimals", () => {
  const path = blobPath({ ...circle, wobble: 0.08, energy: 0.4, time: 12.3 });
  const curves = curvesOf(path);

  expect(path).toMatch(/^M \S+ \S+( C( \S+){6}){8} Z$/);
  expect(path).not.toMatch(/\.\d{3}/);
  expect(curves.at(-1)?.end).toEqual(curves.at(0)?.start);
});

test("without wobble or energy the anchors lie on the circle and the curves hug it", () => {
  for (const curve of curvesOf(blobPath(circle))) {
    expect(distanceFromCentre(curve.end)).toBeCloseTo(circle.radius, 1);
    expect(Math.abs(distanceFromCentre(middleOf(curve)) - circle.radius)).toBeLessThan(1);
  }
});

test("energy makes the outline a few percent larger", () => {
  const shape = { ...circle, wobble: 0.06, time: 7.5 };
  const quiet = mean(anchorDistances(blobPath(shape)));
  const loud = mean(anchorDistances(blobPath({ ...shape, energy: 1 })));

  expect(loud).toBeGreaterThan(quiet * 1.01);
  expect(loud).toBeLessThan(quiet * 1.1);
});

test("with wobble the outline keeps changing over a minute and stays near the circle", () => {
  const minute = Array.from({ length: 600 }, (_, frame) =>
    blobPath({ ...circle, wobble: 0.1, time: frame / 10 }),
  );
  const distances = minute.flatMap(anchorDistances);

  expect(new Set(minute).size).toBe(minute.length);
  expect(Math.min(...distances)).toBeGreaterThan(circle.radius * 0.85);
  expect(Math.max(...distances)).toBeLessThan(circle.radius * 1.15);
});

test("with wobble the outline drifts gently from one frame to the next", () => {
  for (const time of [0, 12.5, 47.3]) {
    const now = numbersOf(blobPath({ ...circle, wobble: 0.1, time }));
    const next = numbersOf(blobPath({ ...circle, wobble: 0.1, time: time + 1 / 60 }));

    expect(next).toEqual(now.map((value) => expect.closeTo(value, 0)));
  }
});

test("each curve leaves its anchor in the direction the previous curve arrived", () => {
  const curves = curvesOf(blobPath({ ...circle, wobble: 0.1, energy: 0.7, time: 4.2 }));
  const arrivals = curves.map(({ control2, end }) => direction(control2, end));
  const departures = curves.map(({ start, control1 }) => direction(start, control1));
  const nextDepartures = [...departures.slice(1), ...departures.slice(0, 1)];

  expect(nextDepartures).toEqual(
    arrivals.map(({ x, y }) => ({ x: expect.closeTo(x, 2), y: expect.closeTo(y, 2) })),
  );
});
