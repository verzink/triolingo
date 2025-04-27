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
}: {
  db?: Database;
  voices?: VoiceCatalog;
  conversation?: ConversationModel | null;
  deepgram?: { apiKey: string; url: string };
} = {}) {
  return createApp({
    config: { ...config, deepgramApiKey: deepgram?.apiKey ?? null },
    db,
    voices,
    conversation,
    deepgramUrl: deepgram?.url ?? deepgramUrl,
  });
}
