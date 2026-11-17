import { assert, describe, expect, test } from "vitest";
import { advanceSnow, createSnow, type Flake, flakeOpacity } from "./snow";

function seeded(seed: number) {
  let state = seed;
  return () => {
    state = (state * 1664525 + 1013904223) % 2 ** 32;
    return state / 2 ** 32;
  };
}

const speed = ({ vx, vy }: Flake) => Math.hypot(vx, vy);

describe("createSnow", () => {
  const { flakes } = createSnow(200, 90, seeded(7));

  test("scatters about one flake per 100 square pixels over the tile", () => {
    expect(flakes).toHaveLength(180);
    for (const { x, y } of flakes) {
      expect(x).toBeGreaterThanOrEqual(0);
      expect(x).toBeLessThan(200);
      expect(y).toBeGreaterThanOrEqual(0);
      expect(y).toBeLessThan(90);
    }
  });

  test("keeps the flakes tiny, slow and short-lived", () => {
    for (const flake of flakes) {
      expect(flake.size).toBeGreaterThanOrEqual(1);
      expect(flake.size).toBeLessThanOrEqual(1.6);
      expect(speed(flake)).toBeGreaterThanOrEqual(5);
      expect(speed(flake)).toBeLessThanOrEqual(15);
      expect(flake.life).toBeGreaterThanOrEqual(1);
      expect(flake.life).toBeLessThanOrEqual(3);
    }
  });

  test("starts each flake at its own point of its life", () => {
    expect(new Set(flakes.map(({ age }) => age)).size).toBe(flakes.length);
    expect(flakes.every(({ age, life }) => age < life)).toBe(true);
  });
});

describe("advanceSnow", () => {
  test("drifts a flake along its heading", () => {
    const snow = createSnow(100, 100, () => 0.25);
    const before = structuredClone(snow.flakes[0]);
    assert(before);

    advanceSnow(snow, 0.1, () => 0.25);

    expect(snow.flakes[0]).toEqual({
      ...before,
      x: before.x + before.vx * 0.1,
      y: before.y + before.vy * 0.1,
      age: before.age + 0.1,
    });
  });

  test("brings each flake back somewhere new once its life is over", () => {
    const random = seeded(3);
    const snow = createSnow(100, 100, random);
    const before = structuredClone(snow.flakes);

    advanceSnow(snow, 3, random);

    snow.flakes.forEach((flake, index) => {
      expect(flake.age).toBe(0);
      expect(flake.x).not.toBe(before[index]?.x);
    });
  });
});

test("a flake fades in, peaks halfway through its life and fades out", () => {
  const flake = createSnow(10, 10, () => 0.5).flakes[0];
  assert(flake);

  expect(flakeOpacity({ ...flake, age: 0 })).toBe(0);
  expect(flakeOpacity({ ...flake, age: flake.life / 2 })).toBeCloseTo(1);
  expect(flakeOpacity({ ...flake, age: flake.life * 0.99 })).toBeLessThan(0.05);
});
