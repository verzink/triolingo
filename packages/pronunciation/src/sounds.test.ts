import { describe, expect, test } from "bun:test";
import { isHighImpact, soundTip, soundTitle } from "./sounds";

describe("soundTitle", () => {
  test("names both sounds", () => {
    expect(soundTitle("w", "v")).toBe("w as in want sounds like v");
    expect(soundTitle("ɪ", "iː")).toBe("short i as in sit sounds like long ee as in see");
    expect(soundTitle("ŋ", "n")).toBe("ng as in sing sounds like n");
  });

  test("every judged sound has a plain name", () => {
    const judged = [
      "p b t d k ɡ f v θ ð s z ʃ ʒ h tʃ dʒ m n ŋ l ɹ w j ɾ ʔ n̩",
      "ɪ ɛ æ ʌ ʊ ɑː ɔ ɔː iː uː ɜː eɪ aɪ aʊ oʊ ɔɪ ɑːɹ ɔːɹ ɛɹ ɪɹ ʊɹ aɪɚ aɪə iə",
    ].flatMap((line) => line.split(" "));

    for (const symbol of judged) {
      expect(soundTitle(symbol, "t")).toMatch(/^[a-z ]+ sounds like t$/);
    }
  });

  test("a heard sound gets a plain name", () => {
    expect(soundTitle("ɔː", "oʊ")).toBe("aw as in thought sounds like o as in go");
    expect(soundTitle("ʊ", "u")).toBe("short oo as in book sounds like a tight oo");
    expect(soundTitle("ɪ", "i")).toBe("short i as in sit sounds like a tight ee");
    expect(soundTitle("k", "ʔ")).toBe("k sounds like a catch in the throat");
    expect(soundTitle("m", "n̩")).toBe("m sounds like n");
  });
});

test("soundTip returns the tip written for the pair, or null", () => {
  expect(soundTip("z", "s")).toBe("Keep your voice on to the end of the word: his, dogs.");
  expect(soundTip("ʊ", "u")).toBe("Keep it short and relaxed: full, not fool.");
  expect(soundTip("s", "z")).toBeNull();
});

test("isHighImpact depends on the direction", () => {
  expect(isHighImpact("θ", "s")).toBe(true);
  expect(isHighImpact("s", "θ")).toBe(false);
});
