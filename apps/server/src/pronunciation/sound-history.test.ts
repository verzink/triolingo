import { expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternStatus } from "@triolingo/shared/patterns";
import type { PronunciationResult, PronunciationState } from "@triolingo/shared/pronunciation";
import { defaultSettings } from "@triolingo/shared/settings";
import { eq } from "drizzle-orm";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { soundHistories, soundStatus } from "./sound-history";

type ReportedSound = PronunciationResult["sounds"][number];

const nothingChecked: PronunciationState = {
  status: "done",
  result: {
    phonesChecked: 0,
    cleanPhones: [],
    correctPct: null,
    sounds: [],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
  },
};

function sound(expected: string, heard: string, count: number, ...words: string[]): ReportedSound {
  return {
    expected,
    heard,
    count,
    examples: words.map((word) => ({ word, startMs: 0, endMs: 300 })),
  };
}

function checking(cleanPhones: string[], ...sounds: ReportedSound[]): PronunciationState {
  return {
    status: "done",
    result: {
      phonesChecked: 40,
      cleanPhones,
      correctPct: 90,
      sounds,
      unreduced: [],
      unreducedWords: 0,
      unclear: [],
    },
  };
}

function done(...sounds: ReportedSound[]): PronunciationState {
  const mixedUp = new Set(sounds.map(({ expected }) => expected));
  return checking(
    ["θ", "ɪ", "ŋ", "k", "ʊ"].filter((symbol) => !mixedUp.has(symbol)),
    ...sounds,
  );
}

function conversation(
  db: Database,
  startedAt: number,
  pronunciation: PronunciationState | null,
  language: LanguageCode = "en",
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
    .values({ sessionId: id, status: "done", queuedAt: new Date(startedAt), pronunciation })
    .run();
  return id;
}

test.each<[PatternStatus, string, number[], number[]]>([
  ["new", "one report", [1], [1]],
  ["recurring", "reports in two conversations", [1, 2], [1, 2]],
  ["improving", "two reports and two clean checks after the latest", [1, 2], [1, 2, 3, 4]],
  ["improving", "two reports and three clean checks after the latest", [1, 2], [1, 2, 3, 4, 5]],
  ["mastered", "two reports and four clean checks after the latest", [1, 2], [1, 2, 3, 4, 5, 6]],
  ["recurring", "two reports with four clean checks between them", [1, 6], [1, 2, 3, 4, 5, 6]],
  ["new", "one report and one clean check after it", [1], [1, 2]],
])("a sound is %s after %s", (status, _, reportTimes, cleanTimes) => {
  expect(soundStatus({ reportTimes, cleanTimes })).toBe(status);
});

test("each sound comes once, in the order it was first reported, with its hits oldest first", () => {
  const db = openDatabase(":memory:");
  const later = conversation(db, 2000, done(sound("θ", "s", 3, "think", "three")));
  const earlier = conversation(
    db,
    1000,
    done(sound("ʊ", "u", 1, "book"), sound("θ", "s", 1, "thanks")),
  );

  expect(soundHistories(db, "en")).toEqual([
    {
      key: "ʊ>u",
      title: "short oo as in book sounds like a tight oo",
      tip: "Keep it short and relaxed: full, not fool.",
      status: "new",
      hits: [{ sessionId: earlier, startedAt: 1000, count: 1, examples: [{ word: "book" }] }],
    },
    {
      key: "θ>s",
      title: "th as in think sounds like s",
      tip: "Put the tip of your tongue between your teeth and blow gently. For s it stays behind the teeth.",
      status: "recurring",
      hits: [
        { sessionId: earlier, startedAt: 1000, count: 1, examples: [{ word: "thanks" }] },
        {
          sessionId: later,
          startedAt: 2000,
          count: 3,
          examples: [{ word: "think" }, { word: "three" }],
        },
      ],
    },
  ]);
});

test("only the done checks of the language count", () => {
  const db = openDatabase(":memory:");
  const reported = conversation(db, 1000, done(sound("θ", "s", 1, "think")));
  conversation(db, 2000, done(sound("θ", "s", 2, "think", "thanks")), "es");
  const notDone: (PronunciationState | null)[] = [
    { status: "pending" },
    { status: "skipped" },
    { status: "unavailable", reason: "webgpu" },
    null,
  ];
  for (const [index, pronunciation] of notDone.entries()) {
    conversation(db, 3000 + index, pronunciation);
  }

  expect(soundHistories(db, "en")).toMatchObject([
    { key: "θ>s", status: "new", hits: [{ sessionId: reported }] },
  ]);
});

test("a check that arrives while the review is still running counts", () => {
  const db = openDatabase(":memory:");
  const id = conversation(db, 1000, done(sound("θ", "s", 1, "think")));
  db.update(schema.analyses)
    .set({ status: "reviewing" })
    .where(eq(schema.analyses.sessionId, id))
    .run();

  expect(soundHistories(db, "en")).toMatchObject([{ key: "θ>s", hits: [{ sessionId: id }] }]);
});

test("a done check that checked no sound after the latest report isn't a clean check", () => {
  const db = openDatabase(":memory:");
  conversation(db, 1000, done(sound("θ", "s", 1, "think")));
  conversation(db, 2000, done());
  conversation(db, 3000, nothingChecked);

  expect(soundHistories(db, "en").map(({ status }) => status)).toEqual(["new"]);

  conversation(db, 4000, done());

  expect(soundHistories(db, "en").map(({ status }) => status)).toEqual(["improving"]);
});

test("a later check is clean for a sound only when it lists that sound as clean", () => {
  const db = openDatabase(":memory:");
  conversation(db, 1000, checking(["ʊ"], sound("ʒ", "ʃ", 2, "usually", "measure")));
  conversation(db, 2000, checking(["θ", "ɪ"]));
  conversation(db, 3000, checking(["θ", "ɪ"]));

  expect(soundHistories(db, "en").map(({ status }) => status)).toEqual(["new"]);

  conversation(db, 4000, checking(["ʒ"]));
  conversation(db, 5000, checking(["θ", "ʒ"]));

  expect(soundHistories(db, "en").map(({ status }) => status)).toEqual(["improving"]);
});
