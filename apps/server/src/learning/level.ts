import type { LanguageCode } from "@triolingo/shared/languages";
import type { SpeakingLevel } from "@triolingo/shared/settings";
import { and, desc, eq } from "drizzle-orm";
import type { Database } from "../db/client";
import * as schema from "../db/schema";

export function latestLevel(db: Database, language: LanguageCode): SpeakingLevel | null {
  const latest = db
    .select({ review: schema.analyses.review })
    .from(schema.analyses)
    .innerJoin(schema.sessions, eq(schema.sessions.id, schema.analyses.sessionId))
    .where(and(eq(schema.sessions.language, language), eq(schema.analyses.status, "done")))
    .orderBy(desc(schema.sessions.startedAt))
    .limit(1)
    .get();
  return latest?.review?.speakingLevel ?? null;
}
