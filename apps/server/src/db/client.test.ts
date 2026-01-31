import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import { expect, test } from "bun:test";
import { asc, eq } from "drizzle-orm";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { type Database, openDatabase } from "./client";
import { memories, sessions, settings, turns } from "./schema";

const startedAt = new Date("2026-10-08T09:30:00.000Z");

function startSession(db: Database) {
  const id = crypto.randomUUID();
  db.insert(sessions)
    .values({ id, language: "es", status: "live", startedAt, settings: defaultSettings })
    .run();
  return id;
}

test("a file database uses WAL and keeps its rows after reopening", () => {
  const dir = mkdtempSync(join(tmpdir(), "triolingo-db-"));
  const path = join(dir, "triolingo.db");
  try {
    const db = openDatabase(path);
    const sessionId = startSession(db);
    db.$client.close();

    const reopened = openDatabase(path);
    const journal = reopened.$client.query("PRAGMA journal_mode").get();
    const rows = reopened.select({ id: sessions.id }).from(sessions).all();
    reopened.$client.close();

    expect(journal).toEqual({ journal_mode: "wal" });
    expect(rows).toEqual([{ id: sessionId }]);
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
});

test("settings data reads back exactly as it was written", () => {
  const db = openDatabase(":memory:");
  const data: Settings = {
    ...defaultSettings,
    name: "Mia",
    goals: ["work", "travel"],
    voices: { ...defaultSettings.voices, es: "aura-2-celeste-es" },
    microphoneId: "usb-headset",
  };
  const updatedAt = new Date("2026-10-08T09:00:00.000Z");

  db.insert(settings).values({ id: 1, data, updatedAt }).run();

  expect(db.select().from(settings).all()).toEqual([{ id: 1, data, updatedAt }]);
});

test("the settings table holds a single row with id 1", () => {
  const db = openDatabase(":memory:");

  const insertSecondRow = () =>
    db.insert(settings).values({ id: 2, data: defaultSettings, updatedAt: new Date() }).run();

  expect(insertSecondRow).toThrow("CHECK constraint failed: settings_single_row");
});

test("a session reads back with its turns in the order they were added", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);

  db.insert(turns)
    .values([
      { sessionId, speaker: "partner", text: "Hola, ¿qué tal el día?", atMs: 0 },
      {
        sessionId,
        speaker: "learner",
        text: "Bien, gracias.",
        atMs: 3200,
        startMs: 2100,
        endMs: 3100,
        trigger: "model",
      },
      { sessionId, speaker: "partner", text: "¿Qué hiciste?", atMs: 4000, interrupted: true },
    ])
    .run();

  expect(db.select().from(sessions).where(eq(sessions.id, sessionId)).get()).toEqual({
    id: sessionId,
    language: "es",
    status: "live",
    startedAt,
    endedAt: null,
    settings: defaultSettings,
    targets: [],
  });
  expect(
    db.select().from(turns).where(eq(turns.sessionId, sessionId)).orderBy(asc(turns.id)).all(),
  ).toEqual([
    {
      id: 1,
      sessionId,
      speaker: "partner",
      text: "Hola, ¿qué tal el día?",
      atMs: 0,
      startMs: null,
      endMs: null,
      trigger: null,
      interrupted: false,
    },
    {
      id: 2,
      sessionId,
      speaker: "learner",
      text: "Bien, gracias.",
      atMs: 3200,
      startMs: 2100,
      endMs: 3100,
      trigger: "model",
      interrupted: false,
    },
    {
      id: 3,
      sessionId,
      speaker: "partner",
      text: "¿Qué hiciste?",
      atMs: 4000,
      startMs: null,
      endMs: null,
      trigger: null,
      interrupted: true,
    },
  ]);
});

test("deleting a session deletes its turns and keeps its memories without the link", () => {
  const db = openDatabase(":memory:");
  const sessionId = startSession(db);
  const createdAt = new Date("2026-10-08T09:45:00.000Z");
  db.insert(turns)
    .values({ sessionId, speaker: "learner", text: "Me gusta correr.", atMs: 0 })
    .run();
  db.insert(memories)
    .values({ sessionId, language: "es", kind: "fact", text: "Likes running", createdAt })
    .run();

  db.delete(sessions).where(eq(sessions.id, sessionId)).run();

  expect(db.select().from(turns).all()).toEqual([]);
  expect(db.select().from(memories).all()).toEqual([
    { id: 1, sessionId: null, language: "es", kind: "fact", text: "Likes running", createdAt },
  ]);
});

test("a turn for a missing session is rejected", () => {
  const db = openDatabase(":memory:");

  const insertOrphanTurn = () =>
    db
      .insert(turns)
      .values({ sessionId: crypto.randomUUID(), speaker: "learner", text: "Hola", atMs: 0 })
      .run();

  expect(insertOrphanTurn).toThrow("FOREIGN KEY constraint failed");
});
