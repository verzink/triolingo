import { expect, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings } from "@triolingo/shared/settings";
import { sampleReview } from "../analysis/test-review";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { recordPatterns } from "./patterns";
import { chooseTargets } from "./targets";

type Mistake = Review["mistakes"][number];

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

const articles: Mistake = {
  turn: 2,
  quote: "I bought car",
  correction: "I bought a car",
  category: "articles",
  rule: "Article before a singular countable noun",
  explanation: "A singular countable noun needs a or the in front of it.",
  severity: "medium",
  patternId: 0,
  patternTitle: "Articles with countable nouns",
};

const onTheBus: Mistake = {
  ...articles,
  quote: "I came in the bus",
  correction: "I came on the bus",
  category: "prepositions",
  rule: "On with buses and trains",
  explanation: "You travel on a bus or a train, not in it.",
  patternTitle: "Prepositions with transport",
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

function startSession(
  db: Database,
  startedAt: number,
  language: LanguageCode,
  analysis: AnalysisState["status"],
) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language,
      status: "ended",
      startedAt: new Date(startedAt),
      settings: defaultSettings,
    })
    .run();
  db.insert(schema.analyses)
    .values({ sessionId: id, status: analysis, queuedAt: new Date(startedAt) })
    .run();
  return id;
}

function analyzedConversation(
  db: Database,
  startedAt: number,
  review: Review,
  language: LanguageCode = "en",
) {
  recordPatterns(db, startSession(db, startedAt, language, "done"), review);
}

function reviewWith(mistakes: Mistake[], patternUses: Review["patternUses"] = []): Review {
  return { ...sampleReview, mistakes, patternUses };
}

function patternNote(id: number, { patternTitle, rule }: Mistake) {
  return { id, title: patternTitle, rule };
}

test("practice targets are recurring patterns first, then improving ones, then new ones, two at most", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday, articles]));
  analyzedConversation(db, 2000, reviewWith([yesterday]));
  analyzedConversation(db, 3000, reviewWith([yesterday, articles]));
  analyzedConversation(db, 4000, reviewWith([onTheBus], [finishedOnMonday]));

  expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
});

test("among patterns with the same status, those with mistakes in more conversations come first, then those with the latest mistake", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday, articles, onTheBus]));
  analyzedConversation(db, 2000, reviewWith([yesterday]));
  analyzedConversation(db, 3000, reviewWith([yesterday]));
  analyzedConversation(db, 4000, reviewWith([onTheBus]));
  analyzedConversation(db, 5000, reviewWith([articles]));

  expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday), patternNote(2, articles)]);
});

test("within one conversation, the pattern with more mistakes comes first", () => {
  const db = openDatabase(":memory:");
  const lastWeek = { ...yesterday, turn: 3, quote: "I have seen him last week" };
  analyzedConversation(db, 1000, reviewWith([yesterday, articles, lastWeek, onTheBus]));

  expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday), patternNote(3, onTheBus)]);
});

test("patterns that tie on status and mistakes come newest first", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday, articles]));

  expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
});

test("a review counting no correct uses of a pattern doesn't make it improving", () => {
  const db = openDatabase(":memory:");
  const unused = { patternId: 1, correctUses: 0, example: "" };
  analyzedConversation(db, 1000, reviewWith([yesterday]));
  analyzedConversation(db, 2000, reviewWith([articles], [unused]));

  expect(chooseTargets(db, "en")).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
});

test("practice targets come only from the patterns of the practice language", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday]));
  analyzedConversation(db, 2000, reviewWith([ayer]), "es");
  analyzedConversation(db, 3000, reviewWith([ayer]), "es");

  expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday)]);
  expect(chooseTargets(db, "es")).toEqual([patternNote(2, ayer)]);
  expect(chooseTargets(db, "fr")).toEqual([]);
});

test("only done conversations in the same language count towards mastery, and a mastered pattern is no longer a target", () => {
  const db = openDatabase(":memory:");
  analyzedConversation(db, 1000, reviewWith([yesterday]));
  analyzedConversation(db, 2000, reviewWith([], [finishedOnMonday]));
  analyzedConversation(db, 3000, reviewWith([], [finishedOnMonday]));
  analyzedConversation(db, 4000, reviewWith([]), "es");
  startSession(db, 5000, "en", "failed");

  expect(chooseTargets(db, "en")).toEqual([patternNote(1, yesterday)]);

  analyzedConversation(db, 6000, reviewWith([]));

  expect(chooseTargets(db, "en")).toEqual([]);
});
