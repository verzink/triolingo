import { createApp } from "./app";
import type { Config } from "./config";
import { type Database, openDatabase } from "./db/client";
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
}: { db?: Database; voices?: VoiceCatalog } = {}) {
  return createApp({ config, db, voices });
}
