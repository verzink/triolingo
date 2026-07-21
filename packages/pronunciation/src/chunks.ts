import type { Phone } from "./phones";

export type SpokenWord = {
  text: string;
  display: string;
  startMs: number;
  endMs: number;
  confidence: number;
  filler: boolean;
  phones: readonly Phone[];
};

export type SpokenTurn = { words: readonly SpokenWord[] };

export type AudioRange = { startMs: number; endMs: number };

export type SpeechChunk = AudioRange & { words: readonly SpokenWord[] };

type Stretch = AudioRange & { words: SpokenWord[] };

const pauseMs = 250;
const maxStretchMs = 15_000;
const paddingMs = 250;
const minRangeMs = 200;

export function speechChunks(turns: readonly SpokenTurn[], audioMs: number): SpeechChunk[] {
  return turns
    .flatMap((turn) => stretches(turn.words))
    .map((stretch) => padded(stretch, audioMs))
    .filter(isWorthScoring);
}

function stretches(words: readonly SpokenWord[]): Stretch[] {
  const found: Stretch[] = [];
  for (const word of words) {
    const current = found.at(-1);
    if (current !== undefined && continues(current, word)) {
      current.words.push(word);
      current.endMs = word.endMs;
    } else {
      found.push({ startMs: word.startMs, endMs: word.endMs, words: [word] });
    }
  }
  return found;
}

function continues(stretch: AudioRange, word: SpokenWord): boolean {
  return word.startMs - stretch.endMs < pauseMs && word.endMs - stretch.startMs <= maxStretchMs;
}

function padded({ startMs, endMs, words }: SpeechChunk, audioMs: number): SpeechChunk {
  return {
    startMs: Math.max(0, startMs - paddingMs),
    endMs: Math.min(audioMs, endMs + paddingMs),
    words,
  };
}

function isWorthScoring({ startMs, endMs, words }: SpeechChunk): boolean {
  return endMs - startMs >= minRangeMs && words.some((word) => word.phones.length > 0);
}
