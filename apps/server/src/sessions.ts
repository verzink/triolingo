import { languageCodeSchema, languages } from "@triolingo/shared/languages";
import type {
  SessionDetail,
  SessionEnd,
  SessionStart,
  SessionSummary,
} from "@triolingo/shared/session";
import { type Settings, patienceTurnEnd } from "@triolingo/shared/settings";
import { and, asc, desc, eq, lt } from "drizzle-orm";
import * as z from "zod";
import { queueAnalysis } from "./analysis/queue";
import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { pruneUnusedPatterns } from "./learning/patterns";
import { chooseTargets } from "./learning/targets";
import { deleteRecording, saveRecording } from "./recording";
import { readSettings } from "./settings";

export const sessionsQuerySchema = z.object({
  language: languageCodeSchema.optional(),
  before: z.coerce.number().int().positive().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(20),
});

type SessionsQuery = z.output<typeof sessionsQuerySchema>;

type SummaryRow = Omit<typeof schema.sessions.$inferSelect, "settings" | "targets">;

const summaryColumns = {
  id: schema.sessions.id,
  language: schema.sessions.language,
  status: schema.sessions.status,
  startedAt: schema.sessions.startedAt,
  endedAt: schema.sessions.endedAt,
};

const turnColumns = {
  id: schema.turns.id,
  speaker: schema.turns.speaker,
  text: schema.turns.text,
  atMs: schema.turns.atMs,
  startMs: schema.turns.startMs,
  endMs: schema.turns.endMs,
  trigger: schema.turns.trigger,
  interrupted: schema.turns.interrupted,
};

export function sessionStart(id: string, settings: Settings): SessionStart {
  const language = settings.practiceLanguage;
  const { fluxModel, speedControl } = languages[language];
  return {
    id,
    practiceLanguage: language,
    flux: {
      model: fluxModel,
      languageHint: fluxModel === "flux-general-en" ? null : language,
      ...patienceTurnEnd[settings.patience],
    },
    tts: {
      voice: settings.voices[language],
      speed: speedControl ? settings.speed : null,
    },
    sessionMinutes: settings.sessionMinutes,
    firstSpeaker: settings.firstSpeaker,
    partnerName: settings.partnerName,
  };
}

function toSummary(row: SummaryRow): SessionSummary {
  return {
    id: row.id,
    practiceLanguage: row.language,
    status: row.status,
    startedAt: row.startedAt.getTime(),
    endedAt: row.endedAt?.getTime() ?? null,
  };
}

export function createSession(db: Database): SessionStart {
  const settings = readSettings(db);
  const id = crypto.randomUUID();
  db.insert(schema.sessions)
    .values({
      id,
      language: settings.practiceLanguage,
      status: "live",
      startedAt: new Date(),
      settings,
      targets: settings.practiceTargets ? chooseTargets(db, settings.practiceLanguage) : [],
    })
    .run();
  return sessionStart(id, settings);
}

export function listSessions(
  db: Database,
  { language, before, limit }: SessionsQuery,
): SessionSummary[] {
  return db
    .select(summaryColumns)
    .from(schema.sessions)
    .where(
      and(
        language === undefined ? undefined : eq(schema.sessions.language, language),
        before === undefined ? undefined : lt(schema.sessions.startedAt, new Date(before)),
      ),
    )
    .orderBy(desc(schema.sessions.startedAt), desc(schema.sessions.id))
    .limit(limit)
    .all()
    .map(toSummary);
}

export function findSession(db: Database, id: string): SessionDetail | undefined {
  const session = db
    .select(summaryColumns)
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
  if (session === undefined) {
    return undefined;
  }
  const turns = db
    .select(turnColumns)
    .from(schema.turns)
    .where(eq(schema.turns.sessionId, id))
    .orderBy(asc(schema.turns.atMs), asc(schema.turns.id))
    .all();
  return { ...toSummary(session), turns };
}

export function sessionExists(db: Database, id: string): boolean {
  const session = db
    .select({ id: schema.sessions.id })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
  return session !== undefined;
}

export function deleteSession(db: Database, dataDir: string, id: string): boolean {
  const deleted = db
    .delete(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .returning({ id: schema.sessions.id })
    .get();
  if (deleted === undefined) {
    return false;
  }
  pruneUnusedPatterns(db);
  deleteRecording(dataDir, id);
  return true;
}

function learnerSpoke(db: Database, sessionId: string): boolean {
  const turn = db
    .select({ id: schema.turns.id })
    .from(schema.turns)
    .where(and(eq(schema.turns.sessionId, sessionId), eq(schema.turns.speaker, "learner")))
    .limit(1)
    .get();
  return turn !== undefined;
}

export function endSession(
  db: Database,
  dataDir: string,
  id: string,
  recording: Uint8Array,
): SessionEnd | undefined {
  const session = db
    .select({ endedAt: schema.sessions.endedAt })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
  if (session === undefined) {
    return undefined;
  }
  if (!learnerSpoke(db, id)) {
    deleteSession(db, dataDir, id);
    return { kept: false };
  }
  saveRecording(dataDir, id, recording);
  db.update(schema.sessions)
    .set({ status: "ended", endedAt: session.endedAt ?? new Date() })
    .where(eq(schema.sessions.id, id))
    .run();
  queueAnalysis(db, id);
  return { kept: true };
}

export function abandonLiveSessions(db: Database): void {
  db.update(schema.sessions)
    .set({ status: "abandoned" })
    .where(eq(schema.sessions.status, "live"))
    .run();
}
