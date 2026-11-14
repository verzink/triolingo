import type { LanguageCode } from "@triolingo/shared/languages";
import { describe, expect, test } from "vitest";
import { soundsUnfinished } from "./unfinished";

describe("soundsUnfinished", () => {
  test("the recorded Flux turn stops mid-sentence", () => {
    expect(soundsUnfinished("When I was a child, I always wanted to.", "en")).toBe(true);
  });

  test("blank text is finished", () => {
    expect(soundsUnfinished("   ", "en")).toBe(false);
  });

  test.each<[string, LanguageCode]>([
    ["And?", "en"],
    ["Und!", "de"],
  ])("? and ! beat a dangling word: %s", (transcript, language) => {
    expect(soundsUnfinished(transcript, language)).toBe(false);
  });

  test.each([",", ";", ":", " -", " —", "…", "..."])("ending with %j is unfinished", (ending) => {
    expect(soundsUnfinished(`We went to the market${ending}`, "en")).toBe(true);
  });

  test.each<[string, LanguageCode]>([
    ["And.", "en"],
    ["«Pero»", "es"],
    ['"¿Y', "es"],
    ["Il a dit « et »", "fr"],
  ])("normalizes the last word: %j", (transcript, language) => {
    expect(soundsUnfinished(transcript, language)).toBe(true);
  });

  test.each<[LanguageCode, string, string]>([
    ["en", "I think so.", "I was thinking about the."],
    ["es", "Creo que sí.", "Vamos al."],
    ["fr", "J'en ai un.", "Je pense que."],
    ["de", "Ich komme gerne mit.", "Wir treffen uns im."],
    ["it", "Non so perché.", "Sono andato al."],
    ["nl", "Ik weet het.", "Ik weet niet of."],
  ])("%s: %j is finished, %j isn't", (language, finished, unfinished) => {
    expect(soundsUnfinished(finished, language)).toBe(false);
    expect(soundsUnfinished(unfinished, language)).toBe(true);
  });
});
