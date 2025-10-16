import { expect, test } from "bun:test";
import { speech, word } from "./test-speech";
import { dialogue, verbatim } from "./transcript";
import type { Word } from "./words";

function unclear(heard: Word): Word {
  return { ...heard, confidence: 0.3 };
}

test("verbatim marks long pauses and uncertain words", () => {
  const words = [...speech("I", "went"), unclear(word("there", 1800, 2100))];

  expect(verbatim(words)).toBe("I went …(1.2s) there(?)");
});

test("verbatim leaves an unclear filler unmarked and marks pauses from one second", () => {
  const words = [word("So", 0, 300), unclear(word("um", 1299, 1599)), word("yes", 2599, 2899)];

  expect(verbatim(words)).toBe("So um …(1.0s) yes");
});

test("dialogue shows the partner's lines, the learner's words and the live text of a turn without words", () => {
  const turns = [
    { speaker: "partner", text: "How was your week?" },
    { speaker: "learner", text: "Busy, I feel tired." },
    { speaker: "partner", text: "Oh no. Why?" },
    { speaker: "learner", text: "Work." },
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
  ];

  expect(dialogue(turns, turnWords, "Marta").split("\n")).toEqual([
    "Marta (partner): How was your week?",
    "U1: Busy, um I feel tired.",
    "Marta (partner): Oh no. Why?",
    "U2: Work. (live transcript, less exact)",
  ]);
});

test("a system turn never reaches the dialogue", () => {
  const turns = [
    { speaker: "learner", text: "Hi!" },
    { speaker: "system", text: "Wrap up the conversation now." },
    { speaker: "partner", text: "It was great to talk." },
    { speaker: "learner", text: "Bye." },
  ] as const;
  const turnWords = [
    { number: 1, liveText: "Hi!", startMs: 0, endMs: 300, words: speech("Hi!") },
    { number: 2, liveText: "Bye.", startMs: 2000, endMs: 2300, words: [word("Bye.", 2000, 2300)] },
  ];

  expect(dialogue(turns, turnWords, "Marta").split("\n")).toEqual([
    "U1: Hi!",
    "Marta (partner): It was great to talk.",
    "U2: Bye.",
  ]);
});
