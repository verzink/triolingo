import * as z from "zod";
import { languageCodeSchema } from "./languages";
import { metricKeys } from "./metrics";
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

const mistakeSchema = mistakes.element
  .pick({ quote: true, correction: true, explanation: true, severity: true })
  .extend({ snippet: z.object({ startMs: z.int(), endMs: z.int() }).nullable() });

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
});

export type Report = z.infer<typeof reportSchema>;
