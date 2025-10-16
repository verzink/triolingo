import { expect, test } from "bun:test";
import { findPauses, fluencyMetrics } from "./fluency";
import { speech } from "./test-speech";

function mtldOf(texts: string[]): number | null {
  return fluencyMetrics([speech(...texts)], "en").metrics.mtld;
}

test("findPauses finds the pauses and tells mid-clause ones from those at a clause end", () => {
  const words = speech("I", "went", 800, "to", "the", "store.", 1500, "Then", "I", "left.");

  expect(findPauses(words)).toEqual([
    { after: 1, durationMs: 800, midClause: true },
    { after: 4, durationMs: 1500, midClause: false },
  ]);
});

test("findPauses ignores gaps shorter than 250 ms", () => {
  expect(findPauses(speech("I", 249, "think"))).toEqual([]);
  expect(findPauses(speech("I", 250, "think"))).toHaveLength(1);
});

test("a pause after an ellipsis or a filler is not mid-clause", () => {
  const words = speech("Well…", 600, "um", 600, "yes");

  expect(findPauses(words).map((pause) => pause.midClause)).toEqual([false, false]);
});

test("mlr averages the runs of words between pauses and fillers", () => {
  const turn = speech("Um", "I", "think", "uh", "it", "was", 500, "really", "fine");

  expect(fluencyMetrics([turn], "en").metrics.mlr).toBe(2);
});

test("a pause counts as long from one second", () => {
  const turn = speech("I", "went", 999, "to", "the", 1000, "store");

  expect(fluencyMetrics([turn], "en").metrics.longPauses).toBe(20);
});

test("mtld needs 30 words besides fillers and rates varied words above repeated ones", () => {
  const varied = Array.from({ length: 30 }, (_, index) => `word${index}`);
  const repeated = "I like it ".repeat(10).trim().split(" ");

  expect(mtldOf(["um", ...varied.slice(1)])).toBeNull();
  expect(mtldOf(varied)).toBe(30);
  expect(mtldOf(repeated)).toBe(5);
});

test("mtld averages a forward and a backward pass over the words", () => {
  const passage =
    "we went to the lake and we swam in the lake then we had lunch by the water and later we walked back to the car because it was getting dark";

  expect(mtldOf(passage.split(" "))).toBe(28.4);
});

test("fluencyMetrics measures a simple turn", () => {
  const turn = speech("Well", "um", "I", "went", 1200, "to", "Japan.");

  expect(fluencyMetrics([turn], "en")).toEqual({
    wordCount: 5,
    turnCount: 1,
    speakingMs: 3000,
    metrics: {
      wpm: 100,
      mlr: 1.7,
      midClausePauses: 20,
      longPauses: 20,
      fillers: 20,
      mtld: null,
      wordsPerTurn: 5,
    },
  });
});

test("each turn is measured on its own and empty turns are skipped", () => {
  const turns = [speech("I", "went"), [], speech(5000, "to", "Japan.")];

  expect(fluencyMetrics(turns, "en")).toMatchObject({
    turnCount: 2,
    speakingMs: 1200,
    metrics: { wpm: 200, longPauses: 0, wordsPerTurn: 2 },
  });
});

test("fillers are null for a language whose transcripts leave them out", () => {
  const turn = speech("Fui", "a", 1200, "Madrid.");

  expect(fluencyMetrics([turn], "es").metrics).toEqual({
    wpm: 86,
    mlr: 1.5,
    midClausePauses: 33.3,
    longPauses: 33.3,
    fillers: null,
    mtld: null,
    wordsPerTurn: 3,
  });
});

test("an empty conversation has no rates", () => {
  expect(fluencyMetrics([[]], "en")).toEqual({
    wordCount: 0,
    turnCount: 0,
    speakingMs: 0,
    metrics: {
      wpm: null,
      mlr: null,
      midClausePauses: null,
      longPauses: null,
      fillers: null,
      mtld: null,
      wordsPerTurn: null,
    },
  });
});
