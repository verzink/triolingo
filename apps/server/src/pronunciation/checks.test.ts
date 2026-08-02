import { expect, test } from "bun:test";
import {
  type PronunciationResult,
  type PronunciationState,
  pendingCheckSchema,
} from "@triolingo/shared/pronunciation";
import { defaultSettings } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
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
  correctPct: 91.7,
  sounds: [],
  unreduced: [],
  unreducedWords: 1,
  unclear: [],
};

const fiveSeconds = await encodeWav(
  [new Int16Array(5 * recordingSampleRate)],
  recordingSampleRate,
).bytes();

const spelled: Phonemizer = (word) => Array.from(word, (symbol) => ({ symbol, stress: 0 }));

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

test("GET /api/pronunciation/pending lists only the conversations waiting for the check, oldest first", async () => {
  const db = openDatabase(":memory:");
  const newer = conversation(db, { queuedAt: new Date(3000) });
  const older = conversation(db, { queuedAt: new Date(2000) });
  const notWaiting: (PronunciationState | null)[] = [
    { status: "skipped" },
    { status: "unavailable", reason: "model" },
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
  const app = testApp({ db, dataDir: dataDir.path, phonemize: spelled });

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

test("GET /api/pronunciation/pending gives an empty list when no conversation is waiting", async () => {
  const db = openDatabase(":memory:");
  conversation(db, { pronunciation: { status: "skipped" } });

  const response = await getPending(testApp({ db }));

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([]);
});
