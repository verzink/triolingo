import type { Phone } from "@triolingo/shared/pronunciation";
import { phoneId } from "./vocab";

export type { Phone };

export type Stress = Phone["stress"];

const vowels = new Set([
  "a",
  "e",
  "i",
  "o",
  "u",
  "æ",
  "ɑ",
  "ɐ",
  "ɒ",
  "ɔ",
  "ə",
  "ɚ",
  "ɛ",
  "ɜ",
  "ɪ",
  "ʊ",
  "ʌ",
  "ᵻ",
  "ɝ",
]);

const primaryStress = "ˈ";
const secondaryStress = "ˌ";
const stressMarks = /[ˈˌ]/g;
const lengthMark = "ː";
const languageFlags = /\([a-z-]+\)/g;
const separators = /[\s_]+/;

export function isVowel(phone: Phone): boolean {
  return vowels.has(phone.symbol.charAt(0));
}

export function cleanWord(word: string): string {
  return word
    .toLowerCase()
    .replace(/[^a-z']/g, "")
    .replace(/^'+|'+$/g, "");
}

export function parsePhones(transcription: string): Phone[] {
  return transcription
    .replace(languageFlags, " ")
    .split(separators)
    .flatMap((token) => {
      const symbol = token.replace(stressMarks, "");
      return symbol === "" ? [] : [{ symbol, stress: stressOf(token) }];
    });
}

function stressOf(token: string): Stress {
  if (token.includes(primaryStress)) {
    return 1;
  }
  return token.includes(secondaryStress) ? 2 : 0;
}

export function fitToVocab(phones: readonly Phone[]): Phone[] {
  return phones.flatMap(fitPhone);
}

function fitPhone(phone: Phone): Phone[] {
  if (isKnown(phone.symbol)) {
    return [phone];
  }
  const base = phone.symbol.slice(0, -lengthMark.length);
  if (phone.symbol.endsWith(lengthMark) && isKnown(base)) {
    return [{ symbol: base, stress: phone.stress }];
  }
  return splitIntoKnown(phone);
}

function splitIntoKnown({ symbol, stress }: Phone): Phone[] {
  const parts: Phone[] = [];
  for (const character of symbol) {
    if (!isKnown(character)) {
      return [];
    }
    parts.push({ symbol: character, stress: parts.length === 0 ? stress : 0 });
  }
  return parts;
}

function isKnown(symbol: string): boolean {
  return phoneId(symbol) !== undefined;
}
