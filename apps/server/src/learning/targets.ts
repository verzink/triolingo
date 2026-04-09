import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternNote, PatternStatus } from "@triolingo/shared/patterns";
import type { Database } from "../db/client";
import { type PatternHistory, patternHistories } from "./pattern-history";

type Candidate = {
  note: PatternNote;
  status: PatternStatus;
  mistakeConversations: number;
  latestMistake: number;
  mistakeTotal: number;
};

const targetLimit = 2;

const targetStatuses: PatternStatus[] = ["recurring", "improving", "new"];

function toCandidate({ note, status, hits }: PatternHistory): Candidate {
  return {
    note,
    status,
    mistakeConversations: hits.length,
    latestMistake: Math.max(...hits.map(({ startedAt }) => startedAt)),
    mistakeTotal: hits.reduce((total, { count }) => total + count, 0),
  };
}

function byPriority(a: Candidate, b: Candidate): number {
  return (
    targetStatuses.indexOf(a.status) - targetStatuses.indexOf(b.status) ||
    b.mistakeConversations - a.mistakeConversations ||
    b.latestMistake - a.latestMistake ||
    b.mistakeTotal - a.mistakeTotal ||
    b.note.id - a.note.id
  );
}

export function chooseTargets(db: Database, language: LanguageCode): PatternNote[] {
  return patternHistories(db, language)
    .map(toCandidate)
    .filter(({ status }) => targetStatuses.includes(status))
    .toSorted(byPriority)
    .slice(0, targetLimit)
    .map(({ note }) => note);
}
