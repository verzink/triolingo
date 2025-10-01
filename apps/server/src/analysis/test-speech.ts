import { isFiller, normalizeToken, type Word } from "./words";

const wordMs = 300;

export function speech(...items: (string | number)[]): Word[] {
  const words: Word[] = [];
  let atMs = 0;
  for (const item of items) {
    if (typeof item === "number") {
      atMs += item;
      continue;
    }
    words.push({
      text: normalizeToken(item),
      display: item,
      startMs: atMs,
      endMs: atMs + wordMs,
      confidence: 0.95,
      filler: isFiller(item),
    });
    atMs += wordMs;
  }
  return words;
}
