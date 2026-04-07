import { expect, test } from "bun:test";
import { join } from "node:path";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { count, getTableName } from "drizzle-orm";
import { sampleReview } from "./analysis/test-review";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { recordPatterns } from "./learning/patterns";
import { recordingPath, saveRecording } from "./recording";
import { createSession } from "./sessions";
import { readSettings, writeSettings } from "./settings";
import { type TestApp, localHeaders, postEnd, temporaryDataDir, testApp } from "./test-app";

const recording = await encodeWav([Int16Array.of(0, 1200, -1200)], recordingSampleRate).bytes();

const practiceTables = [
  schema.sessions,
  schema.turns,
  schema.analyses,
  schema.patterns,
  schema.patternHits,
  schema.patternUses,
  schema.memories,
];

function deleteData(app: TestApp) {
  return app.request("/api/data", { method: "DELETE", headers: localHeaders });
}

function sessionWithLearnerTurn(db: Database) {
  const id = createSession(db).id;
  db.insert(schema.turns).values({ sessionId: id, speaker: "learner", text: "Hi!", atMs: 0 }).run();
  return id;
}

function recordingExists(dataDir: string, sessionId: string) {
  return Bun.file(recordingPath(dataDir, sessionId)).exists();
}

function nonEmptyTables(db: Database) {
  return practiceTables
    .filter((table) => db.select({ rows: count() }).from(table).get()?.rows !== 0)
    .map((table) => getTableName(table));
}

test("DELETE /api/data removes every conversation, pattern, memory and recording but keeps the settings and the database", async () => {
  await using dataDir = await temporaryDataDir();
  const databasePath = join(dataDir.path, "triolingo.db");
  const db = openDatabase(databasePath);
  const settings: Settings = { ...defaultSettings, theme: "dark", partnerName: "Sam" };
  writeSettings(db, settings);
  const first = sessionWithLearnerTurn(db);
  const second = createSession(db).id;
  db.insert(schema.analyses)
    .values({ sessionId: first, status: "done", queuedAt: new Date(), review: sampleReview })
    .run();
  recordPatterns(db, first, sampleReview);
  recordPatterns(db, second, {
    ...sampleReview,
    patternUses: [{ patternId: 1, correctUses: 2, example: "We swam every day." }],
  });
  const fact = { language: "en", kind: "fact", createdAt: new Date() } as const;
  db.insert(schema.memories)
    .values([
      { ...fact, sessionId: first, text: "Has a sister." },
      { ...fact, sessionId: null, text: "Is a nurse." },
    ])
    .run();
  saveRecording(dataDir.path, first, recording);
  saveRecording(dataDir.path, second, recording);

  const response = await deleteData(testApp({ db, dataDir: dataDir.path }));

  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  expect(nonEmptyTables(db)).toEqual([]);
  expect(await recordingExists(dataDir.path, first)).toBe(false);
  expect(await recordingExists(dataDir.path, second)).toBe(false);
  expect(readSettings(db)).toEqual(settings);
  expect(await Bun.file(databasePath).exists()).toBe(true);
});

test("a conversation ended after DELETE /api/data still keeps its recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const app = testApp({ db, dataDir: dataDir.path });
  await postEnd(app, sessionWithLearnerTurn(db), recording);
  await deleteData(app);
  const id = sessionWithLearnerTurn(db);

  const response = await postEnd(app, id, recording);

  expect(await response.json()).toEqual({ kept: true });
  expect(await recordingExists(dataDir.path, id)).toBe(true);
});

test("DELETE /api/data with nothing stored responds with 204", async () => {
  await using dataDir = await temporaryDataDir();

  const response = await deleteData(testApp({ dataDir: dataDir.path }));

  expect(response.status).toBe(204);
});
