import { expect, test } from "bun:test";
import type { PronunciationResult } from "@triolingo/shared/pronunciation";
import { pronunciationReport } from "./report";

const result: PronunciationResult = {
  phonesChecked: 64,
  checkedPhones: ["θ", "ɪ", "ŋ", "k", "ʊ"],
  correctPct: 87.5,
  sounds: [
    {
      expected: "θ",
      heard: "s",
      count: 3,
      examples: [
        { word: "think", startMs: 100, endMs: 420 },
        { word: "three", startMs: 2400, endMs: 2700 },
      ],
    },
    {
      expected: "ʊ",
      heard: "u",
      count: 1,
      examples: [{ word: "book", startMs: 5200, endMs: 5480 }],
    },
  ],
  unreduced: [
    { word: "develop", startMs: 7000, endMs: 7500, stressed: "devElop" },
    { word: "comfortable", startMs: 9000, endMs: 9700, stressed: null },
  ],
  unreducedWords: 2,
  unclear: [{ word: "probably", startMs: 11_000, endMs: 11_600 }],
};

test("no stored state and a skipped check give no pronunciation section", () => {
  expect(pronunciationReport(null)).toBeNull();
  expect(pronunciationReport({ status: "skipped" })).toBeNull();
});

test("a pending check and an unavailable one with its reason pass through", () => {
  expect(pronunciationReport({ status: "pending" })).toEqual({ status: "pending" });
  expect(pronunciationReport({ status: "unavailable", reason: "webgpu" })).toEqual({
    status: "unavailable",
    reason: "webgpu",
  });
});

test("a done check names each sound in plain English with its tip and pads every word by 150 ms, starting no earlier than 0", () => {
  expect(pronunciationReport({ status: "done", result })).toEqual({
    status: "done",
    correctPct: 87.5,
    phonesChecked: 64,
    sounds: [
      {
        title: "th as in think sounds like s",
        tip: "Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth.",
        count: 3,
        examples: [
          { word: "think", snippet: { startMs: 0, endMs: 570 } },
          { word: "three", snippet: { startMs: 2250, endMs: 2850 } },
        ],
      },
      {
        title: "short oo as in book sounds like a tight oo",
        tip: "Keep it short and relaxed: full, not fool.",
        count: 1,
        examples: [{ word: "book", snippet: { startMs: 5050, endMs: 5630 } }],
      },
    ],
    unreduced: [
      { word: "develop", stressed: "devElop", snippet: { startMs: 6850, endMs: 7650 } },
      { word: "comfortable", stressed: null, snippet: { startMs: 8850, endMs: 9850 } },
    ],
    unclear: [{ word: "probably", snippet: { startMs: 10_850, endMs: 11_750 } }],
  });
});

test("a done check that checked no sound still gives a done section", () => {
  const nothingChecked: PronunciationResult = {
    phonesChecked: 0,
    checkedPhones: [],
    correctPct: null,
    sounds: [],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  };

  expect(pronunciationReport({ status: "done", result: nothingChecked })).toEqual({
    status: "done",
    correctPct: null,
    phonesChecked: 0,
    sounds: [],
    unreduced: [],
    unclear: [],
  });
});
