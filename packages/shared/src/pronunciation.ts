import * as z from "zod";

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
  correctPct: z.number().min(0).max(100).nullable(),
  sounds: z.array(soundSchema),
  unreduced: z.array(exampleSchema.extend({ stressed: z.string().nullable() })),
  unreducedWords: z.int().min(0),
  unclear: z.array(exampleSchema),
});

export const pronunciationStateSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("pending") }),
  z.object({ status: z.literal("skipped") }),
  z.object({ status: z.literal("unavailable"), reason: z.enum(["webgpu", "model", "error"]) }),
  z.object({ status: z.literal("done"), result: pronunciationResultSchema }),
]);

export type PronunciationResult = z.infer<typeof pronunciationResultSchema>;
export type PronunciationState = z.infer<typeof pronunciationStateSchema>;
