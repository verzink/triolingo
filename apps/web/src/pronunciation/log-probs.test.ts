import { expect, test } from "vitest";
import { logSoftmax, modelInput } from "./log-probs";

const oneTwoThree = [-2.4076059644, -1.4076059644, -0.4076059644];
const evenThree = [-1.0986122887, -1.0986122887, -1.0986122887];

function statsOf(values: Float32Array) {
  const mean = values.reduce((sum, value) => sum + value, 0) / values.length;
  const variance = values.reduce((sum, value) => sum + (value - mean) ** 2, 0) / values.length;
  return { mean, variance };
}

function closeTo(values: readonly number[]) {
  return values.map((value) => expect.closeTo(value, 6));
}

test("scales a ramp to zero mean and unit variance", () => {
  const ramp = Int16Array.from({ length: 1000 }, (_, index) => index * 30);

  expect(statsOf(modelInput(ramp))).toEqual({
    mean: expect.closeTo(0, 5),
    variance: expect.closeTo(1, 5),
  });
});

test("leaves digital silence at zero", () => {
  expect(modelInput(new Int16Array(1600))).toEqual(new Float32Array(1600));
});

test("turns each frame's logits into log-probabilities", () => {
  const { values, frames, classes } = logSoftmax(Float32Array.of(1, 2, 3, 0, 0, 0), 2, 3);
  const rows = [values.subarray(0, 3), values.subarray(3, 6)];

  expect({ frames, classes }).toEqual({ frames: 2, classes: 3 });
  expect([...values]).toEqual(closeTo([...oneTwoThree, ...evenThree]));
  expect(rows.map((row) => row.reduce((sum, value) => sum + Math.exp(value), 0))).toEqual(
    closeTo([1, 1]),
  );
});

test("keeps very large logits finite", () => {
  const { values } = logSoftmax(Float32Array.of(1001, 1002, 1003), 1, 3);

  expect([...values]).toEqual(closeTo(oneTwoThree));
});

test.each([Number.NaN, Number.POSITIVE_INFINITY])("refuses a logit of %s", (logit) => {
  expect(() => logSoftmax(Float32Array.of(0, 1, logit, 2), 2, 2)).toThrow(
    "The phone model returned logits that aren't finite numbers",
  );
});
