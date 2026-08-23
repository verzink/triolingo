import * as z from "zod";

const phoneSchema = z.object({ symbol: z.string(), stress: z.literal([0, 1, 2]) });

const wordSchema = z.object({
  text: z.string(),
  display: z.string(),
  startMs: z.int().min(0),
  endMs: z.int().min(0),
  confidence: z.number(),
  filler: z.boolean(),
});

const spokenWordSchema = wordSchema.extend({ phones: z.array(phoneSchema).readonly() });

const spokenTurnSchema = z.object({ words: z.array(spokenWordSchema).readonly() });

export const pendingCheckSchema = z.object({
  sessionId: z.uuid(),
  audioMs: z.int().min(0),
  turns: z.array(spokenTurnSchema),
});

const exampleSchema = z.object({
  word: z.string(),
  startMs: z.int(),
  endMs: z.int(),
});

const soundSchema = z.object({
  expected: z.string(),
  heard: z.string(),
  count: z.int().min(1),
  examples: z.array(exampleSchema),
});

export const pronunciationResultSchema = z.object({
  phonesChecked: z.int().min(0),
  checkedPhones: z.array(z.string()),
  correctPct: z.number().min(0).max(100).nullable(),
  sounds: z.array(soundSchema),
  unreduced: z.array(exampleSchema.extend({ stressed: z.string().nullable() })),
  unreducedWords: z.int().min(0),
  unclear: z.array(exampleSchema),
});

export const pendingSchema = z.object({ status: z.literal("pending") });

export const unavailableSchema = z.object({
  status: z.literal("unavailable"),
  reason: z.enum(["webgpu", "error"]),
});

const doneSchema = z.object({ status: z.literal("done"), result: pronunciationResultSchema });

export const pronunciationStateSchema = z.discriminatedUnion("status", [
  pendingSchema,
  z.object({ status: z.literal("skipped") }),
  unavailableSchema,
  doneSchema,
]);

export const pronunciationOutcomeSchema = z.discriminatedUnion("status", [
  unavailableSchema,
  doneSchema,
]);

export type Phone = z.infer<typeof phoneSchema>;
export type Word = z.infer<typeof wordSchema>;
export type SpokenWord = z.infer<typeof spokenWordSchema>;
export type SpokenTurn = z.infer<typeof spokenTurnSchema>;
export type PendingCheck = z.infer<typeof pendingCheckSchema>;
export type PronunciationResult = z.infer<typeof pronunciationResultSchema>;
export type PronunciationState = z.infer<typeof pronunciationStateSchema>;
export type PronunciationOutcome = z.infer<typeof pronunciationOutcomeSchema>;
