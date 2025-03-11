import type { LanguageCode } from "@triolingo/shared/languages";
import type { Voice } from "@triolingo/shared/voices";
import * as z from "zod";

export type VoiceCatalog = { list(language: LanguageCode): Promise<Voice[]> };

const catalogSchema = z.object({
  tts: z.array(
    z.object({
      canonical_name: z.string(),
      architecture: z.string(),
      languages: z.array(z.string()),
      metadata: z.object({
        display_name: z.string().nullable(),
        accent: z.string().nullable(),
        sample: z.string().nullable(),
      }),
    }),
  ),
});

type Catalog = z.infer<typeof catalogSchema>;

type CatalogVoice = Catalog["tts"][number];

function nameFromCanonicalName(canonicalName: string): string {
  const name = canonicalName.replace(/^aura-2-/, "").replace(/-[^-]+$/, "");
  return name.charAt(0).toUpperCase() + name.slice(1);
}

function toVoice(voice: CatalogVoice): Voice {
  return {
    id: voice.canonical_name,
    name: voice.metadata.display_name ?? nameFromCanonicalName(voice.canonical_name),
    accent: voice.metadata.accent,
    sampleUrl: voice.metadata.sample,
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
