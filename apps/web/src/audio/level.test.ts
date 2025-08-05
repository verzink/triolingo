import { expect, test } from "vitest";
import { ceilingDbfs, floorDbfs, loudness } from "./level";

function sine(amplitude: number): Float32Array {
  return Float32Array.from(
    { length: 1600 },
    (_, index) => amplitude * Math.sin((2 * Math.PI * 440 * index) / 16000),
  );
}

function sineAt(dbfs: number): Float32Array {
  return sine(Math.SQRT2 * 10 ** (dbfs / 20));
}

test("digital silence is 0", () => {
  expect(loudness(new Float32Array(2048))).toBe(0);
});

test("no samples at all is 0", () => {
  expect(loudness(new Float32Array(0))).toBe(0);
});

test("a full-scale sine is 1", () => {
  expect(loudness(sine(1))).toBe(1);
});

test("a sine halfway between the floor and the ceiling in dB is about 0.5", () => {
  expect(loudness(sineAt((floorDbfs + ceilingDbfs) / 2))).toBeCloseTo(0.5);
});

test("a louder sine never gives a smaller value", () => {
  const values = Array.from({ length: 30 }, (_, step) => loudness(sineAt(-90 + step * 3)));

  expect(values.at(0)).toBe(0);
  expect(values.at(-1)).toBe(1);
  expect(values).toEqual(values.toSorted((a, b) => a - b));
});
