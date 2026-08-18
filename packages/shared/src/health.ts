import * as z from "zod";

export const healthSchema = z.object({
  status: z.literal("ok"),
  keys: z.object({
    anthropic: z.boolean(),
    deepgram: z.boolean(),
  }),
  pronunciationModel: z.boolean(),
});

export type Health = z.infer<typeof healthSchema>;
