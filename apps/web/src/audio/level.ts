export type AudioLevels = { microphone: () => number; partner: () => number };

export const floorDbfs = -40;
export const ceilingDbfs = -8;

export function loudness(samples: Float32Array): number {
  let sumOfSquares = 0;
  for (const sample of samples) {
    sumOfSquares += sample * sample;
  }
  if (sumOfSquares === 0) {
    return 0;
  }
  const dbfs = 20 * Math.log10(Math.sqrt(sumOfSquares / samples.length));
  return Math.min(1, Math.max(0, (dbfs - floorDbfs) / (ceilingDbfs - floorDbfs)));
}

export function analyserLoudness(analyser: AnalyserNode): () => number {
  const samples = new Float32Array(analyser.fftSize);
  return () => {
    analyser.getFloatTimeDomainData(samples);
    return loudness(samples);
  };
}
