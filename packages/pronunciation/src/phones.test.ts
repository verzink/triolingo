import { expect, test } from "bun:test";
import { cleanWord, fitToVocab, isVowel, parsePhones } from "./phones";
import { blankId, specialIds, vocabSize } from "./vocab";

test("the model vocabulary has 392 phones with the blank and the special tokens first", () => {
  expect(vocabSize).toBe(392);
  expect(blankId).toBe(0);
  expect(specialIds).toEqual(new Set([0, 1, 2, 3]));
});

test("stress marks are parsed", () => {
  expect(parsePhones("k_ˈʌ_m_f_t_ə_b_əl")[1]).toEqual({ symbol: "ʌ", stress: 1 });
  expect(parsePhones("p_ɹ_ˌɛ_z")[2]).toEqual({ symbol: "ɛ", stress: 2 });
});

test("words are split on whitespace and language flags disappear", () => {
  expect(parsePhones("ð_ə (en)k_ˈæ_t")).toEqual([
    { symbol: "ð", stress: 0 },
    { symbol: "ə", stress: 0 },
    { symbol: "k", stress: 0 },
    { symbol: "æ", stress: 1 },
    { symbol: "t", stress: 0 },
  ]);
});

test("unknown phones are fitted to the model inventory", () => {
  const fitted = fitToVocab([
    { symbol: "əː", stress: 1 },
    { symbol: "ʊɚ", stress: 1 },
    { symbol: "ʘ", stress: 0 },
    { symbol: "g", stress: 0 },
    { symbol: "θ", stress: 0 },
  ]);

  expect(fitted).toEqual([
    { symbol: "ə", stress: 1 },
    { symbol: "ʊ", stress: 1 },
    { symbol: "ɚ", stress: 0 },
    { symbol: "θ", stress: 0 },
  ]);
});

test("vowels are told apart by their first character", () => {
  const vowels = ["ɑː", "əl", "dʒ", "ɹ"].map((symbol) => isVowel({ symbol, stress: 0 }));

  expect(vowels).toEqual([true, true, false, false]);
});

test("words are cleaned to lower-case letters and inner apostrophes", () => {
  expect(cleanWord("Don't!")).toBe("don't");
  expect(cleanWord("'Hello,'")).toBe("hello");
});
