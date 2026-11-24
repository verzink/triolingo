import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { analyzeSession } from "./analysis/pipeline";
import { createAnalysisQueue } from "./analysis/queue";
import { createTranscriber } from "./analysis/transcribe";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { openDatabase } from "./db/client";
import { deepgramUrl, relaySockets } from "./deepgram-relay";
import { createPartners } from "./partners";
import { createModelDownloader } from "./pronunciation/download";
import { lazyPhonemizer } from "./pronunciation/g2p";
import { abandonLiveSessions } from "./sessions";
import { readSettings } from "./settings";
import { createVoiceCatalog, fetchDeepgramModels } from "./voices";

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });
const db = openDatabase(join(config.dataDir, "triolingo.db"));
const voices = createVoiceCatalog(fetchDeepgramModels);
const loadPhonemizer = lazyPhonemizer();
const modelDownloader = createModelDownloader(config.dataDir, fetch);
const { conversations, reviewers } = createPartners(config);
const transcriber =
  config.deepgramApiKey === null ? null : createTranscriber(config.deepgramApiKey);
const analysisQueue = createAnalysisQueue(db, (sessionId) =>
  analyzeSession({ db, dataDir: config.dataDir, transcriber, reviewers }, sessionId),
);

const app = createApp({
  config,
  db,
  voices,
  conversations,
  analysisQueue,
  deepgramUrl,
  loadPhonemizer,
  modelDownloader,
  webDir: join(import.meta.dirname, "..", "..", "web", "dist"),
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: app.fetch,
  websocket: relaySockets,
});
abandonLiveSessions(db);

console.log(`Server listening on ${server.url.href}`);
void analysisQueue.wake();
if (readSettings(db).pronunciationCheck) {
  void modelDownloader.start();
}
