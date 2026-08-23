import { expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { MetricKey } from "@triolingo/shared/metrics";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Review } from "@triolingo/shared/review";
import type { SessionSummary } from "@triolingo/shared/session";
import { defaultSettings } from "@triolingo/shared/settings";
import { statsSchema } from "@triolingo/shared/stats";
import { eq } from "drizzle-orm";
import { queueAnalysis } from "./analysis/queue";
import { sampleReview } from "./analysis/test-review";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { recordPatterns } from "./learning/patterns";
import { readStats } from "./stats";
import { localHeaders, testApp } from "./test-app";

type Mistake = Review["mistakes"][number];

type SessionOptions = {
  language?: LanguageCode;
  status?: SessionSummary["status"];
  context?: string;
};

const metrics: Record<MetricKey, number | null> = {
  wpm: 112,
  mlr: 4.8,
  midClausePauses: 3.5,
  longPauses: 1.2,
  fillers: 2.4,
  errors: 2,
  mtld: 58,
  wordsPerTurn: 9.5,
  correctSounds: null,
  unreducedVowels: null,
};

const yesterday: Mistake = {
  turn: 1,
  quote: "I have finished it yesterday",
  correction: "I finished it yesterday",
  category: "tense",
  rule: "Present perfect with a finished past time",
  explanation: "Yesterday is over, so the verb needs the past simple.",
  severity: "high",
  patternId: 0,
  patternTitle: "Past simple with a finished time",
};

const lastWeek: Mistake = {
  ...yesterday,
  turn: 2,
  quote: "I have seen him last week",
  correction: "I saw him last week",
};

const ayer: Mistake = {
  ...yesterday,
  quote: "Ayer he comido paella",
  correction: "Ayer comí paella",
  rule: "Preterite for a finished time",
  explanation: "Ayer is over, so the verb takes the preterite: comí.",
  patternTitle: "The preterite with ayer",
};

const finishedOnMonday = { patternId: 1, correctUses: 1, example: "I finished it on Monday." };

const thinkAsSink: PronunciationState = {
  status: "done",
  result: {
    phonesChecked: 20,
    checkedPhones: ["θ", "ɪ", "ŋ", "k"],
    correctPct: 95,
    sounds: [
      {
        expected: "θ",
        heard: "s",
        count: 1,
        examples: [{ word: "think", startMs: 400, endMs: 700 }],
      },
    ],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  },
};

function startSession(
  db: Database,
  startedAt: number,
  { language = "en", status = "ended", context = "" }: SessionOptions = {},
) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language,
      status,
      startedAt: new Date(startedAt),
      settings: { ...defaultSettings, context },
    })
    .run();
  return id;
}

function analyzedConversation(
  db: Database,
  startedAt: number,
  review: Review,
  options?: SessionOptions,
) {
  const id = startSession(db, startedAt, options);
  db.insert(schema.analyses)
    .values({
      sessionId: id,
      status: "done",
      queuedAt: new Date(startedAt),
      speakingMs: 3900,
      metrics,
    })
    .run();
  recordPatterns(db, id, review);
  return id;
}

function reviewWith(mistakes: Mistake[], patternUses: Review["patternUses"] = []): Review {
  return { ...sampleReview, mistakes, patternUses };
}

function example({ quote, correction }: Mistake) {
  return { quote, correction };
}

test("the stats hold the ended conversations of the language oldest first, each with its topic and analysis", () => {
  const db = openDatabase(":memory:");
  const queued = startSession(db, 3000, { context: "  Planning a trip to Rome\n" });
  queueAnalysis(db, queued);
  const unanalyzed = startSession(db, 2000, { context: "   " });
  const done = analyzedConversation(db, 1000, sampleReview, { context: "A job interview" });
  startSession(db, 1500, { status: "live" });
  startSession(db, 2500, { status: "abandoned" });
  analyzedConversation(db, 500, sampleReview, { language: "es" });

  expect(readStats(db, "en").conversations).toEqual([
    {
      id: done,
      startedAt: 1000,
      topic: "A job interview",
      analysis: "done",
      speakingMs: 3900,
      metrics,
    },
    { id: unanalyzed, startedAt: 2000, topic: "", analysis: null, speakingMs: null, metrics: null },
    {
      id: queued,
      startedAt: 3000,
      topic: "Planning a trip to Rome",
      analysis: "queued",
      speakingMs: null,
      metrics: null,
    },
  ]);
});

test("the stats hold each pattern of the language once, with its hits oldest first and its status", () => {
  const db = openDatabase(":memory:");
  const later = analyzedConversation(db, 2000, reviewWith([lastWeek]));
  const earlier = analyzedConversation(db, 1000, reviewWith([yesterday, lastWeek]));
  analyzedConversation(db, 1500, reviewWith([ayer]), { language: "es" });

  expect(readStats(db, "en").patterns).toEqual([
    {
      id: 1,
      title: yesterday.patternTitle,
      rule: yesterday.rule,
      status: "recurring",
      hits: [
        {
          sessionId: earlier,
          startedAt: 1000,
          count: 2,
          examples: [example(yesterday), example(lastWeek)],
        },
        { sessionId: later, startedAt: 2000, count: 1, examples: [example(lastWeek)] },
      ],
    },
  ]);

  analyzedConversation(db, 3000, reviewWith([], [finishedOnMonday]));

  expect(readStats(db, "en").patterns.map(({ status }) => status)).toEqual(["improving"]);
});

test("GET /api/stats responds with the stats of the requested language", async () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday]));
  const spanish = analyzedConversation(db, 2000, reviewWith([ayer]), { language: "es" });
  const app = testApp({ db });

  const response = await app.request("/api/stats?language=es", { headers: localHeaders });

  expect(response.status).toBe(200);
  expect(statsSchema.parse(await response.json())).toMatchObject({
    conversations: [{ id: spanish }],
  });
});

test("GET /api/stats gives the sounds of the stored pronunciation checks", async () => {
  const db = openDatabase(":memory:");
  const id = analyzedConversation(db, 1000, sampleReview);
  db.update(schema.analyses)
    .set({ pronunciation: thinkAsSink })
    .where(eq(schema.analyses.sessionId, id))
    .run();

  const response = await testApp({ db }).request("/api/stats?language=en", {
    headers: localHeaders,
  });

  expect(response.status).toBe(200);
  expect(statsSchema.parse(await response.json()).sounds).toEqual([
    {
      key: "θ>s",
      title: "th as in think sounds like s",
      tip: expect.any(String),
      status: "new",
      hits: [{ sessionId: id, startedAt: 1000, count: 1, examples: [{ word: "think" }] }],
    },
  ]);
});

test("GET /api/stats rejects a missing or unsupported language", async () => {
  const app = testApp();

  const missing = await app.request("/api/stats", { headers: localHeaders });
  const unsupported = await app.request("/api/stats?language=xx", { headers: localHeaders });

  expect(missing.status).toBe(400);
  expect(unsupported.status).toBe(400);
});
