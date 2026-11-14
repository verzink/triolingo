import {
  afterEach,
  beforeEach,
  describe,
  expect,
  mock,
  setSystemTime,
  spyOn,
  test,
} from "bun:test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import { eq } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { addAnalysis, addSession, testDb } from "../db/test-db";
import { createAnalysisQueue, findAnalysis, queueAnalysis } from "./queue";

const monday = new Date("2026-10-12T09:30:00.000Z");
const tuesday = new Date("2026-10-13T18:00:00.000Z");
const wednesday = new Date("2026-10-14T08:15:00.000Z");

let db: Database;

beforeEach(() => {
  db = testDb();
});

afterEach(() => {
  setSystemTime();
  mock.restore();
});

function startSession() {
  return addSession(db, { startedAt: monday });
}

function sessionWithAnalysis(status: AnalysisState["status"], queuedAt: Date) {
  const sessionId = startSession();
  addAnalysis(db, sessionId, { status, queuedAt });
  return sessionId;
}

function setStatus(sessionId: string, status: AnalysisState["status"]) {
  db.update(schema.analyses).set({ status }).where(eq(schema.analyses.sessionId, sessionId)).run();
}

function statuses() {
  const rows = db.select().from(schema.analyses).all();
  return Object.fromEntries(rows.map(({ sessionId, status }) => [sessionId, status]));
}

function fakeAnalyze() {
  const log: string[] = [];
  const analyze = mock(async (sessionId: string) => {
    log.push(`start ${sessionId}`);
    await Bun.sleep(0);
    setStatus(sessionId, "done");
    log.push(`end ${sessionId}`);
  });
  return { analyze, log };
}

function oneAtATime(...sessionIds: string[]) {
  return sessionIds.flatMap((sessionId) => [`start ${sessionId}`, `end ${sessionId}`]);
}

describe("createAnalysisQueue", () => {
  test("marks a failing analysis failed, logs it and goes on", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => undefined);
    const failure = new Error("Transcription failed");
    const failing = sessionWithAnalysis("queued", monday);
    const next = sessionWithAnalysis("queued", tuesday);
    const { analyze } = fakeAnalyze();
    analyze.mockImplementationOnce((sessionId) => {
      setStatus(sessionId, "transcribing");
      return Promise.reject(failure);
    });

    await createAnalysisQueue(db, analyze).wake();

    expect(statuses()).toEqual({ [failing]: "failed", [next]: "done" });
    expect(logged).toHaveBeenCalledWith(`Analysis of ${failing} failed`, failure);
  });

  test("survives a database error and picks up on the next wake", async () => {
    const logged = spyOn(console, "error").mockImplementation(() => undefined);
    const stuck = sessionWithAnalysis("queued", monday);
    const { analyze } = fakeAnalyze();
    const queue = createAnalysisQueue(db, analyze);
    db.$client.exec(
      "CREATE TRIGGER disk_full BEFORE UPDATE ON analyses BEGIN SELECT RAISE(ABORT, 'disk is full'); END",
    );

    await queue.wake();

    expect(findAnalysis(db, stuck)).toEqual({ status: "queued" });
    expect(logged).toHaveBeenLastCalledWith(expect.objectContaining({ message: "disk is full" }));

    db.$client.exec("DROP TRIGGER disk_full");
    await queue.wake();

    expect(findAnalysis(db, stuck)).toEqual({ status: "done" });
  });

  test("an analysis that returns unfinished is failed, not rerun", async () => {
    const unfinished = sessionWithAnalysis("queued", monday);
    const { analyze } = fakeAnalyze();
    analyze.mockImplementationOnce((sessionId) => {
      setStatus(sessionId, "reviewing");
      return Promise.resolve();
    });
    const queue = createAnalysisQueue(db, analyze);

    await queue.wake();
    await queue.wake();

    expect(findAnalysis(db, unfinished)).toEqual({ status: "failed" });
    expect(analyze).toHaveBeenCalledTimes(1);
  });

  test("the first wake resumes what a restart cut off, oldest first", async () => {
    const reviewing = sessionWithAnalysis("reviewing", wednesday);
    const done = sessionWithAnalysis("done", monday);
    const queued = sessionWithAnalysis("queued", tuesday);
    const failed = sessionWithAnalysis("failed", monday);
    const transcribing = sessionWithAnalysis("transcribing", monday);
    const { analyze, log } = fakeAnalyze();

    await createAnalysisQueue(db, analyze).wake();

    expect(log).toEqual(oneAtATime(transcribing, queued, reviewing));
    expect(statuses()).toEqual({
      [reviewing]: "done",
      [done]: "done",
      [queued]: "done",
      [failed]: "failed",
      [transcribing]: "done",
    });
  });

  test("an analysis queued mid-run is picked up by the same loop", async () => {
    const first = sessionWithAnalysis("queued", monday);
    const second = startSession();
    const { analyze, log } = fakeAnalyze();
    const queue = createAnalysisQueue(db, analyze);

    const firstWake = queue.wake();
    queueAnalysis(db, second);
    const secondWake = queue.wake();
    await firstWake;

    expect(secondWake).toBe(firstWake);
    expect(log).toEqual(oneAtATime(first, second));
    expect(statuses()).toEqual({ [first]: "done", [second]: "done" });
  });
});
