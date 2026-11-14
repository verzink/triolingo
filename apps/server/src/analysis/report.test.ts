import { beforeEach, describe, expect, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import type { Database } from "../db/client";
import { type TurnRow, addAnalysis, addSession, addTurns, noMetrics, testDb } from "../db/test-db";
import { compareMetrics, findReport } from "./report";
import { sampleReview } from "./test-review";
import { speech } from "./test-speech";

type Metrics = Record<MetricKey, number | null>;

type ConversationOptions = {
  startedAt?: Date;
  language?: LanguageCode;
  explanationLanguage?: Settings["explanationLanguage"];
  status?: AnalysisState["status"];
  metrics?: Metrics;
  review?: Review;
  pronunciation?: PronunciationState | null;
};

const dayMs = 86_400_000;

const start = new Date("2026-10-14T18:00:00.000Z");

const weekend: TurnRow[] = [
  { speaker: "partner", text: "How was your weekend?", atMs: 0 },
  { speaker: "learner", text: "I go to the beach.", atMs: 3000, startMs: 1000, endMs: 2500 },
  { speaker: "partner", text: "Nice! Did you stay long?", atMs: 4000 },
  { speaker: "learner", text: "I want", atMs: 7200, startMs: 6000, endMs: 6900 },
  { speaker: "learner", text: "to stay more long.", atMs: 9300, startMs: 7500, endMs: 8700 },
];

const heard = [
  ...speech(1000, "I", "go", "to", "the", "beach."),
  ...speech(6000, "um", "I", "want", 600, "to", "stay", "more", "long."),
];

let db: Database;

beforeEach(() => {
  db = testDb();
});

function analyzedConversation({
  startedAt = start,
  language = "en",
  explanationLanguage = "en",
  status = "done",
  metrics = noMetrics,
  review = sampleReview,
  pronunciation = null,
}: ConversationOptions = {}) {
  const id = addSession(db, {
    startedAt,
    language,
    settings: { ...defaultSettings, explanationLanguage },
  });
  addTurns(db, id, weekend);
  addAnalysis(db, id, {
    status,
    queuedAt: startedAt,
    speakingMs: 3900,
    metrics,
    review,
    words: heard,
    pronunciation,
  });
  return id;
}

function daysFromStart(days: number) {
  return new Date(start.getTime() + days * dayMs);
}

function pace(wpm: number): Metrics {
  return { ...noMetrics, wpm };
}

describe("compareMetrics", () => {
  test("pairs metrics with the mean of the earlier ones", () => {
    const current = { ...noMetrics, wpm: 110, mlr: 4.2, longPauses: 1.5, mtld: 48, errors: 3 };
    const earlier = [
      { ...noMetrics, wpm: 100, mlr: 4, fillers: 2, errors: 5 },
      { ...noMetrics, wpm: 130, fillers: 6, errors: 2 },
    ];

    expect(compareMetrics(current, earlier)).toEqual([
      { key: "wpm", value: 110, baseline: 115 },
      { key: "mlr", value: 4.2, baseline: 4 },
      { key: "longPauses", value: 1.5, baseline: null },
      { key: "errors", value: 3, baseline: 3.5 },
      { key: "mtld", value: 48, baseline: null },
    ]);
  });
});

describe("findReport", () => {
  test.each([
    ["an unknown conversation", () => crypto.randomUUID()],
    ["a conversation without an analysis", () => addSession(db, { startedAt: start })],
    ["an analysis that isn't done", () => analyzedConversation({ status: "reviewing" })],
  ])("undefined for %s", (_, makeId) => {
    expect(findReport(db, makeId())).toBeUndefined();
  });

  test("builds the report from a done analysis", () => {
    analyzedConversation({
      startedAt: daysFromStart(-2),
      metrics: { ...noMetrics, wpm: 120, mlr: 4, mtld: 52 },
    });
    const id = analyzedConversation({
      explanationLanguage: "uk",
      metrics: { ...noMetrics, wpm: 154, mlr: 3.3, errors: 20 },
      pronunciation: { status: "pending" },
    });

    expect(findReport(db, id)).toEqual({
      sessionId: id,
      practiceLanguage: "en",
      explanationLanguage: "uk",
      startedAt: start.getTime(),
      speakingMs: 3900,
      metrics: [
        { key: "wpm", value: 154, baseline: 120 },
        { key: "mlr", value: 3.3, baseline: 4 },
        { key: "errors", value: 20, baseline: null },
      ],
      baselineConversations: 1,
      summary: sampleReview.summary,
      contextFeedback: sampleReview.contextFeedback,
      strengths: sampleReview.strengths,
      nextFocus: sampleReview.nextFocus,
      keyIssues: sampleReview.keyIssues.map(({ title, why, tip }) => ({ title, why, tip })),
      mistakes: [
        {
          quote: "I go to the beach",
          correction: "I went to the beach",
          explanation: "The weekend is over, so the verb needs the past simple: go becomes went.",
          severity: "high",
          snippet: { startMs: 850, endMs: 2650 },
        },
        {
          quote: "stay more long",
          correction: "stay longer",
          explanation: "Short adjectives add -er instead of taking more: longer, warmer, cheaper.",
          severity: "medium",
          snippet: null,
        },
      ],
      betterPhrasing: sampleReview.betterPhrasing.map(({ original, natural, why }) => ({
        original,
        natural,
        why,
      })),
      pronunciation: { status: "pending" },
    });
  });

  test("the baseline covers 14 days of same-language done conversations", () => {
    analyzedConversation({ startedAt: daysFromStart(-1), metrics: pace(120) });
    analyzedConversation({ startedAt: daysFromStart(-13), metrics: pace(140) });
    analyzedConversation({ startedAt: daysFromStart(-15), metrics: pace(60) });
    analyzedConversation({ startedAt: daysFromStart(1), metrics: pace(60) });
    analyzedConversation({ startedAt: daysFromStart(-2), language: "fr", metrics: pace(60) });
    analyzedConversation({ startedAt: daysFromStart(-3), status: "failed", metrics: pace(60) });
    const id = analyzedConversation({ metrics: pace(100) });

    expect(findReport(db, id)).toMatchObject({
      metrics: [{ key: "wpm", value: 100, baseline: 130 }],
      baselineConversations: 2,
    });
  });
});
