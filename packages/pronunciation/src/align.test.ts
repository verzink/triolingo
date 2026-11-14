import { describe, expect, test } from "bun:test";
import { type LogProbs, ctcAlign, margin, scorePhones } from "./align";

const blank = 0;

function spans(...bounds: [number, number][]) {
  return bounds.map(([start, end]) => ({ start, end }));
}

function emissions(frameTokens: readonly number[], classes = 6, p = 0.9): LogProbs {
  const values = new Float32Array(frameTokens.length * classes).fill(
    Math.log((1 - p) / (classes - 1)),
  );
  frameTokens.forEach((token, frame) => {
    values[frame * classes + token] = Math.log(p);
  });
  return { values, frames: frameTokens.length, classes };
}

describe("ctcAlign", () => {
  test("gives each phone its frames", () => {
    const found = ctcAlign(emissions([0, 1, 1, 0, 2, 0, 0, 3, 0]), [1, 2, 3], blank);

    expect(found).toEqual(spans([0, 3], [3, 6], [6, 9]));
  });

  test("long sequences with repeated phones", () => {
    const tokens = Array.from({ length: 40 }, () => [1, 1, 2, 3]).flat();
    const frames = tokens.flatMap((token) => [token, blank]);

    expect(ctcAlign(emissions(frames), tokens, blank)).toHaveLength(160);
  });

  test("a repeated phone needs a blank between its copies", () => {
    expect(ctcAlign(emissions([1, 1]), [1, 1], blank)).toBeNull();
    expect(ctcAlign(emissions([1, 0, 1]), [1, 1], blank)).toEqual(spans([0, 1], [1, 3]));
  });

  test("null with fewer frames than phones", () => {
    expect(ctcAlign(emissions([1]), [1, 2, 3], blank)).toBeNull();
  });

  test("null when a score isn't finite", () => {
    const logProbs = emissions([0, 1, 0, 2, 0]);
    logProbs.values[2 * logProbs.classes] = Number.NaN;

    expect(ctcAlign(logProbs, [1, 2], blank)).toBeNull();
  });

  describe("ties", () => {
    test("a frame that fits a phone and the blank after it goes to the blank", () => {
      expect(ctcAlign(emissions([1, 3, 0, 0, 2]), [1, 2], blank)).toEqual(spans([0, 2], [2, 5]));
    });

    test("the closing blank wins over the last phone", () => {
      expect(ctcAlign(emissions([1, 3, 0, 3]), [1, 2], blank)).toEqual(spans([0, 1], [1, 4]));
    });

    test("passing a blank wins over skipping it", () => {
      const found = ctcAlign(emissions([1, 0, 0, 3]), [1, 2, 3], blank);

      expect(found).toEqual(spans([0, 1], [1, 2], [2, 4]));
    });
  });
});

describe("scorePhones", () => {
  test("a substituted phone gets a negative margin and its rival", () => {
    const logProbs = emissions([0, 1, 0, 4, 0, 3, 0]);
    const tokens = [1, 2, 3];
    const found = ctcAlign(logProbs, tokens, blank) ?? [];
    const scores = scorePhones(logProbs, tokens, found, new Set([blank]));
    const [first, substituted, last] = scores.map(margin);

    expect(first).toBeGreaterThan(0);
    expect(last).toBeGreaterThan(0);
    expect(substituted).toBeLessThan(-2);
    expect(scores[1]?.rivalId).toBe(4);
  });

  test("equally strong rivals resolve to the lowest id", () => {
    const scores = scorePhones(emissions([1, 1]), [1], spans([0, 2]), new Set([blank]));

    expect(scores).toMatchObject([{ rivalId: 2 }]);
  });
});
