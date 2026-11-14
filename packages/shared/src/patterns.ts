import * as z from "zod";

export const patternStatuses = ["new", "recurring", "improving", "mastered"] as const;

export type PatternStatus = (typeof patternStatuses)[number];

export const patternNoteSchema = z.object({ id: z.int(), title: z.string(), rule: z.string() });

export type PatternNote = z.infer<typeof patternNoteSchema>;

export function normalizePatternName(name: string): string {
  return name.toLowerCase().replace(/\s+/g, " ").trim();
}
