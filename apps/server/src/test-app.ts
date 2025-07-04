import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import type { Config } from "./config";
import type { ConversationModel } from "./conversation/claude";
import { type Database, openDatabase } from "./db/client";
import { deepgramUrl } from "./deepgram-relay";
import type { VoiceCatalog } from "./voices";

const config: Config = {
  anthropicApiKey: "anthropic-test-key",
  deepgramApiKey: null,
  dataDir: "/tmp/triolingo-test",
  port: 8787,
};

const emptyCatalog: VoiceCatalog = { list: () => Promise.resolve([]) };

export const localHeaders = { Host: `127.0.0.1:${config.port}` };

export function testApp({
  db = openDatabase(":memory:"),
  voices = emptyCatalog,
  conversation = null,
  deepgram,
  dataDir = config.dataDir,
}: {
  db?: Database;
  voices?: VoiceCatalog;
  conversation?: ConversationModel | null;
  deepgram?: { apiKey: string; url: string };
  dataDir?: string;
} = {}) {
  return createApp({
    config: { ...config, deepgramApiKey: deepgram?.apiKey ?? null, dataDir },
    db,
    voices,
    conversation,
    deepgramUrl: deepgram?.url ?? deepgramUrl,
  });
}

export type TestApp = ReturnType<typeof testApp>;

export async function temporaryDataDir() {
  const path = await mkdtemp(join(tmpdir(), "triolingo-"));
  return { path, [Symbol.asyncDispose]: () => rm(path, { recursive: true, force: true }) };
}

export function writeAscii(view: DataView, offset: number, text: string) {
  for (let index = 0; index < text.length; index += 1) {
    view.setUint8(offset + index, text.charCodeAt(index));
  }
}

export function wavBytes(samples: readonly number[]): Uint8Array<ArrayBuffer> {
  const dataSize = samples.length * 2;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  writeAscii(view, 0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(view, 8, "WAVE");
  writeAscii(view, 12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 16_000, true);
  view.setUint32(28, 32_000, true);
  view.setUint16(32, 2, true);
  view.setUint16(34, 16, true);
  writeAscii(view, 36, "data");
  view.setUint32(40, dataSize, true);
  samples.forEach((sample, index) => view.setInt16(44 + index * 2, sample, true));
  return new Uint8Array(view.buffer);
}

export function postEnd(app: TestApp, sessionId: string, recording: Uint8Array) {
  return app.request(`/api/sessions/${sessionId}/end`, {
    method: "POST",
    headers: localHeaders,
    body: recording,
  });
}
