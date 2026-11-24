import { describe, expect, test } from "bun:test";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { speech } from "../analysis/test-speech";
import type { TurnWords } from "../analysis/turns";
import { pronunciationResult } from "../db/test-db";
import { initialPronunciation, pronunciationMetrics } from "./state";

const checkOn: Settings = { ...defaultSettings, pronunciationCheck: true };

const checkOff: Settings = { ...defaultSettings, pronunciationCheck: false };

const result = pronunciationResult({ correctPct: 92.5, unreducedWords: 3 });

const noMetrics = { correctSounds: null, unreducedVowels: null };

function learnerTurn(...texts: string[]): TurnWords {
  return { number: 1, liveText: texts.join(" "), startMs: 0, endMs: 3000, words: speech(...texts) };
}

describe("initialPronunciation", () => {
  test("pending when the check is on and a real word was said", () => {
    const turnWords = [learnerTurn("Um,", "I", "went", "home.")];

    expect(initialPronunciation("en", checkOn, turnWords)).toEqual({ status: "pending" });
  });

  test.each([
    ["the check is off", "en", checkOff, ["I", "went"]],
    ["the language is Spanish", "es", checkOn, ["Fui", "a", "casa."]],
    ["the learner said only fillers", "en", checkOn, ["Um,", "uh"]],
    ["the learner said nothing", "en", checkOn, []],
  ] as const)("skipped when %s", (_, language, settings, texts) => {
    expect(initialPronunciation(language, settings, [learnerTurn(...texts)])).toEqual({
      status: "skipped",
    });
  });
});

describe("pronunciationMetrics", () => {
  test("done: correct share and unreduced words per 100 words", () => {
    expect(pronunciationMetrics({ status: "done", result }, 60)).toEqual({
      correctSounds: 92.5,
      unreducedVowels: 5,
    });
  });

  test("none when the done check covered no sound", () => {
    const nothingChecked = pronunciationResult({ phonesChecked: 0, correctPct: null });

    expect(pronunciationMetrics({ status: "done", result: nothingChecked }, 60)).toEqual(noMetrics);
  });

  test.each<[string, PronunciationState | null]>([
    ["no stored state", null],
    ["a pending check", { status: "pending" }],
    ["a skipped check", { status: "skipped" }],
    ["an unavailable check", { status: "unavailable", reason: "webgpu" }],
  ])("none for %s", (_, state) => {
    expect(pronunciationMetrics(state, 60)).toEqual(noMetrics);
  });
});
