import { expect, test } from "bun:test";
import type { PronunciationResult, PronunciationState } from "@triolingo/shared/pronunciation";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { speech } from "../analysis/test-speech";
import type { TurnWords } from "../analysis/turns";
import { initialPronunciation, pronunciationMetrics } from "./state";

const checkOn: Settings = { ...defaultSettings, pronunciationCheck: true };

const result: PronunciationResult = {
  phonesChecked: 40,
  checkedPhones: ["w", "ɛ", "n", "t"],
  correctPct: 92.5,
  sounds: [],
  unreduced: [],
  unreducedWords: 3,
  unclear: [],
};

const noMetrics = { correctSounds: null, unreducedVowels: null };

function learnerTurn(...texts: string[]): TurnWords {
  return { number: 1, liveText: texts.join(" "), startMs: 0, endMs: 3000, words: speech(...texts) };
}

test("an English conversation waits for the check when it is on and the learner said a real word", () => {
  const turnWords = [learnerTurn("Um,", "I", "went", "home.")];

  expect(initialPronunciation("en", checkOn, turnWords)).toEqual({ status: "pending" });
});

test("the check is skipped when it is off, for Spanish, and when the learner said only fillers or nothing", () => {
  const skipped: PronunciationState = { status: "skipped" };

  expect(initialPronunciation("en", defaultSettings, [learnerTurn("I", "went")])).toEqual(skipped);
  expect(initialPronunciation("es", checkOn, [learnerTurn("Fui", "a", "casa.")])).toEqual(skipped);
  expect(initialPronunciation("en", checkOn, [learnerTurn("Um,", "uh")])).toEqual(skipped);
  expect(initialPronunciation("en", checkOn, [learnerTurn()])).toEqual(skipped);
});

test("a done check gives the share of correct sounds and the words with full vowels per 100 words", () => {
  expect(pronunciationMetrics({ status: "done", result }, 60)).toEqual({
    correctSounds: 92.5,
    unreducedVowels: 5,
  });
});

test("a done check that checked no sound gives no metrics", () => {
  const nothingChecked = { ...result, phonesChecked: 0, checkedPhones: [], correctPct: null };

  expect(pronunciationMetrics({ status: "done", result: nothingChecked }, 60)).toEqual(noMetrics);
});

test("a check that isn't done, or a state that isn't known yet, gives no metrics", () => {
  const states: (PronunciationState | null)[] = [
    null,
    { status: "pending" },
    { status: "skipped" },
    { status: "unavailable", reason: "webgpu" },
  ];

  for (const state of states) {
    expect(pronunciationMetrics(state, 60)).toEqual(noMetrics);
  }
});
