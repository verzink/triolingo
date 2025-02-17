import * as z from "zod";

export const languageCodeSchema = z.enum(["en", "es", "fr", "de", "it", "nl"]);

export type LanguageCode = z.infer<typeof languageCodeSchema>;

export type Language = {
  name: string;
  fluxModel: "flux-general-en" | "flux-general-multi";
  fillerWords: boolean;
  pronunciation: boolean;
  speedControl: boolean;
};

export const languages: Record<LanguageCode, Language> = {
  en: {
    name: "English",
    fluxModel: "flux-general-en",
    fillerWords: true,
    pronunciation: true,
    speedControl: true,
  },
  es: {
    name: "Spanish",
    fluxModel: "flux-general-multi",
    fillerWords: false,
    pronunciation: false,
    speedControl: true,
  },
  fr: {
    name: "French",
    fluxModel: "flux-general-multi",
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  de: {
    name: "German",
    fluxModel: "flux-general-multi",
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  it: {
    name: "Italian",
    fluxModel: "flux-general-multi",
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
  nl: {
    name: "Dutch",
    fluxModel: "flux-general-multi",
    fillerWords: false,
    pronunciation: false,
    speedControl: false,
  },
};
