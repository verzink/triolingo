import { expect, test } from "bun:test";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import {
  isRecordingWav,
  readSnippet,
  recordingMs,
  recordingPath,
  saveRecording,
  wavSamples,
} from "./recording";
import { temporaryDataDir } from "./test-app";

const samples = Int16Array.of(0, 1200, -1200, 32767, -32768);
const recording = await encodeWav([samples], recordingSampleRate).bytes();
const ramp = Int16Array.from({ length: recordingSampleRate }, (_, index) => index);
const rampRecording = await encodeWav([ramp], recordingSampleRate).bytes();
const sessionId = "session-id";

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

function oddSized(): Uint8Array {
  const bytes = cut(recording.length - 1);
  new DataView(bytes.buffer).setUint32(40, bytes.length - 44, true);
  return bytes;
}

function tagged(offset: number, tag: string): Uint8Array {
  const bytes = recording.slice();
  bytes.set(new TextEncoder().encode(tag), offset);
  return bytes;
}

async function snippet(dataDir: string, startMs: number, endMs: number) {
  const bytes = await (await readSnippet(dataDir, sessionId, { startMs, endMs }))?.bytes();
  return bytes === undefined
    ? undefined
    : { recordingWav: isRecordingWav(bytes), samples: wavSamples(bytes) };
}

test("isRecordingWav accepts a 16 kHz mono 16-bit PCM WAV with or without samples", async () => {
  expect(isRecordingWav(recording)).toBe(true);
  expect(isRecordingWav(await encodeWav([], recordingSampleRate).bytes())).toBe(true);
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
  ["a 44.1 kHz rate", edited((view) => view.setUint32(24, 44_100, true))],
  ["8-bit samples", edited((view) => view.setUint16(34, 8, true))],
  ["a LIST chunk in place of data", tagged(36, "LIST")],
  ["a data size that doesn't match the body", edited((view) => view.setUint32(40, 0, true))],
  ["an odd number of sample bytes", oddSized()],
])("isRecordingWav rejects %s", (_, bytes) => {
  expect(isRecordingWav(bytes)).toBe(false);
});

test("wavSamples reads the samples back, even from bytes at an odd offset", () => {
  const shifted = new Uint8Array(recording.length + 1);
  shifted.set(recording, 1);

  expect(wavSamples(recording)).toEqual(samples);
  expect(wavSamples(shifted.subarray(1))).toEqual(samples);
});

test("recordingPath puts a session's WAV in the audio folder of the data dir", () => {
  expect(recordingPath("/data", "session-id")).toBe("/data/audio/session-id.wav");
});

test("recordingMs gives the whole milliseconds of a session's recording, and 0 without one", async () => {
  await using dataDir = await temporaryDataDir();
  const twoAndAHalfMs = await encodeWav([new Int16Array(40)], recordingSampleRate).bytes();
  saveRecording(dataDir.path, sessionId, twoAndAHalfMs);

  expect(recordingMs(dataDir.path, sessionId)).toBe(2);
  expect(recordingMs(dataDir.path, "missing")).toBe(0);
});

test("readSnippet cuts the stretch out of the recording as a 16 kHz WAV", async () => {
  await using dataDir = await temporaryDataDir();
  saveRecording(dataDir.path, sessionId, rampRecording);

  expect(await snippet(dataDir.path, 10, 20)).toEqual({
    recordingWav: true,
    samples: ramp.slice(160, 320),
  });
});

test("readSnippet stops at the last sample of the recording", async () => {
  await using dataDir = await temporaryDataDir();
  saveRecording(dataDir.path, sessionId, rampRecording);

  expect(await snippet(dataDir.path, 990, 1010)).toEqual({
    recordingWav: true,
    samples: ramp.slice(15_840),
  });
  expect(await snippet(dataDir.path, 2000, 2010)).toEqual({
    recordingWav: true,
    samples: new Int16Array(),
  });
});

test("readSnippet of a session without a recording gives undefined", async () => {
  await using dataDir = await temporaryDataDir();

  expect(await snippet(dataDir.path, 10, 20)).toBeUndefined();
});
