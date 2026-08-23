import { expect, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { compareMetrics, findReport } from "./report";
import { sampleReview } from "./test-review";
import { speech } from "./test-speech";

type Metrics = Record<MetricKey, number | null>;

type TurnRow = Omit<typeof schema.turns.$inferInsert, "sessionId">;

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

const noMetrics: Metrics = {
  wpm: null,
  mlr: null,
  midClausePauses: null,
  longPauses: null,
  fillers: null,
  errors: null,
  mtld: null,
  wordsPerTurn: null,
  correctSounds: null,
  unreducedVowels: null,
};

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

const pastTense: Review["mistakes"][number] = {
  turn: 1,
  quote: "I go to the beach",
  correction: "I went to the beach",
  category: "tense",
  rule: "Past simple",
  explanation: "The weekend is over, so the verb needs the past simple.",
  severity: "high",
  patternId: 0,
  patternTitle: "Past tense for finished events",
};

function startSession(
  db: Database,
  startedAt: Date,
  language: LanguageCode = "en",
  settings: Settings = defaultSettings,
) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions).values({ id, language, status: "ended", startedAt, settings }).run();
  return id;
}

function analyzedConversation(
  db: Database,
  {
    startedAt = start,
    language = "en",
    explanationLanguage = "en",
    status = "done",
    metrics = noMetrics,
    review = sampleReview,
    pronunciation = null,
  }: ConversationOptions = {},
) {
  const id = startSession(db, startedAt, language, { ...defaultSettings, explanationLanguage });
  db.insert(schema.turns)
    .values(weekend.map((turn) => ({ ...turn, sessionId: id })))
    .run();
  db.insert(schema.analyses)
    .values({
      sessionId: id,
      status,
      queuedAt: startedAt,
      speakingMs: 3900,
      metrics,
      review,
      words: heard,
      pronunciation,
    })
    .run();
  return id;
}

function daysFromStart(days: number) {
  return new Date(start.getTime() + days * dayMs);
}

function pace(wpm: number): Metrics {
  return { ...noMetrics, wpm };
}

test("compareMetrics pairs every metric the conversation has with the mean of the earlier values, in metricKeys order", () => {
  const current: Metrics = {
    wpm: 110,
    mlr: 4.2,
    midClausePauses: null,
    longPauses: 1.5,
    fillers: null,
    mtld: 48,
    wordsPerTurn: 6,
    errors: 3,
    correctSounds: null,
    unreducedVowels: null,
  };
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
    { key: "wordsPerTurn", value: 6, baseline: null },
  ]);
});

test("there is no report for an unknown conversation, one without an analysis or one whose analysis isn't done", () => {
  const db = openDatabase(":memory:");
  const unanalyzed = startSession(db, start);
  const reviewing = analyzedConversation(db, { status: "reviewing" });

  expect(findReport(db, crypto.randomUUID())).toBeUndefined();
  expect(findReport(db, unanalyzed)).toBeUndefined();
  expect(findReport(db, reviewing)).toBeUndefined();
});

test("a done analysis gives the conversation, its metrics against the baseline and the review as the learner sees it", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, {
    startedAt: daysFromStart(-2),
    metrics: { ...noMetrics, wpm: 120, mlr: 4, mtld: 52 },
  });
  const id = analyzedConversation(db, {
    explanationLanguage: "uk",
    metrics: { ...noMetrics, wpm: 154, mlr: 3.3, errors: 20 },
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
    pronunciation: null,
  });
});

test("the baseline averages the done conversations in the same language from the 14 days before", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, { startedAt: daysFromStart(-1), metrics: pace(120) });
  analyzedConversation(db, { startedAt: daysFromStart(-13), metrics: pace(140) });
  analyzedConversation(db, { startedAt: daysFromStart(-15), metrics: pace(60) });
  analyzedConversation(db, { startedAt: daysFromStart(1), metrics: pace(60) });
  analyzedConversation(db, { startedAt: daysFromStart(-2), language: "fr", metrics: pace(60) });
  analyzedConversation(db, { startedAt: daysFromStart(-3), status: "failed", metrics: pace(60) });
  const id = analyzedConversation(db, { metrics: pace(100) });

  expect(findReport(db, id)).toMatchObject({
    metrics: [{ key: "wpm", value: 100, baseline: 130 }],
    baselineConversations: 2,
  });
});

test("a mistake's snippet spans its quote in the learner turn it names, with merged turns counted once", () => {
  const db = openDatabase(":memory:");
  const mistakes = [
    { ...pastTense, turn: 1, quote: "I go to the beach" },
    { ...pastTense, turn: 2, quote: "I want to stay more long" },
    { ...pastTense, turn: 3, quote: "stay more long" },
    { ...pastTense, turn: 1, quote: "stay more long" },
  ];
  const id = analyzedConversation(db, { review: { ...sampleReview, mistakes } });

  expect(findReport(db, id)?.mistakes.map(({ snippet }) => snippet)).toEqual([
    { startMs: 850, endMs: 2650 },
    { startMs: 6150, endMs: 8850 },
    null,
    null,
  ]);
});

test("the report shows the conversation's stored pronunciation check", () => {
  const db = openDatabase(":memory:");
  const pending = analyzedConversation(db, { pronunciation: { status: "pending" } });
  const done = analyzedConversation(db, {
    pronunciation: {
      status: "done",
      result: {
        phonesChecked: 24,
        checkedPhones: ["ð", "ɛ", "n", "s"],
        correctPct: 95.8,
        sounds: [
          {
            expected: "ð",
            heard: "d",
            count: 1,
            examples: [{ word: "the", startMs: 1900, endMs: 2200 }],
          },
        ],
        unreduced: [],
        unreducedWords: 0,
        unclear: [],
      },
    },
  });

  expect(findReport(db, pending)?.pronunciation).toEqual({ status: "pending" });
  expect(findReport(db, done)?.pronunciation).toMatchObject({
    status: "done",
    sounds: [
      {
        title: "th as in this sounds like d",
        examples: [{ word: "the", snippet: { startMs: 1750, endMs: 2350 } }],
      },
    ],
  });
});
