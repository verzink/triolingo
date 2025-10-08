import { isFiller, normalizeToken, type Word } from "./words";

const wordMs = 300;

export function word(display: string, startMs: number, endMs: number): Word {
  return {
    text: normalizeToken(display),
    display,
    startMs,
    endMs,
    confidence: 0.95,
    filler: isFiller(display, "en"),
  };
}

export function speech(...items: (string | number)[]): Word[] {
  const words: Word[] = [];
  let atMs = 0;
  for (const item of items) {
    if (typeof item === "number") {
      atMs += item;
      continue;
    }
    words.push(word(item, atMs, atMs + wordMs));
    atMs += wordMs;
  }
  return words;
}
