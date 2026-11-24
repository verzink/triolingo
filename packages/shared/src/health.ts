import * as z from "zod";
import { partnerModelSchema } from "./models";

const modelDownloadSchema = z.discriminatedUnion("status", [
  z.object({ status: z.literal("downloading"), percent: z.int().min(0).max(100) }),
  z.object({ status: z.literal("failed"), message: z.string() }),
]);

export type ModelDownload = z.infer<typeof modelDownloadSchema>;

export const healthSchema = z.object({
  status: z.literal("ok"),
  keys: z.object({
    anthropic: z.boolean(),
    openai: z.boolean(),
    deepgram: z.boolean(),
  }),
  models: z.record(partnerModelSchema, z.boolean()),
  pronunciationModel: z.boolean(),
  pronunciationModelDownload: modelDownloadSchema.nullable(),
});

export type Health = z.infer<typeof healthSchema>;
