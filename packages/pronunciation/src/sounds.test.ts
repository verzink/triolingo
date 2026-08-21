import { expect, test } from "bun:test";
import { isHighImpact, soundTip, soundTitle } from "./sounds";

test("a mix-up is titled with the names of both sounds", () => {
  expect(soundTitle("w", "v")).toBe("w as in want sounds like v");
  expect(soundTitle("ɪ", "iː")).toBe("short i as in sit sounds like long ee as in see");
  expect(soundTitle("ŋ", "n")).toBe("ng as in sing sounds like n");
});

test("a short vowel heard as its tense neighbour is called tight, with a tip to relax it", () => {
  expect(soundTitle("ʊ", "u")).toBe("short oo as in book sounds like a tight oo");
  expect(soundTitle("ɪ", "i")).toBe("short i as in sit sounds like a tight ee");
  expect(soundTip("ʊ", "u")).toBe("Keep it short and relaxed: full, not fool.");
});

test("a mix-up has a tip only when one is written for that pair", () => {
  expect(soundTip("z", "s")).toBe("Keep your voice on to the end of the word: his, dogs.");
  expect(soundTip("s", "z")).toBeNull();
});

test("a mix-up is high impact only in the listed direction", () => {
  expect(isHighImpact("θ", "s")).toBe(true);
  expect(isHighImpact("s", "θ")).toBe(false);
});
