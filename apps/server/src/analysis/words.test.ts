import { describe, expect, test } from "bun:test";
import { isFiller, normalizeToken } from "./words";

describe("normalizeToken", () => {
  test.each([
    ["¿Qué?", "qué"],
    ["L’été,", "l'été"],
    ["Don't!", "don't"],
    ["1990s.", "1990s"],
    ["été", "été"],
  ])("%j becomes %j", (token, normalized) => {
    expect(normalizeToken(token)).toBe(normalized);
  });
});

describe("isFiller", () => {
  test.each(["Um,", "uh", "Hmm…", "Erm."])("%j is a hesitation sound", (text) => {
    expect(isFiller(text, "en")).toBe(true);
  });

  test.each(["uh-huh"])("%j is a backchannel, not a filler", (text) => {
    expect(isFiller(text, "en")).toBe(false);
  });

  test.each([
    ["Er", "de"],
    ["um", "de"],
    ["er", "nl"],
  ] as const)("%j is a word in %s", (text, language) => {
    expect(isFiller(text, language)).toBe(false);
  });
});
