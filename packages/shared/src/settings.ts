import * as z from "zod";
import { languageCodeSchema } from "./languages";
import { defaultPartnerModel, partnerModelSchema } from "./models";

const explanationLanguageCodes = [
  "en",
  "es",
  "fr",
  "de",
  "it",
  "nl",
  "pt",
  "pl",
  "uk",
  "ru",
  "tr",
  "zh",
  "ja",
  "ko",
] as const;

export const explanationLanguages: Record<(typeof explanationLanguageCodes)[number], string> = {
  en: "English",
  es: "Spanish",
  fr: "French",
  de: "German",
  it: "Italian",
  nl: "Dutch",
  pt: "Portuguese",
  pl: "Polish",
  uk: "Ukrainian",
  ru: "Russian",
  tr: "Turkish",
  zh: "Chinese",
  ja: "Japanese",
  ko: "Korean",
};

export const speakingLevelSchema = z.enum(["A2", "B1", "B2", "C1", "C2"]);

export type SpeakingLevel = z.infer<typeof speakingLevelSchema>;

export const textLimits = {
  name: 60,
  aboutMe: 1000,
  nativeLanguage: 40,
  context: 1000,
  partnerName: 40,
} as const;

export const settingsSchema = z.object({
  partnerModel: partnerModelSchema.default(defaultPartnerModel),
  name: z.string().max(textLimits.name).default(""),
  aboutMe: z.string().max(textLimits.aboutMe).default(""),
  nativeLanguage: z.string().max(textLimits.nativeLanguage).default(""),
  level: z.enum(["auto", ...speakingLevelSchema.options]).default("auto"),
  goals: z
    .array(z.enum(["everyday", "work", "interviews", "travel", "exams"]))
    .refine((goals) => new Set(goals).size === goals.length, "Each goal can be picked only once")
    .default([]),
  practiceLanguage: languageCodeSchema.default("en"),
  context: z.string().max(textLimits.context).default(""),
  sessionMinutes: z.literal([5, 10, 15, 20]).default(10),
  firstSpeaker: z.enum(["partner", "learner"]).default("partner"),
  partnerName: z.string().trim().min(1).max(textLimits.partnerName).default("Alex"),
  voices: z.record(languageCodeSchema, z.string().trim().min(1)).default({
    en: "aura-2-thalia-en",
    es: "aura-2-diana-es",
    fr: "aura-2-agathe-fr",
    de: "aura-2-aurelia-de",
    it: "aura-2-cinzia-it",
    nl: "aura-2-beatrix-nl",
  }),
  speed: z.number().min(0.8).max(1.2).default(1),
  personality: z.enum(["friendly", "curious", "playful", "direct"]).default("friendly"),
  patience: z.enum(["normal", "patient", "veryPatient"]).default("patient"),
  corrections: z.enum(["off", "rare", "often"]).default("often"),
  practiceTargets: z.boolean().default(true),
  memory: z.boolean().default(true),
  explanationLanguage: z.enum(explanationLanguageCodes).default("en"),
  strictness: z.enum(["essentials", "everything"]).default("everything"),
  pronunciationCheck: z.boolean().default(true),
  microphoneId: z.string().min(1).nullable().default(null),
  subtitles: z.boolean().default(false),
  reduceMotion: z.boolean().default(false),
});

export type Settings = z.infer<typeof settingsSchema>;

export const defaultSettings = settingsSchema.parse({});

export const patienceTurnEnd: Record<
  Settings["patience"],
  { eotThreshold: number; eotTimeoutMs: number }
> = {
  normal: { eotThreshold: 0.7, eotTimeoutMs: 4000 },
  patient: { eotThreshold: 0.8, eotTimeoutMs: 7000 },
  veryPatient: { eotThreshold: 0.9, eotTimeoutMs: 12000 },
};
