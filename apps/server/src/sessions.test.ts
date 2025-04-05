import { expect, test } from "bun:test";
import type { LanguageCode } from "@triolingo/shared/languages";
import {
  sessionDetailSchema,
  sessionStartSchema,
  sessionSummarySchema,
} from "@triolingo/shared/session";
import { type Settings, defaultSettings, patienceTurnEnd } from "@triolingo/shared/settings";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { abandonLiveSessions, createSession, sessionStart } from "./sessions";
import { writeSettings } from "./settings";
import { localHeaders, testApp } from "./test-app";

function request(db: Database, path: string, method = "GET") {
  return testApp({ db }).request(path, { method, headers: localHeaders });
}

function insertSession(db: Database, startedAt: number, language: LanguageCode = "en") {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language,
      status: "ended",
      startedAt: new Date(startedAt),
      endedAt: new Date(startedAt + 60_000),
      settings: defaultSettings,
    })
    .run();
  return id;
}

async function listedIds(db: Database, query = "") {
  const response = await request(db, `/api/sessions${query}`);
  return z
    .array(sessionSummarySchema)
    .parse(await response.json())
    .map(({ id }) => id);
}

function statuses(db: Database) {
  const rows = db
    .select({ id: schema.sessions.id, status: schema.sessions.status })
    .from(schema.sessions)
    .all();
  return Object.fromEntries(rows.map(({ id, status }) => [id, status]));
}

test("sessionStart for English uses the English model without a hint and keeps the speed", () => {
  const id = crypto.randomUUID();

  expect(sessionStart(id, { ...defaultSettings, practiceLanguage: "en", speed: 1.1 })).toEqual({
    id,
    practiceLanguage: "en",
    flux: { model: "flux-general-en", languageHint: null, ...patienceTurnEnd.patient },
    tts: { voice: "aura-2-thalia-en", speed: 1.1 },
    sessionMinutes: 10,
    firstSpeaker: "partner",
    partnerName: "Alex",
  });
});

test("sessionStart for French hints the multilingual model and has no speed", () => {
  const id = crypto.randomUUID();
  const settings: Settings = {
    ...defaultSettings,
    practiceLanguage: "fr",
    speed: 1.1,
    sessionMinutes: 5,
    firstSpeaker: "learner",
    partnerName: "Léa",
  };

  expect(sessionStart(id, settings)).toEqual({
    id,
    practiceLanguage: "fr",
    flux: { model: "flux-general-multi", languageHint: "fr", ...patienceTurnEnd.patient },
    tts: { voice: "aura-2-agathe-fr", speed: null },
    sessionMinutes: 5,
    firstSpeaker: "learner",
    partnerName: "Léa",
  });
});

test.each(["normal", "patient", "veryPatient"] as const)(
  "sessionStart with %s patience takes its turn-end timing",
  (patience) => {
    const { flux } = sessionStart(crypto.randomUUID(), { ...defaultSettings, patience });

    expect(flux).toEqual({
      model: "flux-general-en",
      languageHint: null,
      ...patienceTurnEnd[patience],
    });
  },
);

test("POST /api/sessions starts a live session from a snapshot of the settings", async () => {
  const db = openDatabase(":memory:");
  const settings: Settings = { ...defaultSettings, practiceLanguage: "fr", partnerName: "Léa" };
  writeSettings(db, settings);
  const requestedAt = Date.now();

  const response = await request(db, "/api/sessions", "POST");
  writeSettings(db, { ...settings, partnerName: "Sam" });

  expect(response.status).toBe(201);
  const start = sessionStartSchema.parse(await response.json());
  expect(start).toEqual(sessionStart(start.id, settings));
  const stored = db.select().from(schema.sessions).where(eq(schema.sessions.id, start.id)).get();
  expect(stored).toMatchObject({ language: "fr", status: "live", endedAt: null, settings });
  expect(stored?.startedAt.getTime()).toBeGreaterThanOrEqual(requestedAt);
});

test("GET /api/sessions lists summaries newest first", async () => {
  const db = openDatabase(":memory:");
  const oldest = insertSession(db, 1000);
  const newest = insertSession(db, 3000, "fr");
  const middle = insertSession(db, 2000);

  const response = await request(db, "/api/sessions");

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual([
    { id: newest, practiceLanguage: "fr", status: "ended", startedAt: 3000, endedAt: 63_000 },
    { id: middle, practiceLanguage: "en", status: "ended", startedAt: 2000, endedAt: 62_000 },
    { id: oldest, practiceLanguage: "en", status: "ended", startedAt: 1000, endedAt: 61_000 },
  ]);
});

test("GET /api/sessions filters by language", async () => {
  const db = openDatabase(":memory:");
  insertSession(db, 1000);
  const older = insertSession(db, 2000, "fr");
  insertSession(db, 3000, "de");
  const newer = insertSession(db, 4000, "fr");

  expect(await listedIds(db, "?language=fr")).toEqual([newer, older]);
});

test("GET /api/sessions pages back in time with before and limit", async () => {
  const db = openDatabase(":memory:");
  const newestFirst = [1000, 2000, 3000, 4000, 5000]
    .map((startedAt) => insertSession(db, startedAt))
    .toReversed();

  expect(await listedIds(db, "?limit=2")).toEqual(newestFirst.slice(0, 2));
  expect(await listedIds(db, "?limit=2&before=4000")).toEqual(newestFirst.slice(2, 4));
  expect(await listedIds(db, "?limit=2&before=2000")).toEqual(newestFirst.slice(4));
});

test("GET /api/sessions returns 20 sessions by default and up to 100 on request", async () => {
  const db = openDatabase(":memory:");
  for (let second = 1; second <= 25; second += 1) {
    insertSession(db, second * 1000);
  }

  expect(await listedIds(db)).toHaveLength(20);
  expect(await listedIds(db, "?limit=100")).toHaveLength(25);
});

test.each([
  ["language=xx", 'language: Invalid option: expected one of "en"|"es"|"fr"|"de"|"it"|"nl"'],
  ["before=yesterday", "before: Invalid input: expected number, received NaN"],
  ["limit=0", "limit: Too small: expected number to be >=1"],
  ["limit=101", "limit: Too big: expected number to be <=100"],
])("GET /api/sessions?%s responds with 400", async (query, error) => {
  const response = await request(openDatabase(":memory:"), `/api/sessions?${query}`);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
});

test("GET /api/sessions/:id returns the session with its turns in order", async () => {
  const db = openDatabase(":memory:");
  const id = insertSession(db, 1000, "fr");
  const other = insertSession(db, 2000, "fr");
  db.insert(schema.turns)
    .values([
      {
        sessionId: id,
        speaker: "learner",
        text: "Ça va bien, merci.",
        atMs: 5200,
        startMs: 3100,
        endMs: 4900,
        trigger: "model",
      },
      { sessionId: other, speaker: "partner", text: "Salut !", atMs: 800 },
      { sessionId: id, speaker: "partner", text: "Bonjour, ça va ?", atMs: 900 },
      {
        sessionId: id,
        speaker: "partner",
        text: "Super ! Et ton week-end ?",
        atMs: 6100,
        interrupted: true,
      },
    ])
    .run();

  const response = await request(db, `/api/sessions/${id}`);

  expect(response.status).toBe(200);
  expect(sessionDetailSchema.parse(await response.json())).toEqual({
    id,
    practiceLanguage: "fr",
    status: "ended",
    startedAt: 1000,
    endedAt: 61_000,
    turns: [
      {
        id: 3,
        speaker: "partner",
        text: "Bonjour, ça va ?",
        atMs: 900,
        startMs: null,
        endMs: null,
        trigger: null,
        interrupted: false,
      },
      {
        id: 1,
        speaker: "learner",
        text: "Ça va bien, merci.",
        atMs: 5200,
        startMs: 3100,
        endMs: 4900,
        trigger: "model",
        interrupted: false,
      },
      {
        id: 4,
        speaker: "partner",
        text: "Super ! Et ton week-end ?",
        atMs: 6100,
        startMs: null,
        endMs: null,
        trigger: null,
        interrupted: true,
      },
    ],
  });
});

test("DELETE /api/sessions/:id removes the session and its turns", async () => {
  const db = openDatabase(":memory:");
  const removed = insertSession(db, 1000);
  const kept = insertSession(db, 2000);
  db.insert(schema.turns)
    .values([
      { sessionId: removed, speaker: "partner", text: "Hi there!", atMs: 0 },
      { sessionId: kept, speaker: "partner", text: "Hello again!", atMs: 0 },
    ])
    .run();

  const response = await request(db, `/api/sessions/${removed}`, "DELETE");

  expect(response.status).toBe(204);
  expect(await response.text()).toBe("");
  expect(await listedIds(db)).toEqual([kept]);
  expect(db.select({ sessionId: schema.turns.sessionId }).from(schema.turns).all()).toEqual([
    { sessionId: kept },
  ]);
});

test("GET and DELETE of an unknown session respond with 404", async () => {
  const db = openDatabase(":memory:");
  const path = `/api/sessions/${crypto.randomUUID()}`;

  const read = await request(db, path);
  const removed = await request(db, path, "DELETE");

  expect(read.status).toBe(404);
  expect(await read.json()).toEqual({ error: "Not found" });
  expect(removed.status).toBe(404);
  expect(await removed.json()).toEqual({ error: "Not found" });
});

test("abandonLiveSessions marks every live session abandoned and leaves ended ones", () => {
  const db = openDatabase(":memory:");
  const ended = insertSession(db, 1000);
  const first = createSession(db).id;
  const second = createSession(db).id;

  abandonLiveSessions(db);

  expect(statuses(db)).toEqual({ [ended]: "ended", [first]: "abandoned", [second]: "abandoned" });
});
