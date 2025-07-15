import * as z from "zod";
import { fluxModelSchema, languageCodeSchema } from "./languages";
import { settingsSchema } from "./settings";

const { sessionMinutes, firstSpeaker, partnerName, speed } = settingsSchema.shape;

export const sessionStatuses = ["live", "ended", "abandoned"] as const;
export const sessionStatusSchema = z.enum(sessionStatuses);

export const speakers = ["learner", "partner", "system"] as const;
export const speakerSchema = z.enum(speakers);

export const turnTriggers = ["model", "manual", "timeout"] as const;
export const turnTriggerSchema = z.enum(turnTriggers);

export const sessionStartSchema = z.object({
  id: z.uuid(),
  practiceLanguage: languageCodeSchema,
  flux: z.object({
    model: fluxModelSchema,
    languageHint: languageCodeSchema.nullable(),
    eotThreshold: z.number().min(0).max(1),
    eotTimeoutMs: z.number().int().positive(),
  }),
  tts: z.object({
    voice: z.string().min(1),
    speed: speed.unwrap().nullable(),
  }),
  sessionMinutes: sessionMinutes.unwrap(),
  firstSpeaker: firstSpeaker.unwrap(),
  partnerName: partnerName.unwrap(),
});

export const turnSchema = z.object({
  id: z.number().int(),
  speaker: speakerSchema,
  text: z.string(),
  atMs: z.number().int(),
  startMs: z.number().int().nullable(),
  endMs: z.number().int().nullable(),
  trigger: turnTriggerSchema.nullable(),
  interrupted: z.boolean(),
});

export const sessionSummarySchema = z.object({
  id: z.uuid(),
  practiceLanguage: languageCodeSchema,
  status: sessionStatusSchema,
  startedAt: z.number().int(),
  endedAt: z.number().int().nullable(),
});

export const sessionDetailSchema = sessionSummarySchema.extend({ turns: z.array(turnSchema) });

export const sessionEndSchema = z.object({ kept: z.boolean() });

export type SessionStart = z.infer<typeof sessionStartSchema>;
export type Turn = z.infer<typeof turnSchema>;
export type SessionSummary = z.infer<typeof sessionSummarySchema>;
export type SessionDetail = z.infer<typeof sessionDetailSchema>;
export type SessionEnd = z.infer<typeof sessionEndSchema>;
