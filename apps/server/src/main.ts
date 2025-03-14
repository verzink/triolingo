import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";
import { createVoiceCatalog } from "./voices";

async function fetchDeepgramModels(): Promise<unknown> {
  const response = await fetch("https://api.deepgram.com/v1/models");
  if (!response.ok) {
    throw new Error(`Deepgram models request failed with status ${response.status}`);
  }
  return response.json();
}

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });
const db = openDatabase(join(config.dataDir, "triolingo.db"));
const voices = createVoiceCatalog(fetchDeepgramModels);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: createApp({ config, db, voices }).fetch,
});

console.log(`Server listening on ${server.url.href}`);
