import type { AnalysisState } from "@triolingo/shared/analysis";
import { and, asc, eq, inArray } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

export type AnalysisQueue = { wake(): Promise<void> };

const unfinishedStatuses = ["queued", "transcribing", "reviewing"] as const;

export function queueAnalysis(db: Database, sessionId: string): void {
  db.insert(schema.analyses)
    .values({ sessionId, status: "queued", queuedAt: new Date() })
    .onConflictDoNothing()
    .run();
}

export function retryAnalysis(db: Database, sessionId: string): void {
  db.update(schema.analyses)
    .set({ status: "queued", queuedAt: new Date() })
    .where(and(eq(schema.analyses.sessionId, sessionId), eq(schema.analyses.status, "failed")))
    .run();
}

export function findAnalysis(db: Database, sessionId: string): AnalysisState | undefined {
  return db
    .select({ status: schema.analyses.status })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
}

function oldestUnfinished(db: Database): string | undefined {
  return db
    .select({ sessionId: schema.analyses.sessionId })
    .from(schema.analyses)
    .where(inArray(schema.analyses.status, unfinishedStatuses))
    .orderBy(asc(schema.analyses.queuedAt), asc(schema.analyses.sessionId))
    .limit(1)
    .get()?.sessionId;
}

function failIfUnfinished(db: Database, sessionId: string): void {
  db.update(schema.analyses)
    .set({ status: "failed" })
    .where(
      and(
        eq(schema.analyses.sessionId, sessionId),
        inArray(schema.analyses.status, unfinishedStatuses),
      ),
    )
    .run();
}

export function createAnalysisQueue(
  db: Database,
  analyze: (sessionId: string) => Promise<void>,
): AnalysisQueue {
  let running = false;
  let loop = Promise.resolve();

  const run = async (sessionId: string) => {
    try {
      await analyze(sessionId);
    } catch (error) {
      console.error(`Analysis of ${sessionId} failed`, error);
    }
    failIfUnfinished(db, sessionId);
  };

  const runUntilEmpty = async () => {
    try {
      let sessionId = oldestUnfinished(db);
      while (sessionId !== undefined) {
        await run(sessionId);
        sessionId = oldestUnfinished(db);
      }
    } catch (error) {
      console.error(error);
    }
    running = false;
  };

  return {
    wake() {
      if (!running) {
        running = true;
        loop = runUntilEmpty();
      }
      return loop;
    },
  };
}
