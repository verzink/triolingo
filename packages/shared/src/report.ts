import * as z from "zod";
import { languageCodeSchema } from "./languages";
import { metricKeys } from "./metrics";
import { pendingSchema, pronunciationResultSchema, unavailableSchema } from "./pronunciation";
import { reviewSchema } from "./review";
import { settingsSchema } from "./settings";

export const baselineDays = 14;

const { summary, contextFeedback, strengths, nextFocus, keyIssues, mistakes, betterPhrasing } =
  reviewSchema.shape;

const metricSchema = z.object({
  key: z.enum(metricKeys),
  value: z.number(),
  baseline: z.number().nullable(),
});

const snippetSchema = z.object({ startMs: z.int(), endMs: z.int() });

const mistakeSchema = mistakes.element
  .pick({ quote: true, correction: true, explanation: true, severity: true })
  .extend({ snippet: snippetSchema.nullable() });

const heardWordSchema = z.object({ word: z.string(), snippet: snippetSchema });

const soundSchema = z.object({
  title: z.string(),
  tip: z.string().nullable(),
  count: z.int(),
  examples: z.array(heardWordSchema),
});

const doneCheckSchema = pronunciationResultSchema
  .pick({ correctPct: true, phonesChecked: true })
  .extend({
    status: z.literal("done"),
    sounds: z.array(soundSchema),
    unreduced: z.array(heardWordSchema.extend({ stressed: z.string().nullable() })),
    unclear: z.array(heardWordSchema),
  });

export const reportSchema = z.object({
  sessionId: z.uuid(),
  practiceLanguage: languageCodeSchema,
  explanationLanguage: settingsSchema.shape.explanationLanguage.unwrap(),
  startedAt: z.int(),
  speakingMs: z.int(),
  metrics: z.array(metricSchema),
  baselineConversations: z.int(),
  summary,
  contextFeedback,
  strengths,
  nextFocus,
  keyIssues: z.array(keyIssues.element.omit({ mistakeIndexes: true })),
  mistakes: z.array(mistakeSchema),
  betterPhrasing: z.array(betterPhrasing.element.omit({ turn: true })),
  pronunciation: z
    .discriminatedUnion("status", [pendingSchema, unavailableSchema, doneCheckSchema])
    .nullable(),
});

export type Report = z.infer<typeof reportSchema>;
