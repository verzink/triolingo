import { expect, test } from "bun:test";
import { isFiller, normalizeToken } from "./words";

test("normalizeToken lowercases a word and keeps only letters, digits and apostrophes", () => {
  expect(normalizeToken("¿Qué?")).toBe("qué");
  expect(normalizeToken("L’été,")).toBe("l'été");
  expect(normalizeToken("Don't!")).toBe("don't");
  expect(normalizeToken("1990s.")).toBe("1990s");
  expect(normalizeToken("été")).toBe("été");
});

test.each(["Um,", "uh", "Hmm…", "Erm."])("isFiller counts %p as a hesitation sound", (text) => {
  expect(isFiller(text, "en")).toBe(true);
});

test.each(["uh-huh", "Mhmm.", "Mm-hmm"])("isFiller doesn't count the backchannel %p", (text) => {
  expect(isFiller(text, "en")).toBe(false);
});

test("isFiller leaves er and um alone in German and Dutch, where they are words", () => {
  expect(isFiller("Er", "de")).toBe(false);
  expect(isFiller("um", "de")).toBe(false);
  expect(isFiller("er", "nl")).toBe(false);
});
