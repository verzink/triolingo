import { type LanguageCode, languageCodeSchema } from "@triolingo/shared/languages";
import { type Voice, type VoiceGender, voiceGenderSchema } from "@triolingo/shared/voices";
import * as z from "zod";

export type VoiceCatalog = { list(language: LanguageCode): Promise<Voice[]> };

export const voicesQuerySchema = z.object({ language: languageCodeSchema });

const modelsUrl = "https://api.deepgram.com/v1/models";

const catalogSchema = z.object({
  tts: z.array(
    z.object({
      name: z.string(),
      canonical_name: z.string(),
      architecture: z.string(),
      languages: z.array(z.string()),
      metadata: z.object({
        display_name: z.string().nullable(),
        accent: z.string().nullable(),
        sample: z.string().nullable(),
        tags: z.array(z.string()),
      }),
    }),
  ),
});

type Catalog = z.infer<typeof catalogSchema>;

type CatalogVoice = Catalog["tts"][number];

export async function fetchDeepgramModels(): Promise<unknown> {
  const response = await fetch(modelsUrl, { signal: AbortSignal.timeout(5_000) });
  if (!response.ok) {
    throw new Error(`Deepgram models request failed with status ${response.status}`);
  }
  return response.json();
}

function capitalise(word: string): string {
  return word.charAt(0).toUpperCase() + word.slice(1);
}

function genderOf(tags: string[]): VoiceGender | null {
  return voiceGenderSchema.options.find((gender) => tags.includes(gender)) ?? null;
}

function toVoice(voice: CatalogVoice): Voice {
  return {
    id: voice.canonical_name,
    name: voice.metadata.display_name ?? capitalise(voice.name),
    accent: voice.metadata.accent,
    sampleUrl: voice.metadata.sample,
    gender: genderOf(voice.metadata.tags),
  };
}

function voicesIn(catalog: Catalog, language: LanguageCode): Voice[] {
  return catalog.tts
    .filter((voice) => voice.architecture === "aura-2" && voice.languages.includes(language))
    .map(toVoice)
    .toSorted((a, b) => a.name.localeCompare(b.name));
}

export function createVoiceCatalog(fetchCatalog: () => Promise<unknown>): VoiceCatalog {
  let catalog: Catalog | undefined;
  return {
    async list(language) {
      catalog ??= catalogSchema.parse(await fetchCatalog());
      return voicesIn(catalog, language);
    },
  };
}
