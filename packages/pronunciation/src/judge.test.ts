import { describe, expect, test } from "bun:test";
import { judge } from "./judge";
import type { Stress } from "./phones";

type Evidence = { stress?: Stress; margin?: number; rivalP?: number };

function judged(
  word: string,
  symbol: string,
  heard: string,
  { stress = 0, margin = -6, rivalP = 0.9 }: Evidence = {},
) {
  const rivalLp = Math.log(rivalP);
  const score = { start: 0, end: 5, expectedLp: rivalLp + margin, rivalId: 1, rivalLp };
  return judge(word, { symbol, stress }, score, heard);
}

describe("judge", () => {
  test("flags a clear consonant swap in a function word", () => {
    expect(judged("the", "ð", "z", { margin: -7, rivalP: 0.96 })).toBe("sound");
  });

  test("weak evidence passes", () => {
    expect(judged("thursday", "θ", "t", { margin: -1.2, rivalP: 0.6 })).toBe("ok");
  });

  test("flags a stressed vowel substitution", () => {
    expect(judged("kid", "ɪ", "iː", { stress: 1, margin: -3, rivalP: 0.8 })).toBe("sound");
  });

  test("consonant limits: margin -2, rival 15%", () => {
    expect(judged("thursday", "θ", "s", { margin: -2, rivalP: 0.15 })).toBe("sound");
    expect(judged("thursday", "θ", "s", { margin: -1.9, rivalP: 0.15 })).toBe("ok");
    expect(judged("thursday", "θ", "s", { margin: -2, rivalP: 0.14 })).toBe("ok");
  });

  test("skips vowels in function words", () => {
    expect(judged("to", "uː", "ə", { stress: 1, margin: -9 })).toBeNull();
  });

  describe("weak syllables", () => {
    test("unreduced only when the full vowel is clearly heard", () => {
      expect(judged("photographer", "ə", "oʊ", { margin: -4, rivalP: 0.8 })).toBe("unreduced");
      expect(judged("photographer", "ə", "oʊ", { margin: -1, rivalP: 0.8 })).toBe("ok");
      expect(judged("photographer", "ə", "oʊ", { margin: -2.5, rivalP: 0.3 })).toBe("unreduced");
    });

    test("needs stronger evidence than a stressed vowel", () => {
      const evidence = { margin: -2.2, rivalP: 0.8 };

      expect(judged("photographer", "ə", "oʊ", evidence)).toBe("ok");
      expect(judged("photographer", "ɑː", "oʊ", { ...evidence, stress: 1 })).toBe("sound");
    });

    test("a vowel that stays reduced passes", () => {
      expect(judged("movies", "ɪ", "i", { margin: -2.7 })).toBe("ok");
    });
  });

  describe("accepted variants", () => {
    test.each([
      ["better", "t", "ɾ", 0],
      ["city", "ɾ", "t", 0],
      ["water", "ɾ", "d", 0],
      ["button", "ʔ", "t", 0],
      ["button", "ʔ", "ɾ", 0],
      ["water", "ɾ", "ʔ", 0],
      ["garden", "n", "n̩", 0],
      ["button", "n̩", "n", 0],
      ["walking", "ɔː", "ɑː", 1],
      ["caught", "ɔː", "ɑ", 1],
      ["talk", "ɔː", "ɔ", 1],
      ["long", "ɔ", "ɔː", 1],
    ] as const)("%s: %s heard as %s", (word, symbol, heard, stress) => {
      expect(judged(word, symbol, heard, { stress })).toBe("ok");
    });

    test("caught is still not cut", () => {
      expect(judged("caught", "ɔː", "ʌ", { stress: 1 })).toBe("sound");
    });
  });
});
