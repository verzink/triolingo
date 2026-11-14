import { type LanguageCode, languages } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import { normalizeToken, type Word } from "./words";

const minPauseMs = 250;
export const longPauseMs = 1000;
const clauseEnd = /[.,!?;:…]$/;
// The standard MTLD factor threshold (McCarthy and Jarvis, 2010).
const mtldThreshold = 0.72;
const mtldMinTokens = 30;

type Pause = { after: number; durationMs: number; midClause: boolean };

type FluencyMetricKey = Extract<
  MetricKey,
  "wpm" | "mlr" | "midClausePauses" | "longPauses" | "fillers" | "mtld" | "wordsPerTurn"
>;

type Fluency = {
  wordCount: number;
  turnCount: number;
  speakingMs: number;
  metrics: Record<FluencyMetricKey, number | null>;
};

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function sum(values: readonly number[]): number {
  return values.reduce((total, value) => total + value, 0);
}

export function per100Words(count: number, wordCount: number): number | null {
  return wordCount > 0 ? roundToTenth((count / wordCount) * 100) : null;
}

export function findPauses(words: readonly Word[]): Pause[] {
  const pauses: Pause[] = [];
  for (const [after, word] of words.entries()) {
    const next = words.at(after + 1);
    if (next === undefined) {
      break;
    }
    const durationMs = next.startMs - word.endMs;
    if (durationMs >= minPauseMs) {
      pauses.push({ after, durationMs, midClause: !clauseEnd.test(word.display) && !word.filler });
    }
  }
  return pauses;
}

function runs(words: readonly Word[]): number[] {
  const pausedAfter = new Set(findPauses(words).map((pause) => pause.after));
  const lengths: number[] = [];
  let length = 0;
  for (const [index, word] of words.entries()) {
    if (!word.filler) {
      length += 1;
    }
    if ((word.filler || pausedAfter.has(index)) && length > 0) {
      lengths.push(length);
      length = 0;
    }
  }
  return length > 0 ? [...lengths, length] : lengths;
}

function mtldPass(tokens: readonly string[]): number {
  const types = new Set<string>();
  let count = 0;
  let factors = 0;
  for (const token of tokens) {
    count += 1;
    types.add(token);
    if (types.size / count <= mtldThreshold) {
      factors += 1;
      types.clear();
      count = 0;
    }
  }
  if (count > 0) {
    factors += (1 - types.size / count) / (1 - mtldThreshold);
  }
  return factors > 0 ? tokens.length / factors : tokens.length;
}

function mtld(tokens: readonly string[]): number | null {
  if (tokens.length < mtldMinTokens) {
    return null;
  }
  return roundToTenth((mtldPass(tokens) + mtldPass(tokens.toReversed())) / 2);
}

function spanMs(turn: readonly Word[]): number {
  const first = turn.at(0);
  const last = turn.at(-1);
  return first === undefined || last === undefined ? 0 : last.endMs - first.startMs;
}

export function lexicalWords(turns: readonly (readonly Word[])[]): Word[] {
  return turns.flat().filter((word) => !word.filler);
}

export function fluencyMetrics(
  turns: readonly (readonly Word[])[],
  language: LanguageCode,
): Fluency {
  const spoken = turns.filter((turn) => turn.length > 0);
  const words = spoken.flat();
  const lexical = lexicalWords(spoken);
  const wordCount = lexical.length;
  const speakingMs = sum(spoken.map(spanMs));
  const pauses = spoken.flatMap(findPauses);
  const runLengths = spoken.flatMap(runs);

  return {
    wordCount,
    turnCount: spoken.length,
    speakingMs,
    metrics: {
      wpm: speakingMs > 0 ? Math.round((wordCount / speakingMs) * 60_000) : null,
      mlr: runLengths.length > 0 ? roundToTenth(sum(runLengths) / runLengths.length) : null,
      midClausePauses: per100Words(pauses.filter((pause) => pause.midClause).length, wordCount),
      longPauses: per100Words(
        pauses.filter((pause) => pause.durationMs >= longPauseMs).length,
        wordCount,
      ),
      fillers: languages[language].fillerWords
        ? per100Words(words.length - wordCount, wordCount)
        : null,
      mtld: mtld(lexical.map((word) => normalizeToken(word.text))),
      wordsPerTurn: spoken.length > 0 ? roundToTenth(wordCount / spoken.length) : null,
    },
  };
}
