import { expect, test } from "bun:test";
import { isMonoPcm16Wav, recordingPath } from "./recording";
import { wavBytes, writeAscii } from "./test-app";

const samples = [0, 1200, -1200, 32767, -32768];

function edited(edit: (view: DataView) => void): Uint8Array {
  const bytes = wavBytes(samples);
  edit(new DataView(bytes.buffer));
  return bytes;
}

test("isMonoPcm16Wav accepts a mono 16-bit PCM WAV with or without samples", () => {
  expect(isMonoPcm16Wav(wavBytes(samples))).toBe(true);
  expect(isMonoPcm16Wav(wavBytes([]))).toBe(true);
});

test.each([
  ["a body shorter than a header", wavBytes([]).slice(0, 43)],
  ["a truncated body", wavBytes(samples).slice(0, -2)],
  ["a RIFX tag", edited((view) => writeAscii(view, 0, "RIFX"))],
  ["a RIFF size that doesn't match the body", edited((view) => view.setUint32(4, 0, true))],
  ["an AVI form type", edited((view) => writeAscii(view, 8, "AVI "))],
  ["a LIST chunk in place of fmt", edited((view) => writeAscii(view, 12, "LIST"))],
  ["an 18-byte fmt chunk", edited((view) => view.setUint32(16, 18, true))],
  ["float samples", edited((view) => view.setUint16(20, 3, true))],
  ["two channels", edited((view) => view.setUint16(22, 2, true))],
  ["8-bit samples", edited((view) => view.setUint16(34, 8, true))],
  ["a LIST chunk in place of data", edited((view) => writeAscii(view, 36, "LIST"))],
  ["a data size that doesn't match the body", edited((view) => view.setUint32(40, 0, true))],
])("isMonoPcm16Wav rejects %s", (_, bytes) => {
  expect(isMonoPcm16Wav(bytes)).toBe(false);
});

test("recordingPath puts a session's WAV in the audio folder of the data dir", () => {
  expect(recordingPath("/data", "session-id")).toBe("/data/audio/session-id.wav");
});
