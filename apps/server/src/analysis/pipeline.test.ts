import { expect, mock, test } from "bun:test";
import type { PatternNote } from "@triolingo/shared/patterns";
import type { PronunciationState } from "@triolingo/shared/pronunciation";
import type { Review } from "@triolingo/shared/review";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { asc, eq } from "drizzle-orm";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { saveMemories } from "../learning/memories";
import { recordPatterns } from "../learning/patterns";
import { saveRecording } from "../recording";
import { writeSettings } from "../settings";
import { temporaryDataDir } from "../test-app";
import { analyzeSession } from "./pipeline";
import { findAnalysis, queueAnalysis } from "./queue";
import { reviewInstructions, reviewMessage } from "./review-prompt";
import { sampleReview } from "./test-review";
import { speech, word } from "./test-speech";
import type { Word } from "./words";

type TurnRow = Omit<typeof schema.turns.$inferInsert, "sessionId">;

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

const checked: PronunciationState = {
  status: "done",
  result: {
    phonesChecked: 40,
    checkedPhones: ["w", "ɛ", "n", "t", "h", "oʊ", "m"],
    correctPct: 92.5,
    sounds: [],
    unreduced: [],
    unreducedWords: 3,
    unclear: [],
  },
};

const preterite: Review["mistakes"][number] = {
  turn: 1,
  quote: "Ayer he comido paella",
  correction: "Ayer comí paella",
  category: "tense",
  rule: "Preterite for a finished time",
  explanation: "Ayer is over, so the verb takes the preterite: comí.",
  severity: "high",
  patternId: 0,
  patternTitle: "The preterite with ayer",
};

const farAway: Review["mistakes"][number] = {
  turn: 2,
  quote: "Es muy lejos",
  correction: "Está muy lejos",
  category: "grammarOther",
  rule: "Estar for location",
  explanation: "Where something is takes estar: está lejos.",
  severity: "medium",
  patternId: 0,
  patternTitle: "Ser and estar",
};

function startSession(db: Database, settings: Settings, targets: PatternNote[] = []) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language: settings.practiceLanguage,
      status: "ended",
      startedAt: new Date(),
      settings,
      targets,
    })
    .run();
  return id;
}

function keptConversation(
  db: Database,
  dataDir: string,
  {
    settings = defaultSettings,
    targets = [],
    turns = weekend,
    recording = silence,
  }: ConversationOptions = {},
) {
  const id = startSession(db, settings, targets);
  db.insert(schema.turns)
    .values(turns.map((turn) => ({ ...turn, sessionId: id })))
    .run();
  saveRecording(dataDir, id, recording);
  queueAnalysis(db, id);
  return id;
}

function fakeTranscriber(words: Word[]) {
  return { transcribe: mock(() => Promise.resolve(words)) };
}

function fakeReviewer(review: Review = sampleReview) {
  return { review: mock(() => Promise.resolve(review)) };
}

function progress(db: Database, sessionId: string) {
  return db
    .select({ status: schema.analyses.status, words: schema.analyses.words })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

function watchingFakes(db: Database, sessionId: string, words: Word[]) {
  const stages: ReturnType<typeof progress>[] = [];
  const transcribe = mock(() => {
    stages.push(progress(db, sessionId));
    return Promise.resolve(words);
  });
  const review = mock(() => {
    stages.push(progress(db, sessionId));
    return Promise.resolve(sampleReview);
  });
  return { transcriber: { transcribe }, reviewer: { review }, stages };
}

function storedAnalysis(db: Database, sessionId: string) {
  return db
    .select({
      status: schema.analyses.status,
      words: schema.analyses.words,
      speakingMs: schema.analyses.speakingMs,
      metrics: schema.analyses.metrics,
      review: schema.analyses.review,
      pronunciation: schema.analyses.pronunciation,
    })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

function learnedFrom(db: Database, sessionId: string) {
  const patterns = db
    .select({ title: schema.patterns.title })
    .from(schema.patternHits)
    .innerJoin(schema.patterns, eq(schema.patterns.id, schema.patternHits.patternId))
    .where(eq(schema.patternHits.sessionId, sessionId))
    .orderBy(asc(schema.patterns.id))
    .all();
  const memories = db
    .select({ text: schema.memories.text })
    .from(schema.memories)
    .where(eq(schema.memories.sessionId, sessionId))
    .orderBy(asc(schema.memories.id))
    .all();
  return {
    patterns: patterns.map(({ title }) => title),
    memories: memories.map(({ text }) => text),
  };
}

test("a queued analysis ends done with the words, the rates, the review and what was learned from it, and skips the pronunciation check when it is off", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const transcriber = fakeTranscriber(heard);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer: fakeReviewer() }, id);

  expect(transcriber.transcribe).toHaveBeenCalledWith(silence, "en");
  expect(storedAnalysis(db, id)).toEqual({
    status: "done",
    words: heard,
    speakingMs: 3900,
    metrics: {
      wpm: 154,
      mlr: 3.3,
      midClausePauses: 10,
      longPauses: 0,
      fillers: 10,
      errors: 20,
      mtld: null,
      wordsPerTurn: 5,
      correctSounds: null,
      unreducedVowels: null,
    },
    review: sampleReview,
    pronunciation: { status: "skipped" },
  });
  expect(learnedFrom(db, id)).toEqual({
    patterns: sampleReview.mistakes.map(({ patternTitle }) => patternTitle),
    memories: [...sampleReview.learnerFacts, sampleReview.conversationGist],
  });
});

test("the analysis shows its stage while the recording is transcribed and while it is reviewed", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const { transcriber, reviewer, stages } = watchingFakes(db, id, heard);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(stages).toEqual([
    { status: "transcribing", words: null },
    { status: "reviewing", words: heard },
  ]);
});

test("the stored words are trimmed to the sound in the recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const sound = Int16Array.from({ length: recordingSampleRate }, (_, index) =>
    index % 2 === 0 ? 8000 : -8000,
  );
  const recording = await encodeWav(
    [sound, new Int16Array(recordingSampleRate)],
    recordingSampleRate,
  ).bytes();
  const id = keptConversation(db, dataDir.path, { recording });
  const stretched = word("beach.", 600, 1900);
  const transcriber = fakeTranscriber([stretched]);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer: fakeReviewer() }, id);

  expect(progress(db, id)?.words).toEqual([{ ...stretched, endMs: 1024 }]);
});

test("the review is built from the conversation's own settings and targets, and what is known in its language", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const snapshot: Settings = { ...defaultSettings, practiceLanguage: "es", partnerName: "Lucía" };
  writeSettings(db, { ...defaultSettings, partnerName: "Sam" });
  const earlier = startSession(db, snapshot);
  const earlierReview = {
    ...sampleReview,
    mistakes: [preterite, farAway],
    learnerFacts: ["They live in Valencia."],
  };
  recordPatterns(db, earlier, earlierReview);
  saveMemories(db, earlier, earlierReview);
  const targets = [{ id: 1, title: preterite.patternTitle, rule: preterite.rule }];
  const id = keptConversation(db, dataDir.path, {
    settings: snapshot,
    targets,
    turns: [
      { speaker: "partner", text: "¿Qué hiciste el fin de semana?", atMs: 0 },
      { speaker: "learner", text: "Fui a la playa.", atMs: 2500, startMs: 1000, endMs: 2200 },
    ],
  });
  const transcriber = fakeTranscriber(speech(1000, "Fui", "a", "la", "playa."));
  const reviewer = fakeReviewer();

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(transcriber.transcribe).toHaveBeenCalledWith(silence, "es");
  expect(reviewer.review).toHaveBeenCalledWith({
    system: reviewInstructions(snapshot),
    message: reviewMessage({
      settings: snapshot,
      dialogue: "Lucía (partner): ¿Qué hiciste el fin de semana?\nU1: Fui a la playa.",
      knownPatterns: [
        { id: 2, title: farAway.patternTitle, rule: farAway.rule },
        { id: 1, title: preterite.patternTitle, rule: preterite.rule },
      ],
      knownFacts: ["They live in Valencia."],
      targets,
    }),
  });
  expect(storedAnalysis(db, id)?.metrics?.fillers).toBeNull();
});

test("a retry with saved words is reviewed without transcribing again", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  db.update(schema.analyses).set({ words: heard }).where(eq(schema.analyses.sessionId, id)).run();
  const { transcriber, reviewer, stages } = watchingFakes(db, id, []);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(transcriber.transcribe).not.toHaveBeenCalled();
  expect(stages).toEqual([{ status: "reviewing", words: heard }]);
  expect(progress(db, id)).toEqual({ status: "done", words: heard });
});

test("a failed review rejects with its error and keeps the words for a retry, with nothing learned", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const failure = new Error("The review was cut off at the token limit");
  const reviewer = { review: mock(() => Promise.reject(failure)) };
  const deps = { db, dataDir: dataDir.path, transcriber: fakeTranscriber(heard), reviewer };

  expect(analyzeSession(deps, id)).rejects.toBe(failure);

  expect(progress(db, id)).toEqual({ status: "reviewing", words: heard });
  expect(learnedFrom(db, id)).toEqual({ patterns: [], memories: [] });
});

test("without a transcriber the analysis rejects and stays queued", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const deps = { db, dataDir: dataDir.path, transcriber: null, reviewer: fakeReviewer() };

  expect(analyzeSession(deps, id)).rejects.toThrow("DEEPGRAM_API_KEY is not set");

  expect(findAnalysis(db, id)).toEqual({ status: "queued" });
});

test("without a reviewer the analysis rejects after saving the words", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const deps = { db, dataDir: dataDir.path, transcriber: fakeTranscriber(heard), reviewer: null };

  expect(analyzeSession(deps, id)).rejects.toThrow("ANTHROPIC_API_KEY is not set");

  expect(progress(db, id)).toEqual({ status: "reviewing", words: heard });
});

test("a conversation deleted while its recording is transcribed is never reviewed", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const transcriber = {
    transcribe: mock(() => {
      db.delete(schema.sessions).where(eq(schema.sessions.id, id)).run();
      return Promise.resolve(heard);
    }),
  };
  const reviewer = fakeReviewer();

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(reviewer.review).not.toHaveBeenCalled();
  expect(db.select().from(schema.analyses).all()).toEqual([]);
});

test("a conversation deleted while it is reviewed gets no patterns or memories", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const transcriber = fakeTranscriber(heard);
  const reviewer = {
    review: mock(() => {
      db.delete(schema.sessions).where(eq(schema.sessions.id, id)).run();
      return Promise.resolve(sampleReview);
    }),
  };

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(db.select().from(schema.patterns).all()).toEqual([]);
  expect(db.select().from(schema.memories).all()).toEqual([]);
});

test("a finish that fails leaves the analysis unfinished with nothing learned", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  db.$client.exec(
    "CREATE TRIGGER disk_full BEFORE INSERT ON memories BEGIN SELECT RAISE(ABORT, 'disk is full'); END",
  );
  const transcriber = fakeTranscriber(heard);
  const deps = { db, dataDir: dataDir.path, transcriber, reviewer: fakeReviewer() };

  expect(analyzeSession(deps, id)).rejects.toThrow("disk is full");

  expect(progress(db, id)).toEqual({ status: "reviewing", words: heard });
  expect(learnedFrom(db, id)).toEqual({ patterns: [], memories: [] });
});

test("only high and medium mistakes count toward the error rate", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path);
  const slips = sampleReview.mistakes.map((mistake) => ({ ...mistake, severity: "low" as const }));
  const transcriber = fakeTranscriber(heard);
  const reviewer = fakeReviewer({
    ...sampleReview,
    mistakes: [...sampleReview.mistakes, ...slips],
  });

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(storedAnalysis(db, id)?.metrics?.errors).toBe(20);
});

test("an English conversation with the pronunciation check on waits for the check as soon as its words are saved, and ends done without pronunciation metrics", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path, { settings: pronunciationCheckOn });
  const stages: ReturnType<typeof storedAnalysis>[] = [];
  const reviewer = {
    review: mock(() => {
      stages.push(storedAnalysis(db, id));
      return Promise.resolve(sampleReview);
    }),
  };
  const transcriber = fakeTranscriber(heard);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(stages).toMatchObject([{ status: "reviewing", pronunciation: { status: "pending" } }]);
  expect(storedAnalysis(db, id)).toMatchObject({
    status: "done",
    metrics: { correctSounds: null, unreducedVowels: null },
    pronunciation: { status: "pending" },
  });
});

test("a pronunciation result stored while the conversation is reviewed ends up in its metrics", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path, { settings: pronunciationCheckOn });
  const reviewer = {
    review: mock(() => {
      db.update(schema.analyses)
        .set({ pronunciation: checked })
        .where(eq(schema.analyses.sessionId, id))
        .run();
      return Promise.resolve(sampleReview);
    }),
  };
  const transcriber = fakeTranscriber(heard);

  await analyzeSession({ db, dataDir: dataDir.path, transcriber, reviewer }, id);

  expect(storedAnalysis(db, id)).toMatchObject({
    status: "done",
    metrics: { correctSounds: 92.5, unreducedVowels: 30 },
    pronunciation: checked,
  });
});

test("a retry keeps the stored pronunciation state and its result ends up in the metrics", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = keptConversation(db, dataDir.path, { settings: pronunciationCheckOn });
  db.update(schema.analyses)
    .set({ words: heard, pronunciation: checked })
    .where(eq(schema.analyses.sessionId, id))
    .run();
  const deps = { db, dataDir: dataDir.path, transcriber: null, reviewer: fakeReviewer() };

  await analyzeSession(deps, id);

  expect(storedAnalysis(db, id)).toMatchObject({
    status: "done",
    metrics: { correctSounds: 92.5, unreducedVowels: 30 },
    pronunciation: checked,
  });
});

test("an unknown conversation or one without an analysis resolves without transcribing or reviewing", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const unqueued = startSession(db, defaultSettings);
  const transcriber = fakeTranscriber(heard);
  const reviewer = fakeReviewer();
  const deps = { db, dataDir: dataDir.path, transcriber, reviewer };

  await analyzeSession(deps, crypto.randomUUID());
  await analyzeSession(deps, unqueued);

  expect(transcriber.transcribe).not.toHaveBeenCalled();
  expect(reviewer.review).not.toHaveBeenCalled();
});
