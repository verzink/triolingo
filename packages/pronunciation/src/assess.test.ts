import { expect, test } from "bun:test";
import type { LogProbs } from "./align";
import { type ScoredWord, assess, stressedSpelling, summarize } from "./assess";
import type { SpokenWord } from "./chunks";
import type { Phone, Stress } from "./phones";
import { blankId, phoneId, vocabSize } from "./vocab";

type Options = { margin?: number; confidence?: number; filler?: boolean; stress?: Stress };

const rivalLp = Math.log(0.9);

function spoken(text: string, startMs: number, phones: readonly Phone[]): SpokenWord {
  return {
    text,
    display: text,
    startMs,
    endMs: startMs + 400,
    confidence: 0.95,
    filler: false,
    phones,
  };
}

function peaksAt(symbols: readonly string[]): LogProbs {
  const values = new Float32Array(symbols.length * vocabSize).fill(Math.log(0.001));
  symbols.forEach((symbol, frame) => {
    values[frame * vocabSize + (phoneId(symbol) ?? blankId)] = Math.log(0.9);
  });
  return { values, frames: symbols.length, classes: vocabSize };
}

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
    cleanPhones: [],
    correctPct: null,
    sounds: [],
    unreduced: [{ word: "banana", startMs: 0, endMs: 400, stressed: null }],
    unreducedWords: 2,
    unclear: [{ word: "Saturday", startMs: 0, endMs: 400 }],
  });
});

test("each sound it found clean is listed once, in the order it first came up", () => {
  const result = summarize([
    word("sit", { s: "s", ɪ: "ɪ", t: "t" }, { margin: 0 }),
    word("Um,", { m: "n" }, { filler: true }),
    word("think", { θ: "s" }),
    word("Saturday", { d: "t" }, { confidence: 0.2 }),
    word("banana", { ə: "a" }, { stress: 0 }),
    word("this", { ð: "d", ɪ: "iː" }),
    word("sun", { s: "s" }, { margin: 0 }),
  ]);

  expect(result.cleanPhones).toEqual(["s", "ɪ", "t"]);
});

test("a sound heard wrong even once isn't clean, though it was never reported", () => {
  const result = summarize([
    word("thin", { θ: "θ", n: "n" }, { margin: 0 }),
    word("think", { θ: "s" }),
  ]);

  expect(result).toMatchObject({ sounds: [], cleanPhones: ["n"] });
});

test("a vowel in a weak syllable counts as checked but never as clean", () => {
  const result = summarize([word("going", { ɪ: "iː" }, { margin: -8, stress: 0 })]);

  expect(result).toMatchObject({ phonesChecked: 1, correctPct: 100, cleanPhones: [] });
});

test("an unsure function word is not listed as unclear", () => {
  const result = summarize([
    word("the", {}, { confidence: 0.4 }),
    word("museum", {}, { confidence: 0.4 }),
  ]);

  expect(result.unclear).toMatchObject([{ word: "museum" }]);
});

test("unclear and unreduced words stop at eight, but every unreduced word is counted", () => {
  const result = summarize(
    ["banana", "sofa", "camera", "pizza", "panda", "zebra", "drama", "comma", "koala"].map(
      (display) => word(display, { ə: "a" }, { confidence: 0.5, stress: 0 }),
    ),
  );

  expect(result.unclear).toHaveLength(8);
  expect(result.unreduced).toHaveLength(8);
  expect(result.unreducedWords).toBe(9);
});

test("phones the model doesn't know are split into ones it does before scoring", async () => {
  const words = [
    spoken("hour", 1000, [{ symbol: "aʊɚ", stress: 1 }]),
    spoken("cat", 1450, [
      { symbol: "k", stress: 0 },
      { symbol: "æ", stress: 1 },
      { symbol: "t", stress: 0 },
    ]),
  ];
  const frames = ["a", "ʊ", "ɚ", "k", "æ", "t"].flatMap((symbol) => ["<pad>", symbol]);

  const result = await assess([{ words }], 3000, async () => peaksAt(frames));

  expect(result).toMatchObject({ phonesChecked: 5, correctPct: 100 });
});
