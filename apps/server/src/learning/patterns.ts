import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import { and, count, desc, eq, max, ne, notInArray } from "drizzle-orm";
import type { PatternNote } from "../analysis/review-prompt";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

type Transaction = Parameters<Parameters<Database["transaction"]>[0]>[0];

type Mistake = Review["mistakes"][number];

type PatternNames = { id: number; title: string; rule: string };

const examplesPerHit = 3;

const knownPatternLimit = 40;

function normalize(text: string): string {
  return text.toLowerCase().replace(/\s+/g, " ").trim();
}

function newPattern(language: LanguageCode, mistake: Mistake) {
  const { patternTitle, rule, category, explanation } = mistake;
  return { language, title: patternTitle.trim() || rule, rule, category, explanation };
}

function patternFinder(tx: Transaction, language: LanguageCode, known: PatternNames[]) {
  const idsByName = new Map<string, number>();
  const remember = ({ id, title, rule }: PatternNames) => {
    for (const name of [normalize(title), normalize(rule)]) {
      if (name !== "") {
        idsByName.set(name, id);
      }
    }
  };
  for (const pattern of known) {
    remember(pattern);
  }
  return (mistake: Mistake): number => {
    const pattern = newPattern(language, mistake);
    const match = idsByName.get(normalize(pattern.title)) ?? idsByName.get(normalize(pattern.rule));
    if (match !== undefined) {
      return match;
    }
    const { id } = tx
      .insert(schema.patterns)
      .values(pattern)
      .returning({ id: schema.patterns.id })
      .get();
    remember({ id, ...pattern });
    return id;
  };
}

function examplesOf(mistakes: Mistake[]) {
  return mistakes.slice(0, examplesPerHit).map(({ quote, correction }) => ({ quote, correction }));
}

export function pruneUnusedPatterns(db: Database | Transaction): void {
  const hitPatternIds = db.select({ id: schema.patternHits.patternId }).from(schema.patternHits);
  db.delete(schema.patterns).where(notInArray(schema.patterns.id, hitPatternIds)).run();
}

export function recordPatterns(db: Database, sessionId: string, review: Review): void {
  db.transaction((tx) => {
    const session = tx
      .select({ language: schema.sessions.language })
      .from(schema.sessions)
      .where(eq(schema.sessions.id, sessionId))
      .get();
    if (session === undefined) {
      return;
    }
    tx.delete(schema.patternHits).where(eq(schema.patternHits.sessionId, sessionId)).run();
    tx.delete(schema.patternUses).where(eq(schema.patternUses.sessionId, sessionId)).run();
    const known = tx
      .select({ id: schema.patterns.id, title: schema.patterns.title, rule: schema.patterns.rule })
      .from(schema.patterns)
      .where(eq(schema.patterns.language, session.language))
      .all();
    const knownIds = new Set(known.map(({ id }) => id));
    const findOrCreate = patternFinder(tx, session.language, known);
    const mistakesByPattern = Map.groupBy(review.mistakes, (mistake) =>
      knownIds.has(mistake.patternId) ? mistake.patternId : findOrCreate(mistake),
    );
    for (const [patternId, mistakes] of mistakesByPattern) {
      tx.insert(schema.patternHits)
        .values({ patternId, sessionId, count: mistakes.length, examples: examplesOf(mistakes) })
        .run();
    }
    for (const { patternId, correctUses, example } of review.patternUses) {
      if (knownIds.has(patternId)) {
        tx.insert(schema.patternUses)
          .values({ patternId, sessionId, correctUses, example })
          .onConflictDoNothing()
          .run();
      }
    }
    pruneUnusedPatterns(tx);
  });
}

export function knownPatterns(db: Database, sessionId: string): PatternNote[] {
  const session = db
    .select({ language: schema.sessions.language })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, sessionId))
    .get();
  if (session === undefined) {
    return [];
  }
  return db
    .select({ id: schema.patterns.id, title: schema.patterns.title, rule: schema.patterns.rule })
    .from(schema.patterns)
    .innerJoin(schema.patternHits, eq(schema.patternHits.patternId, schema.patterns.id))
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.patternHits.sessionId))
    .where(
      and(
        eq(schema.patterns.language, session.language),
        ne(schema.patternHits.sessionId, sessionId),
      ),
    )
    .groupBy(schema.patterns.id)
    .orderBy(desc(count()), desc(max(schema.sessions.startedAt)), desc(schema.patterns.id))
    .limit(knownPatternLimit)
    .all();
}
