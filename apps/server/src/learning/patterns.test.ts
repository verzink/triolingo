import { expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { Review } from "@triolingo/shared/review";
import { defaultSettings } from "@triolingo/shared/settings";
import { asc, eq } from "drizzle-orm";
import { sampleReview } from "../analysis/test-review";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { knownPatterns, recordPatterns } from "./patterns";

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
};

const articles: Mistake = {
  turn: 3,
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

const veryMuch: Mistake = {
  ...articles,
  quote: "I like very much coffee",
  correction: "I like coffee very much",
  category: "wordOrder",
  rule: "Very much after the object",
  explanation: "Very much comes after the thing you like, not before it.",
  patternTitle: "Where very much goes",
};

function startSession(db: Database, language: LanguageCode = "en", startedAt = Date.now()) {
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
  return id;
}

function reviewWith(mistakes: Mistake[], patternUses: Review["patternUses"] = []): Review {
  return { ...sampleReview, mistakes, patternUses };
}

function example({ quote, correction }: Mistake) {
  return { quote, correction };
}

function patternNote(id: number, { patternTitle, rule }: Mistake) {
  return { id, title: patternTitle, rule };
}

function patternTitles(db: Database) {
  return db
    .select({ id: schema.patterns.id, title: schema.patterns.title })
    .from(schema.patterns)
    .orderBy(asc(schema.patterns.id))
    .all();
}

function hitsOf(db: Database, sessionId: string) {
  return db
    .select({
      patternId: schema.patternHits.patternId,
      count: schema.patternHits.count,
      examples: schema.patternHits.examples,
    })
    .from(schema.patternHits)
    .where(eq(schema.patternHits.sessionId, sessionId))
    .orderBy(asc(schema.patternHits.patternId))
    .all();
}

test("the same mistake in two conversations becomes one pattern hit by both", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  const byId = { ...lastWeek, patternId: 1, patternTitle: "", rule: "Past simple for last week" };

  recordPatterns(db, first, reviewWith([yesterday, lastWeek]));
  recordPatterns(db, second, reviewWith([byId]));

  expect(patternTitles(db)).toEqual([{ id: 1, title: yesterday.patternTitle }]);
  expect(hitsOf(db, first)).toEqual([
    { patternId: 1, count: 2, examples: [example(yesterday), example(lastWeek)] },
  ]);
  expect(hitsOf(db, second)).toEqual([{ patternId: 1, count: 1, examples: [example(byId)] }]);
});

test("recording a conversation again with the same review keeps a single hit", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);

  recordPatterns(db, sessionId, reviewWith([yesterday]));
  recordPatterns(db, sessionId, reviewWith([yesterday]));

  expect(patternTitles(db)).toEqual([{ id: 1, title: yesterday.patternTitle }]);
  expect(hitsOf(db, sessionId)).toEqual([
    { patternId: 1, count: 1, examples: [example(yesterday)] },
  ]);
});

test("recording a conversation again drops the pattern only its earlier review produced", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);

  recordPatterns(db, sessionId, reviewWith([yesterday]));
  recordPatterns(db, sessionId, reviewWith([articles]));

  expect(patternTitles(db)).toEqual([{ id: 2, title: articles.patternTitle }]);
  expect(hitsOf(db, sessionId)).toEqual([
    { patternId: 2, count: 1, examples: [example(articles)] },
  ]);
});

test("new mistakes with id 0 or an unknown id and the same rule share one pattern", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);
  const retitled = { ...lastWeek, patternTitle: "Finished times take the past simple" };

  recordPatterns(db, sessionId, reviewWith([{ ...yesterday, patternId: 999 }, articles, retitled]));

  expect(patternTitles(db)).toEqual([
    { id: 1, title: yesterday.patternTitle },
    { id: 2, title: articles.patternTitle },
  ]);
  expect(hitsOf(db, sessionId)).toEqual([
    { patternId: 1, count: 2, examples: [example(yesterday), example(retitled)] },
    { patternId: 2, count: 1, examples: [example(articles)] },
  ]);
});

test("new mistakes with the same title but different rules share one pattern", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);
  const teacher = {
    ...articles,
    quote: "She is teacher",
    correction: "She is a teacher",
    rule: "Missing article before a job",
  };

  recordPatterns(db, sessionId, reviewWith([articles, teacher]));

  expect(db.select({ rule: schema.patterns.rule }).from(schema.patterns).all()).toEqual([
    { rule: articles.rule },
  ]);
  expect(hitsOf(db, sessionId)).toEqual([
    { patternId: 1, count: 2, examples: [example(articles), example(teacher)] },
  ]);
});

test("a new mistake joins an existing pattern with the same rule, whatever its title, case or spacing", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  const reworded = {
    ...lastWeek,
    patternTitle: "Finished times take the past simple",
    rule: "  present PERFECT with a finished\tpast time ",
  };

  recordPatterns(db, first, reviewWith([yesterday]));
  recordPatterns(db, second, reviewWith([reworded]));

  expect(patternTitles(db)).toEqual([{ id: 1, title: yesterday.patternTitle }]);
  expect(hitsOf(db, second)).toEqual([{ patternId: 1, count: 1, examples: [example(reworded)] }]);
});

test("a new mistake whose rule is an existing pattern's title joins that pattern", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  const ruleAsTitle = {
    ...lastWeek,
    patternTitle: "Tenses with time words",
    rule: yesterday.patternTitle,
  };

  recordPatterns(db, first, reviewWith([yesterday]));
  recordPatterns(db, second, reviewWith([ruleAsTitle]));

  expect(patternTitles(db)).toEqual([{ id: 1, title: yesterday.patternTitle }]);
  expect(hitsOf(db, second)).toEqual([
    { patternId: 1, count: 1, examples: [example(ruleAsTitle)] },
  ]);
});

test("a new pattern takes the trimmed title, or the rule when the title is blank", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);

  recordPatterns(
    db,
    sessionId,
    reviewWith([
      { ...yesterday, patternTitle: "  Past simple with a finished time\n" },
      { ...articles, patternTitle: " " },
    ]),
  );

  expect(patternTitles(db)).toEqual([
    { id: 1, title: "Past simple with a finished time" },
    { id: 2, title: articles.rule },
  ]);
});

test("new mistakes with blank rules don't share a pattern unless their titles match", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);

  recordPatterns(
    db,
    sessionId,
    reviewWith([
      { ...articles, rule: " " },
      { ...onTheBus, rule: "" },
    ]),
  );

  expect(patternTitles(db)).toEqual([
    { id: 1, title: articles.patternTitle },
    { id: 2, title: onTheBus.patternTitle },
  ]);
});

test("a Spanish conversation doesn't hit an English pattern, even by its id", () => {
  const db = openDatabase(":memory:");
  const english = startSession(db);
  const spanish = startSession(db, "es");

  recordPatterns(db, english, reviewWith([yesterday]));
  recordPatterns(db, spanish, reviewWith([{ ...ayer, patternId: 1 }]));

  expect(
    db
      .select({ id: schema.patterns.id, language: schema.patterns.language })
      .from(schema.patterns)
      .orderBy(asc(schema.patterns.id))
      .all(),
  ).toEqual([
    { id: 1, language: "en" },
    { id: 2, language: "es" },
  ]);
  expect(hitsOf(db, spanish)).toEqual([{ patternId: 2, count: 1, examples: [example(ayer)] }]);
});

test("correct uses are stored once per pattern, only for patterns the language had before", () => {
  const db = openDatabase(":memory:");
  const english = startSession(db);
  const spanish = startSession(db, "es");
  const later = startSession(db);
  recordPatterns(db, english, reviewWith([yesterday]));
  recordPatterns(db, spanish, reviewWith([ayer]));

  recordPatterns(
    db,
    later,
    reviewWith(
      [articles],
      [
        { patternId: 1, correctUses: 2, example: "I finished it on Monday." },
        { patternId: 1, correctUses: 1, example: "We left early." },
        { patternId: 2, correctUses: 1, example: "Ayer comí paella." },
        { patternId: 3, correctUses: 1, example: "I bought a car." },
        { patternId: 999, correctUses: 1, example: "It was a long day." },
      ],
    ),
  );

  expect(db.select().from(schema.patternUses).all()).toEqual([
    { patternId: 1, sessionId: later, correctUses: 2, example: "I finished it on Monday." },
  ]);
});

test("recording a conversation again replaces its correct uses", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  recordPatterns(db, first, reviewWith([yesterday]));

  recordPatterns(
    db,
    second,
    reviewWith([], [{ patternId: 1, correctUses: 3, example: "I finished it on Monday." }]),
  );
  recordPatterns(
    db,
    second,
    reviewWith([], [{ patternId: 1, correctUses: 1, example: "We left early." }]),
  );

  expect(db.select().from(schema.patternUses).all()).toEqual([
    { patternId: 1, sessionId: second, correctUses: 1, example: "We left early." },
  ]);
});

test("an existing pattern keeps its title, rule, category and explanation when a later mistake refers to it", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  recordPatterns(db, first, reviewWith([yesterday]));

  recordPatterns(db, second, reviewWith([{ ...articles, patternId: 1 }]));

  expect(db.select().from(schema.patterns).all()).toEqual([
    {
      id: 1,
      language: "en",
      title: yesterday.patternTitle,
      rule: yesterday.rule,
      category: "tense",
      explanation: yesterday.explanation,
    },
  ]);
});

test("a hit counts every mistake of its pattern and keeps the first three examples", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);
  const onMonday = {
    ...yesterday,
    quote: "I have called her on Monday",
    correction: "I called her on Monday",
  };
  const in2020 = {
    ...yesterday,
    quote: "I have moved here in 2020",
    correction: "I moved here in 2020",
  };

  recordPatterns(db, sessionId, reviewWith([yesterday, lastWeek, onMonday, in2020]));

  expect(hitsOf(db, sessionId)).toEqual([
    {
      patternId: 1,
      count: 4,
      examples: [example(yesterday), example(lastWeek), example(onMonday)],
    },
  ]);
});

test("recording a conversation that no longer exists stores nothing", () => {
  const db = openDatabase(":memory:");

  recordPatterns(db, crypto.randomUUID(), sampleReview);

  expect(patternTitles(db)).toEqual([]);
});

test("known patterns are the ones other conversations hit, the most widely hit first, then the most recently hit", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db, "en", 1000);
  const second = startSession(db, "en", 2000);
  const third = startSession(db, "en", 3000);
  const current = startSession(db);
  recordPatterns(db, third, reviewWith([articles, veryMuch]));
  recordPatterns(db, first, reviewWith([yesterday, onTheBus]));
  recordPatterns(db, second, reviewWith([lastWeek]));

  expect(knownPatterns(db, current)).toEqual([
    patternNote(3, yesterday),
    patternNote(2, veryMuch),
    patternNote(1, articles),
    patternNote(4, onTheBus),
  ]);
});

test("a conversation's own hits neither make a pattern known nor move it up, and other languages' patterns stay out", () => {
  const db = openDatabase(":memory:");
  const first = startSession(db, "en", 1000);
  const second = startSession(db, "en", 2000);
  const spanish = startSession(db, "es", 3000);
  const current = startSession(db);
  recordPatterns(db, first, reviewWith([yesterday]));
  recordPatterns(db, second, reviewWith([articles]));
  recordPatterns(db, spanish, reviewWith([ayer]));
  recordPatterns(db, current, reviewWith([lastWeek, onTheBus]));

  expect(knownPatterns(db, current)).toEqual([patternNote(2, articles), patternNote(1, yesterday)]);
});

test("a conversation knows at most 40 patterns, and one that doesn't exist knows none", () => {
  const db = openDatabase(":memory:");
  const earlier = startSession(db);
  const current = startSession(db);
  const mistakes = Array.from({ length: 41 }, (_, index) => ({
    ...articles,
    rule: `Rule ${index + 1}`,
    patternTitle: `Pattern ${index + 1}`,
  }));
  recordPatterns(db, earlier, reviewWith(mistakes));

  expect(knownPatterns(db, current)).toHaveLength(40);
  expect(knownPatterns(db, crypto.randomUUID())).toEqual([]);
});
