import { type PhoneScore, margin } from "./align";
import { type Phone, cleanWord, isVowel } from "./phones";
import { soundKey } from "./sounds";

export type Verdict = "ok" | "sound" | "unreduced";

// Calibrated on synthetic speech, not on real learners.
// See docs/adr/0003-pronunciation-thresholds-from-synthetic-speech.md
const soundMargin = -2;
const unreducedMargin = -2.5;
const minRivalLp = Math.log(0.15);
const minUnreducedLp = Math.log(0.3);

const ignoredExpected = new Set(["ə", "ᵻ", "əl", "ɚ", "ɐ"]);

const reducedVowels = new Set(["ə", "ɚ", "əl", "ᵻ", "ɐ", "ɪ"]);

const fullVowels = new Set([
  "a",
  "æ",
  "ɑ",
  "ɑː",
  "ɛ",
  "e",
  "o",
  "oʊ",
  "ɔ",
  "ɔː",
  "u",
  "uː",
  "eɪ",
  "aɪ",
  "aʊ",
  "ɔɪ",
]);

const acceptable = new Set([
  soundKey("t", "ɾ"),
  soundKey("d", "ɾ"),
  soundKey("t", "ʔ"),
  soundKey("ɾ", "t"),
  soundKey("ɾ", "d"),
  soundKey("ʔ", "t"),
  soundKey("ʔ", "ɾ"),
  soundKey("ɾ", "ʔ"),
  soundKey("n", "n̩"),
  soundKey("n̩", "n"),
  soundKey("n", "ŋ"),
  soundKey("iː", "i"),
  soundKey("uː", "u"),
  soundKey("ɑː", "ɑ"),
  soundKey("ɑː", "ɔ"),
  soundKey("ɔ", "ɑː"),
  soundKey("ɔ", "ɑ"),
  soundKey("ɔ", "ʌ"),
  soundKey("ɔ", "ɔː"),
  soundKey("ɔː", "ɔ"),
  soundKey("ɔː", "ɑː"),
  soundKey("ɔː", "ɑ"),
  soundKey("ʌ", "ə"),
  soundKey("ɪ", "ə"),
  soundKey("ɪ", "ᵻ"),
  soundKey("ɛ", "e"),
  soundKey("ɪɹ", "iː"),
  soundKey("iə", "ɪ"),
  soundKey("iə", "iː"),
  soundKey("ɛɹ", "ɛ"),
  soundKey("ʊɹ", "ʊ"),
  soundKey("ɜː", "ɚ"),
  soundKey("ɹ", "ɚ"),
  soundKey("oːɹ", "ɔ"),
]);

const functionWords = new Set(
  [
    "a an the and or but of to in on at for with from by as is am are was were be been being it its",
    "i you he she we they me him her us them my your his our their this that these those there here",
    "do does did have has had will would can could should shall may might must not no so if then",
    "than just very really also too up out about into over i'm it's don't doesn't didn't can't won't",
    "i've you're we're they're that's there's what's let's i'll i'd yeah yes oh okay ok um uh",
  ].flatMap((line) => line.split(" ")),
);

export function isFunctionWord(word: string): boolean {
  return functionWords.has(cleanWord(word));
}

export function isWeakVowel(word: string, phone: Phone): boolean {
  return phone.stress === 0 && !isFunctionWord(word) && reducedVowels.has(phone.symbol);
}

export function judge(
  word: string,
  phone: Phone,
  score: PhoneScore,
  heard: string,
): Verdict | null {
  const accepted = acceptable.has(soundKey(phone.symbol, heard));
  if (isWeakVowel(word, phone)) {
    const unreduced =
      fullVowels.has(heard) &&
      margin(score) <= unreducedMargin &&
      score.rivalLp >= minUnreducedLp &&
      !accepted;
    return unreduced ? "unreduced" : "ok";
  }
  if (ignoredExpected.has(phone.symbol)) {
    return null;
  }
  if (isVowel(phone) && (isFunctionWord(word) || phone.stress !== 1)) {
    return null;
  }
  const wrong = margin(score) <= soundMargin && score.rivalLp >= minRivalLp && !accepted;
  return wrong ? "sound" : "ok";
}
