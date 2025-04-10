import * as z from "zod";

export const voiceGenderSchema = z.enum(["feminine", "masculine"]);

export const voiceSchema = z.object({
  id: z.string(),
  name: z.string(),
  accent: z.string().nullable(),
  sampleUrl: z.string().nullable(),
  gender: voiceGenderSchema.nullable(),
});

export type VoiceGender = z.infer<typeof voiceGenderSchema>;
export type Voice = z.infer<typeof voiceSchema>;
