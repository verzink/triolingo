import { describe, expect, test } from "vitest";
import { restingMotion, stepMotion, type VoiceMotion } from "./motion";

function play(
  levels: (time: number) => number,
  seconds: number,
  fps: number,
  from = restingMotion,
) {
  const states: VoiceMotion[] = [];
  let motion = from;
  for (let frame = 1; frame <= Math.round(seconds * fps); frame++) {
    motion = stepMotion(motion, levels(frame / fps), 1 / fps);
    states.push(motion);
  }
  return states;
}

const last = (states: VoiceMotion[]) => states.at(-1) ?? restingMotion;
const peakFlash = (states: VoiceMotion[]) => Math.max(...states.map(({ flash }) => flash));

test.each([30, 120])("envelope attacks and releases the same at %i fps", (fps) => {
  const rise = last(play(() => 1, 0.1, fps));
  const fall = last(play(() => 0, 0.5, fps, rise));

  expect(rise.envelope).toBeCloseTo(1 - Math.exp(-2), 6);
  expect(fall.envelope).toBeCloseTo(rise.envelope * Math.exp(-2), 6);
});

describe("flash", () => {
  test("blinks on a syllable onset and fades while the voice holds", () => {
    const states = play(() => 0.8, 0.6, 60);

    expect(peakFlash(states.slice(0, 6))).toBeGreaterThan(0.5);
    expect(last(states).flash).toBeLessThan(0.05);
  });

  test("stays dark for a slow swell", () => {
    expect(peakFlash(play((time) => time / 2, 2, 60))).toBeLessThan(0.1);
  });
});

test("spring settles on a steady voice with a little overshoot", () => {
  const states = play(() => 1, 1.5, 60);
  const highest = Math.max(...states.map(({ energy }) => energy));

  expect(last(states).energy).toBeCloseTo(1, 2);
  expect(last(states).velocity).toBeCloseTo(0, 2);
  expect(highest).toBeGreaterThan(1);
  expect(highest).toBeLessThan(1.1);
});

const peakAt = (fps: number) => peakFlash(play(() => 0.8, 0.3, fps));
const settledAt = (fps: number) => last(play(() => 0.7, 0.4, fps)).energy;

test("flash peak and settled energy don't depend on the frame rate", () => {
  expect(peakAt(30)).toBeCloseTo(peakAt(120), 1);
  expect(settledAt(30)).toBeCloseTo(settledAt(120), 2);
});
