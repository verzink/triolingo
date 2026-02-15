import { afterEach, expect, mock, setSystemTime, test } from "bun:test";
import { type AnalysisState, analysisStateSchema } from "@triolingo/shared/analysis";
import type { LanguageCode } from "@triolingo/shared/languages";
import { reportSchema } from "@triolingo/shared/report";
import {
  type Turn,
  sessionDetailSchema,
  sessionStartSchema,
  sessionSummarySchema,
} from "@triolingo/shared/session";
import { type Settings, defaultSettings, patienceTurnEnd } from "@triolingo/shared/settings";
import { encodeWav } from "@triolingo/shared/wav";
import { eq } from "drizzle-orm";
import * as z from "zod";
import { findAnalysis } from "./analysis/queue";
import { sampleReview } from "./analysis/test-review";
import { type Database, openDatabase } from "./db/client";
import * as schema from "./db/schema";
import { recordPatterns } from "./learning/patterns";
import { recordingPath, saveRecording } from "./recording";
import { abandonLiveSessions, createSession, sessionStart } from "./sessions";
import { writeSettings } from "./settings";
import { type TestApp, localHeaders, postEnd, temporaryDataDir, testApp } from "./test-app";

afterEach(() => {
  setSystemTime();
});

const endTime = new Date("2026-10-11T12:30:00.000Z");
const retryTime = new Date("2026-10-11T13:00:00.000Z");

const recording = await encodeWav([Int16Array.of(0, 1200, -1200, 32767, -32768)], 16_000).bytes();
const ramp = Int16Array.from({ length: 16_000 }, (_, index) => index);
const rampRecording = await encodeWav([ramp], 16_000).bytes();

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

function sessionWithTurn(db: Database, speaker: Turn["speaker"]) {
  const id = createSession(db).id;
  db.insert(schema.turns).values({ sessionId: id, speaker, text: "Hi there!", atMs: 1000 }).run();
  return id;
}

async function endState(db: Database, id: string) {
  const response = await request(db, `/api/sessions/${id}`);
  const { status, endedAt } = sessionDetailSchema.parse(await response.json());
  return { status, endedAt };
}

function recordingFile(dataDir: string, id: string) {
  return Bun.file(recordingPath(dataDir, id));
}

function fakeQueue() {
  return { wake: mock(() => Promise.resolve()) };
}

function sessionWithAnalysis(db: Database, status: AnalysisState["status"], queuedAt: Date) {
  const id = insertSession(db, 1000);
  db.insert(schema.analyses).values({ sessionId: id, status, queuedAt }).run();
  return id;
}

function storedAnalysis(db: Database, id: string) {
  return db
    .select({ status: schema.analyses.status, queuedAt: schema.analyses.queuedAt })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, id))
    .get();
}

function postRetry(app: TestApp, id: string) {
  return app.request(`/api/sessions/${id}/analysis/retry`, {
    method: "POST",
    headers: localHeaders,
  });
}

async function endedWithRamp(dataDir: string) {
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const app = testApp({ db, dataDir });
  await postEnd(app, id, rampRecording);
  return { app, id };
}

function getAudio(app: TestApp, id: string, query: string) {
  return app.request(`/api/sessions/${id}/audio${query}`, { headers: localHeaders });
}

async function targetsOfNewSession(db: Database) {
  const response = await request(db, "/api/sessions", "POST");
  const { id } = sessionStartSchema.parse(await response.json());
  return db
    .select({ targets: schema.sessions.targets })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get()?.targets;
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

test("POST /api/sessions stores the practice targets chosen from earlier conversations in its language, and none once they're off", async () => {
  const db = openDatabase(":memory:");
  const spanish: Settings = { ...defaultSettings, practiceLanguage: "es" };
  recordPatterns(db, insertSession(db, 1000), sampleReview);
  recordPatterns(db, insertSession(db, 2000, "es"), {
    ...sampleReview,
    mistakes: [
      {
        turn: 1,
        quote: "Ayer he comido paella",
        correction: "Ayer comí paella",
        category: "tense",
        rule: "Preterite for a finished time",
        explanation: "Ayer is over, so the verb takes the preterite: comí.",
        severity: "high",
        patternId: 0,
        patternTitle: "The preterite with ayer",
      },
    ],
  });
  writeSettings(db, spanish);

  const targets = await targetsOfNewSession(db);
  writeSettings(db, { ...spanish, practiceTargets: false });
  const targetsWhenOff = await targetsOfNewSession(db);

  expect(targets).toEqual([
    { id: 3, title: "The preterite with ayer", rule: "Preterite for a finished time" },
  ]);
  expect(targetsWhenOff).toEqual([]);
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

test("DELETE /api/sessions/:id removes the patterns only that session hit", async () => {
  const db = openDatabase(":memory:");
  const removed = insertSession(db, 1000);
  const kept = insertSession(db, 2000);
  recordPatterns(db, removed, sampleReview);
  recordPatterns(db, kept, { ...sampleReview, mistakes: sampleReview.mistakes.slice(0, 1) });

  const response = await request(db, `/api/sessions/${removed}`, "DELETE");

  expect(response.status).toBe(204);
  expect(db.select({ title: schema.patterns.title }).from(schema.patterns).all()).toEqual([
    { title: "Past tense for finished events" },
  ]);
  expect(
    db
      .select({ patternId: schema.patternHits.patternId, sessionId: schema.patternHits.sessionId })
      .from(schema.patternHits)
      .all(),
  ).toEqual([{ patternId: 1, sessionId: kept }]);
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

test("POST /api/sessions/:id/end keeps a session the learner spoke in with its recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  setSystemTime(endTime);

  const response = await postEnd(testApp({ db, dataDir: dataDir.path }), id, recording);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ kept: true });
  expect(await recordingFile(dataDir.path, id).bytes()).toEqual(recording);
  expect(await endState(db, id)).toEqual({ status: "ended", endedAt: endTime.getTime() });
});

test("POST /api/sessions/:id/end deletes a session the learner never spoke in", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "partner");

  const response = await postEnd(testApp({ db, dataDir: dataDir.path }), id, recording);

  expect(response.status).toBe(200);
  expect(await response.json()).toEqual({ kept: false });
  expect((await request(db, `/api/sessions/${id}`)).status).toBe(404);
  expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
});

test("POST /api/sessions/:id/end with a body that isn't a 16 kHz mono 16-bit PCM WAV responds with 400", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const app = testApp({ db, dataDir: dataDir.path });

  const response = await postEnd(app, id, recording.slice(0, -2));

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({
    error: "The recording must be a 16 kHz mono 16-bit PCM WAV",
  });
  expect(await endState(db, id)).toEqual({ status: "live", endedAt: null });
  expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
});

test("POST /api/sessions/:id/end for an unknown session responds with 404", async () => {
  await using dataDir = await temporaryDataDir();
  const id = crypto.randomUUID();

  const response = await postEnd(testApp({ dataDir: dataDir.path }), id, recording);

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
  expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
});

test("a repeated end keeps the first endedAt and replaces the recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const app = testApp({ db, dataDir: dataDir.path });
  const retried = await encodeWav([Int16Array.of(440, -440)], 16_000).bytes();
  setSystemTime(endTime);
  await postEnd(app, id, recording);
  setSystemTime(new Date(endTime.getTime() + 60_000));

  const response = await postEnd(app, id, retried);

  expect(await response.json()).toEqual({ kept: true });
  expect(await endState(db, id)).toEqual({ status: "ended", endedAt: endTime.getTime() });
  expect(await recordingFile(dataDir.path, id).bytes()).toEqual(retried);
});

test("an abandoned session can still be ended and kept", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  abandonLiveSessions(db);
  setSystemTime(endTime);

  const response = await postEnd(testApp({ db, dataDir: dataDir.path }), id, recording);

  expect(await response.json()).toEqual({ kept: true });
  expect(await endState(db, id)).toEqual({ status: "ended", endedAt: endTime.getTime() });
  expect(await recordingFile(dataDir.path, id).bytes()).toEqual(recording);
});

test("POST /api/sessions/:id/end queues the analysis of a kept session and wakes the queue once", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const analysisQueue = fakeQueue();

  await postEnd(testApp({ db, dataDir: dataDir.path, analysisQueue }), id, recording);

  expect(findAnalysis(db, id)).toEqual({ status: "queued" });
  expect(analysisQueue.wake).toHaveBeenCalledTimes(1);
});

test("POST /api/sessions/:id/end of a session the learner never spoke in leaves no analysis and wakes nothing", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "partner");
  const analysisQueue = fakeQueue();

  await postEnd(testApp({ db, dataDir: dataDir.path, analysisQueue }), id, recording);

  expect(findAnalysis(db, id)).toBeUndefined();
  expect(analysisQueue.wake).not.toHaveBeenCalled();
});

test("a repeated end leaves an analysis that is already running as it is", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const app = testApp({ db, dataDir: dataDir.path });
  await postEnd(app, id, recording);
  db.update(schema.analyses)
    .set({ status: "reviewing" })
    .where(eq(schema.analyses.sessionId, id))
    .run();

  const response = await postEnd(app, id, recording);

  expect(await response.json()).toEqual({ kept: true });
  expect(findAnalysis(db, id)).toEqual({ status: "reviewing" });
});

test("GET /api/sessions/:id/analysis gives the status of the session's analysis", async () => {
  const db = openDatabase(":memory:");
  const id = sessionWithAnalysis(db, "reviewing", endTime);

  const response = await request(db, `/api/sessions/${id}/analysis`);

  expect(response.status).toBe(200);
  expect(analysisStateSchema.parse(await response.json())).toEqual({ status: "reviewing" });
});

test("GET /api/sessions/:id/analysis of a session without an analysis or an unknown session responds with 404", async () => {
  const db = openDatabase(":memory:");
  const ended = insertSession(db, 1000);

  const missing = await request(db, `/api/sessions/${ended}/analysis`);
  const unknown = await request(db, `/api/sessions/${crypto.randomUUID()}/analysis`);

  expect(missing.status).toBe(404);
  expect(await missing.json()).toEqual({ error: "Not found" });
  expect(unknown.status).toBe(404);
  expect(await unknown.json()).toEqual({ error: "Not found" });
});

test("POST /api/sessions/:id/analysis/retry queues a failed analysis again dated now and wakes the queue once", async () => {
  const db = openDatabase(":memory:");
  const id = sessionWithAnalysis(db, "failed", endTime);
  const analysisQueue = fakeQueue();
  setSystemTime(retryTime);

  const response = await postRetry(testApp({ db, analysisQueue }), id);

  expect(response.status).toBe(202);
  expect(analysisStateSchema.parse(await response.json())).toEqual({ status: "queued" });
  expect(storedAnalysis(db, id)).toEqual({ status: "queued", queuedAt: retryTime });
  expect(analysisQueue.wake).toHaveBeenCalledTimes(1);
});

test.each(["queued", "done"] as const)(
  "POST /api/sessions/:id/analysis/retry of a %s analysis responds with 409, leaves it as it is and wakes nothing",
  async (status) => {
    const db = openDatabase(":memory:");
    const id = sessionWithAnalysis(db, status, endTime);
    const analysisQueue = fakeQueue();
    setSystemTime(retryTime);

    const response = await postRetry(testApp({ db, analysisQueue }), id);

    expect(response.status).toBe(409);
    expect(await response.json()).toEqual({ error: "Only a failed analysis can be retried" });
    expect(storedAnalysis(db, id)).toEqual({ status, queuedAt: endTime });
    expect(analysisQueue.wake).not.toHaveBeenCalled();
  },
);

test("POST /api/sessions/:id/analysis/retry of a session without an analysis responds with 404 and wakes nothing", async () => {
  const db = openDatabase(":memory:");
  const id = insertSession(db, 1000);
  const analysisQueue = fakeQueue();

  const response = await postRetry(testApp({ db, analysisQueue }), id);

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
  expect(analysisQueue.wake).not.toHaveBeenCalled();
});

test("GET /api/sessions/:id/report gives the report of a done analysis", async () => {
  const db = openDatabase(":memory:");
  const id = insertSession(db, 1000);
  db.insert(schema.analyses)
    .values({
      sessionId: id,
      status: "done",
      queuedAt: endTime,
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
      words: [],
    })
    .run();

  const response = await request(db, `/api/sessions/${id}/report`);

  expect(response.status).toBe(200);
  expect(reportSchema.parse(await response.json())).toMatchObject({
    sessionId: id,
    practiceLanguage: "en",
    startedAt: 1000,
    speakingMs: 3900,
    summary: sampleReview.summary,
  });
});

test("GET /api/sessions/:id/report of an analysis that isn't done or an unknown session responds with 404", async () => {
  const db = openDatabase(":memory:");
  const id = sessionWithAnalysis(db, "reviewing", endTime);

  const unfinished = await request(db, `/api/sessions/${id}/report`);
  const unknown = await request(db, `/api/sessions/${crypto.randomUUID()}/report`);

  expect(unfinished.status).toBe(404);
  expect(await unfinished.json()).toEqual({ error: "Not found" });
  expect(unknown.status).toBe(404);
  expect(await unknown.json()).toEqual({ error: "Not found" });
});

test("GET /api/sessions/:id/audio gives the stretch of the recording as a WAV", async () => {
  await using dataDir = await temporaryDataDir();
  const { app, id } = await endedWithRamp(dataDir.path);

  const response = await getAudio(app, id, "?startMs=10&endMs=20");

  expect(response.status).toBe(200);
  expect(response.headers.get("content-type")).toBe("audio/wav");
  expect(await response.bytes()).toEqual(await encodeWav([ramp.slice(160, 320)], 16_000).bytes());
});

test("GET /api/sessions/:id/audio of an unknown session responds with 404 even with a recording under its id", async () => {
  await using dataDir = await temporaryDataDir();
  const id = crypto.randomUUID();
  saveRecording(dataDir.path, id, rampRecording);

  const response = await getAudio(testApp({ dataDir: dataDir.path }), id, "?startMs=10&endMs=20");

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test("GET /api/sessions/:id/audio of a session without a recording responds with 404", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = createSession(db).id;
  const app = testApp({ db, dataDir: dataDir.path });

  const response = await getAudio(app, id, "?startMs=10&endMs=20");

  expect(response.status).toBe(404);
  expect(await response.json()).toEqual({ error: "Not found" });
});

test.each([
  ["", "startMs: Invalid input: expected number, received NaN"],
  ["?startMs=10", "endMs: Invalid input: expected number, received NaN"],
  ["?startMs=10&endMs=10", "endMs: endMs must be after startMs"],
  ["?startMs=20&endMs=10", "endMs: endMs must be after startMs"],
  ["?startMs=-10&endMs=20", "startMs: Too small: expected number to be >=0"],
  ["?startMs=10.5&endMs=20", "startMs: Invalid input: expected int, received number"],
  ["?startMs=10&endMs=later", "endMs: Invalid input: expected number, received NaN"],
])("GET /api/sessions/:id/audio%s responds with 400", async (query, error) => {
  await using dataDir = await temporaryDataDir();
  const { app, id } = await endedWithRamp(dataDir.path);

  const response = await getAudio(app, id, query);

  expect(response.status).toBe(400);
  expect(await response.json()).toEqual({ error });
});

test("DELETE /api/sessions/:id also removes the recording", async () => {
  await using dataDir = await temporaryDataDir();
  const db = openDatabase(":memory:");
  const id = sessionWithTurn(db, "learner");
  const app = testApp({ db, dataDir: dataDir.path });
  await postEnd(app, id, recording);

  const response = await app.request(`/api/sessions/${id}`, {
    method: "DELETE",
    headers: localHeaders,
  });

  expect(response.status).toBe(204);
  expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
});
