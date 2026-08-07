import type { LanguageCode } from "@triolingo/shared/languages";
import { type MetricKey, metricKeys } from "@triolingo/shared/metrics";
import { baselineDays, type Report } from "@triolingo/shared/report";
import type { Review } from "@triolingo/shared/review";
import { and, eq, gte, lt } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { pronunciationReport } from "../pronunciation/report";
import { turnsWithWords } from "./pipeline";
import { locateQuote, type TurnWords } from "./turns";

type Metrics = Record<MetricKey, number | null>;

const dayMs = 86_400_000;

function findDoneAnalysis(db: Database, sessionId: string) {
  return db
    .select({
      language: schema.sessions.language,
      settings: schema.sessions.settings,
      startedAt: schema.sessions.startedAt,
      speakingMs: schema.analyses.speakingMs,
      metrics: schema.analyses.metrics,
      review: schema.analyses.review,
      words: schema.analyses.words,
      pronunciation: schema.analyses.pronunciation,
    })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(and(eq(schema.analyses.sessionId, sessionId), eq(schema.analyses.status, "done")))
    .get();
}

function earlierMetrics(db: Database, language: LanguageCode, startedAt: Date): Metrics[] {
  return db
    .select({ metrics: schema.analyses.metrics })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(
      and(
        eq(schema.analyses.status, "done"),
        eq(schema.sessions.language, language),
        gte(schema.sessions.startedAt, new Date(startedAt.getTime() - baselineDays * dayMs)),
        lt(schema.sessions.startedAt, startedAt),
      ),
    )
    .all()
    .map(({ metrics }) => metrics)
    .filter((metrics) => metrics !== null);
}

function mean(values: readonly number[]): number | null {
  if (values.length === 0) {
    return null;
  }
  return values.reduce((total, value) => total + value, 0) / values.length;
}

export function compareMetrics(current: Metrics, earlier: readonly Metrics[]): Report["metrics"] {
  return metricKeys.flatMap((key) => {
    const value = current[key];
    if (value === null) {
      return [];
    }
    const earlierValues = earlier.map((metrics) => metrics[key]).filter((other) => other !== null);
    return [{ key, value, baseline: mean(earlierValues) }];
  });
}

function mistakesWithSnippets(
  mistakes: Review["mistakes"],
  turnWords: readonly TurnWords[],
): Report["mistakes"] {
  return mistakes.map(({ turn, quote, correction, explanation, severity }) => {
    const words = turnWords.find(({ number }) => number === turn)?.words;
    return {
      quote,
      correction,
      explanation,
      severity,
      snippet: words === undefined ? null : locateQuote(quote, words),
    };
  });
}

export function findReport(db: Database, sessionId: string): Report | undefined {
  const analysis = findDoneAnalysis(db, sessionId);
  if (analysis === undefined) {
    return undefined;
  }
  const { language, settings, startedAt, speakingMs, metrics, review, words, pronunciation } =
    analysis;
  if (speakingMs === null || metrics === null || review === null || words === null) {
    return undefined;
  }
  const earlier = earlierMetrics(db, language, startedAt);
  return {
    sessionId,
    practiceLanguage: language,
    explanationLanguage: settings.explanationLanguage,
    startedAt: startedAt.getTime(),
    speakingMs,
    metrics: compareMetrics(metrics, earlier),
    baselineConversations: earlier.length,
    summary: review.summary,
    contextFeedback: review.contextFeedback,
    strengths: review.strengths,
    nextFocus: review.nextFocus,
    keyIssues: review.keyIssues.map(({ title, why, tip }) => ({ title, why, tip })),
    mistakes: mistakesWithSnippets(review.mistakes, turnsWithWords(db, sessionId, words).turnWords),
    betterPhrasing: review.betterPhrasing.map(({ original, natural, why }) => ({
      original,
      natural,
      why,
    })),
    pronunciation: pronunciationReport(pronunciation),
  };
}
