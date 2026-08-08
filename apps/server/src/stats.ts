import { type LanguageCode, languageCodeSchema } from "@triolingo/shared/languages";
import type { Stats } from "@triolingo/shared/stats";
import { and, asc, eq } from "drizzle-orm";
import * as z from "zod";
import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { patternHistories } from "./learning/pattern-history";
import { soundHistories } from "./pronunciation/sound-history";

export const statsQuerySchema = z.object({ language: languageCodeSchema });

function endedConversations(db: Database, language: LanguageCode): Stats["conversations"] {
  return db
    .select({
      id: schema.sessions.id,
      startedAt: schema.sessions.startedAt,
      settings: schema.sessions.settings,
      analysis: schema.analyses.status,
      speakingMs: schema.analyses.speakingMs,
      metrics: schema.analyses.metrics,
    })
    .from(schema.sessions)
    .leftJoin(schema.analyses, eq(schema.analyses.sessionId, schema.sessions.id))
    .where(and(eq(schema.sessions.language, language), eq(schema.sessions.status, "ended")))
    .orderBy(asc(schema.sessions.startedAt), asc(schema.sessions.id))
    .all()
    .map(({ id, startedAt, settings, analysis, speakingMs, metrics }) => ({
      id,
      startedAt: startedAt.getTime(),
      topic: settings.context.trim(),
      analysis,
      speakingMs,
      metrics,
    }));
}

export function readStats(db: Database, language: LanguageCode): Stats {
  return {
    conversations: endedConversations(db, language),
    patterns: patternHistories(db, language).map(({ note, status, hits }) => ({
      ...note,
      status,
      hits,
    })),
    sounds: soundHistories(db, language),
  };
}
