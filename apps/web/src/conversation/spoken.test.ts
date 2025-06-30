import { expect, test } from "vitest";
import { spokenText } from "./spoken";

const reply = "Sure. Where to next?";

test("keeps the words that end within the heard share of the text", () => {
  expect(spokenText(reply, 0.25)).toBe("Sure.");
  expect(spokenText(reply, 0.75)).toBe("Sure. Where to");
});

test("never cuts inside a word", () => {
  expect(spokenText(reply, 0.5)).toBe("Sure.");
});

test("nothing heard gives an empty text and everything heard gives the whole text", () => {
  expect(spokenText(reply, 0)).toBe("");
  expect(spokenText(reply, 1)).toBe(reply);
});

test("a fraction below 0 or above 1 counts as 0 or 1", () => {
  expect(spokenText(reply, -0.5)).toBe("");
  expect(spokenText(reply, 1.5)).toBe(reply);
});

test("trims the heard text", () => {
  expect(spokenText("  Sure. Where to next?", 0.5)).toBe("Sure.");
  expect(spokenText(" ¡Claro! ¿Vamos?\n", 1)).toBe("¡Claro! ¿Vamos?");
});
