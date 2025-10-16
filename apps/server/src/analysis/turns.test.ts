import { expect, test } from "bun:test";
import { speech, word } from "./test-speech";
import { assignWords, type LiveTurn, locateQuote, mergeLearnerRuns } from "./turns";

function turn(
  speaker: LiveTurn["speaker"],
  text: string,
  startMs: number | null = null,
  endMs: number | null = null,
): LiveTurn {
  return { speaker, text, startMs, endMs };
}

test("consecutive learner turns are merged", () => {
  const turns = [
    turn("partner", "How was your week?"),
    turn("learner", "Busy, I feel tired.", 5000, 8000),
    turn("learner", "But happy.", 8200, 9000),
    turn("partner", "Nice!"),
  ];

  expect(mergeLearnerRuns(turns)).toEqual([
    turn("partner", "How was your week?"),
    turn("learner", "Busy, I feel tired. But happy.", 5000, 9000),
    turn("partner", "Nice!"),
  ]);
});

test("a merged learner turn takes its start and end from the turns that have them", () => {
  const turns = [
    turn("learner", "So"),
    turn("learner", "I went", 500, 1200),
    turn("learner", "home."),
  ];

  expect(mergeLearnerRuns(turns)).toEqual([turn("learner", "So I went home.", 500, 1200)]);
});

test("a system turn between two learner turns doesn't stop them merging", () => {
  const turns = [
    turn("partner", "How was your week?"),
    turn("learner", "Busy,", 0, 300),
    turn("system", "Wrap up the conversation now."),
    turn("learner", "but fun.", 1000, 1600),
  ];

  expect(mergeLearnerRuns(turns)).toEqual([
    turn("partner", "How was your week?"),
    turn("learner", "Busy, but fun.", 0, 1600),
  ]);
});

test("words are assigned to the learner turns around them and partner echo is dropped", () => {
  const words = speech("hello", "there", 10_000, "partner", "echo", 10_000, "my", "answer");
  const turns = [
    turn("learner", "hello there", 0, 1000),
    turn("learner", "my answer", 21_000, 22_000),
  ];

  expect(assignWords(words, turns)).toEqual([
    { number: 1, liveText: "hello there", startMs: 0, endMs: 1000, words: words.slice(0, 2) },
    { number: 2, liveText: "my answer", startMs: 21_000, endMs: 22_000, words: words.slice(4) },
  ]);
});

test("a word goes to the first turn that holds its midpoint, from a second early to half a second late", () => {
  const tooEarly = word("so", 600, 1399);
  const early = word("well", 600, 1400);
  const late = word("yes", 3000, 4000);
  const tooLate = word("right", 3000, 4001);
  const turns = [turn("learner", "well yes", 2000, 3000), turn("learner", "right", 3200, 4000)];

  expect(
    assignWords([tooEarly, early, late, tooLate], turns).map((learnerTurn) => learnerTurn.words),
  ).toEqual([[early, late], [tooLate]]);
});

test("a learner turn missing its times reaches back to the previous turn's end, at most 30 s", () => {
  const turns = [
    turn("learner", "Hi!", 0, 300),
    turn("learner", "Well…", null, 20_000),
    turn("learner", "So…", null, 60_000),
    turn("learner", "Bye!"),
  ];

  expect(assignWords([], turns).map(({ startMs, endMs }) => [startMs, endMs])).toEqual([
    [0, 300],
    [300, 20_000],
    [30_000, 60_000],
    [60_000, 60_000],
  ]);
});

test("a quote is located even with an extra word from the recognizer", () => {
  const words = speech("Yesterday", "I", "have", "um", "finished", "a", "big", "project.");

  expect(locateQuote("I have finished big project", words)).toEqual({ startMs: 150, endMs: 2250 });
});

test("an unrelated quote is not located", () => {
  expect(locateQuote("completely different words", speech("I", "like", "tea"))).toBeNull();
});

test("a quote is located only when at least half of its words were said", () => {
  const words = speech("I", "drink", "tea");

  expect(locateQuote("I like green tea", words)).toEqual({ startMs: 0, endMs: 1050 });
  expect(locateQuote("I like coffee", words)).toBeNull();
  expect(locateQuote("I like coffee", speech("I", "I", "I"))).toBeNull();
});

test("a quote goes to the first stretch that has its words in the same order", () => {
  const words = speech("Was", "it", "good?", "It", "was", "good.", 1000, "It", "was", "good.");

  expect(locateQuote("it was good", words)).toEqual({ startMs: 750, endMs: 1950 });
});

test("locateQuote skips fillers and keeps the padded start at 0 near the beginning", () => {
  const words = speech(100, "I", "uh", "goed", "home.");

  expect(locateQuote("I goed home", words)).toEqual({ startMs: 0, endMs: 1450 });
});
