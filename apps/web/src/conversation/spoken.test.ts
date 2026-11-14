import { describe, expect, test } from "vitest";
import { spokenText } from "./spoken";

const reply = "Sure. Where to next?";

describe("spokenText", () => {
  test.each([
    [0, ""],
    [0.25, "Sure."],
    [0.5, "Sure."],
    [0.75, "Sure. Where to"],
    [1, reply],
    [-0.5, ""],
    [1.5, reply],
  ])("%d of the text gives %j", (heardFraction, heard) => {
    expect(spokenText(reply, heardFraction)).toBe(heard);
  });

  test("trims the heard text", () => {
    expect(spokenText("  Sure. Where to next?", 0.5)).toBe("Sure.");
    expect(spokenText(" ¡Claro! ¿Vamos?\n", 1)).toBe("¡Claro! ¿Vamos?");
  });
});
