import { afterEach, beforeEach, describe, expect, mock, test } from "bun:test";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Review } from "@triolingo/shared/review";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { type TurnRow, addSession, addTurns, pronunciationResult, testDb } from "../db/test-db";
import { saveMemories } from "../learning/memories";
import { recordPatterns } from "../learning/patterns";
import { ayer, reviewWith } from "../learning/test-mistakes";
import { saveRecording } from "../recording";
import { writeSettings } from "../settings";
import { noModels, temporaryDataDir } from "../test-app";
import { type AnalysisDeps, analyzeSession } from "./pipeline";
import { queueAnalysis } from "./queue";
import type { Reviewer } from "./review";
import { reviewInstructions, reviewMessage } from "./review-prompt";
import { sampleReview } from "./test-review";
import { speech, word } from "./test-speech";
import type { Word } from "./words";

type ConversationOptions = {
  settings?: Settings;
  targets?: PatternNote[];
  turns?: TurnRow[];
  recording?: Uint8Array;
};

const weekend: TurnRow[] = [
  { speaker: "partner", text: "How was your weekend?", atMs: 0 },
  { speaker: "learner", text: "I go to the beach.", atMs: 3000, startMs: 1000, endMs: 2500 },
  { speaker: "partner", text: "Nice! Did you stay long?", atMs: 4000 },
  { speaker: "learner", text: "I want", atMs: 7200, startMs: 6000, endMs: 6900 },
  { speaker: "learner", text: "to stay longer.", atMs: 9000, startMs: 7500, endMs: 8400 },
];

const heard = [
  ...speech(1000, "I", "go", "to", "the", "beach."),
  ...speech(6000, "um", "I", "want", 600, "to", "stay", "longer."),
];

const silence = await encodeWav(
  [new Int16Array(9 * recordingSampleRate)],
  recordingSampleRate,
).bytes();

const pronunciationCheckOn: Settings = { ...defaultSettings, pronunciationCheck: true };

const withAstra: Settings = { ...defaultSettings, partnerModel: "gpt-6-astra" };

const withSonnet: Settings = { ...defaultSettings, partnerModel: "claude-sonnet-5-5" };

const checked: PronunciationState = {
  status: "done",
  result: pronunciationResult({ correctPct: 92.5, unreducedWords: 3 }),
};

let db: Database;
let dataDir: Awaited<ReturnType<typeof temporaryDataDir>>;

beforeEach(async () => {
  db = testDb();
  dataDir = await temporaryDataDir();
});

afterEach(() => dataDir[Symbol.asyncDispose]());

function keptConversation({
  settings = defaultSettings,
  targets = [],
  turns = weekend,
  recording = silence,
}: ConversationOptions = {}) {
  const id = addSession(db, { language: settings.practiceLanguage, settings, targets });
  addTurns(db, id, turns);
  saveRecording(dataDir.path, id, recording);
  queueAnalysis(db, id);
  return id;
}

function fakeTranscriber(words: Word[]) {
  return { transcribe: mock(() => Promise.resolve(words)) };
}

function failingReviewer() {
  return { review: mock(() => Promise.reject(new Error("Review hit the token limit"))) };
}

function fakeReviewer(review: Review = sampleReview) {
  return { review: mock(() => Promise.resolve(review)) };
}

function bothModels() {
  const astra = fakeReviewer();
  const sonnet = fakeReviewer();
  return { astra, sonnet, reviewers: { "gpt-6-astra": astra, "claude-sonnet-5-5": sonnet } };
}

function analyze(
  id: string,
  { reviewer = fakeReviewer(), ...deps }: Partial<AnalysisDeps> & { reviewer?: Reviewer } = {},
) {
  return analyzeSession(
    {
      db,
      dataDir: dataDir.path,
      transcriber: fakeTranscriber(heard),
      reviewers: { ...noModels, "claude-sonnet-5-5": reviewer },
      ...deps,
    },
    id,
  );
}

function deleteSession(id: string) {
  db.delete(schema.sessions).where(eq(schema.sessions.id, id)).run();
}

function storedAnalysis(id: string) {
  return db.select().from(schema.analyses).where(eq(schema.analyses.sessionId, id)).get();
}

function learnedCounts() {
  return {
    patterns: db.select().from(schema.patterns).all().length,
    memories: db.select().from(schema.memories).all().length,
  };
}

describe("analyzeSession", () => {
  test("runs a queued analysis to done", async () => {
    const id = keptConversation();

    await analyze(id);

    expect(storedAnalysis(id)).toMatchObject({
      status: "done",
      words: heard,
      speakingMs: 3900,
      metrics: { wpm: 154, fillers: 10, errors: 20 },
      review: sampleReview,
      pronunciation: { status: "pending" },
    });
    expect(learnedCounts()).toEqual({ patterns: 2, memories: 2 });
  });

  test("shows its stage while it transcribes and while it reviews", async () => {
    const id = keptConversation();
    const stages: unknown[] = [];
    const transcribe = mock(() => {
      stages.push(storedAnalysis(id));
      return Promise.resolve(heard);
    });
    const review = mock(() => {
      stages.push(storedAnalysis(id));
      return Promise.resolve(sampleReview);
    });

    await analyze(id, { transcriber: { transcribe }, reviewer: { review } });

    expect(stages).toMatchObject([
      { status: "transcribing", words: null },
      { status: "reviewing", words: heard },
    ]);
  });

  test("trims the words to the sound in the recording", async () => {
    const sound = Int16Array.from({ length: recordingSampleRate }, (_, index) =>
      index % 2 === 0 ? 8000 : -8000,
    );
    const recording = await encodeWav(
      [sound, new Int16Array(recordingSampleRate)],
      recordingSampleRate,
    ).bytes();
    const id = keptConversation({ recording });
    const stretched = word("beach.", 600, 1900);

    await analyze(id, { transcriber: fakeTranscriber([stretched]) });

    expect(storedAnalysis(id)?.words).toEqual([{ ...stretched, endMs: 1024 }]);
  });

  test("only high and medium mistakes count toward the error rate", async () => {
    const id = keptConversation();
    const slips = sampleReview.mistakes.map((mistake) => ({
      ...mistake,
      severity: "low" as const,
    }));
    const reviewer = fakeReviewer({
      ...sampleReview,
      mistakes: [...sampleReview.mistakes, ...slips],
    });

    await analyze(id, { reviewer });

    expect(storedAnalysis(id)?.metrics?.errors).toBe(20);
  });

  test("a Spanish conversation uses its own settings and history", async () => {
    const snapshot: Settings = { ...defaultSettings, practiceLanguage: "es", partnerName: "Lucía" };
    const earlier = addSession(db, { language: "es", settings: snapshot });
    const earlierReview = { ...reviewWith([ayer]), learnerFacts: ["They live in Valencia."] };
    recordPatterns(db, earlier, earlierReview);
    saveMemories(db, earlier, earlierReview);
    writeSettings(db, { ...defaultSettings, partnerName: "Sam" });
    const targets = [{ id: 1, title: ayer.patternTitle, rule: ayer.rule }];
    const id = keptConversation({
      settings: snapshot,
      targets,
      turns: [
        { speaker: "partner", text: "¿Qué hiciste el fin de semana?", atMs: 0 },
        { speaker: "learner", text: "Fui a la playa.", atMs: 2500, startMs: 1000, endMs: 2200 },
      ],
    });
    const transcriber = fakeTranscriber(speech(1000, "Fui", "a", "la", "playa."));
    const reviewer = fakeReviewer();

    await analyze(id, { transcriber, reviewer });

    expect(transcriber.transcribe).toHaveBeenCalledWith(silence, "es");
    expect(reviewer.review).toHaveBeenCalledWith({
      system: reviewInstructions(snapshot),
      message: reviewMessage({
        settings: snapshot,
        dialogue: "Lucía (partner): ¿Qué hiciste el fin de semana?\nU1: Fui a la playa.",
        knownPatterns: targets,
        knownFacts: ["They live in Valencia."],
        targets,
      }),
    });
    expect(storedAnalysis(id)?.metrics?.fillers).toBeNull();
  });

  describe("failures", () => {
    test.each([
      ["a failing review", { reviewer: failingReviewer() }, "token limit", "reviewing", heard],
      ["no transcriber", { transcriber: null }, "DEEPGRAM_API_KEY", "queued", null],
      [
        "no model to write it",
        { reviewers: noModels },
        "No model is available to write the feedback",
        "reviewing",
        heard,
      ],
    ])("%s rejects and keeps the progress made", async (_, deps, message, status, words) => {
      const id = keptConversation();

      expect(analyze(id, deps)).rejects.toThrow(message);

      expect(storedAnalysis(id)).toMatchObject({ status, words });
      expect(learnedCounts()).toEqual({ patterns: 0, memories: 0 });
    });

    test("a failing finish leaves it unfinished and learns nothing", async () => {
      const id = keptConversation();
      db.$client.exec(
        "CREATE TRIGGER disk_full BEFORE INSERT ON memories BEGIN SELECT RAISE(ABORT, 'disk is full'); END",
      );

      expect(analyze(id)).rejects.toThrow("disk is full");

      expect(storedAnalysis(id)).toMatchObject({ status: "reviewing", words: heard });
      expect(learnedCounts()).toEqual({ patterns: 0, memories: 0 });
    });
  });

  describe("the model that writes the feedback", () => {
    test("is the one the learner talked with", async () => {
      const id = keptConversation({ settings: withAstra });
      const { astra, sonnet, reviewers } = bothModels();

      await analyze(id, { reviewers });

      expect(astra.review).toHaveBeenCalledTimes(1);
      expect(sonnet.review).not.toHaveBeenCalled();
      expect(storedAnalysis(id)?.status).toBe("done");
    });

    test.each([
      [
        "no model, saved before the setting existed",
        sql`json_remove(${schema.sessions.settings}, '$.partnerModel')`,
      ],
      [
        "a model the app no longer offers",
        sql`json_set(${schema.sessions.settings}, '$.partnerModel', 'llama-2')`,
      ],
    ])("is the default model for a conversation saved with %s", async (_, settings) => {
      const id = keptConversation({ settings: withSonnet });
      db.update(schema.sessions).set({ settings }).where(eq(schema.sessions.id, id)).run();
      const { astra, sonnet, reviewers } = bothModels();

      await analyze(id, { reviewers });

      expect(astra.review).toHaveBeenCalledTimes(1);
      expect(sonnet.review).not.toHaveBeenCalled();
    });

    test("is the stand-in when the conversation's model is unavailable", async () => {
      const id = keptConversation({ settings: withAstra });
      const sonnet = fakeReviewer();

      await analyze(id, { reviewers: { ...noModels, "claude-sonnet-5-5": sonnet } });

      expect(sonnet.review).toHaveBeenCalledTimes(1);
      expect(storedAnalysis(id)?.status).toBe("done");
    });
  });

  describe("a conversation deleted midway", () => {
    test("is never reviewed when deleted during the transcription", async () => {
      const id = keptConversation();
      const transcriber = {
        transcribe: mock(() => {
          deleteSession(id);
          return Promise.resolve(heard);
        }),
      };
      const reviewer = fakeReviewer();

      await analyze(id, { transcriber, reviewer });

      expect(reviewer.review).not.toHaveBeenCalled();
      expect(db.select().from(schema.analyses).all()).toEqual([]);
    });

    test("gets no patterns or memories when deleted during the review", async () => {
      const id = keptConversation();
      const reviewer = {
        review: mock(() => {
          deleteSession(id);
          return Promise.resolve(sampleReview);
        }),
      };

      await analyze(id, { reviewer });

      expect(db.select().from(schema.patterns).all()).toEqual([]);
      expect(db.select().from(schema.memories).all()).toEqual([]);
    });
  });

  test("does nothing for a conversation without an analysis", async () => {
    const transcriber = fakeTranscriber(heard);
    const reviewer = fakeReviewer();

    await analyze(addSession(db), { transcriber, reviewer });

    expect(transcriber.transcribe).not.toHaveBeenCalled();
    expect(reviewer.review).not.toHaveBeenCalled();
  });

  test("takes a pronunciation result stored during the review", async () => {
    const id = keptConversation({ settings: pronunciationCheckOn });
    const seen: unknown[] = [];
    const reviewer = {
      review: mock(() => {
        seen.push(storedAnalysis(id)?.pronunciation);
        db.update(schema.analyses)
          .set({ pronunciation: checked })
          .where(eq(schema.analyses.sessionId, id))
          .run();
        return Promise.resolve(sampleReview);
      }),
    };

    await analyze(id, { reviewer });

    expect(seen).toEqual([{ status: "pending" }]);
    expect(storedAnalysis(id)).toMatchObject({
      status: "done",
      metrics: { correctSounds: 92.5, unreducedVowels: 30 },
      pronunciation: checked,
    });
  });

  test("a retry reuses the stored words and check", async () => {
    const id = keptConversation({ settings: pronunciationCheckOn });
    db.update(schema.analyses)
      .set({ words: heard, pronunciation: checked })
      .where(eq(schema.analyses.sessionId, id))
      .run();

    await analyze(id, { transcriber: null });

    expect(storedAnalysis(id)).toMatchObject({
      status: "done",
      metrics: { correctSounds: 92.5, unreducedVowels: 30 },
      pronunciation: checked,
    });
  });
});
