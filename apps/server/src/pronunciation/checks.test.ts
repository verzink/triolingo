import { expect, test } from "bun:test";
import type { MetricKey } from "@triolingo/shared/metrics";
import {
  type PronunciationOutcome,
  type PronunciationResult,
  type PronunciationState,
  pendingCheckSchema,
} from "@triolingo/shared/pronunciation";
import { defaultSettings } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { speech } from "../analysis/test-speech";
import type { Word } from "../analysis/words";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { saveRecording } from "../recording";
import { type TestApp, localHeaders, temporaryDataDir, testApp } from "../test-app";
import type { Phonemizer } from "./g2p";

type TurnRow = Omit<typeof schema.turns.$inferInsert, "sessionId">;

type AnalysisRow = Partial<typeof schema.analyses.$inferInsert>;

const turns: TurnRow[] = [
  { speaker: "partner", text: "How was your weekend?", atMs: 0 },
  { speaker: "learner", text: "Um, I went home.", atMs: 2500, startMs: 1000, endMs: 2200 },
  { speaker: "partner", text: "With friends?", atMs: 3000 },
  { speaker: "learner", text: "Alone.", atMs: 4600, startMs: 4000, endMs: 4300 },
];

const firstTurn = speech(1000, "Um,", "I", "went", "home.");
const secondTurn = speech(4000, "Alone.");

const result: PronunciationResult = {
  phonesChecked: 12,
  cleanPhones: ["w", "ɛ", "n", "t", "h", "oʊ", "m"],
  correctPct: 91.7,
  sounds: [],
  unreduced: [],
  unreducedWords: 1,
  unclear: [],
};

const metrics: Record<MetricKey, number | null> = {
  wpm: 120,
  mlr: 2,
  midClausePauses: 0,
  longPauses: 0,
  fillers: 25,
  errors: 25,
  mtld: null,
  wordsPerTurn: 2,
  correctSounds: null,
  unreducedVowels: null,
};

const notWaitingError = { error: "This conversation isn't waiting for a pronunciation check" };

const fiveSeconds = await encodeWav(
  [new Int16Array(5 * recordingSampleRate)],
  recordingSampleRate,
).bytes();

const spelled: Phonemizer = (word) => Array.from(word, (symbol) => ({ symbol, stress: 0 }));

const brokenLoad = () => Promise.reject(new Error("espeak failed to load"));

function conversation(db: Database, analysis: AnalysisRow = {}) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language: "en",
      status: "ended",
      startedAt: new Date(1000),
      settings: defaultSettings,
    })
    .run();
  db.insert(schema.turns)
    .values(turns.map((turn) => ({ ...turn, sessionId: id })))
    .run();
  db.insert(schema.analyses)
    .values({
      sessionId: id,
      status: "reviewing",
      queuedAt: new Date(1000),
      words: [...firstTurn, ...secondTurn],
      pronunciation: { status: "pending" },
      ...analysis,
    })
    .run();
  return id;
}

function getPending(app: TestApp) {
  return app.request("/api/pronunciation/pending", { headers: localHeaders });
}

function withPhones(word: Word) {
  return { ...word, phones: spelled(word.text) };
}

function putOutcome(app: TestApp, sessionId: string, body: unknown) {
  return app.request(`/api/sessions/${sessionId}/pronunciation`, {
    method: "PUT",
    headers: { ...localHeaders, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  });
}

function stored(db: Database, sessionId: string) {
  return db
    .select({ pronunciation: schema.analyses.pronunciation, metrics: schema.analyses.metrics })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

test("GET /api/pronunciation/pending lists only the conversations waiting for the check, oldest first", async () => {
  const db = openDatabase(":memory:");
  const newer = conversation(db, { queuedAt: new Date(3000) });
  const older = conversation(db, { queuedAt: new Date(2000) });
  const notWaiting: (PronunciationState | null)[] = [
    { status: "skipped" },
    { status: "unavailable", reason: "webgpu" },
    { status: "done", result },
    null,
  ];
  for (const pronunciation of notWaiting) {
    conversation(db, { pronunciation });
  }

  const response = await getPending(testApp({ db }));

  expect(response.status).toBe(200);
  const listed = z.array(pendingCheckSchema).parse(await response.json());
  expect(listed.map(({ sessionId }) => sessionId)).toEqual([older, newer]);
});

test("GET /api/pronunciation/pending gives the learner's turns with the phones of every word's text and the length of the recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = conversation(db);
  saveRecording(dataDir.path, id, fiveSeconds);
  const app = testApp({
    db,
    dataDir: dataDir.path,
    loadPhonemizer: () => Promise.resolve(spelled),
  });

  const response = await getPending(app);

  const listed: unknown = await response.json();
  expect(listed).toEqual([
    {
      sessionId: id,
      audioMs: 5000,
      turns: [{ words: firstTurn.map(withPhones) }, { words: secondTurn.map(withPhones) }],
    },
  ]);
  expect(listed).toEqual(z.array(pendingCheckSchema).parse(listed));
});

test("GET /api/pronunciation/pending gives an empty list without loading the phonemizer when no conversation is waiting", async () => {
  const db = openDatabase(":memory:");
  conversation(db, { pronunciation: { status: "skipped" } });

  const response = await getPending(testApp({ db, loadPhonemizer: brokenLoad }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});

test("PUT /api/sessions/:id/pronunciation stores a done result and adds its metrics to those of a finished analysis", async () => {
  const db = openDatabase(":memory:");
  const id = conversation(db, { status: "done", metrics });

  const response = await putOutcome(testApp({ db }), id, { status: "done", result });

  expect(response.status).toBe(204);
  expect(stored(db, id)).toEqual({
    pronunciation: { status: "done", result },
    metrics: { ...metrics, correctSounds: 91.7, unreducedVowels: 25 },
  });
});

test("PUT /api/sessions/:id/pronunciation during the review stores the result and leaves the metrics to the analysis", async () => {
  const db = openDatabase(":memory:");
  const id = conversation(db);

  const response = await putOutcome(testApp({ db }), id, { status: "done", result });

  expect(response.status).toBe(204);
  expect(stored(db, id)).toEqual({ pronunciation: { status: "done", result }, metrics: null });
});

test("PUT /api/sessions/:id/pronunciation stores an unavailable check with its reason", async () => {
  const db = openDatabase(":memory:");
  const id = conversation(db);
  const unavailable: PronunciationOutcome = { status: "unavailable", reason: "webgpu" };

  const response = await putOutcome(testApp({ db }), id, unavailable);

  expect(response.status).toBe(204);
  expect(stored(db, id)).toEqual({ pronunciation: unavailable, metrics: null });
});

test("PUT /api/sessions/:id/pronunciation of an unknown session responds with 404", async () => {
  const response = await putOutcome(testApp(), crypto.randomUUID(), { status: "done", result });

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("PUT /api/sessions/:id/pronunciation of a skipped check responds with 409 and keeps it skipped", async () => {
  const db = openDatabase(":memory:");
  const id = conversation(db, { pronunciation: { status: "skipped" } });

  const response = await putOutcome(testApp({ db }), id, { status: "done", result });

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual(notWaitingError);
  expect(stored(db, id)).toEqual({ pronunciation: { status: "skipped" }, metrics: null });
});

test("a second PUT /api/sessions/:id/pronunciation responds with 409 and keeps the first result", async () => {
  const db = openDatabase(":memory:");
  const id = conversation(db, { status: "done", metrics });
  const app = testApp({ db });
  await putOutcome(app, id, { status: "done", result });

  const response = await putOutcome(app, id, { status: "unavailable", reason: "webgpu" });

  expect(response.status).toBe(409);
  expect(await response.json()).toEqual(notWaitingError);
  expect(stored(db, id)).toEqual({
    pronunciation: { status: "done", result },
    metrics: { ...metrics, correctSounds: 91.7, unreducedVowels: 25 },
  });
});

test.each([
  [
    "a pending state",
    { status: "pending" },
    "status: Invalid discriminator value. Expected 'unavailable' | 'done'",
  ],
  [
    "done without a result",
    { status: "done" },
    "result: Invalid input: expected object, received undefined",
  ],
  [
    "a missing model as the reason it couldn't run",
    { status: "unavailable", reason: "model" },
    'reason: Invalid input: expected "webgpu"',
  ],
  [
    "an error as the reason it couldn't run",
    { status: "unavailable", reason: "error" },
    'reason: Invalid input: expected "webgpu"',
  ],
])("PUT /api/sessions/:id/pronunciation with %s responds with 400", async (_, body, error) => {
  const db = openDatabase(":memory:");
  const id = conversation(db);

  const response = await putOutcome(testApp({ db }), id, body);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
  expect(stored(db, id)).toEqual({ pronunciation: { status: "pending" }, metrics: null });
});
