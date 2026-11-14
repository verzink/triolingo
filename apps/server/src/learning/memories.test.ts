import { beforeEach, describe, expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings } from "@triolingo/shared/settings";
import { asc } from "drizzle-orm";
import { sampleReview } from "../analysis/test-review";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { addSession, testDb } from "../db/test-db";
import { knownFacts, recentMemories, saveMemories } from "./memories";

type SessionOptions = { language?: LanguageCode; startedAt?: Date; memory?: boolean };

const monday = new Date("2026-10-05T09:30:00.000Z");
const tuesday = new Date("2026-10-06T18:00:00.000Z");

let db: Database;

beforeEach(() => {
  db = testDb();
});

function startSession({
  language = "en",
  startedAt = new Date(),
  memory = true,
}: SessionOptions = {}) {
  return addSession(db, { language, startedAt, settings: { ...defaultSettings, memory } });
}

function reviewWith(learnerFacts: string[], conversationGist = ""): Review {
  return { ...sampleReview, learnerFacts, conversationGist };
}

function storedMemories() {
  return db
    .select({
      sessionId: schema.memories.sessionId,
      kind: schema.memories.kind,
      text: schema.memories.text,
    })
    .from(schema.memories)
    .orderBy(asc(schema.memories.id))
    .all();
}

describe("saveMemories", () => {
  test("keeps trimmed facts and the gist, dated by the start", () => {
    const sessionId = startSession({ language: "es", startedAt: monday });
    const review = reviewWith(["  Is a nurse.\n", " ", "Has a cat."], " About their cat.\n");

    saveMemories(db, sessionId, review);

    expect(db.select().from(schema.memories).all()).toMatchObject([
      { sessionId, language: "es", kind: "fact", text: "Is a nurse.", createdAt: monday },
      { kind: "fact", text: "Has a cat." },
      { kind: "gist", text: "About their cat." },
    ]);
  });

  test("saves nothing for blank facts and a blank gist", () => {
    saveMemories(db, startSession(), reviewWith([" "], " \n"));

    expect(storedMemories()).toEqual([]);
  });

  test("saving again replaces the earlier memories", () => {
    const sessionId = startSession();
    saveMemories(db, sessionId, reviewWith(["Works as a nurse."], "They talked about work."));

    saveMemories(db, sessionId, reviewWith(["Works nights at a hospital."]));

    expect(storedMemories()).toEqual([
      { sessionId, kind: "fact", text: "Works nights at a hospital." },
    ]);
  });

  test.each([
    ["a conversation with memory off", () => startSession({ memory: false })],
    ["an unknown conversation", () => crypto.randomUUID()],
  ])("saves nothing for %s", (_, makeId) => {
    saveMemories(db, makeId(), sampleReview);

    expect(storedMemories()).toEqual([]);
  });
});

describe("recentMemories", () => {
  test("the 20 newest of the language", () => {
    const facts = Array.from({ length: 21 }, (_, index) => `Fact ${index + 1}`);
    saveMemories(db, startSession(), reviewWith(facts));
    saveMemories(db, startSession({ language: "es" }), reviewWith(["Un fait récent."]));

    expect(recentMemories(db, defaultSettings)).toEqual(facts.slice(1).toReversed());
  });

  test("none when memory is off", () => {
    saveMemories(db, startSession(), reviewWith(["Is a nurse."]));

    expect(recentMemories(db, { ...defaultSettings, memory: false })).toEqual([]);
  });
});

describe("knownFacts", () => {
  test("the 25 latest facts of other conversations, oldest first", () => {
    const older = startSession({ startedAt: monday });
    const newer = startSession({ startedAt: tuesday });
    const current = startSession();
    const facts = Array.from({ length: 25 }, (_, index) => `Fact ${index + 1}`);
    saveMemories(db, newer, reviewWith(facts, "They talked about work."));
    saveMemories(db, older, reviewWith(["An older fact."]));
    saveMemories(db, startSession({ language: "es" }), reviewWith(["Es profesora."]));
    saveMemories(db, current, reviewWith(["Plays the guitar."]));

    expect(knownFacts(db, current)).toEqual(facts);
  });

  test.each([
    ["a conversation with memory off", () => startSession({ memory: false })],
    ["an unknown conversation", () => crypto.randomUUID()],
  ])("returns none for %s", (_, makeId) => {
    saveMemories(db, startSession(), sampleReview);

    expect(knownFacts(db, makeId())).toEqual([]);
  });
});
