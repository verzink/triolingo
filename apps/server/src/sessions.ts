import { languages } from "@triolingo/shared/languages";
import { type PartnerModelId, effectivePartnerModel } from "@triolingo/shared/models";
import type { SessionEnd, SessionStart } from "@triolingo/shared/session";
import { type Settings, patienceTurnEnd } from "@triolingo/shared/settings";
import { and, eq } from "drizzle-orm";
import { queueAnalysis } from "./analysis/queue";
import type { Database } from "./db/client";
import * as schema from "./db/schema";
import { chooseTargets } from "./learning/targets";
import { saveRecording } from "./recording";
import { readSettings } from "./settings";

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

export function createSession(
  db: Database,
  available: Record<PartnerModelId, boolean>,
): SessionStart {
  const saved = readSettings(db);
  const settings = {
    ...saved,
    partnerModel: effectivePartnerModel(saved.partnerModel, available),
  };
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

export function sessionExists(db: Database, id: string): boolean {
  const session = db
    .select({ id: schema.sessions.id })
    .from(schema.sessions)
    .where(eq(schema.sessions.id, id))
    .get();
  return session !== undefined;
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
    db.delete(schema.sessions).where(eq(schema.sessions.id, id)).run();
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
