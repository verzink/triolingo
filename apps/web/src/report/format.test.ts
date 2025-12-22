import { expect, test } from "vitest";
import { speakingTime } from "./format";

test.each([
  [45_400, "45 s"],
  [59_600, "1 min"],
  [720_000, "12 min"],
  [214_000, "3 min 34 s"],
  [214_600, "3 min 35 s"],
])("%i ms of speaking reads as %j", (ms, text) => {
  expect(speakingTime(ms)).toBe(text);
});
