import { beforeEach, describe, expect, test } from "bun:test";
import { soundTip, soundTitle } from "@triolingo/pronunciation/sounds";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternStatus } from "@triolingo/shared/patterns";
import type { PronunciationResult, PronunciationState } from "@triolingo/shared/pronunciation";
import { eq } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { addAnalysis, addSession, pronunciationResult, testDb } from "../db/test-db";
import { soundHistories, soundStatus } from "./sound-history";

type ReportedSound = PronunciationResult["sounds"][number];

const nothingChecked: PronunciationState = {
  status: "done",
  result: pronunciationResult({ phonesChecked: 0, correctPct: null }),
};

let db: Database;

beforeEach(() => {
  db = testDb();
});

function sound(expected: string, heard: string, count: number, ...words: string[]): ReportedSound {
  return {
    expected,
    heard,
    count,
    examples: words.map((word) => ({ word, startMs: 0, endMs: 300 })),
  };
}

function checking(cleanPhones: string[], ...sounds: ReportedSound[]): PronunciationState {
  return { status: "done", result: pronunciationResult({ cleanPhones, sounds }) };
}

function done(...sounds: ReportedSound[]): PronunciationState {
  const mixedUp = new Set(sounds.map(({ expected }) => expected));
  return checking(
    ["θ", "ɪ", "ŋ", "k", "ʊ"].filter((symbol) => !mixedUp.has(symbol)),
    ...sounds,
  );
}

function conversation(
  startedAt: number,
  pronunciation: PronunciationState | null,
  language: LanguageCode = "en",
) {
  const id = addSession(db, { language, startedAt: new Date(startedAt) });
  addAnalysis(db, id, { queuedAt: new Date(startedAt), pronunciation });
  return id;
}

function statuses() {
  return soundHistories(db, "en").map(({ status }) => status);
}

describe("soundStatus", () => {
  test.each<[PatternStatus, string, number[], number[]]>([
    ["new", "one report", [1], [1]],
    ["recurring", "reports in two conversations", [1, 2], [1, 2]],
    ["improving", "two reports and two clean checks after the latest", [1, 2], [1, 2, 3, 4]],
    ["improving", "two reports and three clean checks after the latest", [1, 2], [1, 2, 3, 4, 5]],
    ["mastered", "two reports and four clean checks after the latest", [1, 2], [1, 2, 3, 4, 5, 6]],
    ["recurring", "two reports with four clean checks between them", [1, 6], [1, 2, 3, 4, 5, 6]],
    ["new", "one report and one clean check after it", [1], [1, 2]],
  ])("%s after %s", (status, _, reportTimes, cleanTimes) => {
    expect(soundStatus({ reportTimes, cleanTimes })).toBe(status);
  });
});

describe("soundHistories", () => {
  test("one entry per sound, hits oldest first", () => {
    const later = conversation(2000, done(sound("θ", "s", 3, "think", "three")));
    const earlier = conversation(
      1000,
      done(sound("ʊ", "u", 1, "book"), sound("θ", "s", 1, "thanks")),
    );

    expect(soundHistories(db, "en")).toEqual([
      {
        key: "ʊ>u",
        title: soundTitle("ʊ", "u"),
        tip: soundTip("ʊ", "u"),
        status: "new",
        hits: [{ sessionId: earlier, startedAt: 1000, count: 1, examples: [{ word: "book" }] }],
      },
      {
        key: "θ>s",
        title: soundTitle("θ", "s"),
        tip: soundTip("θ", "s"),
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

  test("counts only done checks in the language", () => {
    const reported = conversation(1000, done(sound("θ", "s", 1, "think")));
    conversation(2000, done(sound("θ", "s", 2, "think", "thanks")), "es");
    const notDone: (PronunciationState | null)[] = [
      { status: "pending" },
      { status: "skipped" },
      { status: "unavailable", reason: "webgpu" },
      null,
    ];
    for (const [index, pronunciation] of notDone.entries()) {
      conversation(3000 + index, pronunciation);
    }

    expect(soundHistories(db, "en")).toMatchObject([
      { key: "θ>s", status: "new", hits: [{ sessionId: reported }] },
    ]);
  });

  test("a check that arrives during the review counts", () => {
    const id = conversation(1000, done(sound("θ", "s", 1, "think")));
    db.update(schema.analyses)
      .set({ status: "reviewing" })
      .where(eq(schema.analyses.sessionId, id))
      .run();

    expect(soundHistories(db, "en")).toMatchObject([{ key: "θ>s", hits: [{ sessionId: id }] }]);
  });

  test("a check that covered no sound isn't a clean check", () => {
    conversation(1000, done(sound("θ", "s", 1, "think")));
    conversation(2000, done());
    conversation(3000, nothingChecked);

    expect(statuses()).toEqual(["new"]);

    conversation(4000, done());

    expect(statuses()).toEqual(["improving"]);
  });

  test("a check is clean for a sound only if it lists it", () => {
    conversation(1000, checking(["ʊ"], sound("ʒ", "ʃ", 2, "usually", "measure")));
    conversation(2000, checking(["θ", "ɪ"]));
    conversation(3000, checking(["θ", "ɪ"]));

    expect(statuses()).toEqual(["new"]);

    conversation(4000, checking(["ʒ"]));
    conversation(5000, checking(["θ", "ʒ"]));

    expect(statuses()).toEqual(["improving"]);
  });
});
