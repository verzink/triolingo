import { expect, test } from "bun:test";
import { type ScoredWord, stressedSpelling, summarize } from "./assess";
import type { Stress } from "./phones";
import { phoneId } from "./vocab";

type Options = { margin?: number; confidence?: number; filler?: boolean; stress?: Stress };

const rivalLp = Math.log(0.9);

function word(
  display: string,
  heardAs: Record<string, string>,
  { margin = -3, confidence = 0.95, filler = false, stress = 1 }: Options = {},
): ScoredWord {
  const mixups = Object.entries(heardAs);
  return {
    word: {
      text: display.toLowerCase(),
      display,
      startMs: 0,
      endMs: 400,
      confidence,
      filler,
      phones: mixups.map(([symbol]) => ({ symbol, stress })),
    },
    scores: mixups.map(([, heard]) => ({
      start: 0,
      end: 5,
      expectedLp: rivalLp + margin,
      rivalId: phoneId(heard) ?? -1,
      rivalLp,
    })),
  };
}

test("the stressed vowel is capitalized when the spelling allows it", () => {
  expect(stressedSpelling("develop", 3, 1)).toBe("devElop");
  expect(stressedSpelling("hotel", 2, 1)).toBe("hotEl");
  expect(stressedSpelling("became", 2, 1)).toBe("becAme");
  expect(stressedSpelling("comfortable", 5, 0)).toBeNull();
});

test("a single mix-up is reported only when it is clear and high impact", () => {
  const result = summarize([
    word("think", { θ: "s" }, { margin: -5 }),
    word("mother", { ð: "z" }, { margin: -4 }),
    word("rain", { ɹ: "r" }, { margin: -6 }),
  ]);

  expect(result.sounds).toEqual([
    { expected: "θ", heard: "s", count: 1, examples: [{ word: "think", startMs: 0, endMs: 400 }] },
  ]);
});

test("high-impact sounds come first, then the most frequent, six at most", () => {
  const result = summarize([
    word("rope", { ɹ: "r", p: "b" }),
    word("ripe", { ɹ: "r", p: "b" }),
    word("hike", { h: "x", k: "ɡ" }),
    word("hook", { h: "x", k: "ɡ" }),
    word("half", { h: "x", f: "v" }),
    word("leaf", { f: "v" }),
    word("mother", { ð: "z" }),
    word("other", { ð: "z" }),
    word("thin", { θ: "s" }, { margin: -6 }),
  ]);

  expect(result.sounds.map(({ expected, heard, count }) => [expected, heard, count])).toEqual([
    ["ð", "z", 2],
    ["θ", "s", 1],
    ["h", "x", 3],
    ["ɹ", "r", 2],
    ["p", "b", 2],
    ["k", "ɡ", 2],
  ]);
});

test("a sound keeps four example words at most, whatever their case", () => {
  const result = summarize(
    ["We", "we", "went", "west", "wind", "wet"].map((display) => word(display, { w: "v" })),
  );

  expect(result.sounds).toMatchObject([
    { count: 6, examples: [{ word: "We" }, { word: "went" }, { word: "west" }, { word: "wind" }] },
  ]);
});

test("a word with two wrong sounds is listed as unclear", () => {
  const result = summarize([word("think", { θ: "s", ŋ: "n" }), word("sing", { ŋ: "n" })]);

  expect(result.unclear).toEqual([{ word: "think", startMs: 0, endMs: 400 }]);
});

test("fillers, unsure words and full vowels in weak syllables are not checked", () => {
  const result = summarize([
    word("Um,", { m: "n" }, { filler: true }),
    word("Saturday", { s: "z" }, { confidence: 0.2 }),
    word("banana", { ə: "a" }, { stress: 0 }),
    word("Banana", { ə: "a" }, { stress: 0 }),
  ]);

  expect(result).toEqual({
    phonesChecked: 0,
    correctPct: null,
    sounds: [],
    unreduced: [{ word: "banana", startMs: 0, endMs: 400, stressed: null }],
    unreducedWords: 2,
    unclear: [{ word: "Saturday", startMs: 0, endMs: 400 }],
  });
});
