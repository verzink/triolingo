import { beforeEach, describe, expect, test } from "bun:test";
import { defaultSettings } from "@triolingo/shared/settings";
import { eq } from "drizzle-orm";
import { join } from "node:path";
import { temporaryDataDir } from "../test-app";
import { type Database, openDatabase } from "./client";
import { analyses, memories, sessions, settings, turns } from "./schema";
import { addAnalysis, addSession, addTurns, testDb } from "./test-db";

const startedAt = new Date("2026-10-08T09:30:00.000Z");

let db: Database;

beforeEach(() => {
  db = testDb();
});

function startSession() {
  return addSession(db, { language: "es", status: "live", startedAt });
}

describe("openDatabase", () => {
  test("uses WAL for a file database", async () => {
    await using dataDir = await temporaryDataDir();
    const file = openDatabase(join(dataDir.path, "triolingo.db"));

    const journal = file.$client.query("PRAGMA journal_mode").get();
    file.$client.close();

    expect(journal).toEqual({ journal_mode: "wal" });
  });

  test("keeps its rows after reopening", async () => {
    await using dataDir = await temporaryDataDir();
    const path = join(dataDir.path, "triolingo.db");
    const first = openDatabase(path);
    const id = addSession(first);
    first.$client.close();

    const reopened = openDatabase(path);
    const rows = reopened.select({ id: sessions.id }).from(sessions).all();
    reopened.$client.close();

    expect(rows).toEqual([{ id }]);
  });
});

describe("constraints", () => {
  test("settings holds a single row with id 1", () => {
    expect(() =>
      db.insert(settings).values({ id: 2, data: defaultSettings, updatedAt: new Date() }).run(),
    ).toThrow("CHECK constraint failed: settings_single_row");
  });

  test("a turn needs its session", () => {
    expect(() =>
      db
        .insert(turns)
        .values({ sessionId: crypto.randomUUID(), speaker: "learner", text: "Hola", atMs: 0 })
        .run(),
    ).toThrow("FOREIGN KEY constraint failed");
  });
});

test("deleting a session cascades, but keeps its memories unlinked", () => {
  const sessionId = startSession();
  const createdAt = new Date("2026-10-08T09:45:00.000Z");
  addTurns(db, sessionId, [{ speaker: "learner", text: "Me gusta correr.", atMs: 0 }]);
  addAnalysis(db, sessionId);
  db.insert(memories)
    .values({ sessionId, language: "es", kind: "fact", text: "Likes running", createdAt })
    .run();

  db.delete(sessions).where(eq(sessions.id, sessionId)).run();

  expect(db.select().from(turns).all()).toEqual([]);
  expect(db.select().from(analyses).all()).toEqual([]);
  expect(db.select().from(memories).all()).toEqual([
    { id: 1, sessionId: null, language: "es", kind: "fact", text: "Likes running", createdAt },
  ]);
});
