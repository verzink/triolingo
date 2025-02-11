import * as z from "zod";

export const languageCodes = ["en", "es", "fr", "de", "it", "nl"] as const;

export const languageCodeSchema = z.enum(languageCodes);

export type LanguageCode = z.infer<typeof languageCodeSchema>;

export type Language = {
  code: LanguageCode;
  name: string;
  flux: { model: "flux-general-en" } | { model: "flux-general-multi"; hint: LanguageCode };
  fillerWords: boolean;
  pronunciation: boolean;
  speedControl: boolean;
};

export const languages: Record<LanguageCode, Language> = {
  en: {
    code: "en",
    name: "English",
    flux: { model: "flux-general-en" },
    fillerWords: true,
    pronunciation: true,
    speedControl: true,
  },
  es: {
    code: "es",
    name: "Spanish",
    flux: { model: "flux-general-multi", hint: "es" },
    fillerWords: false,
    pronunciation: false,
    speedControl: true,
  },
  fr: {
    code: "fr",
    name: "French",
    flux: { model: "flux-general-multi", hint: "fr" },
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  de: {
    code: "de",
    name: "German",
    flux: { model: "flux-general-multi", hint: "de" },
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  it: {
    code: "it",
    name: "Italian",
    flux: { model: "flux-general-multi", hint: "it" },
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  nl: {
    code: "nl",
    name: "Dutch",
    flux: { model: "flux-general-multi", hint: "nl" },
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
};
