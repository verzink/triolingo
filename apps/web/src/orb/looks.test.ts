import { expect, test } from "vitest";
import { blendLook, looks } from "./looks";

test("only listening, holding and speaking react to the voice", () => {
  const reacting = Object.entries(looks)
    .filter(([, look]) => look.reach > 0)
    .map(([status]) => status);

  expect(reacting.toSorted()).toEqual(["holding", "listening", "speaking"]);
});

test.each([30, 144])("reaches a new status look within 600 ms at %i fps", (fps) => {
  let look = looks.idle;
  for (let frame = 0; frame < 0.6 * fps; frame++) {
    look = blendLook(look, looks.speaking, 1 / fps);
  }

  const start = new Map(Object.entries(looks.idle));
  const end = new Map(Object.entries(looks.speaking));
  for (const [key, value] of Object.entries(look)) {
    const from = start.get(key) ?? 0;
    const to = end.get(key) ?? 0;
    expect(Math.abs(value - to)).toBeLessThanOrEqual(0.05 * Math.abs(to - from) + 1e-9);
  }
});
