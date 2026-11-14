import * as z from "zod";
import { fluxModelSchema, languageCodeSchema } from "./languages";
import { settingsSchema } from "./settings";

const { sessionMinutes, firstSpeaker, partnerName, speed } = settingsSchema.shape;

export const sessionStatuses = ["live", "ended", "abandoned"] as const;

export const speakers = ["learner", "partner", "system"] as const;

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

export const sessionEndSchema = z.object({ kept: z.boolean() });

export type SessionStart = z.infer<typeof sessionStartSchema>;
export type SessionEnd = z.infer<typeof sessionEndSchema>;
