import { expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings } from "@triolingo/shared/settings";
import { asc, eq } from "drizzle-orm";
import { sampleReview } from "../analysis/test-review";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { knownFacts, saveMemories } from "./memories";

type SessionOptions = { language?: LanguageCode; startedAt?: Date; memory?: boolean };

const monday = new Date("2026-10-05T09:30:00.000Z");
const tuesday = new Date("2026-10-06T18:00:00.000Z");

function startSession(
  db: Database,
  { language = "en", startedAt = new Date(), memory = true }: SessionOptions = {},
) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({ id, language, status: "ended", startedAt, settings: { ...defaultSettings, memory } })
    .run();
  return id;
}

function reviewWith(learnerFacts: string[], conversationGist = ""): Review {
  return { ...sampleReview, learnerFacts, conversationGist };
}

function storedMemories(db: Database) {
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

test("saving keeps the trimmed facts and gist, dated by the conversation's start, and skips blank ones", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db, { language: "es", startedAt: monday });
  const quiet = startSession(db);
  const review = reviewWith(["  Is a nurse.\n", " ", "Has a cat."], " About their cat.\n");

  saveMemories(db, sessionId, review);
  saveMemories(db, quiet, reviewWith([], " \n"));

  expect(db.select().from(schema.memories).all()).toEqual([
    { id: 1, sessionId, language: "es", kind: "fact", text: "Is a nurse.", createdAt: monday },
    { id: 2, sessionId, language: "es", kind: "fact", text: "Has a cat.", createdAt: monday },
    { id: 3, sessionId, language: "es", kind: "gist", text: "About their cat.", createdAt: monday },
  ]);
});

test("saving a conversation again replaces its memories and leaves other conversations' memories alone", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  saveMemories(db, first, reviewWith(["Works as a nurse."], "They talked about a night shift."));
  saveMemories(db, second, reviewWith(["Has two cats."]));

  saveMemories(db, first, reviewWith(["Works nights at a hospital."]));

  expect(storedMemories(db)).toEqual([
    { sessionId: second, kind: "fact", text: "Has two cats." },
    { sessionId: first, kind: "fact", text: "Works nights at a hospital." },
  ]);
});

test("nothing is saved for a conversation with memory off or one that doesn't exist", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db, { memory: false });

  saveMemories(db, sessionId, sampleReview);
  saveMemories(db, crypto.randomUUID(), sampleReview);

  expect(storedMemories(db)).toEqual([]);
});

test("known facts are the language's facts from other conversations, deleted ones included, without gists", () => {
  const db = openDatabase(":memory:");
  const deleted = startSession(db, { startedAt: monday });
  const earlier = startSession(db, { startedAt: tuesday });
  const spanish = startSession(db, { language: "es" });
  const current = startSession(db);
  saveMemories(db, deleted, reviewWith(["Has a sister in Madrid."], "They talked about family."));
  saveMemories(db, earlier, reviewWith(["Works as a nurse."], "They talked about work."));
  saveMemories(db, spanish, reviewWith(["Is learning to cook paella."]));
  saveMemories(db, current, reviewWith(["Plays the guitar."]));
  db.delete(schema.sessions).where(eq(schema.sessions.id, deleted)).run();

  expect(knownFacts(db, current)).toEqual(["Has a sister in Madrid.", "Works as a nurse."]);
});

test("known facts are the 25 latest by conversation date, oldest first", () => {
  const db = openDatabase(":memory:");
  const older = startSession(db, { startedAt: monday });
  const newer = startSession(db, { startedAt: tuesday });
  const current = startSession(db);
  const facts = Array.from({ length: 25 }, (_, index) => `Fact ${index + 1}`);
  saveMemories(db, newer, reviewWith(facts));
  saveMemories(db, older, reviewWith(["An older fact."]));

  expect(knownFacts(db, current)).toEqual(facts);
});

test("a conversation with memory off, or one that doesn't exist, knows no facts", () => {
  const db = openDatabase(":memory:");
  const earlier = startSession(db);
  const current = startSession(db, { memory: false });
  saveMemories(db, earlier, sampleReview);

  expect(knownFacts(db, current)).toEqual([]);
  expect(knownFacts(db, crypto.randomUUID())).toEqual([]);
});
