import * as z from "zod";

export const voiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  accent: z.string().nullable(),
  sampleUrl: z.string().nullable(),
});

export type Voice = z.infer<typeof voiceSchema>;
