import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnalysisQueue } from "./analysis/queue";
import { createApp } from "./app";
import type { Config } from "./config";
import type { ConversationModel } from "./conversation/claude";
import { type Database, openDatabase } from "./db/client";
import { deepgramUrl } from "./deepgram-relay";
import type { Phonemizer } from "./pronunciation/g2p";
import type { VoiceCatalog } from "./voices";

const config: Config = {
  anthropicApiKey: "anthropic-test-key",
  deepgramApiKey: null,
  dataDir: "/tmp/triolingo-test",
  port: 8787,
  webPort: 5180,
};

const emptyCatalog: VoiceCatalog = { list: () => Promise.resolve([]) };

const idleQueue: AnalysisQueue = { wake: () => Promise.resolve() };

const noPhones: Phonemizer = () => [];

export const localHeaders = { Host: `127.0.0.1:${config.port}` };

export function testApp({
  db = openDatabase(":memory:"),
  voices = emptyCatalog,
  conversation = null,
  analysisQueue = idleQueue,
  deepgram,
  dataDir = config.dataDir,
  loadPhonemizer = () => Promise.resolve(noPhones),
  webDir = null,
}: {
  db?: Database;
  voices?: VoiceCatalog;
  conversation?: ConversationModel | null;
  analysisQueue?: AnalysisQueue;
  deepgram?: { apiKey: string; url: string };
  dataDir?: string;
  loadPhonemizer?: () => Promise<Phonemizer>;
  webDir?: string | null;
} = {}) {
  return createApp({
    config: { ...config, deepgramApiKey: deepgram?.apiKey ?? null, dataDir },
    db,
    voices,
    conversation,
    analysisQueue,
    deepgramUrl: deepgram?.url ?? deepgramUrl,
    loadPhonemizer,
    webDir,
  });
}

export type TestApp = ReturnType<typeof testApp>;

export async function temporaryDataDir() {
  const path = await mkdtemp(join(tmpdir(), "triolingo-"));
  return { path, [Symbol.asyncDispose]: () => rm(path, { recursive: true, force: true }) };
}

export function postEnd(app: TestApp, sessionId: string, recording: Uint8Array) {
  return app.request(`/api/sessions/${sessionId}/end`, {
    method: "POST",
    headers: localHeaders,
    body: recording,
  });
}
