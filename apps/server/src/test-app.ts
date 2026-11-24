import { expect } from "bun:test";
import type { PartnerModelId } from "@triolingo/shared/models";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { AnalysisQueue } from "./analysis/queue";
import { createApp } from "./app";
import type { Config } from "./config";
import type { ConversationModel } from "./conversation/model";
import type { Database } from "./db/client";
import { testDb } from "./db/test-db";
import { deepgramUrl } from "./deepgram-relay";
import type { ByModel } from "./partners";
import type { ModelDownloader } from "./pronunciation/download";
import type { Phonemizer } from "./pronunciation/g2p";
import type { VoiceCatalog } from "./voices";

const config: Config = {
  anthropicApiKey: "anthropic-test-key",
  openaiApiKey: null,
  deepgramApiKey: null,
  dataDir: "/tmp/triolingo-test",
  port: 8787,
  webPort: 5180,
};

export const allAvailable: Record<PartnerModelId, boolean> = {
  "gpt-6-astra": true,
  "claude-sonnet-5-5": true,
};

export const noModels: ByModel<never> = { "gpt-6-astra": null, "claude-sonnet-5-5": null };

const emptyCatalog: VoiceCatalog = { list: () => Promise.resolve([]) };

const idleQueue: AnalysisQueue = { wake: () => Promise.resolve() };

const noPhones: Phonemizer = () => [];

export const idleDownloader: ModelDownloader = {
  state: () => null,
  start: () => Promise.resolve(),
};

export const localHeaders = { Host: `127.0.0.1:${config.port}` };

export const shortRecording = await encodeWav(
  [Int16Array.of(0, 1200, -1200, 32767, -32768)],
  recordingSampleRate,
).bytes();

export function testApp({
  db = testDb(),
  voices = emptyCatalog,
  conversations = {},
  analysisQueue = idleQueue,
  deepgram,
  dataDir = config.dataDir,
  loadPhonemizer = () => Promise.resolve(noPhones),
  modelDownloader = idleDownloader,
  webDir = null,
}: {
  db?: Database;
  voices?: VoiceCatalog;
  conversations?: Partial<Record<PartnerModelId, ConversationModel>>;
  analysisQueue?: AnalysisQueue;
  deepgram?: { apiKey: string; url: string };
  dataDir?: string;
  loadPhonemizer?: () => Promise<Phonemizer>;
  modelDownloader?: ModelDownloader;
  webDir?: string | null;
} = {}) {
  return createApp({
    config: { ...config, deepgramApiKey: deepgram?.apiKey ?? null, dataDir },
    db,
    voices,
    conversations: { ...noModels, ...conversations },
    analysisQueue,
    deepgramUrl: deepgram?.url ?? deepgramUrl,
    loadPhonemizer,
    modelDownloader,
    webDir,
  });
}

export type TestApp = ReturnType<typeof testApp>;

export function get(app: TestApp, path: string) {
  return app.request(path, { headers: localHeaders });
}

export async function expectError(response: Response, status: number, error: string) {
  expect(response.status).toBe(status);
  expect(await response.json()).toEqual({ error });
}

export function jsonRequest(method: string, body: unknown): RequestInit {
  return {
    method,
    headers: { ...localHeaders, "Content-Type": "application/json" },
    body: JSON.stringify(body),
  };
}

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
