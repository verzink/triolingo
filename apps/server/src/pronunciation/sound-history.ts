import { soundKey, soundTip, soundTitle } from "@triolingo/pronunciation/sounds";
import type { LanguageCode } from "@triolingo/shared/languages";
import type { PatternStatus } from "@triolingo/shared/patterns";
import type { Stats } from "@triolingo/shared/stats";
import { and, asc, eq, sql } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

type Sound = Stats["sounds"][number];

type ReportedSound = Omit<Sound, "status"> & { expected: string };

type DoneCheck = ReturnType<typeof doneChecks>[number];

type SoundTimeline = { reportTimes: number[]; cleanTimes: number[] };

const recurringReportConversations = 2;

const improvingCleanConversations = 2;

const masteredCleanConversations = 4;

export function soundStatus({ reportTimes, cleanTimes }: SoundTimeline): PatternStatus {
  const latestReport = Math.max(...reportTimes);
  const cleanAfter = cleanTimes.filter((time) => time > latestReport).length;
  if (cleanAfter >= masteredCleanConversations) {
    return "mastered";
  }
  if (cleanAfter >= improvingCleanConversations) {
    return "improving";
  }
  if (reportTimes.length >= recurringReportConversations) {
    return "recurring";
  }
  return "new";
}

function doneChecks(db: Database, language: LanguageCode) {
  return db
    .select({
      sessionId: schema.analyses.sessionId,
      startedAt: schema.sessions.startedAt,
      pronunciation: schema.analyses.pronunciation,
    })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(
      and(
        eq(schema.sessions.language, language),
        sql`json_extract(${schema.analyses.pronunciation}, '$.status') = 'done'`,
      ),
    )
    .orderBy(asc(schema.sessions.startedAt), asc(schema.analyses.sessionId))
    .all()
    .flatMap(({ sessionId, startedAt, pronunciation }) =>
      pronunciation?.status === "done"
        ? [{ sessionId, startedAt: startedAt.getTime(), result: pronunciation.result }]
        : [],
    );
}

function timesClean(checks: readonly DoneCheck[], expected: string): number[] {
  return checks
    .filter(({ result }) => result.cleanPhones.includes(expected))
    .map(({ startedAt }) => startedAt);
}

export function soundHistories(db: Database, language: LanguageCode): Stats["sounds"] {
  const checks = doneChecks(db, language);
  const sounds = new Map<string, ReportedSound>();
  for (const { sessionId, startedAt, result } of checks) {
    for (const { expected, heard, count, examples } of result.sounds) {
      const key = soundKey(expected, heard);
      const sound = sounds.get(key) ?? {
        key,
        expected,
        title: soundTitle(expected, heard),
        tip: soundTip(expected, heard),
        hits: [],
      };
      sound.hits.push({
        sessionId,
        startedAt,
        count,
        examples: examples.map(({ word }) => ({ word })),
      });
      sounds.set(key, sound);
    }
  }
  return [...sounds.values()].map(({ key, expected, title, tip, hits }) => ({
    key,
    title,
    tip,
    status: soundStatus({
      reportTimes: hits.map(({ startedAt }) => startedAt),
      cleanTimes: timesClean(checks, expected),
    }),
    hits,
  }));
}
