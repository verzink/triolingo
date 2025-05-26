export function toPcm16(samples: Float32Array): Int16Array<ArrayBuffer> {
  return Int16Array.from(samples, (sample) => {
    const clamped = Math.min(1, Math.max(-1, sample));
    return clamped < 0 ? clamped * 32768 : clamped * 32767;
  });
}

export function fromPcm16(pcm: Int16Array): Float32Array<ArrayBuffer> {
  return Float32Array.from(pcm, (value) => value / 32768);
}
