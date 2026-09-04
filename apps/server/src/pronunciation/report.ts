import { soundTip, soundTitle } from "@triolingo/pronunciation/sounds";
import type { PronunciationResult, PronunciationState } from "@triolingo/shared/pronunciation";
import type { Report } from "@triolingo/shared/report";
import { paddedSnippet } from "../analysis/turns";

type Example = PronunciationResult["unclear"][number];

function heardWord({ word, startMs, endMs }: Example) {
  return { word, snippet: paddedSnippet(startMs, endMs) };
}

export function pronunciationReport(state: PronunciationState | null): Report["pronunciation"] {
  if (state === null || state.status === "skipped") {
    return null;
  }
  if (state.status === "pending" || state.status === "unavailable") {
    return state;
  }
  const { correctPct, phonesChecked, sounds, unreduced, unclear } = state.result;
  return {
    status: "done",
    correctPct,
    phonesChecked,
    sounds: sounds.map(({ expected, heard, count, examples }) => ({
      title: soundTitle(expected, heard),
      tip: soundTip(expected, heard),
      count,
      examples: examples.map(heardWord),
    })),
    unreduced: unreduced.map(({ stressed, ...example }) => ({ ...heardWord(example), stressed })),
    unclear: unclear.map(heardWord),
  };
}
