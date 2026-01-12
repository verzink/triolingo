import * as z from "zod";

export const unfinishedStatuses = ["queued", "transcribing", "reviewing"] as const;

export const analysisStatuses = [...unfinishedStatuses, "done", "failed"] as const;

export const analysisStateSchema = z.object({ status: z.enum(analysisStatuses) });

export type AnalysisState = z.infer<typeof analysisStateSchema>;
