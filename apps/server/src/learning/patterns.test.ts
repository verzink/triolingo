import { beforeEach, describe, expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import { asc, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { addSession, testDb } from "../db/test-db";
import { knownPatterns, recordPatterns } from "./patterns";
import {
  articles,
  ayer,
  example,
  lastWeek,
  onTheBus,
  patternNote,
  reviewWith,
  veryMuch,
  yesterday,
} from "./test-mistakes";

let db: Database;

beforeEach(() => {
  db = testDb();
});

function startSession(language: LanguageCode = "en", startedAt = Date.now()) {
  return addSession(db, { language, startedAt: new Date(startedAt) });
}

function patternTitles() {
  return db
    .select({ id: schema.patterns.id, title: schema.patterns.title })
    .from(schema.patterns)
    .orderBy(asc(schema.patterns.id))
    .all();
}

function hitsOf(sessionId: string) {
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

function moved(when: string) {
  return { ...yesterday, quote: `I have moved ${when}`, correction: `I moved ${when}` };
}

function correctUse(patternId: number, correctUses: number, text: string) {
  return { patternId, correctUses, example: text };
}

describe("recordPatterns", () => {
  test("a hit counts all mistakes but keeps three examples", () => {
    const sessionId = startSession();
    const mistakes = [yesterday, lastWeek, moved("on Monday"), moved("in 2020")];

    recordPatterns(db, sessionId, reviewWith(mistakes));

    expect(hitsOf(sessionId)).toEqual([
      { patternId: 1, count: 4, examples: mistakes.slice(0, 3).map(example) },
    ]);
  });

  describe("recording a conversation again", () => {
    test("drops the pattern only the earlier review produced", () => {
      const sessionId = startSession();

      recordPatterns(db, sessionId, reviewWith([yesterday]));
      recordPatterns(db, sessionId, reviewWith([articles]));

      expect(patternTitles()).toEqual([{ id: 2, title: articles.patternTitle }]);
      expect(hitsOf(sessionId)).toEqual([
        { patternId: 2, count: 1, examples: [example(articles)] },
      ]);
    });

    test("replaces its correct uses", () => {
      const first = startSession();
      const second = startSession();
      recordPatterns(db, first, reviewWith([yesterday]));

      recordPatterns(db, second, reviewWith([], [correctUse(1, 3, "I finished it on Monday.")]));
      recordPatterns(db, second, reviewWith([], [correctUse(1, 1, "We left early.")]));

      expect(db.select().from(schema.patternUses).all()).toEqual([
        { patternId: 1, sessionId: second, correctUses: 1, example: "We left early." },
      ]);
    });
  });

  describe("matching a mistake to a pattern", () => {
    test.each([
      ["a known id", { patternId: 1, patternTitle: "", rule: "Another rule" }, 1],
      ["the same rule under another title", { patternTitle: "Finished times" }, 1],
      ["the same title under another rule", { rule: "Another rule" }, 1],
      [
        "a rule in other case and spacing",
        { patternTitle: "x", rule: " PRESENT perfect with a\tfinished past time" },
        1,
      ],
      ["a new title and rule", { patternTitle: "Word order", rule: "Another rule" }, 2],
    ])("%s gets pattern %i", (_, changes, patternId) => {
      const mistake = { ...lastWeek, ...changes };
      recordPatterns(db, startSession(), reviewWith([yesterday]));
      const second = startSession();

      recordPatterns(db, second, reviewWith([mistake]));

      expect(hitsOf(second)).toEqual([{ patternId, count: 1, examples: [example(mistake)] }]);
    });

    test("blank rules don't match unless the titles do", () => {
      const sessionId = startSession();

      recordPatterns(
        db,
        sessionId,
        reviewWith([
          { ...articles, rule: " " },
          { ...onTheBus, rule: "" },
        ]),
      );

      expect(patternTitles()).toEqual([
        { id: 1, title: articles.patternTitle },
        { id: 2, title: onTheBus.patternTitle },
      ]);
    });

    test("never hits another language's pattern, even by id", () => {
      const spanish = startSession("es");
      recordPatterns(db, startSession(), reviewWith([yesterday]));

      recordPatterns(db, spanish, reviewWith([{ ...ayer, patternId: 1 }]));

      expect(hitsOf(spanish)).toEqual([{ patternId: 2, count: 1, examples: [example(ayer)] }]);
    });
  });

  test.each([
    ["a trimmed title", "  Past simple with a finished time\n", "Past simple with a finished time"],
    ["the rule when the title is blank", " ", yesterday.rule],
  ])("a new pattern takes %s", (_, patternTitle, title) => {
    recordPatterns(db, startSession(), reviewWith([{ ...yesterday, patternTitle }]));

    expect(patternTitles()).toEqual([{ id: 1, title }]);
  });

  test("correct uses count once per known pattern of the language", () => {
    const later = startSession();
    recordPatterns(db, startSession(), reviewWith([yesterday]));
    recordPatterns(db, startSession("es"), reviewWith([ayer]));
    const uses = [
      correctUse(1, 2, "I finished it on Monday."),
      correctUse(1, 1, "We left."),
      correctUse(2, 1, "Ayer comí paella."),
      correctUse(3, 1, "I bought a car."),
      correctUse(999, 1, "It was a long day."),
    ];

    recordPatterns(db, later, reviewWith([articles], uses));

    expect(db.select().from(schema.patternUses).all()).toEqual([
      { patternId: 1, sessionId: later, correctUses: 2, example: "I finished it on Monday." },
    ]);
  });
});

describe("knownPatterns", () => {
  test("orders by spread, then by recency", () => {
    const first = startSession("en", 1000);
    const second = startSession("en", 2000);
    const third = startSession("en", 3000);
    const current = startSession();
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

  test("its own hits and other languages' patterns stay out", () => {
    const current = startSession();
    recordPatterns(db, startSession("en", 1000), reviewWith([yesterday]));
    recordPatterns(db, startSession("es", 2000), reviewWith([ayer]));
    recordPatterns(db, current, reviewWith([articles]));

    expect(knownPatterns(db, current)).toEqual([patternNote(1, yesterday)]);
  });

  test("at most 40", () => {
    const mistakes = Array.from({ length: 41 }, (_, index) => ({
      ...articles,
      rule: `Rule ${index + 1}`,
      patternTitle: `Pattern ${index + 1}`,
    }));
    recordPatterns(db, startSession(), reviewWith(mistakes));

    expect(knownPatterns(db, startSession())).toHaveLength(40);
  });

  test("none for an unknown conversation", () => {
    recordPatterns(db, startSession(), reviewWith([yesterday]));

    expect(knownPatterns(db, crypto.randomUUID())).toEqual([]);
  });
});
