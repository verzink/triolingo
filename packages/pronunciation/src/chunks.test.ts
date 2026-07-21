import { expect, test } from "bun:test";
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

test("a pause of 250 ms ends a chunk and a shorter one doesn't", () => {
  const words = [word("my", 1000, 1400), word("sister", 1649, 2000), word("lives", 2250, 2600)];

  expect(textsOf(speechChunks([{ words }], audioMs))).toEqual([["my", "sister"], ["lives"]]);
});

test("a chunk ends before the word that would make it longer than 15 seconds", () => {
  const words = Array.from({ length: 31 }, (_, index) =>
    word(`word${index}`, 1000 + 500 * index, 1500 + 500 * index),
  );

  expect(speechChunks([{ words }], audioMs).map((chunk) => chunk.words.length)).toEqual([30, 1]);
});

test("chunks are padded by 250 ms but stay inside the audio", () => {
  const words = [word("hi", 100, 500), word("there", 3000, 3400), word("bye", 9800, 9900)];

  expect(speechChunks([{ words }], 10_000)).toMatchObject([
    { startMs: 0, endMs: 750 },
    { startMs: 2750, endMs: 3650 },
    { startMs: 9550, endMs: 10_000 },
  ]);
});

test("a chunk with less than 200 ms of audio or without phones is dropped", () => {
  const words = [word("um", 1000, 1400, []), word("yes", 3000, 3400), word("late", 10_051, 10_300)];

  expect(speechChunks([{ words }], 10_000)).toMatchObject([{ startMs: 2750, endMs: 3650 }]);
});

test("each turn is chunked on its own", () => {
  const turns = [{ words: [word("yes", 1000, 1400)] }, { words: [word("no", 1500, 1900)] }];

  expect(textsOf(speechChunks(turns, audioMs))).toEqual([["yes"], ["no"]]);
});
