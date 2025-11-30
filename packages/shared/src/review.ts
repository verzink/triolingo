import * as z from "zod";
import { speakingLevelSchema } from "./settings";

const strengthSchema = z.object({
  title: z.string(),
  detail: z.string(),
  quote: z.string(),
});

export const mistakeCategories = [
  "tense",
  "mood",
  "articles",
  "prepositions",
  "agreement",
  "wordOrder",
  "vocabulary",
  "collocation",
  "grammarOther",
  "register",
] as const;

const mistakeSchema = z.object({
  turn: z.int(),
  quote: z.string(),
  correction: z.string(),
  category: z.enum(mistakeCategories),
  rule: z.string(),
  explanation: z.string(),
  severity: z.enum(["high", "medium", "low"]),
  patternId: z.int(),
  patternTitle: z.string(),
});

const keyIssueSchema = z.object({
  title: z.string(),
  why: z.string(),
  tip: z.string(),
  mistakeIndexes: z.array(z.int()),
});

const betterPhrasingSchema = z.object({
  turn: z.int(),
  original: z.string(),
  natural: z.string(),
  why: z.string(),
});

const discourseFillerSchema = z.object({
  word: z.string(),
  count: z.int(),
});

const patternUseSchema = z.object({
  patternId: z.int(),
  correctUses: z.int(),
  example: z.string(),
});

export const reviewSchema = z.object({
  summary: z.string(),
  strengths: z.array(strengthSchema),
  mistakes: z.array(mistakeSchema),
  keyIssues: z.array(keyIssueSchema),
  betterPhrasing: z.array(betterPhrasingSchema),
  discourseFillers: z.array(discourseFillerSchema),
  selfRepairs: z.int(),
  nextFocus: z.array(z.string()),
  contextFeedback: z.string(),
  learnerFacts: z.array(z.string()),
  conversationGist: z.string(),
  speakingLevel: speakingLevelSchema,
  patternUses: z.array(patternUseSchema),
});

export type Review = z.infer<typeof reviewSchema>;
