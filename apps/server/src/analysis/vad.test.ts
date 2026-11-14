import { describe, expect, test } from "bun:test";
import { recordingSampleRate } from "@triolingo/shared/wav";
import { word } from "./test-speech";
import { findSilences, trimToSpeech } from "./vad";

const frameMs = 32;
const modulus = 2_147_483_647;

type Source = (index: number) => number;

function amplitude(dbfs: number): number {
  return 32_768 * 10 ** (dbfs / 20);
}

function tone(dbfs: number): Source {
  return (index) =>
    Math.SQRT2 * amplitude(dbfs) * Math.sin((2 * Math.PI * 220 * index) / recordingSampleRate);
}

function noise(dbfs: number): Source {
  let seed = 1;
  return () => {
    seed = (seed * 48_271) % modulus;
    return Math.sqrt(3) * amplitude(dbfs) * ((2 * seed) / modulus - 1);
  };
}

const silence: Source = () => 0;

function audio(...parts: [number, Source][]): Int16Array {
  return Int16Array.from(
    parts.flatMap(([ms, source]) =>
      Array.from({ length: (ms * recordingSampleRate) / 1000 }, (_, index) => source(index)),
    ),
  );
}

describe("findSilences", () => {
  test.each([
    ["digital silence", silence],
    ["low noise", noise(-60)],
  ])("finds a long pause but not a short dip in %s", (_, quiet) => {
    const speech = tone(-20);
    const silences = findSilences(
      audio([1000, speech], [100, quiet], [1000, speech], [1000, quiet], [500, speech]),
    );

    expect(silences).toHaveLength(1);
    expect(silences.at(0)?.startMs).toBeWithin(2100 - frameMs, 2100 + frameMs);
    expect(silences.at(0)?.endMs).toBeWithin(3100 - frameMs, 3100 + frameMs);
  });

  test("finds pauses when speech is under a tenth of the recording", () => {
    const quiet = noise(-60);
    const speech = tone(-20);
    const silences = findSilences(
      audio([2000, quiet], [200, speech], [2600, quiet], [200, speech], [1000, quiet]),
    );

    expect(silences).toHaveLength(3);
  });

  test.each([
    ["one steady noise", audio([3000, noise(-40)])],
    ["digital silence", audio([3000, silence])],
    [
      "a tone only 6 dB above the noise",
      audio([1000, tone(-40)], [1000, noise(-46)], [1000, tone(-40)]),
    ],
  ])("finds nothing in %s", (_, samples) => {
    expect(findSilences(samples)).toEqual([]);
  });
});

describe("trimToSpeech", () => {
  test("ends a word stretched over a pause where the silence starts", () => {
    const about = word("about", 35_200, 37_360);
    const next = word("new", 37_450, 37_700);

    expect(trimToSpeech([about, next], [{ startMs: 35_600, endMs: 37_400 }])).toEqual([
      { ...about, endMs: 35_600 },
      next,
    ]);
  });

  test("moves a word's start to the end of the silence it begins in", () => {
    const japan = word("Japan", 64_800, 69_800);

    expect(trimToSpeech([japan], [{ startMs: 64_800, endMs: 69_200 }])).toEqual([
      { ...japan, startMs: 69_200 },
    ]);
  });

  test("leaves a word inside a silence alone", () => {
    const uh = word("uh", 5000, 5300);

    expect(trimToSpeech([uh], [{ startMs: 4000, endMs: 6000 }])).toEqual([uh]);
  });

  test("ends a word at the first silence it spans", () => {
    const about = word("about", 1000, 4000);
    const silences = [
      { startMs: 1500, endMs: 2500 },
      { startMs: 3000, endMs: 3600 },
    ];

    expect(trimToSpeech([about], silences)).toEqual([{ ...about, endMs: 1500 }]);
  });
});
