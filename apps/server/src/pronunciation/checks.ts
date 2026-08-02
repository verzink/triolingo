import type { PendingCheck } from "@triolingo/shared/pronunciation";
import { asc, sql } from "drizzle-orm";
import { turnsWithWords } from "../analysis/pipeline";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { recordingMs } from "../recording";
import type { Phonemizer } from "./g2p";

export function pendingChecks(
  db: Database,
  dataDir: string,
  phonemize: Phonemizer,
): PendingCheck[] {
  const pending = db
    .select({ sessionId: schema.analyses.sessionId, words: schema.analyses.words })
    .from(schema.analyses)
    .where(sql`json_extract(${schema.analyses.pronunciation}, '$.status') = 'pending'`)
    .orderBy(asc(schema.analyses.queuedAt), asc(schema.analyses.sessionId))
    .all();
  return pending.map(({ sessionId, words }) => ({
    sessionId,
    audioMs: recordingMs(dataDir, sessionId),
    turns: turnsWithWords(db, sessionId, words ?? []).turnWords.map((turn) => ({
      words: turn.words.map((word) => ({ ...word, phones: phonemize(word.text) })),
    })),
  }));
}
