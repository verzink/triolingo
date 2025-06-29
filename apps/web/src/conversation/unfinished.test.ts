import type { LanguageCode } from "@triolingo/shared/languages";
import { expect, test } from "vitest";
import { soundsUnfinished } from "./unfinished";

test("the turn Flux ended during a 3 s pause in the middle of a sentence sounds unfinished", () => {
  expect(soundsUnfinished("When I was a child, I always wanted to.", "en")).toBe(true);
});

test.each(["", "   "])("an empty transcript %j sounds finished", (transcript) => {
  expect(soundsUnfinished(transcript, "en")).toBe(false);
});

test.each<[string, LanguageCode]>([
  ["And?", "en"],
  ["¿Y?", "es"],
  ["Und!", "de"],
])(
  "%s sounds finished because it ends with a question or exclamation mark",
  (transcript, language) => {
    expect(soundsUnfinished(transcript, language)).toBe(false);
  },
);

test.each([",", ";", ":", " -", " —", "…", "..."])(
  "a turn ending with %j sounds unfinished",
  (ending) => {
    expect(soundsUnfinished(`We went to the market${ending}`, "en")).toBe(true);
  },
);

test.each<[string, LanguageCode]>([
  ["And.", "en"],
  ["«Pero»", "es"],
  ['"¿Y', "es"],
  ["Il a dit « et »", "fr"],
])(
  "the last word of %j counts without its case or the punctuation around it",
  (transcript, language) => {
    expect(soundsUnfinished(transcript, language)).toBe(true);
  },
);

test.each<[string, LanguageCode]>([
  ["Vamos al.", "es"],
  ["Wir treffen uns im.", "de"],
  ["Sono andato al.", "it"],
])(
  "%j stops on a preposition fused with an article, so it sounds unfinished",
  (transcript, language) => {
    expect(soundsUnfinished(transcript, language)).toBe(true);
  },
);

test.each<[LanguageCode, string, string]>([
  ["en", "I think so.", "I was thinking about the."],
  ["es", "Creo que sí.", "Creo que."],
  ["fr", "J'en ai un.", "Je pense que."],
  ["de", "Ich komme gerne mit.", "Ich glaube, dass."],
  ["it", "Non so perché.", "Non so se."],
  ["nl", "Ik weet het.", "Ik weet niet of."],
])("in %s, %j sounds finished and %j does not", (language, finished, unfinished) => {
  expect(soundsUnfinished(finished, language)).toBe(false);
  expect(soundsUnfinished(unfinished, language)).toBe(true);
});
