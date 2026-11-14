import { expect, test } from "bun:test";
import { fitToVocab } from "@triolingo/pronunciation/phones";
import { createPhonemizer } from "./g2p";
import fixture from "./g2p.fixture.json";

const phonemize = await createPhonemizer();

function fittedPairs(word: string) {
  return fitToVocab(phonemize(word)).map(({ symbol, stress }) => [symbol, stress]);
}

test("reference words get the same fitted phones as in the old app", () => {
  const words = Object.entries(fixture.words);
  const fitted = words.map(([word]) => [word, JSON.stringify(fittedPairs(word))] as const);
  const expected = words.map(([word, pairs]) => [word, JSON.stringify(pairs)] as const);

  expect(Object.fromEntries(fitted)).toEqual(Object.fromEntries(expected));
});
