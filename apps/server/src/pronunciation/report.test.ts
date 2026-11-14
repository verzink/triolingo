import { describe, expect, test } from "bun:test";
import { soundTip, soundTitle } from "@triolingo/pronunciation/sounds";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import { pronunciationResult } from "../db/test-db";
import { pronunciationReport } from "./report";

type Unfinished = Extract<PronunciationState, { status: "pending" | "unavailable" }>;

describe("pronunciationReport", () => {
  test.each<[string, PronunciationState | null]>([
    ["no stored state", null],
    ["a skipped check", { status: "skipped" }],
  ])("no section for %s", (_, state) => {
    expect(pronunciationReport(state)).toBeNull();
  });

  test.each<[string, Unfinished]>([
    ["a pending check", { status: "pending" }],
    ["an unavailable check", { status: "unavailable", reason: "webgpu" }],
  ])("passes %s through", (_, state) => {
    expect(pronunciationReport(state)).toEqual(state);
  });

  test("describes a done check, padding words by 150 ms", () => {
    const result = pronunciationResult({
      phonesChecked: 64,
      correctPct: 87.5,
      sounds: [
        {
          expected: "θ",
          heard: "s",
          count: 3,
          examples: [{ word: "think", startMs: 100, endMs: 420 }],
        },
      ],
      unreduced: [
        { word: "develop", startMs: 7000, endMs: 7500, stressed: "devElop" },
        { word: "comfortable", startMs: 9000, endMs: 9700, stressed: null },
      ],
      unreducedWords: 2,
      unclear: [{ word: "probably", startMs: 11_000, endMs: 11_600 }],
    });

    expect(pronunciationReport({ status: "done", result })).toEqual({
      status: "done",
      correctPct: 87.5,
      phonesChecked: 64,
      sounds: [
        {
          title: soundTitle("θ", "s"),
          tip: soundTip("θ", "s"),
          count: 3,
          examples: [{ word: "think", snippet: { startMs: 0, endMs: 570 } }],
        },
      ],
      unreduced: [
        { word: "develop", stressed: "devElop", snippet: { startMs: 6850, endMs: 7650 } },
        { word: "comfortable", stressed: null, snippet: { startMs: 8850, endMs: 9850 } },
      ],
      unclear: [{ word: "probably", snippet: { startMs: 10_850, endMs: 11_750 } }],
    });
  });

  test("a done check without checked sounds is still done", () => {
    const result = pronunciationResult({ phonesChecked: 0, correctPct: null });

    expect(pronunciationReport({ status: "done", result })).toEqual({
      status: "done",
      correctPct: null,
      phonesChecked: 0,
      sounds: [],
      unreduced: [],
      unclear: [],
    });
  });
});
