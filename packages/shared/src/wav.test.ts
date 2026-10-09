import { expect, test } from "bun:test";
import { encodeWav, wavSamples } from "./wav";

async function readWav(blob: Blob) {
  const view = new DataView(await blob.arrayBuffer());
  const text = (offset: number) => String.fromCharCode(...new Uint8Array(view.buffer, offset, 4));
  return {
    header: {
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
    },
    samples: Array.from({ length: (view.byteLength - 44) / 2 }, (_, index) =>
      view.getInt16(44 + index * 2, true),
    ),
  };
}

test("writes a mono 16-bit PCM header with the sample rate and sizes", async () => {
  const blob = encodeWav([Int16Array.of(1, 2, 3), Int16Array.of(4)], 16000);

  expect(blob.type).toBe("audio/wav");
  expect(blob.size).toBe(52);
  expect((await readWav(blob)).header).toEqual({
    riff: "RIFF",
    riffSize: 44,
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
    dataSize: 8,
  });
});

test("stores the chunks in order as little-endian samples", async () => {
  const blob = encodeWav([Int16Array.of(0, 1, -1), Int16Array.of(32767, -32768, 256)], 24000);
  const { header, samples } = await readWav(blob);

  expect(header).toMatchObject({ sampleRate: 24000, byteRate: 48000, dataSize: 12 });
  expect(samples).toEqual([0, 1, -1, 32767, -32768, 256]);
});

test("encodes an empty recording as the header alone", async () => {
  const blob = encodeWav([], 16000);
  const { header, samples } = await readWav(blob);

  expect(blob.size).toBe(44);
  expect(header).toMatchObject({ riffSize: 36, dataSize: 0 });
  expect(samples).toEqual([]);
});

test("reads the samples back, even from bytes at an odd offset", async () => {
  const samples = Int16Array.of(0, 1200, -1200, 32767, -32768);
  const recording = await encodeWav([samples], 16000).bytes();
  const shifted = new Uint8Array(recording.length + 1);
  shifted.set(recording, 1);

  expect(wavSamples(recording)).toEqual(samples);
  expect(wavSamples(shifted.subarray(1))).toEqual(samples);
});
