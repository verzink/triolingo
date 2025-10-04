import type { Word } from "./words";

export type Silence = { startMs: number; endMs: number };

const frameMs = 32;
const secondMs = 1000;
const fullScale = 32768;
const silentFrameDb = -100;
const noisePercentile = 0.1;
const speechPercentile = 0.95;
const thresholdFraction = 1 / 3;
const minContrastDb = 12;
const minSilenceMs = 200;
const minVoicedMs = 100;
const minWordMs = 80;

function levelDb(frame: Int16Array): number {
  const meanSquare = frame.reduce((sum, sample) => sum + sample * sample, 0) / frame.length;
  return Math.max(silentFrameDb, 10 * Math.log10(meanSquare / fullScale ** 2));
}

function percentile(sorted: readonly number[], fraction: number): number {
  return sorted.at(Math.floor(fraction * sorted.length)) ?? silentFrameDb;
}

export function findSilences(samples: Int16Array, sampleRate: number): Silence[] {
  const frameLength = Math.round((sampleRate * frameMs) / secondMs);
  const levels = Array.from({ length: Math.floor(samples.length / frameLength) }, (_, frame) =>
    levelDb(samples.subarray(frame * frameLength, (frame + 1) * frameLength)),
  );
  const sorted = levels.toSorted((a, b) => a - b);
  const noiseDb = percentile(sorted, noisePercentile);
  const speechDb = percentile(sorted, speechPercentile);
  if (speechDb - noiseDb < minContrastDb) {
    return [];
  }
  const thresholdDb = noiseDb + (speechDb - noiseDb) * thresholdFraction;
  const toMs = (frame: number) => Math.round((frame * frameLength * secondMs) / sampleRate);
  const silences: Silence[] = [];
  let quietFrom: number | undefined;
  for (const [frame, level] of [...levels, Infinity].entries()) {
    if (level < thresholdDb) {
      quietFrom ??= frame;
      continue;
    }
    if (quietFrom !== undefined && toMs(frame) - toMs(quietFrom) >= minSilenceMs) {
      silences.push({ startMs: toMs(quietFrom), endMs: toMs(frame) });
    }
    quietFrom = undefined;
  }
  return silences;
}

export function trimToSpeech(words: readonly Word[], silences: readonly Silence[]): Word[] {
  return words.map((word) => {
    let { startMs, endMs } = word;
    for (const silence of silences) {
      const overlapStartMs = Math.max(startMs, silence.startMs);
      const overlapEndMs = Math.min(endMs, silence.endMs);
      if (overlapEndMs - overlapStartMs < minSilenceMs) {
        continue;
      }
      if (overlapStartMs - startMs >= minVoicedMs) {
        endMs = overlapStartMs;
      } else {
        startMs = overlapEndMs;
      }
    }
    return endMs - startMs >= minWordMs ? { ...word, startMs, endMs } : word;
  });
}
