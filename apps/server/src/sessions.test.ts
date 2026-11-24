import { afterEach, beforeEach, describe, expect, mock, setSystemTime, test } from "bun:test";
import { type AnalysisState, analysisStateSchema } from "@triolingo/shared/analysis";
import { sessionStartSchema } from "@triolingo/shared/session";
import { type Settings, defaultSettings, patienceTurnEnd } from "@triolingo/shared/settings";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { eq } from "drizzle-orm";
import { findAnalysis } from "./analysis/queue";
import { sampleReview } from "./analysis/test-review";
import type { ConversationModel } from "./conversation/model";
import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { addAnalysis, addSession, addTurns, testDb } from "./db/test-db";
import { recordPatterns } from "./learning/patterns";
import { ayer, patternNote, reviewWith } from "./learning/test-mistakes";
import { recordingPath, saveRecording } from "./recording";
import { abandonLiveSessions, sessionStart } from "./sessions";
import { readSettings, writeSettings } from "./settings";
import {
  expectError,
  get,
  localHeaders,
  postEnd,
  shortRecording,
  temporaryDataDir,
  testApp,
} from "./test-app";

const endTime = new Date("2026-10-11T12:30:00.000Z");
const retryTime = new Date("2026-10-11T13:00:00.000Z");

const ramp = Int16Array.from({ length: recordingSampleRate }, (_, index) => index);
const rampRecording = await encodeWav([ramp], recordingSampleRate).bytes();

const partner: ConversationModel = {
  async *reply() {
    yield "Hi!";
  },
};

let db: Database;

beforeEach(() => {
  db = testDb();
});

afterEach(() => {
  setSystemTime();
});

type AppOptions = NonNullable<Parameters<typeof testApp>[0]>;

function request(path: string, method = "GET", options: AppOptions = {}) {
  return testApp({ db, ...options }).request(path, { method, headers: localHeaders });
}

function sessionWithTurn(speaker: "learner" | "partner", status: "live" | "abandoned" = "live") {
  const id = addSession(db, { status });
  addTurns(db, id, [{ speaker, text: "Hi there!", atMs: 1000 }]);
  return id;
}

function sessionWithAnalysis(status: AnalysisState["status"], queuedAt: Date) {
  const id = addSession(db, { startedAt: new Date(1000) });
  addAnalysis(db, id, { status, queuedAt });
  return id;
}

function storedSession(id: string) {
  return db.select().from(schema.sessions).where(eq(schema.sessions.id, id)).get();
}

function storedAnalysis(id: string) {
  return db.select().from(schema.analyses).where(eq(schema.analyses.sessionId, id)).get();
}

function end(id: string, dataDir: string, recording = shortRecording, options: AppOptions = {}) {
  return postEnd(testApp({ db, dataDir, ...options }), id, recording);
}

function recordingFile(dataDir: string, id: string) {
  return Bun.file(recordingPath(dataDir, id));
}

function fakeQueue() {
  return { wake: mock(() => Promise.resolve()) };
}

async function endedWithRamp(dataDir: string) {
  const id = sessionWithTurn("learner");
  const app = testApp({ db, dataDir });
  await postEnd(app, id, rampRecording);
  return { app, id };
}

test("sessionStart: English has no language hint and keeps the speed", () => {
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

describe("POST /api/sessions", () => {
  test("201 with the session start, stored as a live session", async () => {
    const french: Settings = { ...defaultSettings, practiceLanguage: "fr", partnerName: "Léa" };
    writeSettings(db, french);
    const requestedAt = Date.now();

    const response = await request("/api/sessions", "POST");

    expect(response.status).toBe(201);
    const start = sessionStartSchema.parse(await response.json());
    expect(start).toEqual(sessionStart(start.id, french));
    expect(start).toMatchObject({ flux: { languageHint: "fr" }, tts: { speed: null } });
    const stored = db.select().from(schema.sessions).get();
    expect(stored).toMatchObject({
      id: start.id,
      language: "fr",
      status: "live",
      endedAt: null,
      settings: french,
    });
    expect(stored?.startedAt.getTime()).toBeGreaterThanOrEqual(requestedAt);
  });

  test.each([
    ["the default, GPT-6.2 Astra", "claude-sonnet-5-5", { "gpt-6-astra": partner }, "gpt-6-astra"],
    [
      "the smartest model left",
      "gpt-6-astra",
      { "claude-sonnet-5-5": partner },
      "claude-sonnet-5-5",
    ],
  ] as const)(
    "an unavailable saved model gives way to %s",
    async (_, saved, conversations, partnerModel) => {
      writeSettings(db, { ...defaultSettings, partnerModel: saved });

      const response = await request("/api/sessions", "POST", { conversations });

      const { id } = sessionStartSchema.parse(await response.json());
      expect(storedSession(id)?.settings.partnerModel).toBe(partnerModel);
      expect(readSettings(db).partnerModel).toBe(saved);
    },
  );

  test.each([
    ["come from earlier conversations in its language", true, [patternNote(3, ayer)]],
    ["are empty when practice targets are off", false, []],
  ])("targets %s", async (_, practiceTargets, targets) => {
    recordPatterns(db, addSession(db, { startedAt: new Date(1000) }), sampleReview);
    const spanish = addSession(db, { startedAt: new Date(2000), language: "es" });
    recordPatterns(db, spanish, reviewWith([ayer]));
    writeSettings(db, { ...defaultSettings, practiceLanguage: "es", practiceTargets });

    const response = await request("/api/sessions", "POST");

    const { id } = sessionStartSchema.parse(await response.json());
    const stored = db.select().from(schema.sessions).where(eq(schema.sessions.id, id)).get();
    expect(stored?.targets).toEqual(targets);
  });
});

test("abandonLiveSessions marks only live sessions abandoned", () => {
  const ended = addSession(db);
  const live = addSession(db, { status: "live" });

  abandonLiveSessions(db);

  expect(storedSession(ended)?.status).toBe("ended");
  expect(storedSession(live)?.status).toBe("abandoned");
});

describe("POST /api/sessions/:id/end", () => {
  test.each(["live", "abandoned"] as const)("keeps a %s session with speech", async (status) => {
    await using dataDir = await temporaryDataDir();
    const id = sessionWithTurn("learner", status);
    const analysisQueue = fakeQueue();
    setSystemTime(endTime);

    const response = await end(id, dataDir.path, shortRecording, { analysisQueue });

    expect(await response.json()).toEqual({ kept: true });
    expect(storedSession(id)).toMatchObject({ status: "ended", endedAt: endTime });
    expect(await recordingFile(dataDir.path, id).bytes()).toEqual(shortRecording);
    expect(findAnalysis(db, id)).toEqual({ status: "queued" });
    expect(analysisQueue.wake).toHaveBeenCalledTimes(1);
  });

  test("drops a session the learner never spoke in", async () => {
    await using dataDir = await temporaryDataDir();
    const id = sessionWithTurn("partner");
    const analysisQueue = fakeQueue();

    const response = await end(id, dataDir.path, shortRecording, { analysisQueue });

    expect(await response.json()).toEqual({ kept: false });
    expect(db.select().from(schema.sessions).all()).toEqual([]);
    expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
    expect(analysisQueue.wake).not.toHaveBeenCalled();
  });

  test("400 for a body that isn't a WAV", async () => {
    await using dataDir = await temporaryDataDir();
    const id = sessionWithTurn("learner");

    const response = await end(id, dataDir.path, shortRecording.slice(0, -2));

    await expectError(response, 400, "The recording must be a 16 kHz mono 16-bit PCM WAV");
    expect(storedSession(id)).toMatchObject({ status: "live", endedAt: null });
    expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
  });

  test("404 for an unknown session", async () => {
    await using dataDir = await temporaryDataDir();
    const id = crypto.randomUUID();

    const response = await postEnd(testApp({ dataDir: dataDir.path }), id, shortRecording);

    await expectError(response, 404, "Not found");
    expect(await recordingFile(dataDir.path, id).exists()).toBe(false);
  });

  test("ending twice changes only the recording", async () => {
    await using dataDir = await temporaryDataDir();
    const id = sessionWithTurn("learner");
    const app = testApp({ db, dataDir: dataDir.path });
    const retried = await encodeWav([Int16Array.of(440, -440)], recordingSampleRate).bytes();
    setSystemTime(endTime);
    await postEnd(app, id, shortRecording);
    db.update(schema.analyses)
      .set({ status: "reviewing" })
      .where(eq(schema.analyses.sessionId, id))
      .run();
    setSystemTime(new Date(endTime.getTime() + 60_000));

    await postEnd(app, id, retried);

    expect(storedSession(id)).toMatchObject({ status: "ended", endedAt: endTime });
    expect(findAnalysis(db, id)).toEqual({ status: "reviewing" });
    expect(await recordingFile(dataDir.path, id).bytes()).toEqual(retried);
  });
});

test.each([
  ["an analysis that isn't there", "analysis", "GET", () => addSession(db)],
  ["a retry without an analysis", "analysis/retry", "POST", () => addSession(db)],
  ["a report that isn't ready", "report", "GET", () => sessionWithAnalysis("reviewing", endTime)],
])("404 for %s", async (_, path, method, makeId) => {
  await expectError(await request(`/api/sessions/${makeId()}/${path}`, method), 404, "Not found");
});

describe("POST /api/sessions/:id/analysis/retry", () => {
  test("requeues a failed analysis and wakes the queue", async () => {
    const id = sessionWithAnalysis("failed", endTime);
    const analysisQueue = fakeQueue();
    setSystemTime(retryTime);

    const response = await request(`/api/sessions/${id}/analysis/retry`, "POST", { analysisQueue });

    expect(response.status).toBe(202);
    expect(analysisStateSchema.parse(await response.json())).toEqual({ status: "queued" });
    expect(storedAnalysis(id)).toMatchObject({ status: "queued", queuedAt: retryTime });
    expect(analysisQueue.wake).toHaveBeenCalledTimes(1);
  });

  test.each(["queued", "done"] as const)("409 for a %s analysis, left as is", async (status) => {
    const id = sessionWithAnalysis(status, endTime);
    const analysisQueue = fakeQueue();
    setSystemTime(retryTime);

    const response = await request(`/api/sessions/${id}/analysis/retry`, "POST", {
      analysisQueue,
    });

    await expectError(response, 409, "Only a failed analysis can be retried");
    expect(storedAnalysis(id)).toMatchObject({ status, queuedAt: endTime });
    expect(analysisQueue.wake).not.toHaveBeenCalled();
  });
});

describe("GET /api/sessions/:id/audio", () => {
  test("returns a stretch of the recording as a WAV", async () => {
    await using dataDir = await temporaryDataDir();
    const { app, id } = await endedWithRamp(dataDir.path);

    const response = await get(app, `/api/sessions/${id}/audio?startMs=10&endMs=20`);

    expect(response.status).toBe(200);
    expect(response.headers.get("content-type")).toBe("audio/wav");
    expect(await response.bytes()).toEqual(
      await encodeWav([ramp.slice(160, 320)], recordingSampleRate).bytes(),
    );
  });

  test.each([
    ["a recording under an unknown id", () => crypto.randomUUID(), true],
    ["a session without a recording", () => sessionWithTurn("learner"), false],
  ])("404 for %s", async (_, makeId, hasFile) => {
    await using dataDir = await temporaryDataDir();
    const id = makeId();
    if (hasFile) {
      saveRecording(dataDir.path, id, rampRecording);
    }

    const response = await get(
      testApp({ db, dataDir: dataDir.path }),
      `/api/sessions/${id}/audio?startMs=10&endMs=20`,
    );

    await expectError(response, 404, "Not found");
  });

  test.each([
    ["no range", "", "startMs: Invalid input: expected number, received NaN"],
    ["an empty range", "?startMs=10&endMs=10", "endMs: endMs must be after startMs"],
    ["a negative start", "?startMs=-10&endMs=20", "startMs: Too small: expected number to be >=0"],
    [
      "a fractional start",
      "?startMs=10.5&endMs=20",
      "startMs: Invalid input: expected int, received number",
    ],
  ])("400 for %s", async (_, query, error) => {
    await using dataDir = await temporaryDataDir();
    const { app, id } = await endedWithRamp(dataDir.path);

    await expectError(await get(app, `/api/sessions/${id}/audio${query}`), 400, error);
  });
});
