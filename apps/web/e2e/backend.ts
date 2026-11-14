import type { Page, WebSocketRoute } from "@playwright/test";
import type { AnalysisState } from "@triolingo/shared/analysis";
import type { Health } from "@triolingo/shared/health";
import { type LanguageCode, languageCodeSchema } from "@triolingo/shared/languages";
import { type ReplyRequest, replyRequestSchema } from "@triolingo/shared/reply";
import type { Report } from "@triolingo/shared/report";
import type { SessionStart } from "@triolingo/shared/session";
import { defaultSettings, type Settings, settingsSchema } from "@triolingo/shared/settings";
import type { Stats } from "@triolingo/shared/stats";
import type { Voice, VoiceGender } from "@triolingo/shared/voices";
import { encodeWav, recordingSampleRate } from "@triolingo/shared/wav";
import * as z from "zod";
import { sampleReport } from "../src/report/test-report";

type Upload = { method: string; contentType: string | null; body: Buffer | null };

type SnippetRequest = { startMs: string | null; endMs: string | null };

type StatsOptions = {
  settings?: Partial<Settings>;
  stats?: Partial<Record<LanguageCode, Stats>>;
  failStats?: boolean;
  holdStats?: LanguageCode;
};

type SettingsOptions = { pronunciationModel?: boolean };

type BackendOptions = {
  startFails?: boolean;
  kept?: boolean;
  uploadFailsOnce?: boolean;
  practiceLanguage?: LanguageCode;
  firstSpeaker?: SessionStart["firstSpeaker"];
  settings?: Partial<Settings>;
  replies?: string[];
  analysis?: AnalysisState["status"][] | null;
  clipSeconds?: number;
  pronunciationModel?: boolean;
  report?: Report;
};

const session = {
  id: sampleReport.sessionId,
  flux: { model: "flux-general-en", languageHint: null, eotThreshold: 0.8, eotTimeoutMs: 7000 },
  tts: { voice: "aura-2-thalia-en", speed: 1 },
  sessionMinutes: 10,
  partnerName: "Alex",
} satisfies Omit<SessionStart, "practiceLanguage" | "firstSpeaker">;

const auraCommandSchema = z.discriminatedUnion("type", [
  z.object({ type: z.literal("Speak"), text: z.string() }),
  z.object({ type: z.literal("Flush") }),
  z.object({ type: z.literal("Clear") }),
]);

const settingsPatchSchema = z.record(z.string(), z.unknown());

const noStats: Stats = { conversations: [], patterns: [], sounds: [] };

const sampleHost = "https://samples.test";

function voice(id: string, name: string, accent: string, gender: VoiceGender): Voice {
  return { id, name, accent, sampleUrl: `${sampleHost}/${id}.wav`, gender };
}

const voiceCatalog: Record<LanguageCode, Voice[]> = {
  en: [
    { ...voice("aura-2-draco-en", "Draco", "British", "masculine"), sampleUrl: null },
    voice("aura-2-thalia-en", "Thalia", "American", "feminine"),
  ],
  es: [
    voice("aura-2-diana-es", "Diana", "Peninsular", "feminine"),
    voice("aura-2-javier-es", "Javier", "Mexican", "masculine"),
  ],
  fr: [voice("aura-2-agathe-fr", "Agathe", "French", "feminine")],
  de: [voice("aura-2-aurelia-de", "Aurelia", "German", "feminine")],
  it: [voice("aura-2-cinzia-it", "Cinzia", "Italian", "feminine")],
  nl: [voice("aura-2-beatrix-nl", "Beatrix", "Dutch", "feminine")],
};

const quietFrame = Buffer.alloc(1920);
const framesPerFlush = 25;

function replyStream(text: string): string {
  const events = [
    ...text.split(/(?<= )/).map((delta) => ({ type: "delta", text: delta })),
    { type: "done" },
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

export async function mockHealth(page: Page, pronunciationModel: boolean) {
  await page.route("**/api/health", (route) =>
    route.fulfill({
      json: {
        status: "ok",
        keys: { anthropic: true, deepgram: true },
        pronunciationModel,
      } satisfies Health,
    }),
  );
}

export async function mockVoice(page: Page) {
  const spoken: string[] = [];
  let flux: WebSocketRoute | null = null;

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
    spoken,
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

export async function mockBackend(
  page: Page,
  {
    startFails = false,
    kept = true,
    uploadFailsOnce = false,
    practiceLanguage = "en",
    firstSpeaker = "learner",
    settings,
    replies = [],
    analysis = ["queued"],
    clipSeconds = 1,
    pronunciationModel,
    report = sampleReport,
  }: BackendOptions = {},
) {
  const uploads: Upload[] = [];
  const replyRequests: ReplyRequest[] = [];
  const retries: string[] = [];
  const snippets: SnippetRequest[] = [];
  const statuses = analysis === null ? null : [...analysis];
  const clip = encodeWav([new Int16Array(recordingSampleRate * clipSeconds)], recordingSampleRate);

  await page.route("**/api/**", (route) => route.abort());
  if (settings !== undefined) {
    await page.route("**/api/settings", (route) =>
      route.fulfill({ json: { ...defaultSettings, ...settings } }),
    );
  }
  if (pronunciationModel !== undefined) {
    await mockHealth(page, pronunciationModel);
    await page.route("**/api/pronunciation/pending", (route) => route.fulfill({ json: [] }));
  }
  await page.route("**/api/sessions", (route) =>
    startFails
      ? route.abort()
      : route.fulfill({
          status: 201,
          json: { ...session, practiceLanguage, firstSpeaker } satisfies SessionStart,
        }),
  );
  await page.route("**/api/sessions/*/reply", (route) => {
    replyRequests.push(replyRequestSchema.parse(route.request().postDataJSON()));
    const reply = replies[replyRequests.length - 1];
    return reply === undefined
      ? route.abort()
      : route.fulfill({
          contentType: "text/event-stream",
          body: replyStream(reply),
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
  await page.route("**/api/sessions/*/report", (route) => route.fulfill({ json: report }));
  await page.route("**/api/data", (route) => route.fulfill({ status: 204 }));
  await page.route(
    (url) => url.pathname === `/api/sessions/${sampleReport.sessionId}/audio`,
    async (route) => {
      const query = new URL(route.request().url()).searchParams;
      snippets.push({ startMs: query.get("startMs"), endMs: query.get("endMs") });
      return route.fulfill({
        contentType: "audio/wav",
        body: Buffer.from(await clip.arrayBuffer()),
      });
    },
  );
  const speech = await mockVoice(page);

  return { uploads, replyRequests, retries, snippets, ...speech };
}

export async function mockSettings(
  page: Page,
  initial: Partial<Settings> = {},
  { pronunciationModel }: SettingsOptions = {},
) {
  let settings: Settings = { ...defaultSettings, ...initial };
  let nextSaveFails = false;
  const patches: Record<string, unknown>[] = [];
  const dataRequests: string[] = [];
  const samples: string[] = [];
  const silence = encodeWav([new Int16Array(recordingSampleRate)], recordingSampleRate);

  await page.route("**/api/**", (route) => route.abort());
  if (pronunciationModel !== undefined) {
    await mockHealth(page, pronunciationModel);
  }
  await page.route("**/api/settings", (route) => {
    const request = route.request();
    if (request.method() === "GET") {
      return route.fulfill({ json: settings });
    }
    const patch = settingsPatchSchema.parse(request.postDataJSON());
    patches.push(patch);
    if (nextSaveFails) {
      nextSaveFails = false;
      return route.fulfill({ status: 500, json: { error: "Something went wrong" } });
    }
    settings = settingsSchema.parse({ ...settings, ...patch });
    return route.fulfill({ json: settings });
  });
  await page.route("**/api/data", (route) => {
    dataRequests.push(route.request().method());
    return route.fulfill({ status: 204 });
  });
  await page.route(
    (url) => url.pathname === "/api/voices",
    (route) => {
      const language = languageCodeSchema.parse(
        new URL(route.request().url()).searchParams.get("language"),
      );
      return route.fulfill({ json: voiceCatalog[language] });
    },
  );
  await page.route(`${sampleHost}/**`, async (route) => {
    samples.push(route.request().url());
    return route.fulfill({
      contentType: "audio/wav",
      body: Buffer.from(await silence.arrayBuffer()),
    });
  });

  return {
    patches,
    dataRequests,
    samples,
    failNextSave: () => {
      nextSaveFails = true;
    },
  };
}

export async function mockStats(
  page: Page,
  { settings, stats = {}, failStats = false, holdStats }: StatsOptions = {},
) {
  const statsRequests: LanguageCode[] = [];
  const released = Promise.withResolvers<void>();

  await page.route("**/api/**", (route) => route.abort());
  await page.route("**/api/settings", (route) =>
    route.fulfill({ json: { ...defaultSettings, ...settings } }),
  );
  await page.route(
    (url) => url.pathname === "/api/stats",
    async (route) => {
      const language = languageCodeSchema.parse(
        new URL(route.request().url()).searchParams.get("language"),
      );
      statsRequests.push(language);
      if (language === holdStats) {
        await released.promise;
      }
      return failStats
        ? route.fulfill({ status: 500, json: { error: "Something went wrong" } })
        : route.fulfill({ json: stats[language] ?? noStats });
    },
  );
  await page.route("**/api/sessions/*/analysis", (route) =>
    route.fulfill({ json: { status: "done" } satisfies AnalysisState }),
  );
  await page.route("**/api/sessions/*/report", (route) => route.fulfill({ json: sampleReport }));

  return { statsRequests, releaseStats: () => released.resolve() };
}
