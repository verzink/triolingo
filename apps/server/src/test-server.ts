import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSession } from "./analysis/pipeline";
import { createAnalysisQueue } from "./analysis/queue";
import type { Reviewer } from "./analysis/review";
import { sampleReview } from "./analysis/test-review";
import { word } from "./analysis/test-speech";
import type { Transcriber } from "./analysis/transcribe";
import type { Word } from "./analysis/words";
import { createApp } from "./app";
import type { ConversationModel, ConversationRequest } from "./conversation/claude";
import { openDatabase } from "./db/client";
import { deepgramUrl, relaySockets } from "./deepgram-relay";
import { createVoiceCatalog } from "./voices";
import voicesFixture from "./voices.fixture.json";

const webPort = 4174;
const firstLearnerLine = "I go to the beach every weekend.";
const firstWordStartMs = 500;
const wordSpacingMs = 300;
const wordLengthMs = 200;
const followUps = [
  "That sounds lovely. What else do you do there?",
  "Nice! How long do you usually stay?",
];
const lastFollowUp = "That makes sense. What would you do with the extra time?";

function partnerName(system: string): string {
  const name = /Your name is (.+?)\./.exec(system)?.[1];
  if (name === undefined) {
    throw new Error('The system prompt has no "Your name is …" sentence');
  }
  return name;
}

function partnerLine({ system, messages }: ConversationRequest): string {
  const partnerReplies = messages.filter(({ role }) => role === "assistant").length;
  if (partnerReplies === 0) {
    return `Hi, I'm ${partnerName(system)}. What would you like to talk about?`;
  }
  return followUps.at(partnerReplies - 1) ?? lastFollowUp;
}

function heardWords(line: string): Word[] {
  return line.split(" ").map((display, index) => {
    const startMs = firstWordStartMs + index * wordSpacingMs;
    return { ...word(display, startMs, startMs + wordLengthMs), confidence: 0.99 };
  });
}

const conversation: ConversationModel = {
  async *reply(request) {
    yield* partnerLine(request).split(/(?<= )/);
  },
};

const transcriber: Transcriber = {
  transcribe() {
    return Promise.resolve(heardWords(firstLearnerLine));
  },
};

const reviewer: Reviewer = {
  review() {
    return Promise.resolve(sampleReview);
  },
};

const dataDir = mkdtempSync(join(tmpdir(), "triolingo-journey-"));
const db = openDatabase(join(dataDir, "triolingo.db"));
const analysisQueue = createAnalysisQueue(db, (sessionId) =>
  analyzeSession({ db, dataDir, transcriber, reviewer }, sessionId),
);

const app = createApp({
  config: {
    anthropicApiKey: "journey-key",
    deepgramApiKey: "journey-key",
    dataDir,
    port: 8787,
    webPort,
  },
  db,
  voices: createVoiceCatalog(() => Promise.resolve(voicesFixture)),
  conversation,
  analysisQueue,
  deepgramUrl,
  loadPhonemizer: () => Promise.resolve(() => []),
  webDir: join(import.meta.dirname, "..", "..", "web", "dist"),
});

const server = Bun.serve({
  hostname: "127.0.0.1",
  port: webPort,
  fetch: app.fetch,
  websocket: relaySockets,
});

function shutDown(): void {
  void server.stop(true);
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
}

process.on("SIGTERM", shutDown);
process.on("SIGINT", shutDown);

console.log(`Journey server listening on ${server.url.href}`);
void analysisQueue.wake();
