import { describe, expect, test } from "bun:test";
import { encodeWav, recordingSampleRate, wavSamples } from "@triolingo/shared/wav";
import {
  isRecordingWav,
  readSnippet,
  recordingMs,
  recordingPath,
  saveRecording,
} from "./recording";
import { shortRecording, temporaryDataDir } from "./test-app";

const emptyRecording = await encodeWav([], recordingSampleRate).bytes();
const ramp = Int16Array.from({ length: recordingSampleRate }, (_, index) => index);
const rampRecording = await encodeWav([ramp], recordingSampleRate).bytes();
const sessionId = "session-id";

function edited(edit: (view: DataView) => void): Uint8Array {
  const bytes = shortRecording.slice();
  edit(new DataView(bytes.buffer));
  return bytes;
}

function cut(length: number): Uint8Array {
  const bytes = shortRecording.slice(0, length);
  new DataView(bytes.buffer).setUint32(4, length - 8, true);
  return bytes;
}

function oddSized(): Uint8Array {
  const bytes = cut(shortRecording.length - 1);
  new DataView(bytes.buffer).setUint32(40, bytes.length - 44, true);
  return bytes;
}

function tagged(offset: number, tag: string): Uint8Array {
  const bytes = shortRecording.slice();
  bytes.set(new TextEncoder().encode(tag), offset);
  return bytes;
}

async function snippet(dataDir: string, startMs: number, endMs: number) {
  const bytes = await (await readSnippet(dataDir, sessionId, { startMs, endMs }))?.bytes();
  return bytes === undefined
    ? undefined
    : { isWav: isRecordingWav(bytes), samples: wavSamples(bytes) };
}

describe("isRecordingWav", () => {
  test.each([
    ["a recording", shortRecording],
    ["a header with no samples", emptyRecording],
  ])("accepts %s", (_, bytes) => {
    expect(isRecordingWav(bytes)).toBe(true);
  });

  test.each([
    ["a header cut short with a matching RIFF size", cut(16)],
    ["a truncated body", shortRecording.slice(0, -2)],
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
  ])("rejects %s", (_, bytes) => {
    expect(isRecordingWav(bytes)).toBe(false);
  });
});

test("recordingPath is <dir>/audio/<id>.wav", () => {
  expect(recordingPath("/data", "session-id")).toBe("/data/audio/session-id.wav");
});

describe("recordingMs", () => {
  test("counts whole milliseconds", async () => {
    await using dataDir = await temporaryDataDir();
    const twoAndAHalfMs = await encodeWav([new Int16Array(40)], recordingSampleRate).bytes();
    saveRecording(dataDir.path, sessionId, twoAndAHalfMs);

    expect(recordingMs(dataDir.path, sessionId)).toBe(2);
  });

  test("0 without a recording", async () => {
    await using dataDir = await temporaryDataDir();

    expect(recordingMs(dataDir.path, "missing")).toBe(0);
  });
});

describe("readSnippet", () => {
  test("cuts a stretch out as a 16 kHz WAV", async () => {
    await using dataDir = await temporaryDataDir();
    saveRecording(dataDir.path, sessionId, rampRecording);

    expect(await snippet(dataDir.path, 10, 20)).toEqual({
      isWav: true,
      samples: ramp.slice(160, 320),
    });
  });

  test.each([
    ["stops at the last sample", 990, 1010, ramp.slice(15_840)],
    ["is empty past the end", 2000, 2010, new Int16Array()],
  ])("a stretch that %s", async (_, startMs, endMs, samples) => {
    await using dataDir = await temporaryDataDir();
    saveRecording(dataDir.path, sessionId, rampRecording);

    expect(await snippet(dataDir.path, startMs, endMs)).toEqual({ isWav: true, samples });
  });

  test("undefined without a recording", async () => {
    await using dataDir = await temporaryDataDir();

    expect(await snippet(dataDir.path, 10, 20)).toBeUndefined();
  });
});
