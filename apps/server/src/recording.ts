import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { recordingSampleRate } from "@triolingo/shared/wav";

const headerSize = 44;
const fmtChunkSize = 16;
const pcmFormat = 1;
const channelCount = 1;
const bitsPerSample = 16;

function hasTag(bytes: Uint8Array, offset: number, tag: string): boolean {
  return String.fromCharCode(...bytes.subarray(offset, offset + tag.length)) === tag;
}

export function isRecordingWav(bytes: Uint8Array): boolean {
  if (bytes.length < headerSize) {
    return false;
  }
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  return (
    hasTag(bytes, 0, "RIFF") &&
    view.getUint32(4, true) === bytes.length - 8 &&
    hasTag(bytes, 8, "WAVE") &&
    hasTag(bytes, 12, "fmt ") &&
    view.getUint32(16, true) === fmtChunkSize &&
    view.getUint16(20, true) === pcmFormat &&
    view.getUint16(22, true) === channelCount &&
    view.getUint32(24, true) === recordingSampleRate &&
    view.getUint16(34, true) === bitsPerSample &&
    hasTag(bytes, 36, "data") &&
    view.getUint32(40, true) === bytes.length - headerSize
  );
}

export function wavSamples(bytes: Uint8Array): { sampleRate: number; samples: Int16Array } {
  const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  const body = bytes.subarray(headerSize);
  const data = body.byteOffset % Int16Array.BYTES_PER_ELEMENT === 0 ? body : body.slice();
  return {
    sampleRate: view.getUint32(24, true),
    samples: new Int16Array(
      data.buffer,
      data.byteOffset,
      data.length / Int16Array.BYTES_PER_ELEMENT,
    ),
  };
}

export function recordingPath(dataDir: string, sessionId: string): string {
  return join(dataDir, "audio", `${sessionId}.wav`);
}

export function saveRecording(dataDir: string, sessionId: string, bytes: Uint8Array): void {
  const path = recordingPath(dataDir, sessionId);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

export function deleteRecording(dataDir: string, sessionId: string): void {
  rmSync(recordingPath(dataDir, sessionId), { force: true });
}
