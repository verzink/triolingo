import type { LanguageCode } from "@triolingo/shared/languages";

function words(list: string): ReadonlySet<string> {
  return new Set(list.split(" "));
}

// Turns ending on one of these are likely unfinished and get held a bit longer.
const danglingWords: Record<LanguageCode, ReadonlySet<string>> = {
  en: words("and but or because if the a an my your to of with for um uh er erm"),
  es: words("y o pero porque que si el la los las un mi tu su de a al del en con por eh em"),
  fr: words("et mais ou que le la les des du au aux de à mon ma mes ton ta tes sa ses euh"),
  de: words(
    "und aber weil dass wenn der die den dem des mein dein von für zum zur im am vom beim ins äh ähm",
  ),
  it: words(
    "e o ma che se il lo la i gli le un di a da con per al del dal nel sul alla della nella ehm",
  ),
  nl: words("en of want omdat als de mijn jouw met te eh ehm uh uhm"),
};

function lastWord(text: string): string {
  return (
    text
      .toLowerCase()
      .split(/\s+/)
      .map((word) => word.replace(/^[\p{P}\p{S}]+|[\p{P}\p{S}]+$/gu, ""))
      .findLast((word) => word !== "") ?? ""
  );
}

export function soundsUnfinished(transcript: string, language: LanguageCode): boolean {
  const text = transcript.trim();
  if (/[?!]$/.test(text)) {
    return false;
  }
  if (/(?:[,;:—…-]|\.\.\.)$/.test(text)) {
    return true;
  }
  return danglingWords[language].has(lastWord(text));
}
