import type { LogProbs } from "@triolingo/pronunciation/align";
import { fromPcm16 } from "../audio/pcm";

const varianceEpsilon = 1e-7;

export function modelInput(samples: Int16Array): Float32Array {
  const audio = fromPcm16(samples);
  const mean = audio.reduce((sum, value) => sum + value, 0) / audio.length;
  const variance = audio.reduce((sum, value) => sum + (value - mean) ** 2, 0) / audio.length;
  const scale = 1 / Math.sqrt(variance + varianceEpsilon);
  return audio.map((value) => (value - mean) * scale);
}

export function logSoftmax(logits: Float32Array, frames: number, classes: number): LogProbs {
  if (!logits.every(Number.isFinite)) {
    throw new Error("The phone model returned logits that aren't finite numbers");
  }
  const values = new Float32Array(frames * classes);
  for (let start = 0; start < values.length; start += classes) {
    const row = logits.subarray(start, start + classes);
    const max = Math.max(...row);
    const logSum = max + Math.log(row.reduce((sum, logit) => sum + Math.exp(logit - max), 0));
    values.set(
      row.map((logit) => logit - logSum),
      start,
    );
  }
  return { values, frames, classes };
}
