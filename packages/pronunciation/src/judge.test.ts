import { expect, test } from "bun:test";
import { judge } from "./judge";
import type { Phone } from "./phones";

function judgeCase(word: string, phone: Phone, margin: number, rivalP: number, heard: string) {
  const rivalLp = Math.log(rivalP);
  const score = { start: 0, end: 5, expectedLp: rivalLp + margin, rivalId: 1, rivalLp };
  return judge(word, phone, score, heard);
}

test("a clear consonant substitution is flagged even in function words", () => {
  expect(judgeCase("the", { symbol: "ð", stress: 0 }, -7, 0.96, "z")).toBe("sound");
});

test("weak consonant evidence is not flagged", () => {
  expect(judgeCase("thursday", { symbol: "θ", stress: 0 }, -1.2, 0.6, "t")).toBe("ok");
});

test("the American flap is an accepted variant", () => {
  expect(judgeCase("better", { symbol: "t", stress: 0 }, -6, 0.9, "ɾ")).toBe("ok");
});

test("a clear t where American English taps or swallows it is fine", () => {
  expect(judgeCase("city", { symbol: "ɾ", stress: 0 }, -6, 0.9, "t")).toBe("ok");
  expect(judgeCase("water", { symbol: "ɾ", stress: 0 }, -6, 0.9, "d")).toBe("ok");
  expect(judgeCase("button", { symbol: "ʔ", stress: 0 }, -6, 0.9, "t")).toBe("ok");
});

test("the flap and the glottal stop stand in for each other, and a syllabic n is still an n", () => {
  expect(judgeCase("button", { symbol: "ʔ", stress: 0 }, -6, 0.9, "ɾ")).toBe("ok");
  expect(judgeCase("water", { symbol: "ɾ", stress: 0 }, -6, 0.9, "ʔ")).toBe("ok");
  expect(judgeCase("garden", { symbol: "n", stress: 0 }, -6, 0.9, "n̩")).toBe("ok");
  expect(judgeCase("button", { symbol: "n̩", stress: 0 }, -6, 0.9, "n")).toBe("ok");
});

test("the vowel of thought can sound like the vowel of long or the a of father, not the u of cup", () => {
  expect(judgeCase("walking", { symbol: "ɔː", stress: 1 }, -2.79, 0.675, "ɑː")).toBe("ok");
  expect(judgeCase("caught", { symbol: "ɔː", stress: 1 }, -6, 0.9, "ɑ")).toBe("ok");
  expect(judgeCase("talk", { symbol: "ɔː", stress: 1 }, -6, 0.9, "ɔ")).toBe("ok");
  expect(judgeCase("long", { symbol: "ɔ", stress: 1 }, -6, 0.9, "ɔː")).toBe("ok");
  expect(judgeCase("caught", { symbol: "ɔː", stress: 1 }, -6, 0.9, "ʌ")).toBe("sound");
});

test("unstressed and function-word vowels are not judged as sounds", () => {
  expect(judgeCase("movies", { symbol: "ɪ", stress: 0 }, -2.7, 0.9, "i")).toBe("ok");
  expect(judgeCase("to", { symbol: "uː", stress: 1 }, -9, 0.9, "ə")).toBeNull();
});

test("a full vowel in an unstressed syllable is reported as unreduced", () => {
  expect(judgeCase("photographer", { symbol: "ə", stress: 0 }, -4, 0.8, "oʊ")).toBe("unreduced");
  expect(judgeCase("photographer", { symbol: "ə", stress: 0 }, -1, 0.8, "oʊ")).toBe("ok");
});

test("a stressed vowel substitution is flagged", () => {
  expect(judgeCase("kid", { symbol: "ɪ", stress: 1 }, -3, 0.8, "iː")).toBe("sound");
});

test("evidence right at the limits still counts", () => {
  expect(judgeCase("thursday", { symbol: "θ", stress: 0 }, -2, 0.15, "s")).toBe("sound");
  expect(judgeCase("photographer", { symbol: "ə", stress: 0 }, -2.5, 0.3, "oʊ")).toBe("unreduced");
});

test("a stressed vowel substitution counts right at the vowel limit, not short of it", () => {
  expect(judgeCase("sat", { symbol: "æ", stress: 1 }, -2, 0.15, "ɛ")).toBe("sound");
  expect(judgeCase("sat", { symbol: "æ", stress: 1 }, -1.9, 0.15, "ɛ")).toBe("ok");
});

test("a full vowel in a weak syllable needs stronger evidence than a stressed vowel", () => {
  expect(judgeCase("photographer", { symbol: "ə", stress: 0 }, -2.2, 0.8, "oʊ")).toBe("ok");
  expect(judgeCase("photographer", { symbol: "ɑː", stress: 1 }, -2.2, 0.8, "oʊ")).toBe("sound");
});
