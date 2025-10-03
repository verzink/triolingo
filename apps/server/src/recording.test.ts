import { expect, test } from "bun:test";
import { encodeWav } from "@triolingo/shared/wav";
import { isMonoPcm16Wav, recordingPath, wavSamples } from "./recording";

const samples = Int16Array.of(0, 1200, -1200, 32767, -32768);
const recording = await encodeWav([samples], 16_000).bytes();

function edited(edit: (view: DataView) => void): Uint8Array {
  const bytes = recording.slice();
  edit(new DataView(bytes.buffer));
  return bytes;
}

function cut(length: number): Uint8Array {
  const bytes = recording.slice(0, length);
  new DataView(bytes.buffer).setUint32(4, length - 8, true);
  return bytes;
}

function tagged(offset: number, tag: string): Uint8Array {
  const bytes = recording.slice();
  bytes.set(new TextEncoder().encode(tag), offset);
  return bytes;
}

test("isMonoPcm16Wav accepts a mono 16-bit PCM WAV with or without samples", async () => {
  expect(isMonoPcm16Wav(recording)).toBe(true);
  expect(isMonoPcm16Wav(await encodeWav([], 16_000).bytes())).toBe(true);
});

test.each([
  ["a header cut short with a matching RIFF size", cut(16)],
  ["a truncated body", recording.slice(0, -2)],
  ["a RIFX tag", tagged(0, "RIFX")],
  ["a RIFF size that doesn't match the body", edited((view) => view.setUint32(4, 0, true))],
  ["an AVI form type", tagged(8, "AVI ")],
  ["a LIST chunk in place of fmt", tagged(12, "LIST")],
  ["an 18-byte fmt chunk", edited((view) => view.setUint32(16, 18, true))],
  ["float samples", edited((view) => view.setUint16(20, 3, true))],
  ["two channels", edited((view) => view.setUint16(22, 2, true))],
  ["8-bit samples", edited((view) => view.setUint16(34, 8, true))],
  ["a LIST chunk in place of data", tagged(36, "LIST")],
  ["a data size that doesn't match the body", edited((view) => view.setUint32(40, 0, true))],
])("isMonoPcm16Wav rejects %s", (_, bytes) => {
  expect(isMonoPcm16Wav(bytes)).toBe(false);
});

test("wavSamples reads back the rate and the samples, even from bytes at an odd offset", async () => {
  const bytes = await encodeWav([samples], 44_100).bytes();
  const shifted = new Uint8Array(bytes.length + 1);
  shifted.set(bytes, 1);

  expect(wavSamples(bytes)).toEqual({ sampleRate: 44_100, samples });
  expect(wavSamples(shifted.subarray(1))).toEqual({ sampleRate: 44_100, samples });
});

test("recordingPath puts a session's WAV in the audio folder of the data dir", () => {
  expect(recordingPath("/data", "session-id")).toBe("/data/audio/session-id.wav");
});
