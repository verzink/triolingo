import { describe, expect, test } from "vitest";
import { ceilingDbfs, floorDbfs, loudness } from "./level";

function sineAt(dbfs: number): Float32Array {
  const amplitude = Math.SQRT2 * 10 ** (dbfs / 20);
  return Float32Array.from(
    { length: 1600 },
    (_, index) => amplitude * Math.sin((2 * Math.PI * 440 * index) / 16000),
  );
}

describe("loudness", () => {
  test("digital silence and no samples are 0", () => {
    expect(loudness(new Float32Array(2048))).toBe(0);
    expect(loudness(new Float32Array(0))).toBe(0);
  });

  test("halfway between floor and ceiling is about 0.5", () => {
    expect(loudness(sineAt((floorDbfs + ceilingDbfs) / 2))).toBeCloseTo(0.5);
  });

  test("never drops as the sine gets louder, from 0 to 1", () => {
    const values = Array.from({ length: 30 }, (_, step) => loudness(sineAt(-90 + step * 3)));

    expect(values.at(0)).toBe(0);
    expect(values.at(-1)).toBe(1);
    expect(values).toEqual(values.toSorted((a, b) => a - b));
  });
});
