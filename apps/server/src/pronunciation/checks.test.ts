import { beforeEach, describe, expect, test } from "bun:test";
import {
  type PronunciationOutcome,
  type PronunciationState,
  pendingCheckSchema,
} from "@triolingo/shared/pronunciation";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { speech } from "../analysis/test-speech";
import type { Word } from "../analysis/words";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import {
  type TurnRow,
  addAnalysis,
  addSession,
  addTurns,
  noMetrics,
  pronunciationResult,
  testDb,
} from "../db/test-db";
import { saveRecording } from "../recording";
import {
  type TestApp,
  expectError,
  get,
  jsonRequest,
  temporaryDataDir,
  testApp,
} from "../test-app";
import type { Phonemizer } from "./g2p";

type AnalysisRow = NonNullable<Parameters<typeof addAnalysis>[2]>;

const turns: TurnRow[] = [
  { speaker: "partner", text: "How was your weekend?", atMs: 0 },
  { speaker: "learner", text: "Um, I went home.", atMs: 2500, startMs: 1000, endMs: 2200 },
  { speaker: "partner", text: "With friends?", atMs: 3000 },
  { speaker: "learner", text: "Alone.", atMs: 4600, startMs: 4000, endMs: 4300 },
];

const firstTurn = speech(1000, "Um,", "I", "went", "home.");
const secondTurn = speech(4000, "Alone.");

const result = pronunciationResult({ correctPct: 91.7, unreducedWords: 1 });

const metrics = { ...noMetrics, wpm: 120 };

const withResultMetrics = { ...metrics, correctSounds: 91.7, unreducedVowels: 25 };

const fiveSeconds = await encodeWav(
  [new Int16Array(5 * recordingSampleRate)],
  recordingSampleRate,
).bytes();

const spelled: Phonemizer = (word) => Array.from(word, (symbol) => ({ symbol, stress: 0 }));

const brokenLoad = () => Promise.reject(new Error("espeak failed to load"));

let db: Database;

beforeEach(() => {
  db = testDb();
});

function conversation(analysis: AnalysisRow = {}) {
  const id = addSession(db, { startedAt: new Date(1000) });
  addTurns(db, id, turns);
  addAnalysis(db, id, {
    status: "reviewing",
    queuedAt: new Date(1000),
    words: [...firstTurn, ...secondTurn],
    pronunciation: { status: "pending" },
    ...analysis,
  });
  return id;
}

function putOutcome(app: TestApp, sessionId: string, body: unknown) {
  return app.request(`/api/sessions/${sessionId}/pronunciation`, jsonRequest("PUT", body));
}

function withPhones(word: Word) {
  return { ...word, phones: spelled(word.text) };
}

function stored(sessionId: string) {
  return db
    .select({ pronunciation: schema.analyses.pronunciation, metrics: schema.analyses.metrics })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

describe("GET /api/pronunciation/pending", () => {
  test("lists conversations waiting for the check, oldest first", async () => {
    const newer = conversation({ queuedAt: new Date(3000) });
    const older = conversation({ queuedAt: new Date(2000) });
    const notWaiting: (PronunciationState | null)[] = [
      { status: "skipped" },
      { status: "unavailable", reason: "webgpu" },
      { status: "done", result },
      null,
    ];
    for (const pronunciation of notWaiting) {
      conversation({ pronunciation });
    }

    const response = await get(testApp({ db }), "/api/pronunciation/pending");

    expect(response.status).toBe(200);
    const listed = z.array(pendingCheckSchema).parse(await response.json());
    expect(listed.map(({ sessionId }) => sessionId)).toEqual([older, newer]);
  });

  test("gives a waiting conversation's words with phones", async () => {
    await using dataDir = await temporaryDataDir();
    const id = conversation();
    saveRecording(dataDir.path, id, fiveSeconds);
    const app = testApp({
      db,
      dataDir: dataDir.path,
      loadPhonemizer: () => Promise.resolve(spelled),
    });

    const response = await get(app, "/api/pronunciation/pending");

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

  test("empty list without loading the phonemizer", async () => {
    conversation({ pronunciation: { status: "skipped" } });

    const response = await get(
      testApp({ db, loadPhonemizer: brokenLoad }),
      "/api/pronunciation/pending",
    );

    expect(response.status).toBe(200);
    expect(await response.json()).toEqual([]);
  });
});

describe("PUT /api/sessions/:id/pronunciation", () => {
  test.each<[string, AnalysisRow, typeof withResultMetrics | null]>([
    ["a finished analysis", { status: "done", metrics }, withResultMetrics],
    ["an analysis in review", {}, null],
  ])("stores a result for %s, with metrics only once finished", async (_, analysis, expected) => {
    const id = conversation(analysis);

    const response = await putOutcome(testApp({ db }), id, { status: "done", result });

    expect(response.status).toBe(204);
    expect(stored(id)).toEqual({ pronunciation: { status: "done", result }, metrics: expected });
  });

  test("stores an unavailable check with its reason", async () => {
    const id = conversation();
    const unavailable: PronunciationOutcome = { status: "unavailable", reason: "webgpu" };

    const response = await putOutcome(testApp({ db }), id, unavailable);

    expect(response.status).toBe(204);
    expect(stored(id)).toEqual({ pronunciation: unavailable, metrics: null });
  });

  test("404 for an unknown session", async () => {
    const response = await putOutcome(testApp(), crypto.randomUUID(), { status: "done", result });

    await expectError(response, 404, "Not found");
  });

  test.each<[string, PronunciationState | null]>([
    ["a stored result", { status: "done", result }],
    ["a skipped check", { status: "skipped" }],
    ["no stored state", null],
  ])("409 for %s, which stays as it is", async (_, pronunciation) => {
    const id = conversation({ pronunciation });

    const response = await putOutcome(testApp({ db }), id, { status: "done", result });

    await expectError(response, 409, "This conversation isn't waiting for a pronunciation check");
    expect(stored(id)).toEqual({ pronunciation, metrics: null });
  });

  test.each([
    ["a pending state", { status: "pending" }],
    ["done without a result", { status: "done" }],
    ["an unknown reason", { status: "unavailable", reason: "model" }],
  ])("400 for %s", async (_, body) => {
    const id = conversation();

    const response = await putOutcome(testApp({ db }), id, body);

    expect(response.status).toBe(400);
    expect(stored(id)).toEqual({ pronunciation: { status: "pending" }, metrics: null });
  });
});
