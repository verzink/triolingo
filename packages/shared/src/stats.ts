import * as z from "zod";
import { analysisStatuses } from "./analysis";
import { metricKeys } from "./metrics";
import { patternNoteSchema, patternStatuses } from "./patterns";
import { reviewSchema } from "./review";

const conversationSchema = z.object({
  id: z.uuid(),
  startedAt: z.int(),
  topic: z.string(),
  analysis: z.enum(analysisStatuses).nullable(),
  speakingMs: z.int().nullable(),
  metrics: z.record(z.enum(metricKeys), z.number().nullable()).nullable(),
});

const exampleSchema = reviewSchema.shape.mistakes.element.pick({ quote: true, correction: true });

const hitSchema = z.object({
  sessionId: z.uuid(),
  startedAt: z.int(),
  count: z.int(),
  examples: z.array(exampleSchema),
});

const patternSchema = patternNoteSchema.extend({
  status: z.enum(patternStatuses),
  hits: z.array(hitSchema),
});

export const statsSchema = z.object({
  conversations: z.array(conversationSchema),
  patterns: z.array(patternSchema),
});

export type Stats = z.infer<typeof statsSchema>;
