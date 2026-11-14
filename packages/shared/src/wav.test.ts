import { describe, expect, test } from "bun:test";
import { encodeWav, wavSamples } from "./wav";

async function readHeader(blob: Blob) {
  const view = new DataView(await blob.arrayBuffer());
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
  return {
    riff: text(0),
    riffSize: view.getUint32(4, true),
    wave: text(8),
    fmt: text(12),
    fmtSize: view.getUint32(16, true),
    format: view.getUint16(20, true),
    channels: view.getUint16(22, true),
    sampleRate: view.getUint32(24, true),
    byteRate: view.getUint32(28, true),
    blockAlign: view.getUint16(32, true),
    bitsPerSample: view.getUint16(34, true),
    data: text(36),
    dataSize: view.getUint32(40, true),
  };
}

describe("encodeWav", () => {
  test("writes a mono 16-bit PCM header and the chunks in order", async () => {
    const blob = encodeWav([Int16Array.of(1, 256, -1), Int16Array.of(32767, -32768)], 16000);

    expect(blob.type).toBe("audio/wav");
    expect(await readHeader(blob)).toEqual({
      riff: "RIFF",
      riffSize: 46,
      wave: "WAVE",
      fmt: "fmt ",
      fmtSize: 16,
      format: 1,
      channels: 1,
      sampleRate: 16000,
      byteRate: 32000,
      blockAlign: 2,
      bitsPerSample: 16,
      data: "data",
      dataSize: 10,
    });
    expect(Array.from(new Int16Array(await blob.arrayBuffer(), 44))).toEqual([
      1, 256, -1, 32767, -32768,
    ]);
  });

  test("an empty recording is just the header", async () => {
    const blob = encodeWav([], 24000);

    expect(blob.size).toBe(44);
    expect(await readHeader(blob)).toMatchObject({ riffSize: 36, dataSize: 0, byteRate: 48000 });
  });
});

describe("wavSamples", () => {
  test("round-trips encodeWav, even at an odd offset", async () => {
    const samples = Int16Array.of(0, 1200, -1200, 32767, -32768);
    const recording = await encodeWav([samples], 16000).bytes();
    const shifted = new Uint8Array(recording.length + 1);
    shifted.set(recording, 1);

    expect(wavSamples(recording)).toEqual(samples);
    expect(wavSamples(shifted.subarray(1))).toEqual(samples);
  });
});
