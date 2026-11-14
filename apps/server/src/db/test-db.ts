import type { MetricKey } from "@triolingo/shared/metrics";
import type { PronunciationResult } from "@triolingo/shared/pronunciation";
import { defaultSettings } from "@triolingo/shared/settings";
import { type Database, openDatabase } from "./client";
import * as schema from "./schema";

export const noMetrics: Record<MetricKey, number | null> = {
  wpm: null,
  mlr: null,
  midClausePauses: null,
  longPauses: null,
  fillers: null,
  errors: null,
  mtld: null,
  wordsPerTurn: null,
  correctSounds: null,
  unreducedVowels: null,
};

export function pronunciationResult(
  fields: Partial<PronunciationResult> = {},
): PronunciationResult {
  return {
    phonesChecked: 40,
    cleanPhones: [],
    correctPct: 90,
    sounds: [],
    unreduced: [],
    unreducedWords: 0,
    unclear: [],
    ...fields,
  };
}

export function testDb(): Database {
  return openDatabase(":memory:");
}

export function addSession(
  db: Database,
  fields: Partial<Omit<typeof schema.sessions.$inferInsert, "id">> = {},
): string {
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language: "en",
      status: "ended",
      startedAt: new Date(),
      settings: defaultSettings,
      ...fields,
    })
    .run();
  return id;
}

export function addAnalysis(
  db: Database,
  sessionId: string,
  fields: Partial<Omit<typeof schema.analyses.$inferInsert, "sessionId">> = {},
): void {
  db.insert(schema.analyses)
    .values({ sessionId, status: "done", queuedAt: new Date(), ...fields })
    .run();
}

export type TurnRow = Omit<typeof schema.turns.$inferInsert, "sessionId">;

export function addTurns(db: Database, sessionId: string, turns: TurnRow[]): void {
  db.insert(schema.turns)
    .values(turns.map((turn) => ({ ...turn, sessionId })))
    .run();
}
