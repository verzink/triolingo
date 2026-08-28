import type { PronunciationResult } from "@triolingo/shared/pronunciation";
import { type LogProbs, type PhoneScore, ctcAlign, margin, scorePhones } from "./align";
import { type AudioRange, type SpokenTurn, type SpokenWord, speechChunks } from "./chunks";
import { type Verdict, isFunctionWord, isWeakVowel, judge } from "./judge";
import { type Phone, cleanWord, fitToVocab, isVowel } from "./phones";
import { isHighImpact, soundKey } from "./sounds";
import { blankId, phoneId, phoneSymbol, specialIds } from "./vocab";

export type ScoredWord = { word: SpokenWord; scores: readonly PhoneScore[] };

type Judgement = { phone: Phone; heard: string; score: PhoneScore; verdict: Verdict };

type JudgedWord = { word: SpokenWord; judgements: Judgement[] };

type Example = PronunciationResult["unclear"][number];

type UnreducedExample = PronunciationResult["unreduced"][number];

type Pattern = {
  expected: string;
  heard: string;
  count: number;
  strongest: number;
  examples: Example[];
};

const unclearConfidence = 0.6;
const minConfidence = 0.3;
const strongMargin = -5;
const minRepeats = 2;
const unclearMixups = 2;
const minSyllables = 2;
const maxSounds = 6;
const maxExamples = 4;
const maxWords = 8;
const edgePunctuation = /^[.,!?;:]+|[.,!?;:]+$/g;
const vowelGroups = /[aeiouy]+/g;

export async function assess(
  turns: readonly SpokenTurn[],
  audioMs: number,
  logProbsOf: (range: AudioRange) => Promise<LogProbs>,
): Promise<PronunciationResult> {
  const scored: ScoredWord[] = [];
  for (const { startMs, endMs, words } of speechChunks(turns.map(fitTurn), audioMs)) {
    scored.push(...scoreChunk(words, await logProbsOf({ startMs, endMs })));
  }
  return summarize(scored);
}

function fitTurn({ words }: SpokenTurn): SpokenTurn {
  return { words: words.map((word) => ({ ...word, phones: fitToVocab(word.phones) })) };
}

function scoreChunk(words: readonly SpokenWord[], logProbs: LogProbs): ScoredWord[] {
  const tokens = words.flatMap(({ phones }) =>
    phones.flatMap(({ symbol }) => phoneId(symbol) ?? []),
  );
  const spans = ctcAlign(logProbs, tokens, blankId);
  if (spans === null) {
    return [];
  }
  const scores = scorePhones(logProbs, tokens, spans, specialIds);
  const scored: ScoredWord[] = [];
  let next = 0;
  for (const word of words) {
    scored.push({ word, scores: scores.slice(next, next + word.phones.length) });
    next += word.phones.length;
  }
  return scored;
}

export function summarize(words: readonly ScoredWord[]): PronunciationResult {
  const judged = words.filter(({ word }) => !word.filler).map(judgeWord);
  const checked = judged
    .flatMap(({ judgements }) => judgements)
    .filter(({ verdict }) => verdict !== "unreduced");
  const correct = checked.filter(({ verdict }) => verdict === "ok").length;
  const unreduced = judged.filter(isUnreduced).map(({ word }) => word);
  const unclear = judged.filter(isUnclear).map(({ word }) => word);
  return {
    phonesChecked: checked.length,
    cleanPhones: cleanSymbols(judged.flatMap(soundChecksIn)),
    correctPct: checked.length === 0 ? null : roundToTenth((100 * correct) / checked.length),
    sounds: reportedSounds(judged),
    unreduced: distinctWords(unreduced.map(unreducedExampleOf), maxWords),
    unreducedWords: unreduced.length,
    unclear: distinctWords(unclear.map(exampleOf), maxWords),
  };
}

function judgeWord({ word, scores }: ScoredWord): JudgedWord {
  if (word.confidence < minConfidence) {
    return { word, judgements: [] };
  }
  const judgements = scores.flatMap((score, index): Judgement[] => {
    const phone = word.phones[index];
    const heard = phoneSymbol(score.rivalId);
    if (phone === undefined || heard === undefined) {
      return [];
    }
    const verdict = judge(word.text, phone, score, heard);
    return verdict === null ? [] : [{ phone, heard, score, verdict }];
  });
  return { word, judgements };
}

function isMixup({ verdict }: Judgement): boolean {
  return verdict === "sound";
}

function mixupsIn({ judgements }: JudgedWord): Judgement[] {
  return judgements.filter(isMixup);
}

function soundChecksIn({ word, judgements }: JudgedWord): Judgement[] {
  return judgements.filter(({ phone }) => !isWeakVowel(word.text, phone));
}

function cleanSymbols(judgements: readonly Judgement[]): string[] {
  const mixedUp = new Set(judgements.filter(isMixup).map(({ phone }) => phone.symbol));
  const symbols = new Set(judgements.map(({ phone }) => phone.symbol));
  return [...symbols].filter((symbol) => !mixedUp.has(symbol));
}

function isUnreduced({ judgements }: JudgedWord): boolean {
  return judgements.some(({ verdict }) => verdict === "unreduced");
}

function isUnclear(judged: JudgedWord): boolean {
  const { text, confidence } = judged.word;
  const unsure = confidence < unclearConfidence && !isFunctionWord(text);
  return unsure || mixupsIn(judged).length >= unclearMixups;
}

function roundToTenth(value: number): number {
  return Math.round(value * 10) / 10;
}

function reportedSounds(judged: readonly JudgedWord[]): PronunciationResult["sounds"] {
  return patternsOf(judged)
    .filter(isReported)
    .toSorted((a, b) => impactOf(b) - impactOf(a) || b.count - a.count)
    .slice(0, maxSounds)
    .map(({ expected, heard, count, examples }) => ({
      expected,
      heard,
      count,
      examples: distinctWords(examples, maxExamples),
    }));
}

function patternsOf(judged: readonly JudgedWord[]): Pattern[] {
  const patterns = new Map<string, Pattern>();
  for (const word of judged) {
    for (const { phone, heard, score } of mixupsIn(word)) {
      const key = soundKey(phone.symbol, heard);
      const pattern = patterns.get(key) ?? {
        expected: phone.symbol,
        heard,
        count: 0,
        strongest: 0,
        examples: [],
      };
      pattern.count += 1;
      pattern.strongest = Math.min(pattern.strongest, margin(score));
      pattern.examples.push(exampleOf(word.word));
      patterns.set(key, pattern);
    }
  }
  return [...patterns.values()];
}

function isReported({ expected, heard, count, strongest }: Pattern): boolean {
  return count >= minRepeats || (isHighImpact(expected, heard) && strongest <= strongMargin);
}

function impactOf({ expected, heard }: Pattern): number {
  return isHighImpact(expected, heard) ? 1 : 0;
}

function exampleOf({ display, startMs, endMs }: SpokenWord): Example {
  return { word: display.replace(edgePunctuation, ""), startMs, endMs };
}

function unreducedExampleOf(word: SpokenWord): UnreducedExample {
  return { ...exampleOf(word), stressed: stressedDisplay(word) };
}

function distinctWords<T extends Example>(examples: readonly T[], limit: number): T[] {
  const firsts = new Map<string, T>();
  for (const example of examples) {
    const key = example.word.toLowerCase();
    if (!firsts.has(key)) {
      firsts.set(key, example);
    }
  }
  return [...firsts.values()].slice(0, limit);
}

function stressedDisplay({ text, phones }: SpokenWord): string | null {
  const vowels = phones.filter(isVowel);
  if (vowels.length < minSyllables || vowels.filter(isPrimary).length !== 1) {
    return null;
  }
  return stressedSpelling(text, vowels.length, vowels.findIndex(isPrimary));
}

function isPrimary({ stress }: Phone): boolean {
  return stress === 1;
}

export function stressedSpelling(word: string, syllables: number, index: number): string | null {
  const cleaned = cleanWord(word);
  const found = [...cleaned.matchAll(vowelGroups)];
  const silentE =
    found.length === syllables + 1 &&
    cleaned.endsWith("e") &&
    found.at(-1)?.index === cleaned.length - 1;
  const groups = silentE ? found.slice(0, -1) : found;
  const group = groups[index];
  if (groups.length !== syllables || group === undefined) {
    return null;
  }
  const vowels = group[0];
  const end = group.index + vowels.length;
  return cleaned.slice(0, group.index) + vowels.toUpperCase() + cleaned.slice(end);
}
