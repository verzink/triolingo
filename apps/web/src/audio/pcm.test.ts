import { describe, expect, test } from "vitest";
import { fromPcm16, toPcm16 } from "./pcm";

describe("toPcm16", () => {
  test("scales negative samples by 32768 and positive ones by 32767", () => {
    expect(toPcm16(Float32Array.of(-1, -0.5, 0, 0.5, 1))).toEqual(
      Int16Array.of(-32768, -16384, 0, 16383, 32767),
    );
  });

  test("clamps samples outside [-1, 1]", () => {
    expect(toPcm16(Float32Array.of(-3, -1.0001, 1.0001, 3))).toEqual(
      Int16Array.of(-32768, -32768, 32767, 32767),
    );
  });
});

test("fromPcm16 divides by 32768", () => {
  expect(fromPcm16(Int16Array.of(-32768, -16384, 0, 16384, 32767))).toEqual(
    Float32Array.of(-1, -0.5, 0, 0.5, 32767 / 32768),
  );
});
