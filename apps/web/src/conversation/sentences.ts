import type { LanguageCode } from "@triolingo/shared/languages";

const ending = /([.!?…]+)["'“”‘’«»)\]]*(?=\s+[^\s\p{Ll}»])|\n/gu;

const initial = /(?<![\p{L}'’])\p{L}$/u;

const abbreviations: Record<LanguageCode, RegExp> = {
  en: /(?<!\p{L})(?:mr|mrs|ms|dr|st|vs|etc)$/iu,
  es: /(?<!\p{L})(?:sr|sra|srta|dr|dra|ud|uds|p\. ?ej)$/iu,
  fr: /(?<!\p{L})(?:mme|mlle|dr|p\. ?ex)$/iu,
  de: /(?<!\p{L})(?:bzw|usw|dr|hr|fr|ca|\d+)$/iu,
  it: /(?<!\p{L})(?:sig|dott|ecc|es)$/iu,
  nl: /(?<!\p{L})(?:dhr|mevr|bijv|enz)$/iu,
};

function endsWithAbbreviation(text: string, language: LanguageCode): boolean {
  return initial.test(text) || abbreviations[language].test(text);
}

export function takeSentences(
  text: string,
  language: LanguageCode,
): { sentences: string[]; rest: string } {
  const sentences: string[] = [];
  let start = 0;
  for (const match of text.matchAll(ending)) {
    if (match[1] === "." && endsWithAbbreviation(text.slice(0, match.index), language)) {
      continue;
    }
    const end = match.index + match[0].length;
    const sentence = text.slice(start, end).trim();
    if (sentence !== "") {
      sentences.push(sentence);
    }
    start = end;
  }
  return { sentences, rest: text.slice(start).trimStart() };
}
