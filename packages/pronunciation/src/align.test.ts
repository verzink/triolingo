import { expect, test } from "bun:test";
import { type LogProbs, ctcAlign, margin, scorePhones } from "./align";

const blank = 0;

function emissions(frameTokens: readonly number[], classes = 6, p = 0.9): LogProbs {
  const values = new Float32Array(frameTokens.length * classes).fill(
    Math.log((1 - p) / (classes - 1)),
  );
  frameTokens.forEach((token, frame) => {
    values[frame * classes + token] = Math.log(p);
  });
  return { values, frames: frameTokens.length, classes };
}

test("alignment finds each phone and covers all frames", () => {
  const spans = ctcAlign(emissions([0, 1, 1, 0, 2, 0, 0, 3, 0]), [1, 2, 3], blank);

  expect(spans).toEqual([
    { start: 0, end: 3 },
    { start: 3, end: 6 },
    { start: 6, end: 9 },
  ]);
});

test("alignment handles repeated phones and long sequences", () => {
  const tokens = Array.from({ length: 40 }, () => [1, 1, 2, 3]).flat();
  const frames = tokens.flatMap((token) => [token, blank]);

  expect(ctcAlign(emissions(frames), tokens, blank)).toHaveLength(160);
});

test("a repeated phone needs a blank frame between its two copies", () => {
  expect(ctcAlign(emissions([1, 1]), [1, 1], blank)).toBeNull();
  expect(ctcAlign(emissions([1, 0, 1]), [1, 1], blank)).toEqual([
    { start: 0, end: 1 },
    { start: 1, end: 3 },
  ]);
});

test("alignment needs at least one frame per phone", () => {
  expect(ctcAlign(emissions([1]), [1, 2, 3], blank)).toBeNull();
});

test("a substituted phone has a negative margin and names the rival", () => {
  const logProbs = emissions([0, 1, 0, 4, 0, 3, 0]);
  const tokens = [1, 2, 3];
  const spans = ctcAlign(logProbs, tokens, blank) ?? [];
  const scores = scorePhones(logProbs, tokens, spans, new Set([blank]));
  const [first, substituted, last] = scores.map(margin);

  expect(first).toBeGreaterThan(0);
  expect(last).toBeGreaterThan(0);
  expect(substituted).toBeLessThan(-2);
  expect(scores[1]?.rivalId).toBe(4);
});

test("alignment refuses a single score that isn't a finite number", () => {
  for (const invalid of [Number.NaN, Number.NEGATIVE_INFINITY]) {
    const logProbs = emissions([0, 1, 0, 2, 0]);
    logProbs.values[2 * logProbs.classes] = invalid;

    expect(ctcAlign(logProbs, [1, 2], blank)).toBeNull();
  }
});

test("a frame that fits a phone and the following blank equally well goes to the blank", () => {
  expect(ctcAlign(emissions([1, 3, 0, 0, 2]), [1, 2], blank)).toEqual([
    { start: 0, end: 2 },
    { start: 2, end: 5 },
  ]);
});

test("a tie between the last phone and the closing blank ends the alignment on the blank", () => {
  expect(ctcAlign(emissions([1, 3, 0, 3]), [1, 2], blank)).toEqual([
    { start: 0, end: 1 },
    { start: 1, end: 4 },
  ]);
});

test("a tie between passing a blank and skipping it goes through the blank", () => {
  expect(ctcAlign(emissions([1, 0, 0, 3]), [1, 2, 3], blank)).toEqual([
    { start: 0, end: 1 },
    { start: 1, end: 2 },
    { start: 2, end: 4 },
  ]);
});

test("equally strong rivals resolve to the lowest id", () => {
  const scores = scorePhones(emissions([1, 1]), [1], [{ start: 0, end: 2 }], new Set([blank]));

  expect(scores).toMatchObject([{ rivalId: 2 }]);
});
