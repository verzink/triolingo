import type { Page, WebSocketRoute } from "@playwright/test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import { type ReplyRequest, replyRequestSchema } from "@triolingo/shared/reply";
import type { Report } from "@triolingo/shared/report";
import type { SessionStart } from "@triolingo/shared/session";
import { defaultSettings, type Settings } from "@triolingo/shared/settings";
import * as z from "zod";

type Upload = { method: string; contentType: string | null; body: Buffer | null };

type BackendOptions = {
  startFails?: boolean;
  kept?: boolean;
  uploadFailsOnce?: boolean;
  firstSpeaker?: SessionStart["firstSpeaker"];
  settings?: Partial<Settings>;
  replies?: string[];
  analysis?: AnalysisState["status"][] | null;
};

const session = {
  id: "5b2f0c8e-3d41-4a7b-9e16-0f8a2c4d6b13",
  practiceLanguage: "en",
  flux: { model: "flux-general-en", languageHint: null, eotThreshold: 0.8, eotTimeoutMs: 7000 },
  tts: { voice: "aura-2-thalia-en", speed: 1 },
  sessionMinutes: 10,
  partnerName: "Alex",
} satisfies Omit<SessionStart, "firstSpeaker">;

export const sampleReport = {
  sessionId: session.id,
  practiceLanguage: "en",
  startedAt: Date.UTC(2026, 9, 12, 18, 30),
  speakingMs: 214_000,
  metrics: [
    { key: "wpm", value: 112.4, baseline: 104.9 },
    { key: "errors", value: 3.1, baseline: 4.6 },
    { key: "correctSounds", value: 87.5, baseline: null },
  ],
  baselineConversations: 3,
  summary:
    "You talked about your work as a designer with real examples and kept the conversation moving. The main slip was the present tense for projects that are already finished.",
  contextFeedback: "",
  strengths: [
    {
      title: "Real examples",
      detail:
        "You backed up what you said with a project you worked on, which gave your partner something to ask about.",
      quote: "Last year I redesigned the app for a bike shop.",
    },
    {
      title: "Asking back",
      detail: "You asked your partner questions too instead of only answering.",
      quote: "What about you, do you like your job?",
    },
  ],
  nextFocus: [
    "Tell the story of a past project and check that every verb is in the past.",
    "Use -er comparatives for short adjectives: easier, faster, cheaper.",
  ],
  keyIssues: [
    {
      title: "Past tense for finished work",
      why: "When you talked about projects that are over, the verb often stayed in the present.",
      tip: "Before you describe a project, ask yourself if it's finished. If it is, start with a past verb like worked or made.",
    },
  ],
  mistakes: [
    {
      quote: "Last year I work on a big website",
      correction: "Last year I worked on a big website",
      explanation: "Last year is over, so the verb needs the past simple: work becomes worked.",
      severity: "high",
      snippet: { startMs: 41_200, endMs: 43_900 },
    },
    {
      quote: "it was more easy",
      correction: "it was easier",
      explanation: "Short adjectives add -er instead of taking more: easier, faster, cheaper.",
      severity: "medium",
      snippet: null,
    },
  ],
  betterPhrasing: [
    {
      original: "I make the design of the screens.",
      natural: "I design the screens.",
      why: "Design works as a verb on its own, which is shorter and sounds more natural.",
    },
  ],
} satisfies Report;

const auraCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Speak"), text: z.string() }),
  z.object({ type: z.literal("Flush") }),
  z.object({ type: z.literal("Clear") }),
]);

const quietFrame = Buffer.alloc(1920);
const framesPerFlush = 25;

function replyStream(text: string, turnId: number): string {
  const events = [
    ...text.split(/(?<= )/).map((delta) => ({ type: "delta", text: delta })),
    { type: "done", turnId, text },
  ];
  return events.map((event) => `data: ${JSON.stringify(event)}\n\n`).join("");
}

function turnMessages(text: string): string[] {
  const words = text.split(" ").map((word, index) => ({
    word,
    start: 0.5 + index * 0.3,
    end: 0.7 + index * 0.3,
  }));
  const turnInfo = (event: "StartOfTurn" | "Update" | "EndOfTurn", count: number) => ({
    type: "TurnInfo",
    event,
    transcript: words
      .slice(0, count)
      .map(({ word }) => word)
      .join(" "),
    words: words.slice(0, count),
  });
  return [
    turnInfo("StartOfTurn", 1),
    turnInfo("Update", Math.ceil(words.length / 2)),
    { ...turnInfo("EndOfTurn", words.length), trigger: "model" },
  ].map((message) => JSON.stringify(message));
}

export async function mockBackend(
  page: Page,
  {
    startFails = false,
    kept = true,
    uploadFailsOnce = false,
    firstSpeaker = "learner",
    settings,
    replies = [],
    analysis = ["queued"],
  }: BackendOptions = {},
) {
  const uploads: Upload[] = [];
  const replyRequests: ReplyRequest[] = [];
  const spoken: string[] = [];
  const retries: string[] = [];
  const statuses = analysis === null ? null : [...analysis];
  let flux: WebSocketRoute | null = null;

  await page.route("**/api/**", (route) => route.abort());
  if (settings !== undefined) {
    await page.route("**/api/settings", (route) =>
      route.fulfill({ json: { ...defaultSettings, ...settings } }),
    );
  }
  await page.route("**/api/sessions", (route) =>
    startFails
      ? route.abort()
      : route.fulfill({ status: 201, json: { ...session, firstSpeaker } satisfies SessionStart }),
  );
  await page.route("**/api/sessions/*/reply", (route) => {
    replyRequests.push(replyRequestSchema.parse(route.request().postDataJSON()));
    const reply = replies[replyRequests.length - 1];
    return reply === undefined
      ? route.abort()
      : route.fulfill({
          contentType: "text/event-stream",
          body: replyStream(reply, replyRequests.length),
        });
  });
  await page.route("**/api/sessions/*/end", async (route) => {
    const request = route.request();
    uploads.push({
      method: request.method(),
      contentType: await request.headerValue("content-type"),
      body: request.postDataBuffer(),
    });
    return uploadFailsOnce && uploads.length === 1
      ? route.abort()
      : route.fulfill({ json: { kept } });
  });
  await page.route("**/api/sessions/*/analysis", (route) =>
    statuses === null
      ? route.fulfill({ status: 404, json: { error: "Not found" } })
      : route.fulfill({ json: { status: statuses.length > 1 ? statuses.shift() : statuses[0] } }),
  );
  await page.route("**/api/sessions/*/analysis/retry", (route) => {
    retries.push(route.request().method());
    return route.fulfill({ status: 202, json: { status: "queued" } satisfies AnalysisState });
  });
  await page.route("**/api/sessions/*/report", (route) => route.fulfill({ json: sampleReport }));
  await page.routeWebSocket(
    (url) => url.pathname === "/api/deepgram/listen",
    (socket) => {
      flux = socket;
      socket.send(JSON.stringify({ type: "Connected" }));
    },
  );
  await page.routeWebSocket(
    (url) => url.pathname === "/api/deepgram/speak",
    (aura) => {
      aura.onMessage((message) => {
        const command = auraCommandSchema.parse(JSON.parse(message.toString()));
        if (command.type === "Speak") {
          spoken.push(command.text);
        } else if (command.type === "Flush") {
          for (let frame = 0; frame < framesPerFlush; frame += 1) {
            aura.send(quietFrame);
          }
          aura.send(JSON.stringify({ type: "Flushed" }));
        } else {
          aura.send(JSON.stringify({ type: "Cleared" }));
        }
      });
      aura.send(JSON.stringify({ type: "Metadata" }));
    },
  );

  return {
    uploads,
    replyRequests,
    spoken,
    retries,
    learnerSays: (text: string) => {
      if (flux === null) {
        throw new Error("The page hasn't connected to speech recognition yet");
      }
      for (const message of turnMessages(text)) {
        flux.send(message);
      }
    },
  };
}
