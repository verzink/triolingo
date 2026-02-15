import type { LanguageCode } from "@triolingo/shared/languages";
import { and, eq, gt } from "drizzle-orm";
import type { PatternNote } from "../analysis/review-prompt";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { type PatternStatus, patternStatus } from "./pattern-status";

type Candidate = {
  note: PatternNote;
  status: PatternStatus;
  mistakeConversations: number;
  latestMistake: number;
  mistakeTotal: number;
};

const targetLimit = 2;

const targetStatuses: PatternStatus[] = ["recurring", "improving", "new"];

function startTimes(rows: { startedAt: Date }[]): number[] {
  return rows.map(({ startedAt }) => startedAt.getTime());
}

function languagePatterns(db: Database, language: LanguageCode): PatternNote[] {
  return db
    .select({ id: schema.patterns.id, title: schema.patterns.title, rule: schema.patterns.rule })
    .from(schema.patterns)
    .where(eq(schema.patterns.language, language))
    .all();
}

function hitsByPattern(db: Database, language: LanguageCode) {
  const hits = db
    .select({
      patternId: schema.patternHits.patternId,
      count: schema.patternHits.count,
      startedAt: schema.sessions.startedAt,
    })
    .from(schema.patternHits)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.patternHits.sessionId))
    .where(eq(schema.sessions.language, language))
    .all();
  return Map.groupBy(hits, ({ patternId }) => patternId);
}

function correctUsesByPattern(db: Database, language: LanguageCode) {
  const uses = db
    .select({ patternId: schema.patternUses.patternId, startedAt: schema.sessions.startedAt })
    .from(schema.patternUses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.patternUses.sessionId))
    .where(and(eq(schema.sessions.language, language), gt(schema.patternUses.correctUses, 0)))
    .all();
  return Map.groupBy(uses, ({ patternId }) => patternId);
}

function doneAnalyses(db: Database, language: LanguageCode) {
  return db
    .select({ startedAt: schema.sessions.startedAt })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(and(eq(schema.sessions.language, language), eq(schema.analyses.status, "done")))
    .all();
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
  const hits = hitsByPattern(db, language);
  const correctUses = correctUsesByPattern(db, language);
  const analyzedTimes = startTimes(doneAnalyses(db, language));
  return languagePatterns(db, language)
    .map((note): Candidate => {
      const patternHits = hits.get(note.id) ?? [];
      const mistakeTimes = startTimes(patternHits);
      const correctUseTimes = startTimes(correctUses.get(note.id) ?? []);
      return {
        note,
        status: patternStatus({ mistakeTimes, correctUseTimes, analyzedTimes }),
        mistakeConversations: mistakeTimes.length,
        latestMistake: Math.max(...mistakeTimes),
        mistakeTotal: patternHits.reduce((total, { count }) => total + count, 0),
      };
    })
    .filter(({ status }) => targetStatuses.includes(status))
    .toSorted(byPriority)
    .slice(0, targetLimit)
    .map(({ note }) => note);
}
