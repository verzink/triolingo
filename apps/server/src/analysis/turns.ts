import type { Turn } from "@triolingo/shared/session";
import { normalizeToken, type Word } from "./words";

export type LiveTurn = Pick<Turn, "speaker" | "text" | "startMs" | "endMs">;

export type TurnWords = {
  number: number;
  liveText: string;
  startMs: number;
  endMs: number;
  words: Word[];
};

type Snippet = { startMs: number; endMs: number };

const beforeTurnMs = 1000;
const afterTurnMs = 500;
const maxTurnMs = 30_000;
const minQuoteOverlap = 0.5;
const quotePadMs = 150;

export function mergeLearnerRuns(turns: readonly LiveTurn[]): LiveTurn[] {
  const merged: LiveTurn[] = [];
  for (const turn of turns.filter(({ speaker }) => speaker !== "system")) {
    const previous = merged.at(-1);
    if (previous?.speaker === "learner" && turn.speaker === "learner") {
      merged[merged.length - 1] = {
        ...previous,
        text: `${previous.text} ${turn.text}`,
        startMs: previous.startMs ?? turn.startMs,
        endMs: turn.endMs ?? previous.endMs,
      };
    } else {
      merged.push(turn);
    }
  }
  return merged;
}

export function assignWords(
  words: readonly Word[],
  learnerTurns: readonly LiveTurn[],
): TurnWords[] {
  const turnWords: TurnWords[] = [];
  for (const [index, turn] of learnerTurns.entries()) {
    const previousEndMs = turnWords.at(-1)?.endMs ?? 0;
    const endMs = turn.endMs ?? previousEndMs;
    turnWords.push({
      number: index + 1,
      liveText: turn.text,
      startMs: turn.startMs ?? Math.max(previousEndMs, endMs - maxTurnMs),
      endMs,
      words: [],
    });
  }
  for (const word of words) {
    const midMs = (word.startMs + word.endMs) / 2;
    turnWords
      .find(({ startMs, endMs }) => startMs - beforeTurnMs <= midMs && midMs <= endMs + afterTurnMs)
      ?.words.push(word);
  }
  return turnWords;
}

function sharedCount(window: readonly string[], target: readonly string[]): number {
  const unmatched = [...target];
  let shared = 0;
  for (const token of window) {
    const index = unmatched.indexOf(token);
    if (index !== -1) {
      unmatched.splice(index, 1);
      shared += 1;
    }
  }
  return shared;
}

export function paddedSnippet(startMs: number, endMs: number): Snippet {
  return { startMs: Math.max(startMs - quotePadMs, 0), endMs: endMs + quotePadMs };
}

export function locateQuote(quote: string, words: readonly Word[]): Snippet | null {
  const target = quote
    .split(/\s+/)
    .map(normalizeToken)
    .filter((token) => token !== "");
  const spoken = words
    .filter((word) => !word.filler)
    .map((word) => ({ word, token: normalizeToken(word.text) }))
    .filter(({ token }) => token !== "");
  if (target.length === 0 || spoken.length === 0) {
    return null;
  }
  const size = Math.min(target.length, spoken.length);
  let best = { start: 0, shared: 0, inPlace: 0 };
  for (let start = 0; start + size <= spoken.length; start += 1) {
    const window = spoken.slice(start, start + size).map(({ token }) => token);
    const shared = sharedCount(window, target);
    const inPlace = window.filter((token, index) => token === target.at(index)).length;
    if (shared > best.shared || (shared === best.shared && inPlace > best.inPlace)) {
      best = { start, shared, inPlace };
    }
  }
  const first = spoken.at(best.start);
  const last = spoken.at(best.start + size - 1);
  if (first === undefined || last === undefined || best.shared / target.length < minQuoteOverlap) {
    return null;
  }
  return paddedSnippet(first.word.startMs, last.word.endMs);
}
