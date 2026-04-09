import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternNote, PatternStatus } from "@triolingo/shared/patterns";
import { and, asc, eq, gt } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { patternStatus } from "./pattern-status";

type PatternHit = {
  sessionId: string;
  startedAt: number;
  count: number;
  examples: { quote: string; correction: string }[];
};

export type PatternHistory = { note: PatternNote; status: PatternStatus; hits: PatternHit[] };

function startTimes(rows: { startedAt: Date }[]): number[] {
  return rows.map(({ startedAt }) => startedAt.getTime());
}

function languagePatterns(db: Database, language: LanguageCode): PatternNote[] {
  return db
    .select({ id: schema.patterns.id, title: schema.patterns.title, rule: schema.patterns.rule })
    .from(schema.patterns)
    .where(eq(schema.patterns.language, language))
    .orderBy(asc(schema.patterns.id))
    .all();
}

function hitsByPattern(db: Database, language: LanguageCode) {
  const hits = db
    .select({
      patternId: schema.patternHits.patternId,
      sessionId: schema.patternHits.sessionId,
      startedAt: schema.sessions.startedAt,
      count: schema.patternHits.count,
      examples: schema.patternHits.examples,
    })
    .from(schema.patternHits)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.patternHits.sessionId))
    .where(eq(schema.sessions.language, language))
    .orderBy(asc(schema.sessions.startedAt), asc(schema.patternHits.sessionId))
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

export function patternHistories(db: Database, language: LanguageCode): PatternHistory[] {
  const hits = hitsByPattern(db, language);
  const correctUses = correctUsesByPattern(db, language);
  const analyzedTimes = startTimes(doneAnalyses(db, language));
  return languagePatterns(db, language).map((note) => {
    const patternHits = hits.get(note.id) ?? [];
    return {
      note,
      status: patternStatus({
        mistakeTimes: startTimes(patternHits),
        correctUseTimes: startTimes(correctUses.get(note.id) ?? []),
        analyzedTimes,
      }),
      hits: patternHits.map(({ sessionId, startedAt, count, examples }) => ({
        sessionId,
        startedAt: startedAt.getTime(),
        count,
        examples,
      })),
    };
  });
}
