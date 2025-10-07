import { expect, test } from "bun:test";
import { speech, word } from "./test-speech";
import { dialogue, verbatim } from "./transcript";
import { assignWords, mergeLearnerRuns } from "./turns";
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
  const turns = mergeLearnerRuns([
    { speaker: "partner", text: "How was your week?", startMs: null, endMs: null },
    { speaker: "learner", text: "Busy,", startMs: 0, endMs: 300 },
    { speaker: "system", text: "Wrap up the conversation now.", startMs: null, endMs: null },
    { speaker: "learner", text: "but fun.", startMs: 1000, endMs: 1600 },
  ]);
  const learnerTurns = turns.filter(({ speaker }) => speaker === "learner");
  const words = speech("Busy,", 700, "but", "fun.");

  expect(dialogue(turns, assignWords(words, learnerTurns), "Marta")).toBe(
    "Marta (partner): How was your week?\nU1: Busy, but fun.",
  );
});
