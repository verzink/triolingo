import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Settings } from "@triolingo/shared/settings";
import { per100Words } from "../analysis/fluency";
import type { TurnWords } from "../analysis/turns";

type PronunciationMetricKey = Extract<MetricKey, "correctSounds" | "unreducedVowels">;

export function initialPronunciation(
  language: LanguageCode,
  settings: Settings,
  turnWords: readonly TurnWords[],
): PronunciationState {
  const saidSomething = turnWords.some(({ words }) => words.some((word) => !word.filler));
  return languages[language].pronunciation && settings.pronunciationCheck && saidSomething
    ? { status: "pending" }
    : { status: "skipped" };
}

export function pronunciationMetrics(
  state: PronunciationState | null,
  wordCount: number,
): Record<PronunciationMetricKey, number | null> {
  if (state?.status === "done" && state.result.phonesChecked > 0) {
    return {
      correctSounds: state.result.correctPct,
      unreducedVowels: per100Words(state.result.unreducedWords, wordCount),
    };
  }
  return { correctSounds: null, unreducedVowels: null };
}
