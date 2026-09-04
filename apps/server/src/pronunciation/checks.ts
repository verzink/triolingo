import type { PendingCheck, PronunciationOutcome } from "@triolingo/shared/pronunciation";
import { asc, eq, sql } from "drizzle-orm";
import { lexicalWords } from "../analysis/fluency";
import { turnsWithWords } from "../analysis/pipeline";
import type { Word } from "../analysis/words";
import type { Database } from "../db/client";
import * as schema from "../db/schema";
import { recordingMs } from "../recording";
import type { Phonemizer } from "./g2p";
import { pronunciationMetrics } from "./state";

export async function pendingChecks(
  db: Database,
  dataDir: string,
  loadPhonemizer: () => Promise<Phonemizer>,
): Promise<PendingCheck[]> {
  const pending = db
    .select({ sessionId: schema.analyses.sessionId, words: schema.analyses.words })
    .from(schema.analyses)
    .where(sql`json_extract(${schema.analyses.pronunciation}, '$.status') = 'pending'`)
    .orderBy(asc(schema.analyses.queuedAt), asc(schema.analyses.sessionId))
    .all();
  if (pending.length === 0) {
    return [];
  }
  const phonemize = await loadPhonemizer();
  return pending.map(({ sessionId, words }) => ({
    sessionId,
    audioMs: recordingMs(dataDir, sessionId),
    turns: turnsWithWords(db, sessionId, words ?? []).turnWords.map((turn) => ({
      words: turn.words.map((word) => ({ ...word, phones: phonemize(word.text) })),
    })),
  }));
}

function learnerWordCount(db: Database, sessionId: string, words: Word[] | null): number {
  const { turnWords } = turnsWithWords(db, sessionId, words ?? []);
  return lexicalWords(turnWords.map((turn) => turn.words)).length;
}

export function saveOutcome(
  db: Database,
  sessionId: string,
  outcome: PronunciationOutcome,
): "saved" | "missing" | "notPending" {
  const analysis = db
    .select({
      pronunciation: schema.analyses.pronunciation,
      words: schema.analyses.words,
      metrics: schema.analyses.metrics,
    })
    .from(schema.analyses)
    .where(eq(schema.analyses.sessionId, sessionId))
    .get();
  if (analysis === undefined) {
    return "missing";
  }
  const { pronunciation, words, metrics } = analysis;
  if (pronunciation?.status !== "pending") {
    return "notPending";
  }
  const mergedMetrics =
    metrics === null
      ? null
      : { ...metrics, ...pronunciationMetrics(outcome, learnerWordCount(db, sessionId, words)) };
  db.update(schema.analyses)
    .set({ pronunciation: outcome, metrics: mergedMetrics })
    .where(eq(schema.analyses.sessionId, sessionId))
    .run();
  return "saved";
}
