import * as z from "zod";
import { languageCodeSchema } from "./languages";
import { settingsSchema } from "./settings";

const { sessionMinutes, firstSpeaker, partnerName, speed } = settingsSchema.shape;

export const sessionStartSchema = z.object({
  id: z.uuid(),
  practiceLanguage: languageCodeSchema,
  flux: z.object({
    model: z.enum(["flux-general-en", "flux-general-multi"]),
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
  speaker: z.enum(["learner", "partner", "system"]),
  text: z.string(),
  atMs: z.number().int(),
  startMs: z.number().int().nullable(),
  endMs: z.number().int().nullable(),
  trigger: z.enum(["model", "manual", "timeout"]).nullable(),
  interrupted: z.boolean(),
});

export const sessionSummarySchema = z.object({
  id: z.uuid(),
  practiceLanguage: languageCodeSchema,
  status: z.enum(["live", "ended", "abandoned"]),
  startedAt: z.number().int(),
  endedAt: z.number().int().nullable(),
});

export const sessionDetailSchema = sessionSummarySchema.extend({ turns: z.array(turnSchema) });

export type SessionStart = z.infer<typeof sessionStartSchema>;
export type Turn = z.infer<typeof turnSchema>;
export type SessionSummary = z.infer<typeof sessionSummarySchema>;
export type SessionDetail = z.infer<typeof sessionDetailSchema>;
