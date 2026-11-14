import { describe, expect, test } from "bun:test";
import { speech, word } from "./test-speech";
import { dialogue, verbatim } from "./transcript";
import type { Word } from "./words";

function unclear(heard: Word): Word {
  return { ...heard, confidence: 0.3 };
}

describe("verbatim", () => {
  test("marks long pauses and low-confidence words", () => {
    const words = [...speech("I", "went"), unclear(word("there", 1800, 2100))];

    expect(verbatim(words)).toBe("I went …(1.2s) there(?)");
  });

  test("leaves a low-confidence filler unmarked", () => {
    expect(verbatim([unclear(word("um", 0, 300))])).toBe("um");
  });

  test.each([
    [999, "So yes"],
    [1000, "So …(1.0s) yes"],
  ])("a %i ms gap reads %j", (gapMs, text) => {
    expect(verbatim([word("So", 0, 300), word("yes", 300 + gapMs, 600 + gapMs)])).toBe(text);
  });
});

describe("dialogue", () => {
  test("formats the dialogue, leaving out system turns", () => {
    const turns = [
      { speaker: "partner", text: "How was your week?" },
      { speaker: "learner", text: "Busy, I feel tired." },
      { speaker: "system", text: "Wrap up the conversation now." },
      { speaker: "partner", text: "Oh no. Why?" },
      { speaker: "learner", text: "Work." },
      { speaker: "learner", text: "Bye." },
    ] as const;
    const turnWords = [
      {
        number: 1,
        liveText: "Busy, I feel tired.",
        startMs: 0,
        endMs: 1500,
        words: speech("Busy,", "um", "I", "feel", "tired."),
      },
      { number: 2, liveText: "Work.", startMs: 4000, endMs: 4300, words: [] },
      { number: 3, liveText: "Bye.", startMs: 5000, endMs: 5300, words: speech("Bye.") },
    ];

    expect(dialogue(turns, turnWords, "Marta").split("\n")).toEqual([
      "Marta (partner): How was your week?",
      "U1: Busy, um I feel tired.",
      "Marta (partner): Oh no. Why?",
      "U2: Work. (live transcript, less exact)",
      "U3: Bye.",
    ]);
  });
});
