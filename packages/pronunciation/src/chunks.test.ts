import { describe, expect, test } from "bun:test";
import { type SpeechChunk, type SpokenWord, speechChunks } from "./chunks";
import type { Phone } from "./phones";

const audioMs = 60_000;

const schwa: Phone = { symbol: "ə", stress: 0 };

function word(text: string, startMs: number, endMs: number, phones = [schwa]): SpokenWord {
  return { text, display: text, startMs, endMs, confidence: 0.98, filler: false, phones };
}

function textsOf(chunks: readonly SpeechChunk[]) {
  return chunks.map(({ words }) => words.map(({ text }) => text));
}

describe("speechChunks", () => {
  test("splits at 250 ms pauses and between turns", () => {
    const words = [word("my", 1000, 1400), word("sister", 1649, 2000), word("lives", 2250, 2600)];
    const next = [word("here", 2700, 3000)];

    expect(textsOf(speechChunks([{ words }, { words: next }], audioMs))).toEqual([
      ["my", "sister"],
      ["lives"],
      ["here"],
    ]);
  });

  test("a chunk ends before the word that would pass 15 seconds", () => {
    const words = Array.from({ length: 31 }, (_, index) =>
      word(`word${index}`, 1000 + 500 * index, 1500 + 500 * index),
    );

    expect(speechChunks([{ words }], audioMs).map((chunk) => chunk.words.length)).toEqual([30, 1]);
  });

  test("pads by 250 ms but stays inside the audio", () => {
    const words = [word("hi", 100, 500), word("there", 3000, 3400), word("bye", 9800, 9900)];

    expect(speechChunks([{ words }], 10_000)).toMatchObject([
      { startMs: 0, endMs: 750 },
      { startMs: 2750, endMs: 3650 },
      { startMs: 9550, endMs: 10_000 },
    ]);
  });

  test("drops chunks under 200 ms or without phones", () => {
    const words = [
      word("um", 1000, 1400, []),
      word("yes", 3000, 3400),
      word("late", 10_051, 10_300),
    ];

    expect(speechChunks([{ words }], 10_000)).toMatchObject([{ startMs: 2750, endMs: 3650 }]);
  });
});
