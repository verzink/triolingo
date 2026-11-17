import { describe, expect, test } from "bun:test";
import { join } from "node:path";
import { type Settings, defaultSettings } from "@triolingo/shared/settings";
import { count, getTableName } from "drizzle-orm";
import { sampleReview } from "./analysis/test-review";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { addAnalysis, addTurns, testDb } from "./db/test-db";
import { recordPatterns } from "./learning/patterns";
import { recordingPath, saveRecording } from "./recording";
import { createSession } from "./sessions";
import { readSettings, writeSettings } from "./settings";
import {
  type TestApp,
  allAvailable,
  localHeaders,
  shortRecording,
  temporaryDataDir,
  testApp,
} from "./test-app";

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
  const id = createSession(db, allAvailable).id;
  addTurns(db, id, [{ speaker: "learner", text: "Hi!", atMs: 0 }]);
  return id;
}

function seedPracticeData(db: Database, dataDir: string) {
  const first = sessionWithLearnerTurn(db);
  const second = createSession(db, allAvailable).id;
  addAnalysis(db, first, { review: sampleReview });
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
  saveRecording(dataDir, first, shortRecording);
  saveRecording(dataDir, second, shortRecording);
  return [first, second];
}

function recordingExists(dataDir: string, sessionId: string) {
  return Bun.file(recordingPath(dataDir, sessionId)).exists();
}

function nonEmptyTables(db: Database) {
  return practiceTables
    .filter((table) => db.select({ rows: count() }).from(table).get()?.rows !== 0)
    .map((table) => getTableName(table));
}

describe("DELETE /api/data", () => {
  test("wipes practice data and recordings", async () => {
    await using dataDir = await temporaryDataDir();
    const db = testDb();
    const sessionIds = seedPracticeData(db, dataDir.path);
    expect(nonEmptyTables(db)).toHaveLength(practiceTables.length);

    const response = await deleteData(testApp({ db, dataDir: dataDir.path }));

    expect(response.status).toBe(204);
    expect(nonEmptyTables(db)).toEqual([]);
    for (const id of sessionIds) {
      expect(await recordingExists(dataDir.path, id)).toBe(false);
    }
  });

  test("keeps the settings and the database file", async () => {
    await using dataDir = await temporaryDataDir();
    const databasePath = join(dataDir.path, "triolingo.db");
    const db = openDatabase(databasePath);
    const settings: Settings = { ...defaultSettings, partnerName: "Sam", subtitles: false };
    writeSettings(db, settings);
    seedPracticeData(db, dataDir.path);

    await deleteData(testApp({ db, dataDir: dataDir.path }));

    expect(readSettings(db)).toEqual(settings);
    expect(await Bun.file(databasePath).exists()).toBe(true);
  });

  test("204 with nothing stored", async () => {
    await using dataDir = await temporaryDataDir();

    const response = await deleteData(testApp({ dataDir: dataDir.path }));

    expect(response.status).toBe(204);
  });
});
