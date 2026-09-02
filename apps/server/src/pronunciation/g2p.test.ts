import { expect, test } from "bun:test";
import { createPhonemizer, lazyPhonemizer } from "./g2p";

const phonemize = await createPhonemizer();

test("phones carry espeak's stress", () => {
  expect(phonemize("think")).toEqual([
    { symbol: "θ", stress: 0 },
    { symbol: "ɪ", stress: 1 },
    { symbol: "ŋ", stress: 0 },
    { symbol: "k", stress: 0 },
  ]);
});

test("capitals and punctuation don't change a word's phones", () => {
  expect(phonemize("Don't,")).toEqual([
    { symbol: "d", stress: 0 },
    { symbol: "oʊ", stress: 1 },
    { symbol: "n", stress: 0 },
    { symbol: "t", stress: 0 },
  ]);
  expect(phonemize("Don't,")).toEqual(phonemize("don't"));
});

test("a word with nothing left to say has no phones", () => {
  expect(["123", "—", ""].map((word) => phonemize(word))).toEqual([[], [], []]);
});

test("a filler gets phones like any other word", () => {
  expect(phonemize("um")).toEqual([
    { symbol: "ʌ", stress: 1 },
    { symbol: "m", stress: 0 },
  ]);
});

test("a lazy phonemizer loads espeak once and shares it between calls", async () => {
  const load = lazyPhonemizer();
  const first = load();

  expect(load()).toBe(first);
  expect((await first)("um")).toEqual(phonemize("um"));
});
