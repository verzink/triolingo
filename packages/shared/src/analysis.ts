import * as z from "zod";

export const analysisStatuses = ["queued", "transcribing", "reviewing", "done", "failed"] as const;

export const analysisStateSchema = z.object({ status: z.enum(analysisStatuses) });

export type AnalysisState = z.infer<typeof analysisStateSchema>;
