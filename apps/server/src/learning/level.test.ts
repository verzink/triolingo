import { beforeEach, describe, expect, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { SpeakingLevel } from "@triolingo/shared/settings";
import { sampleReview } from "../analysis/test-review";
import type { Database } from "../db/client";
import { addAnalysis, addSession, testDb } from "../db/test-db";
import { latestLevel } from "./level";

type ConversationOptions = {
  startedAt: number;
  queuedAt?: number;
  language?: LanguageCode;
  status?: AnalysisState["status"];
};

let db: Database;

beforeEach(() => {
  db = testDb();
});

function analyzedConversation(
  speakingLevel: SpeakingLevel,
  { startedAt, queuedAt = startedAt, language = "en", status = "done" }: ConversationOptions,
) {
  const id = addSession(db, { language, startedAt: new Date(startedAt) });
  addAnalysis(db, id, {
    status,
    queuedAt: new Date(queuedAt),
    review: { ...sampleReview, speakingLevel },
  });
}

describe("latestLevel", () => {
  test("uses the latest start, not the latest queue time", () => {
    analyzedConversation("B2", { startedAt: 2000, queuedAt: 3000 });
    analyzedConversation("B1", { startedAt: 1000, queuedAt: 4000 });

    expect(latestLevel(db, "en")).toBe("B2");
  });

  test("ignores other languages", () => {
    analyzedConversation("B1", { startedAt: 1000 });
    analyzedConversation("C1", { startedAt: 2000, language: "es" });

    expect(latestLevel(db, "en")).toBe("B1");
    expect(latestLevel(db, "es")).toBe("C1");
  });

  test.each(["queued", "failed"] as const)("ignores a %s analysis", (status) => {
    analyzedConversation("B1", { startedAt: 1000 });
    analyzedConversation("C2", { startedAt: 2000, status });

    expect(latestLevel(db, "en")).toBe("B1");
  });

  test.each([
    ["a language with only failed analyses", "en"],
    ["a language without conversations", "fr"],
  ] as const)("null for %s", (_, language) => {
    analyzedConversation("B2", { startedAt: 1000, status: "failed" });

    expect(latestLevel(db, language)).toBeNull();
  });
});
