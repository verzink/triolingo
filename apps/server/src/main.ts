import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";
import { deepgramUrl, relaySockets } from "./deepgram-relay";
import { abandonLiveSessions } from "./sessions";
import { createVoiceCatalog, fetchDeepgramModels } from "./voices";

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });
const db = openDatabase(join(config.dataDir, "triolingo.db"));
abandonLiveSessions(db);
const voices = createVoiceCatalog(fetchDeepgramModels);

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: createApp({ config, db, voices, deepgramUrl }).fetch,
  websocket: relaySockets,
});

console.log(`Server listening on ${server.url.href}`);
