import * as z from "zod";
import { partnerModelSchema } from "./models";

export const healthSchema = z.object({
  status: z.literal("ok"),
  keys: z.object({
    anthropic: z.boolean(),
    openai: z.boolean(),
    deepgram: z.boolean(),
  }),
  models: z.record(partnerModelSchema, z.boolean()),
  pronunciationModel: z.boolean(),
});

export type Health = z.infer<typeof healthSchema>;
