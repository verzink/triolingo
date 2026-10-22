import Anthropic from "@anthropic-ai/sdk";
import { mkdir } from "node:fs/promises";
import { homedir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { analyzeSession } from "./analysis/pipeline";
import { createAnalysisQueue } from "./analysis/queue";
import { createClaudeReviewer } from "./analysis/review";
import { createTranscriber } from "./analysis/transcribe";
import { createApp } from "./app";
import { loadConfig } from "./config";
import { createClaudeConversation } from "./conversation/claude";
import { openDatabase } from "./db/client";
import { deepgramUrl, relaySockets } from "./deepgram-relay";
import { lazyPhonemizer } from "./pronunciation/g2p";
import { abandonLiveSessions } from "./sessions";
import { createVoiceCatalog, fetchDeepgramModels } from "./voices";

const config = loadConfig(Bun.env, homedir());
await mkdir(config.dataDir, { recursive: true });
const db = openDatabase(join(config.dataDir, "triolingo.db"));
abandonLiveSessions(db);
const voices = createVoiceCatalog(fetchDeepgramModels);
const loadPhonemizer = lazyPhonemizer();
const anthropic =
  config.anthropicApiKey === null ? null : new Anthropic({ apiKey: config.anthropicApiKey });
const conversation = anthropic === null ? null : createClaudeConversation(anthropic);
const reviewer = anthropic === null ? null : createClaudeReviewer(anthropic);
const transcriber =
  config.deepgramApiKey === null ? null : createTranscriber(config.deepgramApiKey);
const analysisQueue = createAnalysisQueue(db, (sessionId) =>
  analyzeSession({ db, dataDir: config.dataDir, transcriber, reviewer }, sessionId),
);

const app = createApp({
  config,
  db,
  voices,
  conversation,
  analysisQueue,
  deepgramUrl,
  loadPhonemizer,
  webDir: fileURLToPath(new URL("../../web/dist", import.meta.url)),
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: config.port,
  fetch: app.fetch,
  websocket: relaySockets,
});

console.log(`Server listening on ${server.url.href}`);
void analysisQueue.wake();
