import { describe, expect, test } from "bun:test";
import { cleanWord, fitToVocab, isVowel, parsePhones, type Phone, type Stress } from "./phones";
import { blankId, specialIds, vocabSize } from "./vocab";

const phone = (symbol: string, stress: Stress = 0): Phone => ({ symbol, stress });

test("vocabulary size and special ids", () => {
  expect(vocabSize).toBe(392);
  expect(blankId).toBe(0);
  expect(specialIds).toEqual(new Set([0, 1, 2, 3]));
});

describe("parsePhones", () => {
  test("reads stress marks", () => {
    expect(parsePhones("k_ˈʌ_m_f_t_ə_b_əl")[1]).toEqual(phone("ʌ", 1));
    expect(parsePhones("p_ɹ_ˌɛ_z")[2]).toEqual(phone("ɛ", 2));
  });

  test("splits on whitespace and drops language flags", () => {
    expect(parsePhones("ð_ə (en)k_ˈæ_t")).toEqual([
      phone("ð"),
      phone("ə"),
      phone("k"),
      phone("æ", 1),
      phone("t"),
    ]);
  });
});

describe("fitToVocab", () => {
  test("drops a length mark the model doesn't have", () => {
    expect(fitToVocab([phone("əː", 1)])).toEqual([phone("ə", 1)]);
  });

  test("splits a phone into known ones, stress on the first", () => {
    expect(fitToVocab([phone("ʊɚ", 1)])).toEqual([phone("ʊ", 1), phone("ɚ")]);
  });

  test("drops phones it can't fit", () => {
    expect(fitToVocab([phone("ʘ"), phone("g"), phone("θ")])).toEqual([phone("θ")]);
  });
});

test("isVowel looks at the first character", () => {
  const vowels = ["ɑː", "əl", "dʒ", "ɹ"].map((symbol) => isVowel(phone(symbol)));

  expect(vowels).toEqual([true, true, false, false]);
});

test("cleanWord keeps lowercase letters and inner apostrophes", () => {
  expect(cleanWord("Don't!")).toBe("don't");
  expect(cleanWord("'Hello,'")).toBe("hello");
});
