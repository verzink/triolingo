import { mkdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import * as z from "zod";

const headerSize = 44;
const fmtChunkSize = 16;
const pcmFormat = 1;
const channelCount = 1;
const bitsPerSample = 16;
const secondMs = 1000;
const bytesPerMs = (recordingSampleRate * Int16Array.BYTES_PER_ELEMENT) / secondMs;

export const snippetQuerySchema = z
  .object({
    startMs: z.coerce.number().int().min(0),
    endMs: z.coerce.number().int().min(0),
  })
  .refine(({ startMs, endMs }) => endMs > startMs, {
    path: ["endMs"],
    error: "endMs must be after startMs",
  });

type Snippet = z.output<typeof snippetQuerySchema>;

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
    view.getUint32(40, true) === bytes.length - headerSize &&
    (bytes.length - headerSize) % Int16Array.BYTES_PER_ELEMENT === 0
  );
}

export function wavSamples(bytes: Uint8Array): Int16Array {
  const body = bytes.subarray(headerSize);
  const data = body.byteOffset % Int16Array.BYTES_PER_ELEMENT === 0 ? body : body.slice();
  return new Int16Array(data.buffer, data.byteOffset, data.length / Int16Array.BYTES_PER_ELEMENT);
}

function audioDir(dataDir: string): string {
  return join(dataDir, "audio");
}

export function recordingPath(dataDir: string, sessionId: string): string {
  return join(audioDir(dataDir), `${sessionId}.wav`);
}

export function saveRecording(dataDir: string, sessionId: string, bytes: Uint8Array): void {
  const path = recordingPath(dataDir, sessionId);
  mkdirSync(dirname(path), { recursive: true });
  writeFileSync(path, bytes);
}

export function deleteRecording(dataDir: string, sessionId: string): void {
  rmSync(recordingPath(dataDir, sessionId), { force: true });
}

export function deleteRecordings(dataDir: string): void {
  rmSync(audioDir(dataDir), { recursive: true, force: true });
}

export function recordingMs(dataDir: string, sessionId: string): number {
  const audioBytes = Bun.file(recordingPath(dataDir, sessionId)).size - headerSize;
  return Math.max(0, Math.floor(audioBytes / bytesPerMs));
}

export async function readSnippet(
  dataDir: string,
  sessionId: string,
  { startMs, endMs }: Snippet,
): Promise<Blob | undefined> {
  const file = Bun.file(recordingPath(dataDir, sessionId));
  if (!(await file.exists())) {
    return undefined;
  }
  const stretch = file.slice(headerSize + startMs * bytesPerMs, headerSize + endMs * bytesPerMs);
  return encodeWav([new Int16Array(await stretch.arrayBuffer())], recordingSampleRate);
}
