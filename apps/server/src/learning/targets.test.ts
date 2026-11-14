import { beforeEach, describe, expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import type { Database } from "../db/client";
import { addAnalysis, addSession, testDb } from "../db/test-db";
import { recordPatterns } from "./patterns";
import {
  articles,
  finishedOnMonday,
  onTheBus,
  patternNote,
  reviewWith,
  yesterday,
} from "./test-mistakes";
import { chooseTargets } from "./targets";

let db: Database;

beforeEach(() => {
  db = testDb();
});

function analyzedConversation(startedAt: number, review: Review, language: LanguageCode = "en") {
  const id = addSession(db, { language, startedAt: new Date(startedAt) });
  addAnalysis(db, id, { queuedAt: new Date(startedAt) });
  recordPatterns(db, id, review);
}

describe("chooseTargets", () => {
  test("recurring, then improving, then new, two at most", () => {
    analyzedConversation(1000, reviewWith([yesterday, articles]));
    analyzedConversation(2000, reviewWith([yesterday]));
    analyzedConversation(3000, reviewWith([yesterday, articles]));
    analyzedConversation(4000, reviewWith([onTheBus], [finishedOnMonday]));

    expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
  });

  test("breaks status ties by spread, then recency", () => {
    analyzedConversation(1000, reviewWith([yesterday, articles, onTheBus]));
    analyzedConversation(2000, reviewWith([yesterday]));
    analyzedConversation(3000, reviewWith([yesterday]));
    analyzedConversation(4000, reviewWith([onTheBus]));
    analyzedConversation(5000, reviewWith([articles]));

    expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday), patternNote(2, articles)]);
  });

  test("within one conversation, more mistakes come first", () => {
    const lastWeek = { ...yesterday, turn: 3, quote: "I have seen him last week" };
    analyzedConversation(1000, reviewWith([yesterday, articles, lastWeek, onTheBus]));

    expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday), patternNote(3, onTheBus)]);
  });

  test("a full tie goes to the newest pattern", () => {
    analyzedConversation(1000, reviewWith([yesterday, articles]));

    expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
  });

  test("zero correct uses don't make a pattern improving", () => {
    const unused = { patternId: 1, correctUses: 0, example: "" };
    analyzedConversation(1000, reviewWith([yesterday]));
    analyzedConversation(2000, reviewWith([articles], [unused]));

    expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
  });

  describe("mastery", () => {
    test("a mastered pattern is no longer a target", () => {
      analyzedConversation(1000, reviewWith([yesterday]));
      analyzedConversation(2000, reviewWith([], [finishedOnMonday]));
      analyzedConversation(3000, reviewWith([], [finishedOnMonday]));
      analyzedConversation(4000, reviewWith([]));

      expect(chooseTargets(db, "en")).toEqual([]);
    });

    test("counts only done conversations in the same language", () => {
      analyzedConversation(1000, reviewWith([yesterday]));
      analyzedConversation(2000, reviewWith([], [finishedOnMonday]));
      analyzedConversation(3000, reviewWith([], [finishedOnMonday]));
      analyzedConversation(4000, reviewWith([]), "es");
      addAnalysis(db, addSession(db, { startedAt: new Date(5000) }), { status: "failed" });

      expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday)]);
    });
  });
});
