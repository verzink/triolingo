import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { analyzeSession } from "./src/analysis/pipeline";
import { createAnalysisQueue } from "./src/analysis/queue";
import type { Reviewer } from "./src/analysis/review";
import { sampleReview } from "./src/analysis/test-review";
import { word } from "./src/analysis/test-speech";
import type { Transcriber } from "./src/analysis/transcribe";
import type { Word } from "./src/analysis/words";
import { createApp } from "./src/app";
import type { ConversationModel, ConversationRequest } from "./src/conversation/model";
import { openDatabase } from "./src/db/client";
import { relaySockets } from "./src/deepgram-relay";
import { createVoiceCatalog } from "./src/voices";
import voicesFixture from "./src/voices.fixture.json";

const webPort = 4174;
const learnerLine = "I go to the beach every weekend.";
const followUps = [
  "That sounds lovely. What else do you do there?",
  "Nice! How long do you usually stay?",
];
const lastFollowUp = "That makes sense. What would you do with the extra time?";

function partnerName(system: string): string {
  const name = /Your name is (.+?)\./.exec(system)?.[1];
  if (name === undefined) {
    throw new Error("no partner name in the system prompt");
  }
  return name;
}

function partnerLine({ system, messages }: ConversationRequest): string {
  const replies = messages.filter(({ role }) => role === "assistant").length;
  if (replies === 0) {
    return `Hi, I'm ${partnerName(system)}. What would you like to talk about?`;
  }
  return followUps.at(replies - 1) ?? lastFollowUp;
}

function heardWords(line: string): Word[] {
  return line.split(" ").map((display, index) => {
    const startMs = 500 + index * 300;
    return word(display, startMs, startMs + 200);
  });
}

const conversation: ConversationModel = {
  async *reply(request) {
    yield* partnerLine(request).split(/(?<= )/);
  },
};

const transcriber: Transcriber = {
  transcribe: () => Promise.resolve(heardWords(learnerLine)),
};

const reviewer: Reviewer = {
  review: () => Promise.resolve(sampleReview),
};

const dataDir = mkdtempSync(join(tmpdir(), "triolingo-test-server-"));
const db = openDatabase(join(dataDir, "triolingo.db"));
const analysisQueue = createAnalysisQueue(db, (sessionId) =>
  analyzeSession(
    {
      db,
      dataDir,
      transcriber,
      reviewers: { "gpt-6-astra": reviewer, "claude-sonnet-5-5": reviewer },
    },
    sessionId,
  ),
);

const app = createApp({
  config: {
    anthropicApiKey: "test-key",
    openaiApiKey: "test-key",
    deepgramApiKey: "test-key",
    dataDir,
    port: 8787,
    webPort,
  },
  db,
  voices: createVoiceCatalog(() => Promise.resolve(voicesFixture)),
  conversations: { "gpt-6-astra": conversation, "claude-sonnet-5-5": conversation },
  analysisQueue,
  // Nothing listens on the discard port. The relay never reaches the real Deepgram.
  deepgramUrl: "ws://127.0.0.1:9",
  loadPhonemizer: () => Promise.resolve(() => []),
  // The real model is a 632 MB download, so pronunciation checks wait for it here.
  modelDownloader: { state: () => null, start: () => Promise.resolve() },
  webDir: join(import.meta.dirname, "..", "web", "dist"),
});

Bun.serve({
  hostname: "127.0.0.1",
  port: webPort,
  fetch: app.fetch,
  websocket: relaySockets,
});

function shutdown(): void {
  rmSync(dataDir, { recursive: true, force: true });
  process.exit(0);
}

process.on("SIGTERM", shutdown);
process.on("SIGINT", shutdown);
