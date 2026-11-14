import { beforeEach, describe, expect, test } from "bun:test";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings } from "@triolingo/shared/settings";
import { queueAnalysis } from "./analysis/queue";
import { sampleReview } from "./analysis/test-review";
import type { Database } from "./db/client";
import { addAnalysis, addSession, noMetrics, testDb } from "./db/test-db";
import { recordPatterns } from "./learning/patterns";
import { example, lastWeek, reviewWith, yesterday } from "./learning/test-mistakes";
import { readStats } from "./stats";
import { get, testApp } from "./test-app";

type SessionFields = Parameters<typeof addSession>[1];

const metrics = { ...noMetrics, wpm: 112, errors: 2 };

let db: Database;

beforeEach(() => {
  db = testDb();
});

function startSession(startedAt: number, fields: SessionFields = {}) {
  return addSession(db, { startedAt: new Date(startedAt), ...fields });
}

function analyzed(startedAt: number, review: Review = sampleReview, fields: SessionFields = {}) {
  const id = startSession(startedAt, fields);
  addAnalysis(db, id, { queuedAt: new Date(startedAt), speakingMs: 3900, metrics });
  recordPatterns(db, id, review);
  return id;
}

describe("readStats", () => {
  describe("conversations", () => {
    test("oldest first, with their analysis", () => {
      const queued = startSession(3000);
      queueAnalysis(db, queued);
      const unanalyzed = startSession(2000);
      const done = analyzed(1000);
      const bare = { topic: "", speakingMs: null, metrics: null };

      expect(readStats(db, "en").conversations).toEqual([
        { id: done, startedAt: 1000, topic: "", analysis: "done", speakingMs: 3900, metrics },
        { id: unanalyzed, startedAt: 2000, analysis: null, ...bare },
        { id: queued, startedAt: 3000, analysis: "queued", ...bare },
      ]);
    });

    test("only ended conversations in the language", () => {
      const ended = startSession(1000);
      startSession(1500, { status: "live" });
      startSession(2500, { status: "abandoned" });
      startSession(500, { language: "es" });

      expect(readStats(db, "en").conversations.map(({ id }) => id)).toEqual([ended]);
    });

    test.each([
      ["  Planning a trip to Rome\n", "Planning a trip to Rome"],
      ["   ", ""],
    ])("topic from the context %j", (context, topic) => {
      startSession(1000, { settings: { ...defaultSettings, context } });

      const [conversation] = readStats(db, "en").conversations;

      expect(conversation?.topic).toBe(topic);
    });
  });

  describe("patterns", () => {
    test("hits come oldest first", () => {
      const later = analyzed(2000, reviewWith([lastWeek]));
      const earlier = analyzed(1000, reviewWith([yesterday, lastWeek]));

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
    });
  });
});

describe("GET /api/stats", () => {
  test.each(["/api/stats", "/api/stats?language=xx"])("400 for %s", async (path) => {
    const response = await get(testApp({ db }), path);

    expect(response.status).toBe(400);
  });
});
