import { afterEach, expect, mock, setSystemTime, spyOn, test } from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import { defaultSettings } from "@triolingo/shared/settings";
import { eq } from "drizzle-orm";
import { type Database, openDatabase } from "../db/client";
import * as schema from "../db/schema";
import { createAnalysisQueue, findAnalysis, queueAnalysis, retryAnalysis } from "./queue";

afterEach(() => {
  setSystemTime();
  mock.restore();
});

const monday = new Date("2026-10-12T09:30:00.000Z");
const tuesday = new Date("2026-10-13T18:00:00.000Z");
const wednesday = new Date("2026-10-14T08:15:00.000Z");

function startSession(db: Database) {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({ id, language: "en", status: "ended", startedAt: monday, settings: defaultSettings })
    .run();
  return id;
}

function sessionWithAnalysis(db: Database, status: AnalysisState["status"], queuedAt: Date) {
  const sessionId = startSession(db);
  db.insert(schema.analyses).values({ sessionId, status, queuedAt }).run();
  return sessionId;
}

function setStatus(db: Database, sessionId: string, status: AnalysisState["status"]) {
  db.update(schema.analyses).set({ status }).where(eq(schema.analyses.sessionId, sessionId)).run();
}

function storedAnalysis(db: Database, sessionId: string) {
  return db
    .select({ status: schema.analyses.status, queuedAt: schema.analyses.queuedAt })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

function statuses(db: Database) {
  const rows = db
    .select({ sessionId: schema.analyses.sessionId, status: schema.analyses.status })
    .from(schema.analyses)
    .all();
  return Object.fromEntries(rows.map(({ sessionId, status }) => [sessionId, status]));
}

function fakeAnalyze(db: Database) {
  const log: string[] = [];
  const analyze = mock(async (sessionId: string) => {
    log.push(`start ${sessionId}`);
    await Bun.sleep(0);
    setStatus(db, sessionId, "done");
    log.push(`end ${sessionId}`);
  });
  return { analyze, log };
}

function oneAtATime(...sessionIds: string[]) {
  return sessionIds.flatMap((sessionId) => [`start ${sessionId}`, `end ${sessionId}`]);
}

test("queueing stores a queued analysis dated now and leaves an existing analysis as it is", () => {
  const db = openDatabase(":memory:");
  const ended = startSession(db);
  const done = sessionWithAnalysis(db, "done", monday);
  setSystemTime(tuesday);

  queueAnalysis(db, ended);
  queueAnalysis(db, done);

  expect(storedAnalysis(db, ended)).toEqual({ status: "queued", queuedAt: tuesday });
  expect(storedAnalysis(db, done)).toEqual({ status: "done", queuedAt: monday });
});

test("finding an analysis gives its status, and nothing for a conversation without one or an unknown id", () => {
  const db = openDatabase(":memory:");
  const reviewing = sessionWithAnalysis(db, "reviewing", monday);
  const ended = startSession(db);

  expect(findAnalysis(db, reviewing)).toEqual({ status: "reviewing" });
  expect(findAnalysis(db, ended)).toBeUndefined();
  expect(findAnalysis(db, crypto.randomUUID())).toBeUndefined();
});

test("retrying queues a failed analysis again dated now and leaves done and queued ones alone", () => {
  const db = openDatabase(":memory:");
  const failed = sessionWithAnalysis(db, "failed", monday);
  const done = sessionWithAnalysis(db, "done", monday);
  const queued = sessionWithAnalysis(db, "queued", monday);
  setSystemTime(tuesday);

  retryAnalysis(db, failed);
  retryAnalysis(db, done);
  retryAnalysis(db, queued);

  expect(storedAnalysis(db, failed)).toEqual({ status: "queued", queuedAt: tuesday });
  expect(storedAnalysis(db, done)).toEqual({ status: "done", queuedAt: monday });
  expect(storedAnalysis(db, queued)).toEqual({ status: "queued", queuedAt: monday });
});

test("deleting a conversation deletes its analysis", () => {
  const db = openDatabase(":memory:");
  const deleted = sessionWithAnalysis(db, "done", monday);
  const kept = sessionWithAnalysis(db, "done", tuesday);

  db.delete(schema.sessions).where(eq(schema.sessions.id, deleted)).run();

  expect(statuses(db)).toEqual({ [kept]: "done" });
});

test("the queue runs queued analyses one at a time, oldest first, and its wake resolves once all are done", async () => {
  const db = openDatabase(":memory:");
  const middle = sessionWithAnalysis(db, "queued", tuesday);
  const oldest = sessionWithAnalysis(db, "queued", monday);
  const newest = sessionWithAnalysis(db, "queued", wednesday);
  const { analyze, log } = fakeAnalyze(db);

  await createAnalysisQueue(db, analyze).wake();

  expect(log).toEqual(oneAtATime(oldest, middle, newest));
  expect(statuses(db)).toEqual({ [oldest]: "done", [middle]: "done", [newest]: "done" });
});

test("a run that fails leaves its analysis failed, logs the error and the queue goes on", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const failure = new Error("Transcription failed");
  const db = openDatabase(":memory:");
  const failing = sessionWithAnalysis(db, "queued", monday);
  const next = sessionWithAnalysis(db, "queued", tuesday);
  const { analyze } = fakeAnalyze(db);
  analyze.mockImplementationOnce((sessionId) => {
    setStatus(db, sessionId, "transcribing");
    return Promise.reject(failure);
  });

  await createAnalysisQueue(db, analyze).wake();

  expect(statuses(db)).toEqual({ [failing]: "failed", [next]: "done" });
  expect(consoleError).toHaveBeenCalledWith(`Analysis of ${failing} failed`, failure);
});

test("a database error stops the queue without failing its wake, and the next wake runs the analysis it left", async () => {
  const consoleError = spyOn(console, "error").mockImplementation(() => undefined);
  const db = openDatabase(":memory:");
  const stuck = sessionWithAnalysis(db, "queued", monday);
  const { analyze } = fakeAnalyze(db);
  const queue = createAnalysisQueue(db, analyze);
  db.$client.exec(
    "CREATE TRIGGER disk_full BEFORE UPDATE ON analyses BEGIN SELECT RAISE(ABORT, 'disk is full'); END",
  );

  await queue.wake();

  expect(findAnalysis(db, stuck)).toEqual({ status: "queued" });
  expect(consoleError).toHaveBeenLastCalledWith(
    expect.objectContaining({ message: "disk is full" }),
  );

  db.$client.exec("DROP TRIGGER disk_full");
  await queue.wake();

  expect(findAnalysis(db, stuck)).toEqual({ status: "done" });
});

test("a run that ends without finishing leaves its analysis failed and it isn't run again", async () => {
  const db = openDatabase(":memory:");
  const unfinished = sessionWithAnalysis(db, "queued", monday);
  const { analyze } = fakeAnalyze(db);
  analyze.mockImplementationOnce((sessionId) => {
    setStatus(db, sessionId, "reviewing");
    return Promise.resolve();
  });
  const queue = createAnalysisQueue(db, analyze);

  await queue.wake();
  await queue.wake();

  expect(findAnalysis(db, unfinished)).toEqual({ status: "failed" });
  expect(analyze).toHaveBeenCalledTimes(1);
});

test("the first wake runs analyses a restart cut off along with queued ones, oldest first, but not done or failed ones", async () => {
  const db = openDatabase(":memory:");
  const reviewing = sessionWithAnalysis(db, "reviewing", wednesday);
  const done = sessionWithAnalysis(db, "done", monday);
  const queued = sessionWithAnalysis(db, "queued", tuesday);
  const failed = sessionWithAnalysis(db, "failed", monday);
  const transcribing = sessionWithAnalysis(db, "transcribing", monday);
  const { analyze, log } = fakeAnalyze(db);

  await createAnalysisQueue(db, analyze).wake();

  expect(log).toEqual(oneAtATime(transcribing, queued, reviewing));
  expect(statuses(db)).toEqual({
    [reviewing]: "done",
    [done]: "done",
    [queued]: "done",
    [failed]: "failed",
    [transcribing]: "done",
  });
});

test("an analysis queued while the queue runs is run by the same loop after the current one", async () => {
  const db = openDatabase(":memory:");
  const first = sessionWithAnalysis(db, "queued", monday);
  const second = startSession(db);
  const { analyze, log } = fakeAnalyze(db);
  const queue = createAnalysisQueue(db, analyze);

  const firstWake = queue.wake();
  queueAnalysis(db, second);
  const secondWake = queue.wake();
  await firstWake;

  expect(secondWake).toBe(firstWake);
  expect(log).toEqual(oneAtATime(first, second));
  expect(statuses(db)).toEqual({ [first]: "done", [second]: "done" });
});

test("a wake after the queue went idle runs what was queued since, also when the first wake found nothing", async () => {
  const db = openDatabase(":memory:");
  const first = startSession(db);
  const second = startSession(db);
  const { analyze } = fakeAnalyze(db);
  const queue = createAnalysisQueue(db, analyze);

  await queue.wake();
  queueAnalysis(db, first);
  await queue.wake();
  queueAnalysis(db, second);
  await queue.wake();

  expect(statuses(db)).toEqual({ [first]: "done", [second]: "done" });
});

test("a conversation deleted while its analysis runs leaves nothing to mark and the queue goes on", async () => {
  const db = openDatabase(":memory:");
  const deleted = sessionWithAnalysis(db, "queued", monday);
  const next = sessionWithAnalysis(db, "queued", tuesday);
  const { analyze, log } = fakeAnalyze(db);

  const running = createAnalysisQueue(db, analyze).wake();
  db.delete(schema.sessions).where(eq(schema.sessions.id, deleted)).run();
  await running;

  expect(log).toEqual(oneAtATime(deleted, next));
  expect(statuses(db)).toEqual({ [next]: "done" });
});
