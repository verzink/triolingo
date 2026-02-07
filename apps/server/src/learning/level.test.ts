import { expect, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import { type SpeakingLevel, defaultSettings } from "@triolingo/shared/settings";
import { sampleReview } from "../analysis/test-review";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { latestLevel } from "./level";

type ConversationOptions = {
  startedAt: number;
  queuedAt?: number;
  language?: LanguageCode;
  status?: AnalysisState["status"];
};

function analyzedConversation(
  db: Database,
  speakingLevel: SpeakingLevel,
  { startedAt, queuedAt = startedAt, language = "en", status = "done" }: ConversationOptions,
) {
  const sessionId = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id: sessionId,
      language,
      status: "ended",
      startedAt: new Date(startedAt),
      settings: defaultSettings,
    })
    .run();
  db.insert(schema.analyses)
    .values({
      sessionId,
      status,
      queuedAt: new Date(queuedAt),
      review: { ...sampleReview, speakingLevel },
    })
    .run();
}

test("the conversation that started last gives the level, even when its analysis was stored and queued first", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, "B2", { startedAt: 2000, queuedAt: 3000 });
  analyzedConversation(db, "B1", { startedAt: 1000, queuedAt: 4000 });

  expect(latestLevel(db, "en")).toBe("B2");
});

test("conversations in other languages and analyses that aren't done are ignored", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, "B1", { startedAt: 1000 });
  analyzedConversation(db, "C1", { startedAt: 2000, language: "es" });
  analyzedConversation(db, "C2", { startedAt: 3000, status: "queued" });
  analyzedConversation(db, "A2", { startedAt: 4000, status: "failed" });

  expect(latestLevel(db, "en")).toBe("B1");
  expect(latestLevel(db, "es")).toBe("C1");
});

test("without a done analysis in the language there is no level", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, "B2", { startedAt: 1000, status: "failed" });

  expect(latestLevel(db, "en")).toBeNull();
  expect(latestLevel(db, "fr")).toBeNull();
});
